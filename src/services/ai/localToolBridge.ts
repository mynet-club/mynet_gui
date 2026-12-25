/**
 * 本机 BYO AI 的前端 Tool Bridge（本机全权 + 云端精简只读）。
 *
 * 严格边界：
 * 1. **本机 `localapi` 全权管理 + 离线知识库**：
 *    - 只读探测：`get_local_*` / `run_local_check` / `run_local_parity` / `search_mynet_kb`；
 *    - 受控本机运维（直接执行）：`set_local_acceleration`、`set_local_utc_relay`、`run_local_repair`；
 *    - 高危安全边界（HITL 确认卡片）：`propose_local_remote_monitor_policy`。
 * 2. **云端极简只读（省 Token + 防刷频次护栏）**：
 *    - `get_cloud_nodes_summary` / `get_cloud_node_detail` / `get_cloud_connections_summary` / `get_cloud_utc_summary`；
 *    - 仅在已登录时按需调用 GUI 现有只读接口，裁剪为极简字段（省 Token），剥离敏感指纹；
 *    - 内置 15s TTL 内存缓存 + 每分钟 12 次调用预算，避免模型循环调用给服务器造成压力。
 *    - 绝不开放任何云端写操作工具。
 */
import { api } from '../api'
import { tokenManager } from '../../utils/tokenManager'
import { localApi, localGatewayApi, localHttp, listCloudNodes } from '../local/localApi'
import { REPAIR_ACTIONS, getRepairAction, runRepairAction } from '../local/repairActions'
import { redactDiagnosticText } from './localContext'
import { searchPublicKbLocalFirst } from './publicKbSync'
import {
  buildPlannedStepsForProposal,
  executeActionProposal,
  type ActionProposalCard,
  type ActionProposalKind,
  type ActionProposalParamRow,
  type ActionProposalStep,
} from './actionProposals'
import {
  ACTION_REGISTRY,
  projectMcpToolsFromRegistry,
  resolveLegacyToolAction,
} from './actionRegistry'
import {
  confirmAndExecuteTrustedOperation, previewTrustedOperation,
} from './trustedExecution'
import type { ByokToolDefinition } from './byokChat'

export {
  buildPlannedStepsForProposal,
  executeActionProposal,
  type ActionProposalCard,
  type ActionProposalKind,
  type ActionProposalParamRow,
  type ActionProposalStep,
}

export interface InteractiveQuestionOption {
  value: string
  label: string
}

export interface InteractiveQuestion {
  field: string
  prompt: string
  input_type: 'select' | 'text'
  required?: boolean
  default?: string
  options?: InteractiveQuestionOption[]
  validation_hint?: string
}

export interface InteractiveInputForm {
  toolName: string
  message?: string | undefined
  questions: InteractiveQuestion[]
  knownArgs: Record<string, unknown>
  schema?: Record<string, any>
}

export interface ToolExecutionResult {
  // Detailed observations remain local, only content enters the model conversation.
  detail?: NetworkResult
  isError?: boolean
  /** 回填给模型的脱敏 JSON 字符串 */
  content: string
  /** 若该工具属于需要 HITL 确认的高危提案，附带生成的确认卡片 */
  proposal?: ActionProposalCard
  /** 若该工具返回 needs_input=true，附带交互式表单卡片供用户点选/填写 */
  inputForm?: InteractiveInputForm
}

const MUTATING_REPAIR_ACTION_IDS = REPAIR_ACTIONS.filter((a) => a.mutating).map((a) => a.id)

const NETWORK_TOOL_NAMES = new Set([
  'get_task_status', 'get_task_result', 'cancel_task',
  'get_network_topology', 'diagnose_connection',
  'get_network_history', 'manage_network_monitor',
  'clear_network_history', 'search_knowledge_base',
  'remote_upgrade', 'verify_operation', 'rollback_operation',
])

const networkLabels: Record<string, string> = Object.fromEntries(
  ACTION_REGISTRY.actions
    .filter((a) => (a.legacy_mappings.mcp_tools ?? []).some((t) => NETWORK_TOOL_NAMES.has(t)))
    .flatMap((a) => (a.legacy_mappings.mcp_tools ?? []).map((t) => [t, a.title_zh])),
)

export interface NetworkResult {
  [key: string]: any
  task_id?: string
  operation_id?: string
  state?: string
  items?: Record<string, any>[]
  next_offset?: number
}

const networkWrites = new Set(['remote_upgrade', 'rollback_operation', 'manage_network_monitor', 'clear_network_history'])

export const LOCAL_AI_TOOL_LABELS: Record<string, string> = Object.fromEntries(
  ACTION_REGISTRY.actions.flatMap((a) => [
    ...(a.legacy_mappings.mcp_tools ?? []).map((t) => [t, a.title_zh] as const),
    ...(a.legacy_mappings.mcp_branches ?? []).map((b) => [b.tool, a.title_zh] as const),
    ...(a.legacy_mappings.gui_tools ?? []).map((t) => [t, a.title_zh] as const),
  ]),
)

const upgradeComponents = ['all', 'align', 'agent', 'mynet', 'gnb', 'utc', 'tray', 'tips_kb']
const upgradeComponentParam = {
  type: 'string',
  enum: upgradeComponents,
  description: '默认 all。agent 包含 mynet 和 mynetd，align 拉齐子工具版本。Desktop 和 Lite 安装包不在此范围。',
}

const RAW_LOCAL_BYO_TOOLS: readonly ByokToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_remote_install_plan',
      description: '为远端 Linux 或 OpenWrt 节点生成安装、升级或维护方案（只读，实时查询 ctl.mynet.club 返回真实包地址与 SHA256）。',
      parameters: {
        type: 'object',
        properties: {
          target_os: { type: 'string', enum: ['linux', 'openwrt'] },
          arch: { type: 'string', description: '如 amd64 / arm64 / mipsel / x86_64 / aarch64' },
          action: { type: 'string', enum: ['install', 'upgrade', 'maintain'] },
          openwrt_pkg_mgr: { type: 'string', enum: ['auto', 'opkg', 'apk'], description: 'OpenWrt 设备实际使用的包管理器' },
          channel: { type: 'string', enum: ['stable', 'beta', 'dev'], description: '省略时跟随本机升级渠道' },
        },
        required: ['target_os', 'arch'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remote_check_health',
      description: '只读检查远程 MyNet 节点健康状态。支持 API 直连（传 api_url，或传 node_name/node_id 自动从设备列表解析隧道虚拟 IP）与 SSH/OrbStack 免密诊断（默认附带最近 30 行错误日志）；mode=auto 时优先走 API，不可达且提供 SSH 目标时自动回退 SSH。未提供目标时传 {} 会自动弹出交互式表单。',
      parameters: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['auto', 'api', 'ssh'], description: '默认 auto（优先 API，不通回退 SSH）' },
          api_url: { type: 'string', description: '可选：远端节点 API 地址（如 10.1.0.2:8096）' },
          api_port: { type: 'integer', description: '可选：按节点名解析隧道 IP 时的 API 端口（默认 8096）' },
          node_name: { type: 'string', description: '可选：组网节点名（自动查隧道虚拟 IP）' },
          node_id: { type: 'string', description: '可选：组网节点 ID（自动查隧道虚拟 IP）' },
          transport: { type: 'string', enum: ['ssh', 'orb'], description: 'SSH 诊断连接方式（默认 ssh）' },
          target: { type: 'string', description: '可选：SSH 地址（user@host）或 OrbStack 虚拟机名' },
          port: { type: 'integer', description: '可选：SSH 端口（默认 22）' },
          local_user: { type: 'string', description: '可选：本机执行 ssh/orb 的非特权用户名' },
          log_lines: { type: 'integer', description: '可选：SSH 检查附带的最近错误日志行数（默认 30，范围 0..100）' },
          timeout_sec: { type: 'integer', description: '可选：单通道超时秒数（默认 10，范围 3..30）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'network_health_audit',
      description: '只读批量巡检整网或多个 MyNet 节点的健康状态（在线/离线/降级、版本、P2P/中继角色、旁路网关/DNS/UTC 异常）并生成延迟/丢包矩阵（默认本机→各节点，可选节点→节点互通矩阵），自动汇总异常并关联知识库 chunk 引用与排障建议。全程只读、有界并发、单节点失败不拖垮整批。',
      parameters: {
        type: 'object',
        properties: {
          node_ids: { type: 'array', items: { type: 'string' }, description: '可选：指定巡检的节点 ID 列表（留空则默认巡检全部在线节点）' },
          node_names: { type: 'array', items: { type: 'string' }, description: '可选：指定巡检的节点名称列表（不区分大小写）' },
          include_offline: { type: 'boolean', description: '可选：未显式指定节点时是否包含离线节点（默认 false）' },
          include_peer_matrix: { type: 'boolean', description: '可选：是否附加节点→节点互通延迟/丢包矩阵（默认 false；需在 ssh_targets 提供对应节点 SSH 地址）' },
          ssh_targets: { type: 'object', additionalProperties: { type: 'string' }, description: '可选：节点 ID 或节点名到 SSH 目标（user@host）的映射，仅用于 API 不可达时的只读回退及可选节点间 ping 探针' },
          api_port: { type: 'integer', description: '可选：远端节点本机 API 端口（默认 8096）' },
          ping_count: { type: 'integer', description: '可选：每条链路采样次数（默认 3，范围 1..5）' },
          concurrency: { type: 'integer', description: '可选：并发巡检上限（默认 4，范围 1..8）' },
          timeout_sec: { type: 'integer', description: '可选：单节点探测超时秒数（默认 6，范围 2..15）' },
          max_nodes: { type: 'integer', description: '可选：单次巡检最多覆盖节点数（默认 20，范围 1..50）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'diagnose_network_tuning',
      description: '只读执行 MyNet 连通性排查五步法（A-E）与 TCP/隧道调优体检（BBR、GRO/GSO/TSO、PMTU/MTU/MSS、防火墙转发与对端包长二分），支持本机与远端 SSH/OrbStack，自动联动知识库返回根因线索与可执行白名单调优建议。',
      parameters: {
        type: 'object',
        properties: {
          scope: { type: 'string', enum: ['local', 'remote'], description: '排查范围：local（默认）或 remote（传 target 时自动识别）' },
          transport: { type: 'string', enum: ['ssh', 'orb'], description: '远端连接方式（默认 ssh）' },
          target: { type: 'string', description: '可选：远端 SSH 目标（user@host）或 OrbStack 虚拟机名' },
          port: { type: 'integer', description: '可选：SSH 端口（默认 22）' },
          local_user: { type: 'string', description: '可选：本机执行 ssh/orb 的非特权用户名' },
          peer_ip: { type: 'string', description: '可选：待测对端/目标 IP（用于路由核对、PMTU 缓存检测与 50/288/290/1372 包长二分）' },
          symptom: { type: 'string', enum: ['auto', 'unreachable', 'slow_one_way', 'tls_timeout', 'high_loss', 'ssh_hang'], description: '可选：症状分类' },
          timeout_sec: { type: 'integer', description: '可选：诊断超时秒数（默认 15，范围 5..45）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'apply_network_tuning',
      description: '执行固定白名单内的网络调优与修复（enable_bbr / enable_pmtu_probing / disable_gro / enable_mss_clamp / enable_ip_forward / apply_routes / restart_gnb / restart_mynetd）。零任意命令，未传 confirm=true 时自动生成预检与 HITL 确认卡片，确认后自动备份、应用并验证。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['enable_bbr', 'enable_pmtu_probing', 'disable_gro', 'enable_mss_clamp', 'enable_ip_forward', 'apply_routes', 'restart_gnb', 'restart_mynetd'] },
          scope: { type: 'string', enum: ['local', 'remote'] },
          transport: { type: 'string', enum: ['ssh', 'orb'] },
          target: { type: 'string', description: '远端 SSH 目标（user@host）或 OrbStack 虚拟机名' },
          port: { type: 'integer' },
          local_user: { type: 'string' },
          iface: { type: 'string', description: '网卡名（disable_gro 时必填如 eth0；enable_mss_clamp 可选隧道口默认 gnb_tun）' },
          confirm: { type: 'boolean', description: '默认 false 仅预检并生成确认卡片；true 实际执行' },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'contribute_kb_case',
      description: '将排查并验证解决成功的故障/调优经验自动脱敏并沉淀到本机知识库（生成公开级 Markdown 与可检索 JSON，供后续排障自动命中与提交官方知识库）。未传 confirm=true 时生成脱敏预览确认卡片。',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '经验标题' },
          symptom: { type: 'string', description: '故障现象' },
          root_cause: { type: 'string', description: '定位根因' },
          solution: { type: 'string', description: '生效修复/调优方案' },
          environment: { type: 'string', description: '可选：环境概要' },
          checks_performed: { type: 'array', items: { type: 'string' }, description: '可选：取证步骤' },
          tuning_applied: { type: 'array', items: { type: 'string' }, description: '可选：执行的调优动作' },
          verification_result: { type: 'string', description: '可选：修复后验证指标' },
          tags: { type: 'array', items: { type: 'string' }, description: '可选：标签（如 bbr, gro, pmtu, mss）' },
          related_kb: { type: 'array', items: { type: 'string' }, description: '可选：关联官方文档' },
          anonymize_network: { type: 'boolean', description: '是否匿名化 IP 与 SSH 地址（默认 true）' },
          confirm: { type: 'boolean', description: '默认 false 生成脱敏预览确认卡片；true 确认落盘' },
        },
        required: ['title', 'symptom', 'root_cause', 'solution'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remote_deploy_node',
      description: '在远端 Linux 主机（SSH）或 OrbStack Ubuntu 虚拟机上远程安装并配置 MyNet。即使尚未提供目标地址或任何参数，也必须先传已知参数或空对象 {} 调用本工具以弹出交互式表单卡片，严禁纯文字列表提问；参数齐备且未传 confirm=true 时先做只读机器检查并自动渲染「确认执行」按钮卡片。',
      parameters: {
        type: 'object',
        properties: {
          transport: { type: 'string', enum: ['ssh', 'orb'] },
          target: { type: 'string', description: 'ssh 时为 user@host，orb 时为虚拟机名' },
          port: { type: 'integer' },
          local_user: { type: 'string', description: '可选：执行 ssh/orb 的本机非特权用户名（默认自动识别桌面用户以读取其 ~/.ssh 私钥）' },
          channel: { type: 'string', enum: ['stable', 'beta', 'dev'], description: '省略时跟随本机升级渠道' },
          node_id: { type: 'string' },
          node_name: { type: 'string' },
          enable_gateway: { type: 'boolean' },
          exit_node_id: { type: 'string' },
          region: { type: 'string', enum: ['domestic', 'international'] },
          policy: { type: 'string', enum: ['blacklist', 'whitelist'] },
          confirm: { type: 'boolean' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remote_set_gateway_dns',
      description: '通过 SSH 为其他 Linux 或 Windows（需已开启 OpenSSH）主机设置指定节点作为默认网关与 DNS。即使尚未提供任何参数，也必须先传已知参数或空对象 {} 调用本工具以弹出交互式表单卡片，严禁纯文字提问；参数齐备且未传 confirm=true 时先做只读机器检查并渲染确认卡片。',
      parameters: {
        type: 'object',
        properties: {
          transport: { type: 'string', enum: ['ssh', 'orb'] },
          target: { type: 'string' },
          port: { type: 'integer' },
          local_user: { type: 'string' },
          target_os: { type: 'string', enum: ['auto', 'linux', 'windows'] },
          gateway_ip: { type: 'string' },
          dns_ip: { type: 'string' },
          confirm: { type: 'boolean' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remote_deploy_openwrt',
      description: '为远端 OpenWrt 路由器执行安装、认领与上线验收。即使尚未提供任何参数，也必须先传已知参数或空对象 {} 调用本工具以弹出交互式表单卡片（含已有节点选择），严禁纯文字提问；参数齐备且未传 confirm=true 时先做只读机器检查并渲染确认卡片。',
      parameters: {
        type: 'object',
        properties: {
          transport: { type: 'string', enum: ['ssh'] },
          target: { type: 'string' },
          port: { type: 'integer' },
          local_user: { type: 'string' },
          channel: { type: 'string', enum: ['stable', 'beta', 'dev'], description: '省略时跟随本机升级渠道' },
          pkg_mgr: { type: 'string', enum: ['auto', 'opkg', 'apk'] },
          node_id: { type: 'string' },
          node_name: { type: 'string' },
          confirm: { type: 'boolean' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_gateway_proxy',
      description: '读取本机旁路网关 AI 加速策略（role / region / policy / exits / dirty 状态，只读）。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_gateway_proxy',
      description: '配置并应用本机旁路网关 AI 加速策略（需要 confirm=true 才会写入并生效）。',
      parameters: {
        type: 'object',
        properties: {
          enabled: { type: 'boolean' },
          role: { type: 'string', enum: ['client', 'server', 'both'] },
          region: { type: 'string', enum: ['domestic', 'international'] },
          policy: { type: 'string', enum: ['blacklist', 'whitelist'] },
          exit_node_ids: { type: 'array', items: { type: 'string' } },
          confirm: { type: 'boolean' },
        },
        required: ['enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_onboarding_status',
      description: '一次性检查用户当前的新手上手进度（是否已登录、本机节点是否绑定/运行、云端 IP 资源池数、节点数、好友数、路由数与待审批数；未登录时仅返回本机态且不触发云端请求，带缓存限流）。用户询问如何注册、上手、建资源池、配置节点、密钥同步、加好友或分享 AI 加速时优先调用。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_local_status',
      description: '读取本机 mynetd 状态、网关连接态、节点运行态与 UTC 加速状态（只读）。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_local_check',
      description: '执行只读健康检查 mynet check，核对 system.json、网关、密钥权限与驱动套件一致性。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_local_parity',
      description: '执行只读对端一致性检查 mynet config parity --json，对比 zip/crypto/passcode。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_local_logs',
      description: '读取本机脱敏后的最近运行事件与 mynetd/gnb 日志尾部（只读，最多 100 行）。',
      parameters: {
        type: 'object',
        properties: {
          lines: { type: 'integer', description: '日志行数（默认 50，上限 100）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_local_utc_relay_status',
      description: '读取本机个人 UTC 加密中转（utc-edge）运行状态、端口与公网端点同步情况（只读，不含敏感指纹）。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_local_remote_monitor_policy',
      description: '读取本机「远程监控与指令接收（accept_remote_commands）」策略开关（只读）。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_local_acceleration_status',
      description: '读取本机 PC 加速开关、DNS hook 运行态与出口探测状态（只读）。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_mynet_kb',
      description: '在本地同步的 MyNet 官方知识库（JSONL）中检索使用手册与排错指南（只读、离线可用）。',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '自然语言检索问题' },
          top_k: { type: 'integer', description: '返回条数（默认 5，上限 10）' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_cloud_nodes_summary',
      description: '查询当前账号在云端的节点精简摘要（仅含 ID/名称/在线态/auto_mesh/VPN IP，只读且带缓存限流）。排查对端是否在线时按需调用。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_cloud_node_detail',
      description: '查询单个云端节点的精简运行态、按需互通对端白名单及 Proxy 出口状态（只读且带缓存限流）。',
      parameters: {
        type: 'object',
        properties: {
          node_id: { type: 'string', description: '目标节点 ID' },
        },
        required: ['node_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_cloud_connections_summary',
      description: '查询当前云端路由/连接摘要与待审批请求数量（只读且带缓存限流）。排查连不通对端是否因路由未审批/未启用时使用。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_cloud_utc_summary',
      description: '查询当前账号云端 UTC 加速开关、用量进度与个人 UTC 中转精简状态（只读、不含敏感指纹、带缓存限流）。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_local_acceleration',
      description: '直接开启或关闭本机 PC 加速与 DNS 分流（调用 localapi 保存并 apply，关闭时自动恢复系统 DNS 与路由）。',
      parameters: {
        type: 'object',
        properties: {
          enabled: { type: 'boolean', description: 'true=开启加速；false=关闭加速并恢复系统 DNS' },
          dns_enabled: { type: 'boolean', description: '可选：开启加速时是否同步开启 DNS hook（关闭加速时强制为 false）' },
        },
        required: ['enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_local_utc_relay',
      description: '直接启动或暂停本机个人 UTC 加密中转进程（utc-edge）。',
      parameters: {
        type: 'object',
        properties: {
          enabled: { type: 'boolean', description: 'true=启动本机中转；false=暂停本机中转' },
        },
        required: ['enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_local_repair',
      description: '执行本机白名单内的网络修复动作（如 apply-config 应用配置、refresh-routes 刷新路由、restart-gnb 重启 gnb 隧道、restart-wireguard 重启 wireguard 隧道）。',
      parameters: {
        type: 'object',
        properties: {
          action_id: {
            type: 'string',
            enum: MUTATING_REPAIR_ACTION_IDS,
            description: '固定白名单修复动作 ID',
          },
        },
        required: ['action_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'auth_status',
      description: '检查本机 mynetd 是否已登录云端、网关地址与凭据有效状态（只读）。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mynet_list_devices',
      description: '通过本机 MCP 列出已组网设备/对端节点及可达状态（只读）。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mynet_manage_exit_domains',
      description: '查询或管理本机「面向学习与 AI 研发场景」的 AI 加速规则列表（通过本机 MCP 执行）。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'add', 'remove'], description: '操作类型：list/add/remove' },
          domain: { type: 'string', description: '目标域名（add/remove 时填写）' },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mynet_list_share_files',
      description: '列出本机已配置共享目录中的文件与子目录（只读）。',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: '相对子路径（可选，默认为根目录）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mynet_read_share_file',
      description: '读取本机共享目录中指定文本文件的内容（只读，带敏感内容脱敏）。',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: '文件相对路径' },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mynet_write_share_file',
      description: '向本机共享目录写入或更新指定文本文件。',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: '文件相对路径' },
          content: { type: 'string', description: '要写入的文本内容' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_upgrade_status',
      description: '读取本机当前版本、更新渠道、可用新版本、上次检查结果与回滚观察状态（只读）。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_upgrade',
      description: '按本机已配置渠道检查指定组件的更新。只读，不安装，不切换渠道。',
      parameters: { type: 'object', properties: { component: upgradeComponentParam } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_upgrade_config',
      description: '修改本机自动升级策略（enabled / channel / mode / check_interval_hours / maintenance_window / pinned_version）。',
      parameters: {
        type: 'object',
        properties: {
          enabled: { type: 'boolean', description: '是否启用自动巡检' },
          channel: { type: 'string', enum: ['stable', 'beta', 'dev'], description: '更新渠道' },
          mode: { type: 'string', enum: ['silent', 'notify', 'manual'], description: '升级模式' },
          check_interval_hours: { type: 'integer', description: '巡检周期（小时）' },
          maintenance_window: { type: 'string', description: '静默升级维护窗口，例如 02:00-05:00' },
          pinned_version: { type: 'string', description: '锁定版本号（留空表示不锁定）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_upgrade',
      description: '仅限本机升级，严禁用本机升级或重新部署代替远端升级。all 优先处理 Agent，其他组件可能延后。agent_queued 仅表示排队，重连后调用 get_upgrade_status 核对版本。破坏性操作：必须先向用户确认并显式传入 confirm=true。',
      parameters: {
        type: 'object',
        properties: {
          confirm: { type: 'boolean', description: '必须为 true 以确认执行版本替换与重启' },
          channel: { type: 'string', enum: ['stable', 'beta', 'dev'], description: '可选：覆盖本次升级渠道' },
          component: upgradeComponentParam,
        },
        required: ['confirm'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_local_remote_monitor_policy',
      description: '提案修改本机「远程监控与指令接收」安全策略（高危安全边界变更，生成 HITL 确认卡片由用户确认）。',
      parameters: {
        type: 'object',
        properties: {
          enabled: { type: 'boolean', description: 'true=允许接收云端运维指令；false=拒绝远程指令（仅本机操作）' },
          reason: { type: 'string', description: '变更原因（简洁中文）' },
        },
        required: ['enabled'],
      },
    },
  },
]

// 为全部工具描述统一前置【短中文名】，让模型与界面严格使用短中文名组织表达，不暴露底层英文函数名。
export const LOCAL_BYO_TOOLS: readonly ByokToolDefinition[] = RAW_LOCAL_BYO_TOOLS.map((tool) => {
  const shortTitle = LOCAL_AI_TOOL_LABELS[tool.function.name]
  if (!shortTitle || tool.function.description.startsWith(`【${shortTitle}】`)) {
    return tool
  }
  return {
    ...tool,
    function: {
      ...tool.function,
      description: `【${shortTitle}】${tool.function.description}`,
    },
  }
})

function safeJsonParse(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || '{}')
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function makeProposalId(): string {
  return `prop_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

const SENSITIVE_JSON_KEY = /^(private[_-]?key|back_priv|secret|passphrase|password|api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|claim[_-]?token|bootstrap[_-]?token|token|token_preview)$/i
const PEM_BLOCK_RE = /-----BEGIN [^-]+-----[\s\S]*?-----END [^-]+-----/g
const LONG_HEX_RE = /\b[a-f0-9]{64,}\b/gi

function redactJsonValue(val: unknown, keyName?: string): unknown {
  if (typeof val === 'string') {
    const noPem = val.replace(PEM_BLOCK_RE, '[pem-removed]')
    if (keyName && /^sha256$/i.test(keyName)) {
      return noPem
    }
    return noPem.replace(LONG_HEX_RE, '[hex]')
  }
  if (Array.isArray(val)) {
    return val.map((item) => redactJsonValue(item, keyName))
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (SENSITIVE_JSON_KEY.test(k)) {
        out[k] = '[redacted]'
      } else {
        out[k] = redactJsonValue(v, k)
      }
    }
    return out
  }
  return val
}

function truncateRedacted(value: unknown, maxChars = 3500): string {
  // 对结构化 JSON 做字段级脱敏，避免单行 JSON 因含 credential_path / token_expires_at / auth_rule 等非敏感说明字段被整行清空。
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown
        const safe = JSON.stringify(redactJsonValue(parsed))
        return safe.length <= maxChars ? safe : `${safe.slice(0, maxChars)}\n…（已截断）`
      } catch {
        /* 非合法 JSON，走逐行文本脱敏 */
      }
    }
    const clean = redactDiagnosticText(value)
    return clean.length <= maxChars ? clean : `${clean.slice(0, maxChars)}\n…（已截断）`
  }
  const safe = JSON.stringify(redactJsonValue(value))
  return safe.length <= maxChars ? safe : `${safe.slice(0, maxChars)}\n…（已截断）`
}

const CLOUD_CACHE_TTL_MS = 15_000
const CLOUD_RATE_WINDOW_MS = 60_000
const CLOUD_RATE_MAX_CALLS = 12

const cloudCache = new Map<string, { expiresAt: number; payload: string }>()
let cloudCallTimestamps: number[] = []

/** 测试用：重置云端缓存与限流计数器。 */
export function resetCloudToolCacheForTest(): void {
  cloudCache.clear()
  cloudCallTimestamps = []
}

async function hasCloudSession(): Promise<boolean> {
  if (tokenManager.getAccessToken()) return true
  const res = await tryCallLocalMcpTool('auth_status', {})
  if (!res) return false
  try {
    const parsed = JSON.parse(res.content) as { logged_in?: boolean }
    return parsed?.logged_in === true
  } catch {
    return false
  }
}

async function fetchCloudCached(cacheKey: string, fetcher: () => Promise<unknown>): Promise<string> {
  if (!(await hasCloudSession())) {
    return JSON.stringify({ error: '当前未登录云端账号，请先登录后再查询云端状态' })
  }

  const now = Date.now()
  const hit = cloudCache.get(cacheKey)
  if (hit && hit.expiresAt > now) {
    return hit.payload
  }

  cloudCallTimestamps = cloudCallTimestamps.filter((ts) => now - ts < CLOUD_RATE_WINDOW_MS)
  if (cloudCallTimestamps.length >= CLOUD_RATE_MAX_CALLS) {
    return JSON.stringify({ error: '云端查询过于频繁（每分钟上限 12 次），请稍后再试' })
  }
  cloudCallTimestamps.push(now)

  const raw = await fetcher()
  const payload = truncateRedacted(raw, 2800)
  cloudCache.set(cacheKey, { expiresAt: now + CLOUD_CACHE_TTL_MS, payload })
  return payload
}

/** 通过当前登录态 JWT 拉取云端节点列表（避免 /config/cloud 本机会话未同步时误报 0 节点）。 */
async function fetchAuthenticatedCloudNodes(): Promise<Record<string, unknown>[]> {
  try {
    const resp = await api.get('/nodes', { params: { per_page: 50 } })
    const data = resp.data?.data ?? resp.data ?? {}
    const raw = data?.nodes?.data ?? data?.nodes ?? data?.items ?? data
    if (Array.isArray(raw)) return raw as Record<string, unknown>[]
  } catch {
    /* 兜底回退到本机 /config/cloud */
  }
  const fallback = await listCloudNodes().catch(() => [])
  return fallback as Record<string, unknown>[]
}

/**
 * 已下沉至 `mynetd /mcp`（JSON-RPC 2.0）的本机工具集合。
 * 优先走 `POST /mcp` 单一事实源；当连接旧版 mynetd（无 /mcp 端点）或网络不可达时，
 * 自动回退至下方既有 localapi 直连分支，确保向后兼容。
 */
const MCP_DELEGATED_LOCAL_TOOLS = new Set<string>([
  ...Object.keys(networkLabels),
  'auth_status',
  'get_local_status',
  'run_local_check',
  'run_local_parity',
  'get_local_logs',
  'get_local_utc_relay_status',
  'get_local_remote_monitor_policy',
  'get_local_acceleration_status',
  'mynet_list_devices',
  'mynet_manage_exit_domains',
  'mynet_list_share_files',
  'mynet_read_share_file',
  'mynet_write_share_file',
  'get_upgrade_status',
  'check_upgrade',
  'set_upgrade_config',
  'run_upgrade',
  'set_local_acceleration',
  'set_local_utc_relay',
  'run_local_repair',
  'get_remote_install_plan',
  'remote_check_health',
  'network_health_audit',
  'diagnose_network_tuning',
  'apply_network_tuning',
  'contribute_kb_case',
  'remote_deploy_node',
  'remote_set_gateway_dns',
  'remote_deploy_openwrt',
  'get_gateway_proxy',
  'set_gateway_proxy',
])

// MCP discovery does not grant new execution rights to the BYO client.
const byoToolNames = new Set([
  ...LOCAL_BYO_TOOLS.map(tool => tool.function.name),
  ...MCP_DELEGATED_LOCAL_TOOLS,
])

let mcpRequestSeq = 1

function resolveLocalMcpUrl(): string {
  const env = (import.meta.env.VITE_LOCAL_API_BASE as string | undefined)?.trim()
  if (env) return env.replace(/\/$/, '') + '/mcp'
  return '/mcp'
}

/**
 * 尝试通过本机 `mynetd` 内置 `/mcp`（Streamable HTTP JSON-RPC 2.0）执行工具。
 * 升级写操作仅在明确不支持 MCP 时回退，回执不明时禁止自动重放。
 */
async function tryCallLocalMcpTool(
  name: string,
  args: Record<string, unknown>,
): Promise<ToolExecutionResult | null> {
  if (!MCP_DELEGATED_LOCAL_TOOLS.has(name)) return null
  const uncertain = () => Object.hasOwn(networkLabels, name)
    ? { isError: true, content: JSON.stringify({ error: '未收到完整回执，请查询状态并避免重复提交。', state: 'unknown' }) }
    : name === 'run_upgrade' || name === 'set_upgrade_config'
    ? { content: JSON.stringify({ error: '未收到明确回执，请先查询版本与更新状态，避免重复提交。', next_tool: 'get_upgrade_status' }) }
    : null
  try {
    const resp = await localHttp.post(
      resolveLocalMcpUrl(),
      {
        jsonrpc: '2.0',
        id: `byo-${mcpRequestSeq++}`,
        method: 'tools/call',
        params: {
          name,
          arguments: args,
        },
      },
      { baseURL: '', timeout: name === 'remote_upgrade' && args.confirm ? 320000 : 60000 },
    )
    const body = resp.data as {
      jsonrpc?: string
      error?: { code?: number; message?: string }
      result?: {
        content?: Array<{ type?: string; text?: string }>
        isError?: boolean
      }
    } | null
    if (!body || body.jsonrpc !== '2.0') return uncertain()
    if (body.error) {
      // -32601 (Method not found) 或未知工具回退至前端本地实现
      if (body.error.code === -32601) return null
      return { content: truncateRedacted({ error: body.error.message || 'MCP 工具执行失败' }) }
    }
    const textParts = (body.result?.content ?? [])
      .filter((c) => c && typeof c.text === 'string')
      .map((c) => c.text as string)
    if (textParts.length === 0) return uncertain()
    const merged = textParts.join('\n')
    const envelope = safeJsonParse(merged)
    if (envelope.preview_only === true && args.confirm === true) {
      return { isError: true, content: JSON.stringify({ error: '当前连接仅提供预览，未执行。请在设备管理页操作。' }) }
    }
    const detail = redactJsonValue(envelope) as NetworkResult
    if (body.result?.isError) return { isError: true, content: truncateRedacted(merged) }
    let inputForm: InteractiveInputForm | undefined
    let proposal: ActionProposalCard | undefined
    try {
      const parsed = JSON.parse(merged) as {
        needs_input?: boolean
        dry_run?: boolean
        message?: string
        questions?: InteractiveQuestion[]
        transport?: string
        target?: string
        local_user?: string
        channel?: string
        gateway?: string
        node_id?: string
        node_name?: string
        enable_gateway?: boolean
        exit_node_id?: string
        region?: string
        policy?: string
      }
      if (parsed?.needs_input === true && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
        inputForm = {
          toolName: name,
          message: typeof parsed.message === 'string' ? parsed.message : undefined,
          questions: parsed.questions,
          knownArgs: { ...args },
        }
      } else if (parsed?.dry_run === true && (networkWrites.has(name) || (name === 'apply_network_tuning' && detail.operation_id))) {
        const info = [
          ['目标', detail.target || '本机'], ['端口', detail.port], ['平台', detail.platform],
          ['节点', detail.node_id], ['公钥指纹前缀', detail.fingerprint], ['渠道', detail.channel],
          ['当前版本', detail.version], ['目标版本', detail.target_version],
          ['变更', detail.commands_preview?.join('，')], ['恢复', detail.backup_plan],
          ['记录数', detail.count], ['定期巡检', detail.policy ? (detail.policy.enabled ? '启用' : '暂停') : undefined],
          ['间隔（分钟）', detail.policy?.interval_minutes],
          ['静默时间', detail.policy ? (detail.policy.quiet_start === detail.policy.quiet_end ? '关闭' : `${detail.policy.quiet_start}:00 至 ${detail.policy.quiet_end}:00`) : undefined],
        ]
        const bound = name === 'remote_upgrade' || name === 'rollback_operation'
          ? { operation_id: detail.operation_id }
          : name === 'manage_network_monitor' ? detail.policy : { ...args, operation_id: detail.operation_id }
        if ((name === 'remote_upgrade' || name === 'rollback_operation') && !detail.operation_id) throw new Error('缺少操作号')
        proposal = {
          id: makeProposalId(), kind: 'byo_local_change', title: LOCAL_AI_TOOL_LABELS[name] || name,
          summary: String(detail.message || detail.title || '核对以下设置'), mutating: true, status: 'pending',
          riskLevel: 'danger', impact: name === 'remote_upgrade' ? '短暂断连后需核验版本及原节点身份。' : '仅在确认后修改。',
          paramsPreview: info.filter(row => row[1] != null).map(row => ({ label: String(row[0]), value: String(row[1]) })),
          payload: { name, args: bound, operation_id: detail.operation_id },
        }
      } else if (
        (name === 'apply_network_tuning' || name === 'contribute_kb_case') &&
        parsed?.dry_run === true
      ) {
        const pfOk = (parsed as { preflight_ok?: boolean }).preflight_ok
        if (pfOk === false) {
          return { content: truncateRedacted(merged) }
        }
        if (name === 'apply_network_tuning') {
          const p = parsed as {
            action?: string
            title?: string
            scope?: string
            target?: string
            iface?: string
            commands_preview?: string[]
            backup_plan?: string
            rollback_hint?: string
            kb_ref?: string
          }
          const targetLabel = p.scope === 'remote' ? String(p.target || args.target || '远端主机') : '本机'
          proposal = {
            id: `net-tuning-${Date.now()}`,
            kind: 'apply_network_tuning',
            title: `确认执行网络调优：${String(p.title || p.action || args.action || '')}`,
            summary: `将在${targetLabel}执行白名单调优，变更前自动备份原配置。`,
            riskLevel: 'danger',
            mutating: true,
            paramsPreview: [
              { label: '执行目标', value: targetLabel },
              { label: '白名单动作', value: String(p.action || args.action || '') },
              ...(p.iface ? [{ label: '目标网卡', value: p.iface }] : []),
              ...(p.kb_ref ? [{ label: '知识库依据', value: p.kb_ref }] : []),
              ...(p.backup_plan ? [{ label: '备份计划', value: p.backup_plan }] : []),
              ...(p.rollback_hint ? [{ label: '回滚方式', value: p.rollback_hint }] : []),
              ...(Array.isArray(p.commands_preview) && p.commands_preview.length > 0
                ? [{ label: '变更摘要', value: p.commands_preview.join(' ; ') }]
                : []),
            ],
            impact: '将修改目标节点的内核网络参数、网卡卸载或防火墙 MSS 规则（零任意命令，可按回滚命令还原）。',
            status: 'pending',
            payload: { ...args },
          }
        } else {
          const p = parsed as {
            title?: string
            tags?: string[]
            redaction_notes?: string[]
            save_path_preview?: string
          }
          proposal = {
            id: `kb-contrib-${Date.now()}`,
            kind: 'contribute_kb_case',
            title: `确认沉淀知识库经验：${String(p.title || args.title || '')}`,
            summary: '已完成敏感凭据与网络标识脱敏，确认后将写入本机知识库并立即参与后续排障检索。',
            riskLevel: 'normal',
            mutating: true,
            paramsPreview: [
              { label: '经验标题', value: String(p.title || args.title || '') },
              ...(detail.redacted_markdown ? [{ label: '脱敏预览', value: String(detail.redacted_markdown) }] : []),
              ...(Array.isArray(p.tags) && p.tags.length > 0 ? [{ label: '标签', value: p.tags.join(', ') }] : []),
              ...(Array.isArray(p.redaction_notes) && p.redaction_notes.length > 0
                ? [{ label: '脱敏校验', value: p.redaction_notes.join('；') }]
                : []),
              ...(p.save_path_preview ? [{ label: '落盘位置', value: p.save_path_preview }] : []),
            ],
            impact: '会在本机 conf/local/kb_contributions/ 写入脱敏后的公开级 Markdown 与 JSON 知识块。',
            status: 'pending',
            payload: { ...args },
          }
        }
      } else if (
        (name === 'remote_deploy_node' || name === 'remote_set_gateway_dns' || name === 'remote_deploy_openwrt') &&
        parsed?.dry_run === true
      ) {
        const pf = (parsed as { preflight?: Record<string, string>; preflight_warning?: string; preflight_ok?: boolean }).preflight
        const pfWarn = (parsed as { preflight_warning?: string }).preflight_warning
        const pfOk = (parsed as { preflight_ok?: boolean }).preflight_ok
        // 只读机器检查未通过时绝不生成「确认执行」卡片，避免前置条件未满足就引导用户点执行。
        const preflightPassed = pfOk === true || (pfOk !== false && Boolean(pf) && !pfWarn)
        if (!preflightPassed) {
          return {
            content: truncateRedacted(merged),
          }
        }
        // Pin the previewed channel for confirmation. Older daemons may omit it.
        const channel = parsed.channel?.trim() || (typeof args.channel === 'string' ? args.channel.trim() : '')
        const pfRows: ActionProposalParamRow[] = pf
          ? Object.entries(pf)
              .filter(([, v]) => Boolean(v))
              .slice(0, 8)
              .map(([k, v]) => ({ label: `检查 · ${k}`, value: String(v) }))
          : []
        if (pfWarn) {
          pfRows.push({ label: '检查提示', value: pfWarn })
        }

        if (name === 'remote_set_gateway_dns') {
          const p = parsed as { target_os?: string; gateway_ip?: string; dns_ip?: string }
          proposal = {
            id: `remote-gw-dns-${Date.now()}`,
            kind: 'remote_set_gateway_dns',
            title: `确认设置网关与 DNS：${String(parsed.target || args.target || '')}`,
            summary: '修改前会自动备份目标主机原默认网关与 DNS 配置。',
            riskLevel: 'danger',
            mutating: true,
            paramsPreview: [
              { label: '目标主机', value: String(parsed.target || args.target || '') },
              { label: '目标系统', value: String(p.target_os || args.target_os || 'auto') },
              { label: '新默认网关', value: String(p.gateway_ip || args.gateway_ip || '') },
              { label: '新 DNS', value: String(p.dns_ip || args.dns_ip || p.gateway_ip || '') },
              ...pfRows,
            ],
            impact: '将变更目标主机的默认路由与 DNS 指向，请先核对只读检查结果。',
            status: 'pending',
            payload: {
              ...args,
              transport: parsed.transport || args.transport,
              target: parsed.target || args.target,
              ...(parsed.local_user ? { local_user: parsed.local_user } : {}),
              target_os: p.target_os || args.target_os || 'auto',
              gateway_ip: p.gateway_ip || args.gateway_ip,
              dns_ip: p.dns_ip || args.dns_ip || p.gateway_ip,
            },
          }
        } else if (name === 'remote_deploy_openwrt') {
          const p = parsed as { pkg_mgr?: string }
          proposal = {
            id: `remote-owrt-${Date.now()}`,
            kind: 'remote_deploy_openwrt',
            title: `确认安装 OpenWrt 路由器：${String(parsed.target || args.target || '')}`,
            summary: '已核对设备环境，确认后将下载校验安装包、安装并认领/新建节点。',
            riskLevel: 'danger',
            mutating: true,
            paramsPreview: [
              { label: '目标路由器', value: String(parsed.target || args.target || '') },
              { label: '安装渠道', value: channel || '由本机服务决定' },
              { label: '包管理器', value: String(p.pkg_mgr || args.pkg_mgr || 'auto') },
              {
                label: '节点归属',
                value: parsed.node_id
                  ? `认领已有节点 (${parsed.node_id})`
                  : `自动新建并认领 (${String(parsed.node_name || args.node_name || '')})`,
              },
              ...pfRows,
            ],
            impact: '会在目标 OpenWrt 路由器安装组件、启动服务并绑定对应节点。',
            status: 'pending',
            payload: {
              ...args,
              transport: 'ssh',
              target: parsed.target || args.target,
              ...(parsed.local_user ? { local_user: parsed.local_user } : {}),
              ...(channel ? { channel } : {}),
              pkg_mgr: p.pkg_mgr || args.pkg_mgr || 'auto',
              ...(parsed.node_id ? { node_id: parsed.node_id } : {}),
              ...(parsed.node_name ? { node_name: parsed.node_name } : {}),
            },
          }
        } else {
          const params: ActionProposalParamRow[] = [
            { label: '连接方式', value: String(parsed.transport || args.transport || '') },
            { label: '目标地址', value: String(parsed.target || args.target || '') },
            ...(parsed.local_user ? [{ label: '本机执行用户', value: String(parsed.local_user) }] : []),
            { label: '安装渠道', value: channel || '由本机服务决定' },
            {
              label: '节点归属',
              value: parsed.node_id
                ? `认领已有节点 (${parsed.node_id})`
                : `自动新建并认领 (${String(parsed.node_name || args.node_name || '')})`,
            },
            { label: '旁路网关', value: parsed.enable_gateway ? '开启' : '关闭' },
            ...(parsed.enable_gateway
              ? [
                  { label: '分流策略', value: String(parsed.policy || 'blacklist') },
                  { label: '所在区域', value: String(parsed.region || 'domestic') },
                  ...(parsed.exit_node_id ? [{ label: '加速设备', value: String(parsed.exit_node_id) }] : []),
                ]
              : []),
            ...(parsed.gateway ? [{ label: '控制端', value: String(parsed.gateway) }] : []),
            ...pfRows,
          ]
          proposal = {
            id: `remote-deploy-${Date.now()}`,
            kind: 'remote_deploy_node',
            title: `确认远程安装：${String(parsed.target || args.target || '')}`,
            summary: '已核对目标机环境，确认后将下载校验、安装、认领/新建节点并启动隧道。',
            riskLevel: 'danger',
            mutating: true,
            paramsPreview: params,
            impact: '会在目标机安装或更新 /opt/mynet 与系统服务，并认领/新建对应节点。',
            status: 'pending',
            payload: {
              ...args,
              transport: parsed.transport || args.transport,
              target: parsed.target || args.target,
              ...(parsed.local_user ? { local_user: parsed.local_user } : {}),
              ...(channel ? { channel } : {}),
              ...(parsed.node_id ? { node_id: parsed.node_id } : {}),
              ...(parsed.node_name ? { node_name: parsed.node_name } : {}),
              enable_gateway: Boolean(parsed.enable_gateway),
              ...(parsed.exit_node_id ? { exit_node_id: parsed.exit_node_id } : {}),
              region: parsed.region || 'domestic',
              policy: parsed.policy || 'blacklist',
            },
          }
        }
      }
    } catch {
      /* non-JSON text result */
    }
    let content = truncateRedacted(merged, name === 'network_health_audit' ? 8000 : 3500)
    if (['network_health_audit', 'remote_check_health'].includes(name) && content.endsWith('…（已截断）')) {
      const data = safeJsonParse(merged)
      const summary: Record<string, unknown> = { details_truncated: true }
      for (const key of ['error', 'summary', 'overall_status', 'audited_count', 'total_discovered',
        'anomalies_count', 'truncated', 'checked_at', 'channel_used', 'hints', 'suggested_actions', 'anomalies']) {
        if (key in data && JSON.stringify({ ...summary, [key]: data[key] }).length < 3400) summary[key] = data[key]
      }
      if (!summary.summary && !summary.error) summary.error = '未获得完整检查摘要，请缩小检查范围。'
      content = truncateRedacted(summary)
    }
    if (proposal && detail.dry_run) {
      content = JSON.stringify({ dry_run: true, awaiting_confirmation: true })
    }
    if (Object.hasOwn(networkLabels, name) && content.endsWith('…（已截断）')) {
      const { items, articles, ...brief } = detail
      content = JSON.stringify({ count: detail.count, state: detail.state, summary: detail.summary, next_offset: detail.next_offset, details_truncated: true })
      for (const item of (items || articles || [])) {
        const list = (brief.items ||= []) as unknown[]
        list.push(item)
        const text = JSON.stringify({ ...brief, details_truncated: true })
        if (text.length > 3500) break
        content = text
      }
    }
    return {
      content, detail,
      ...(inputForm ? { inputForm } : {}),
      ...(proposal ? { proposal } : {}),
    }
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status
    if (status === 404 || status === 405) return null
    return uncertain()
  }
}

/**
 * 执行一次由本机 BYO 模型发起的 tool call：
 * - 已下沉的本机工具优先通过 `mynetd /mcp` 执行，失败时无缝回退至 localapi 直连；
 * - 改变安全边界的高危动作（remote-monitor）仅生成 HITL 确认卡片。
 */
export async function dispatchLocalAiTool(name: string, rawArgs: string): Promise<ToolExecutionResult> {
  const parsedArgs = safeJsonParse(rawArgs)
  const resolved = resolveLegacyToolAction(name, parsedArgs)
  if (!resolved || !byoToolNames.has(resolved.toolName)) {
    return {
      isError: true,
      content: JSON.stringify({
        error: `未注册的动作或工具：${name}`,
        code: 'unknown_action',
        action_id: name,
      }),
    }
  }
  const resolvedName = resolved.toolName
  const args = resolved.args
  if (resolvedName === 'check_upgrade' || resolvedName === 'run_upgrade') {
    if (resolvedName === 'run_upgrade' && args.confirm !== true) {
      return { content: JSON.stringify({ error: '请先获得用户确认并传入 confirm=true。' }) }
    }
    if ('component' in args) {
      const component = typeof args.component === 'string' ? args.component.trim().toLowerCase() : ''
      if (!upgradeComponents.includes(component)) {
        return { content: JSON.stringify({ error: upgradeComponentParam.description, allowed: upgradeComponents }) }
      }
      args.component = component
    }
    if ('channel' in args) {
      if (resolvedName === 'check_upgrade') return { content: JSON.stringify({ error: '检查使用当前配置渠道，请先查询 get_upgrade_status。' }) }
      const channel = typeof args.channel === 'string' ? args.channel.trim().toLowerCase() : ''
      if (!['stable', 'beta', 'dev'].includes(channel)) return { content: JSON.stringify({ error: '渠道仅支持 stable、beta、dev。' }) }
      args.channel = channel
    }
  }

  if (MCP_DELEGATED_LOCAL_TOOLS.has(resolvedName)) {
    const delegated = await tryCallLocalMcpTool(resolvedName, args)
    if (delegated) return delegated
  }

  switch (resolvedName) {
    case 'auth_status': {
      const loggedIn = await hasCloudSession()
      return {
        content: truncateRedacted({
          logged_in: loggedIn,
          source: tokenManager.getAccessToken() ? 'browser_token' : 'mynetd_session',
        }),
      }
    }

    case 'get_onboarding_status': {
      const [statusObj, nodeStatus] = await Promise.all([
        localGatewayApi.getStatus().catch(() => ({} as Record<string, unknown>)),
        localGatewayApi.getNodeStatus().catch(() => ({} as Record<string, unknown>)),
      ])
      const localNodeId = String((nodeStatus as Record<string, unknown>).node_id ?? (statusObj as Record<string, unknown>).node_id ?? '').trim()
      const localRunning = Boolean((nodeStatus as Record<string, unknown>).process_up)
      const loggedIn = await hasCloudSession()

      if (!loggedIn) {
        return {
          content: truncateRedacted({
            logged_in: false,
            local: {
              bound: localNodeId !== '',
              node_id: localNodeId || null,
              process_up: localRunning,
            },
            next_suggested_step: 'register_or_login',
            hint: '尚未登录云端账号。请先完成注册（/auth/register）并使用网络区网关地址登录（/auth/login）。',
          }),
        }
      }

      try {
        const cloudSummaryRaw = await fetchCloudCached('onboarding_status', async () => {
          const [ipResp, nodes, friendsResp, routeResp, reqResp] = await Promise.all([
            api.get('/ippools').catch(() => ({ data: { data: [] } })),
            fetchAuthenticatedCloudNodes(),
            api.get('/social/friends').catch(() => ({ data: { data: [] } })),
            api.get('/route/data').catch(() => ({ data: { data: {} } })),
            api.get('/route/requests').catch(() => ({ data: { data: {} } })),
          ])
          const ipRaw = ipResp.data?.data ?? ipResp.data ?? []
          const ipList = Array.isArray(ipRaw) ? ipRaw : (Array.isArray(ipRaw?.items) ? ipRaw.items : (Array.isArray(ipRaw?.pools) ? ipRaw.pools : []))
          const friendsRaw = friendsResp.data?.data ?? friendsResp.data ?? []
          const friendsList = Array.isArray(friendsRaw) ? friendsRaw : (Array.isArray(friendsRaw?.friends) ? friendsRaw.friends : (Array.isArray(friendsRaw?.items) ? friendsRaw.items : []))
          const routeData = (routeResp.data?.data ?? routeResp.data ?? {}) as Record<string, unknown>
          const routesList = Array.isArray(routeData.routes) ? routeData.routes : []
          const reqData = (reqResp.data?.data ?? reqResp.data ?? {}) as Record<string, unknown>
          const pendingIncoming = Array.isArray(reqData.incoming) ? reqData.incoming.length : 0

          const ipPoolCount = ipList.length
          const nodesCount = nodes.length
          const friendsCount = friendsList.length
          const routesCount = routesList.length

          let nextStep = 'share_domain_acceleration'
          if (ipPoolCount === 0 && nodesCount === 0) nextStep = 'create_ip_pool_or_first_node'
          else if (nodesCount === 0) nextStep = 'create_first_node'
          else if (!localNodeId) nextStep = 'bind_local_node_and_sync_pubkey'
          else if (friendsCount === 0) nextStep = 'add_friends'
          else if (routesCount === 0) nextStep = 'connect_friend_node'

          return {
            logged_in: true,
            local: {
              bound: localNodeId !== '',
              node_id: localNodeId || null,
              process_up: localRunning,
            },
            cloud: {
              has_ip_pool: ipPoolCount > 0,
              ip_pool_count: ipPoolCount,
              nodes_count: nodesCount,
              friends_count: friendsCount,
              routes_count: routesCount,
              pending_incoming_routes: pendingIncoming,
            },
            next_suggested_step: nextStep,
          }
        })
        return { content: cloudSummaryRaw }
      } catch (e) {
        return { content: truncateRedacted({ logged_in: true, error: (e as Error).message }) }
      }
    }

    case 'get_local_status': {
      const [status, nodeStatus, utc] = await Promise.all([
        localGatewayApi.getStatus().catch((e) => ({ error: String(e) })),
        localGatewayApi.getNodeStatus().catch((e) => ({ error: String(e) })),
        localApi.getUtcStatus().catch(() => null),
      ])
      return { content: truncateRedacted({ status, nodeStatus, utc }) }
    }

    case 'run_local_check': {
      try {
        const res = await runRepairAction('check', { confirmed: true })
        return { content: truncateRedacted(res.stdout || res.stderr || 'check 完成') }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'run_local_parity': {
      try {
        const res = await runRepairAction('parity', { confirmed: true })
        return { content: truncateRedacted(res.stdout || res.stderr || '{}') }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'get_local_logs': {
      const reqLines = Number(args.lines ?? 50)
      const lines = Number.isFinite(reqLines) ? Math.min(100, Math.max(10, Math.floor(reqLines))) : 50
      try {
        const resp = await localHttp.get(`/api/v1/logs?lines=${lines}`)
        return { content: truncateRedacted(resp.data?.data ?? resp.data) }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'get_local_utc_relay_status': {
      try {
        const resp = await localHttp.get('/api/v1/utc/relay/status')
        const raw = (resp.data?.data ?? resp.data ?? {}) as Record<string, unknown>
        const { spki_sha256: _ignored, ...safe } = raw
        return { content: truncateRedacted(safe) }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'get_local_remote_monitor_policy': {
      try {
        const resp = await localHttp.get('/api/v1/policy/remote-monitor')
        return { content: truncateRedacted(resp.data?.data ?? resp.data) }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'get_local_acceleration_status': {
      try {
        const resp = await localHttp.get('/api/v1/acceleration/status')
        return { content: truncateRedacted(resp.data?.data ?? resp.data) }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'search_mynet_kb': {
      const query = String(args.query ?? '').trim()
      if (!query) return { content: JSON.stringify({ error: 'query required' }) }
      const reqTopK = Number(args.top_k ?? 5)
      const topK = Number.isFinite(reqTopK) ? Math.min(10, Math.max(1, Math.floor(reqTopK))) : 5
      try {
        const res = await searchPublicKbLocalFirst(query, topK)
        return { content: truncateRedacted(res) }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'get_cloud_nodes_summary': {
      try {
        const content = await fetchCloudCached('nodes_summary', async () => {
          const nodes = await fetchAuthenticatedCloudNodes()
          return {
            count: nodes.length,
            items: nodes.slice(0, 30).map((rec) => ({
              id: rec.node_id ?? rec.id ?? '',
              name: rec.node_name ?? rec.name ?? '',
              status: rec.node_status ?? rec.status,
              auto_mesh: rec.auto_mesh,
              vpn_ip: rec.vpn_ip ?? rec.node_ip,
              last_seen: rec.last_seen,
            })),
          }
        })
        return { content }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'get_cloud_node_detail': {
      const nodeId = String(args.node_id ?? '').trim()
      if (!nodeId) return { content: JSON.stringify({ error: 'node_id required' }) }
      try {
        const content = await fetchCloudCached(`node_detail:${nodeId}`, async () => {
          const [nodeResp, peersResp, proxyResp] = await Promise.all([
            api.get(`/nodes/${encodeURIComponent(nodeId)}`),
            api.get(`/nodes/${encodeURIComponent(nodeId)}/mesh-peers`).catch(() => ({ data: null })),
            api.get(`/nodes/${encodeURIComponent(nodeId)}/proxy-exit`).catch(() => ({ data: null })),
          ])
          const node = (nodeResp.data?.data ?? nodeResp.data ?? {}) as Record<string, unknown>
          const peers = (peersResp.data?.data ?? peersResp.data ?? null) as Record<string, unknown> | null
          const proxy = (proxyResp.data?.data ?? proxyResp.data ?? null) as Record<string, unknown> | null
          return {
            id: node.node_id ?? nodeId,
            name: node.node_name ?? node.name,
            status: node.node_status ?? node.status,
            vpn_type: node.vpn_type,
            vpn_ip: node.vpn_ip,
            auto_mesh: node.auto_mesh,
            last_seen: node.last_seen,
            mesh_peers: peers?.peer_node_ids ?? peers,
            proxy_exit: proxy ? { enabled: proxy.enabled, mode: proxy.mode, supported: proxy.supported } : null,
          }
        })
        return { content }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'get_cloud_connections_summary': {
      try {
        const content = await fetchCloudCached('connections_summary', async () => {
          const [routeResp, reqResp] = await Promise.all([
            api.get('/route/data').catch(() => ({ data: { data: {} } })),
            api.get('/route/requests').catch(() => ({ data: { data: {} } })),
          ])
          const routeData = (routeResp.data?.data ?? routeResp.data ?? {}) as Record<string, unknown>
          const reqData = (reqResp.data?.data ?? reqResp.data ?? {}) as Record<string, unknown>
          const routes = Array.isArray(routeData.routes) ? routeData.routes.slice(0, 20) : []
          const pending = Array.isArray(reqData.incoming) ? reqData.incoming : []
          return {
            routes_count: Array.isArray(routeData.routes) ? routeData.routes.length : routes.length,
            routes: routes.map((r: Record<string, unknown>) => ({
              id: r.route_id ?? r.id,
              src: r.source_node_id,
              dst: r.target_node_id,
              status: r.status,
            })),
            pending_incoming_count: pending.length,
          }
        })
        return { content }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'get_cloud_utc_summary': {
      try {
        const content = await fetchCloudCached('utc_summary', async () => {
          const [accelResp, usageResp, relaysResp] = await Promise.all([
            api.get('/utc/acceleration').catch(() => ({ data: { data: [] } })),
            api.get('/utc/usage').catch(() => ({ data: { data: {} } })),
            api.get('/utc/personal-relays').catch(() => ({ data: { data: { items: [] } } })),
          ])
          const relaysRaw = (relaysResp.data?.data ?? relaysResp.data ?? {}) as Record<string, unknown>
          const items = Array.isArray(relaysRaw.items) ? relaysRaw.items : []
          return {
            acceleration: accelResp.data?.data ?? accelResp.data,
            usage: usageResp.data?.data ?? usageResp.data,
            personal_relays: items.slice(0, 10).map((it: Record<string, unknown>) => ({
              edge_id: it.edge_id,
              node_id: it.node_id,
              visibility: it.visibility,
              enabled: it.enabled,
              bandwidth_mbps: it.bandwidth_mbps,
            })),
          }
        })
        return { content }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'set_local_acceleration': {
      if (typeof args.enabled !== 'boolean') {
        return { content: JSON.stringify({ error: 'enabled (boolean) required' }) }
      }
      const enabled = args.enabled
      try {
        const current = await localApi.getAcceleration()
        const dnsEnabled = enabled
          ? (typeof args.dns_enabled === 'boolean' ? args.dns_enabled : (current.dns_enabled ?? true))
          : false
        const next = {
          ...current,
          enabled,
          dns_enabled: dnsEnabled,
        }
        await localApi.putAcceleration(next)
        await localApi.applyAcceleration()
        return {
          content: truncateRedacted({
            success: true,
            enabled,
            dns_enabled: dnsEnabled,
            message: enabled
              ? '已开启本机加速并应用规则'
              : '已关闭本机加速与 DNS 分流，并恢复系统 DNS/路由',
          }),
        }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'set_local_utc_relay': {
      if (typeof args.enabled !== 'boolean') {
        return { content: JSON.stringify({ error: 'enabled (boolean) required' }) }
      }
      const enabled = args.enabled
      try {
        await localHttp.put('/api/v1/utc/relay/toggle', { enabled })
        return {
          content: truncateRedacted({
            success: true,
            enabled,
            message: enabled ? '已启动本机个人 UTC 加密中转' : '已暂停本机个人 UTC 加密中转',
          }),
        }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'run_local_repair': {
      const actionId = String(args.action_id ?? '').trim()
      const action = getRepairAction(actionId)
      if (!action) {
        return { content: JSON.stringify({ error: `未知修复动作：${actionId}` }) }
      }
      try {
        const res = await runRepairAction(action.id, { confirmed: true })
        const output = ((res.stdout || '') + (res.stderr ? `\n${res.stderr}` : '')).trim() || '执行完成'
        return {
          content: truncateRedacted({
            success: true,
            action_id: action.id,
            title: action.title,
            output,
          }),
        }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'get_upgrade_status': {
      try {
        const resp = await localHttp.get('/upgrade/status')
        return { content: truncateRedacted(resp.data?.data ?? resp.data) }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'check_upgrade': {
      try {
        const path = args.component ? '/upgrade/check?component=' + String(args.component) : '/upgrade/check'
        const resp = await localHttp.post(path, {})
        return { content: truncateRedacted(resp.data?.data ?? resp.data) }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'set_upgrade_config': {
      const patch: Record<string, unknown> = {}
      for (const k of ['enabled', 'channel', 'mode', 'check_interval_hours', 'maintenance_window', 'pinned_version']) {
        if (k in args) patch[k] = args[k]
      }
      if (Object.keys(patch).length === 0) {
        return { content: JSON.stringify({ error: '至少提供一个升级配置字段' }) }
      }
      try {
        const resp = await localHttp.put('/upgrade/config', patch)
        return { content: truncateRedacted({ success: true, data: resp.data?.data ?? resp.data }) }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'run_upgrade': {
      const body: Record<string, unknown> = {}
      if (typeof args.channel === 'string' && args.channel.trim()) body.channel = args.channel.trim()
      if (typeof args.component === 'string' && args.component.trim()) body.component = args.component.trim()
      try {
        const resp = await localHttp.post('/upgrade/run', body, { timeout: 900000 })
        const data = resp.data?.data ?? resp.data
        const receipt = data?.last_result === 'agent_queued'
          ? { queued: true, completed: false, next_tool: 'get_upgrade_status' }
          : {}
        return { content: truncateRedacted({ success: true, data, ...receipt }) }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'propose_local_remote_monitor_policy': {
      const enabled = Boolean(args.enabled)
      const proposal: ActionProposalCard = {
        id: makeProposalId(),
        kind: 'local_remote_monitor_policy',
        riskLevel: 'danger',
        title: enabled ? '开启本机远程监控与指令接收' : '关闭本机远程监控与指令接收',
        summary: String(args.reason ?? (enabled ? '允许本机接收云端下发的远程运维指令' : '禁止本机执行云端下发的远程运维指令')),
        impact: enabled
          ? '安全边界变更：开启后，已授权的云端网关可向本机下发受白名单约束的运维指令。'
          : '安全边界变更：关闭后，本机将拒绝一切来自云端的远程运维指令，仅允许本机操作。',
        paramsPreview: [
          { label: '本机接口', value: 'PUT /api/v1/policy/remote-monitor' },
          { label: '远程指令接收', value: enabled ? '允许 (enabled=true)' : '拒绝 (enabled=false)' },
        ],
        payload: { enabled },
        mutating: true,
        status: 'pending',
      }
      return {
        content: JSON.stringify({ proposed: true, proposal_id: proposal.id, status: 'awaiting_user_confirmation' }),
        proposal,
      }
    }

    case 'remote_check_health':
    case 'network_health_audit':
    case 'diagnose_network_tuning':
    case 'apply_network_tuning':
    case 'contribute_kb_case':
      return { content: JSON.stringify({ error: `当前连接的本机 mynetd 版本暂不支持 ${name}（需升级支持 /mcp 端点）` }) }

    default:
      return { content: JSON.stringify({ error: `未注册的本机工具：${name}` }) }
  }
}

// Only expose tools understood by this client. Older agents retain local read paths.
const localReads = new Set(['auth_status', 'get_local_status', 'run_local_check', 'run_local_parity',
  'get_local_logs', 'get_local_utc_relay_status', 'get_local_remote_monitor_policy',
  'get_local_acceleration_status', 'check_upgrade', 'get_upgrade_status'])

export async function discoverByoTools(signal: AbortSignal) {
  const available = new Map<string, { inputSchema?: Record<string, any>; description?: string }>()
  const blocked = new Set<string>()
  let connected = false
  try {
    const res = await localHttp.post(resolveLocalMcpUrl(), {
      jsonrpc: '2.0', id: `byo-list-${mcpRequestSeq++}`, method: 'tools/list',
    }, { baseURL: '', timeout: 3000, signal })
    const tools = res.data?.result?.tools
    if (Array.isArray(tools)) {
      const projection = projectMcpToolsFromRegistry(tools)
      for (const rejected of projection.rejected) blocked.add(rejected.name)
      for (const tool of projection.tools) {
        if (available.has(tool.name)) blocked.add(tool.name)
        available.set(tool.name, tool)
      }
      connected = true
    }
  } catch {
    signal.throwIfAborted()
  }
  const tools = LOCAL_BYO_TOOLS.filter(({ function: { name } }) =>
    !MCP_DELEGATED_LOCAL_TOOLS.has(name) || localReads.has(name) || available.has(name))
  for (const [name, def] of available) {
    if (!Object.hasOwn(networkLabels, name) || !def.inputSchema || name === 'cancel_task') continue
    tools.push({ type: 'function', function: {
      name, description: def.description || networkLabels[name] || name, parameters: def.inputSchema,
    } })
  }
  const definitions = tools
    .filter(tool => !blocked.has(tool.function.name) && Object.hasOwn(LOCAL_AI_TOOL_LABELS, tool.function.name))
    .map(tool => {
      const name = tool.function.name
      const schema = available.get(name)?.inputSchema
      if (!schema?.properties || !MCP_DELEGATED_LOCAL_TOOLS.has(name)) return tool
      const properties = { ...schema.properties }
      delete properties.api_token
      delete properties.confirm
      const required = Array.isArray(schema.required) ? schema.required.filter(k => k in properties) : []
      return { ...tool, function: { ...tool.function, parameters: { ...schema, properties, required } } }
    })
  return { tools: definitions, connected }
}

const previewTools = new Set(['remote_deploy_node', 'remote_deploy_openwrt', 'remote_set_gateway_dns',
  'apply_network_tuning', 'contribute_kb_case'])
const directWrites = new Set(['run_local_repair', 'set_local_acceleration', 'set_local_utc_relay',
  'set_upgrade_config', 'run_upgrade', 'mynet_write_share_file', 'set_gateway_proxy'])

export async function previewByoTool(name: string, raw: string, scope = ''): Promise<ToolExecutionResult> {
  const parsedArgs = JSON.parse(raw || '{}')
  if (!parsedArgs || typeof parsedArgs !== 'object' || Array.isArray(parsedArgs)) throw new Error('工具参数格式错误')
  const resolved = resolveLegacyToolAction(name, parsedArgs as Record<string, unknown>)
  if (!resolved || !byoToolNames.has(resolved.toolName)) throw new Error(`未知动作或工具：${name}`)
  const resolvedName = resolved.toolName
  const args = resolved.args
  if (resolvedName === 'contribute_kb_case') args.anonymize_network = true
  if (Object.hasOwn(args, 'api_token')) throw new Error('不接受通过对话提供的凭据')
  if (resolvedName === 'cancel_task') throw new Error('请在巡检卡片上取消任务')
  if (resolved.isMutating) delete args.confirm
  if (previewTools.has(resolvedName) || networkWrites.has(resolvedName)) args.confirm = false
  if (resolvedName === 'remote_upgrade') delete args.operation_id
  if (directWrites.has(resolvedName) || (resolvedName === 'mynet_manage_exit_domains' && args.action !== 'list')) {
    if (resolvedName === 'run_upgrade' && Object.keys(args).some(k => !['component', 'channel', 'confirm'].includes(k))) {
      throw new Error('本机升级不能用于远端设备')
    }
    delete args.confirm
    const preview = scope && ['set_local_acceleration', 'mynet_manage_exit_domains'].includes(resolvedName)
      ? await previewTrustedOperation(resolved.action.action_id, args, { scope }) : undefined
    const normalOps = new Set(['set_local_acceleration', 'mynet_manage_exit_domains', 'set_upgrade_config', 'set_local_utc_relay'])
    const riskLevel: 'normal' | 'danger' = normalOps.has(resolvedName) ? 'normal' : 'danger'
    return {
      content: '{"pending":true}',
      proposal: {
        id: makeProposalId(), kind: 'byo_local_change', title: LOCAL_AI_TOOL_LABELS[resolvedName] || resolved.action.title_zh || resolvedName,
        summary: '仅在当前本机执行，请核对目标和参数。', impact: ({
          run_upgrade: '更新所选组件，相关服务可能短暂重启。',
          set_local_acceleration: '更改本机加速设置，现有域名列表会保留。',
          set_local_utc_relay: '更改本机中继开关，可能影响正在使用中继的连接。',
          set_upgrade_config: '保存更新偏好，后续检查将使用新设置。',
          mynet_write_share_file: '写入指定的共享文件，其他共享用户可看到变更。',
          set_gateway_proxy: '应用网关分流设置，后续连接将使用新策略。',
          mynet_manage_exit_domains: '更新本机加速域名列表，未涉及的其他域名保持不变。',
        } as Record<string, string>)[resolvedName] || '执行所选修复，相关服务可能短暂重启。',
        riskLevel, mutating: true, status: 'pending',
        paramsPreview: [{ label: '目标', value: '当前本机' }, { label: '参数', value: truncateRedacted(args) }],
        payload: { name: resolvedName, args, action_id: resolved.action.action_id,
          trusted_operation_id: preview?.operation_id, trusted_binding: preview?.binding,
          trusted_action: resolved.action.action_id },
      },
    }
  }
  return dispatchLocalAiTool(resolvedName, JSON.stringify(args))
}

export function toolFailed(result: ToolExecutionResult) {
  const data = safeJsonParse(result.content)
  return !!(result.isError || data.error || data.ok === false || data.success === false || data.preflight_ok === false)
}

export async function confirmByoChange(card: ActionProposalCard, confirmed: boolean) {
  if (confirmed !== true || card.kind !== 'byo_local_change') {
    throw new Error('本机操作未确认或无效')
  }
  if (typeof card.payload.trusted_operation_id === 'string' && card.payload.trusted_operation_id) {
    const trustedOut = await confirmAndExecuteTrustedOperation({
      operationId: card.payload.trusted_operation_id,
      binding: card.payload.trusted_binding,
      action: String(card.payload.trusted_action || card.payload.name || ''),
      title: card.title,
      summary: card.summary,
      impact: card.impact || card.summary,
      trustedUserEvent: true,
    })
    if (trustedOut.status === 'error') throw new Error(trustedOut.text)
    if (trustedOut.status === 'preview_only') return { status: 'unknown', text: trustedOut.text } as const
    if (trustedOut.status === 'cancelled') return { status: 'cancelled', text: trustedOut.text } as const
    return { status: trustedOut.status, text: trustedOut.text } as const
  }
  const { name, args } = card.payload
  const resolved = typeof name === 'string' && args && typeof args === 'object' && !Array.isArray(args)
    ? resolveLegacyToolAction(name, args as Record<string, unknown>)
    : null
  if (typeof name !== 'string' || !resolved || !resolved.isMutating ||
      (card.payload.action_id !== undefined && card.payload.action_id !== resolved.action.action_id) ||
      (resolved.toolName === 'cancel_task' || !directWrites.has(resolved.toolName) && !networkWrites.has(resolved.toolName) && resolved.toolName !== 'apply_network_tuning' && resolved.toolName !== 'mynet_manage_exit_domains') || !args || typeof args !== 'object') {
    throw new Error('本机操作未确认或无效')
  }
  const resolvedName = resolved.toolName
  const result = await dispatchLocalAiTool(resolvedName, JSON.stringify({ ...resolved.args, confirm: true }))
  const receipt = safeJsonParse(result.content)
  if (receipt.preview_only === true || (result.isError && /仅提供预览/.test(String(receipt.error || '')))) {
    throw new Error(String(receipt.error || '当前连接仅提供预览，未执行。请在设备管理页或 MyNet 桌面端操作。'))
  }
  if (networkWrites.has(resolvedName) || resolvedName === 'apply_network_tuning') {
    if (receipt.state === 'unknown') return { status: 'unknown', text: '回执不明，请核验，勿重复提交。' } as const
    if (toolFailed(result)) throw new Error(String(receipt.error || '执行失败'))
    if (receipt.state === 'queued' || receipt.state === 'rolling_back') {
      return { status: 'queued', text: '已提交，正在等待服务恢复并核验。' } as const
    }
    if (receipt.success !== true) return { status: 'unknown', text: '未收到明确的执行回执。' } as const
    return { status: 'done', text: operationText(receipt) } as const
  }
  if (resolvedName === 'run_upgrade' || resolvedName === 'set_upgrade_config') {
    if (receipt.queued === true) {
      return { status: 'queued', text: '已提交升级，重连后请核对版本。' } as const
    }
    if (receipt.next_tool === 'get_upgrade_status' || (!toolFailed(result) && receipt.success !== true)) {
      return { status: 'unknown', text: '未收到明确回执，请查询更新状态，避免重复提交。' } as const
    }
  }
  if (toolFailed(result)) throw new Error(result.content)
  return { status: 'done', text: result.content } as const
}

export function operationText(data: NetworkResult): string {
  const effects: Record<string, string> = { improved: '观测指标改善', no_improvement: '未见改善', insufficient_evidence: '采样不足，无法判断效果' }
  if (data.effect) return `${effects[data.effect]} · 延迟 ${data.before_ms} → ${data.after_ms} ms · 丢包 ${data.before_loss}% → ${data.after_loss}%\n${data.method}`
  return String(data.message || (data.success ? '操作已完成' : data.error || '未取得结果'))
}

export async function networkRead(name: string, args: Record<string, unknown>): Promise<NetworkResult> {
  const resolved = resolveLegacyToolAction(name, args)
  if (!resolved || resolved.isMutating || !Object.hasOwn(networkLabels, resolved.toolName)) throw new Error('不支持的查询')
  const r = await dispatchLocalAiTool(resolved.toolName, JSON.stringify(resolved.args))
  const data = r.detail ?? safeJsonParse(r.content)
  if (toolFailed(r)) throw new Error(String(data.error || '查询失败'))
  return data
}

export function formFieldError(form: InteractiveInputForm, field: string, value: string): string {
  const spec = form.schema?.properties?.[field]
  if (!spec || !value) return ''
  if (spec.type === 'integer') {
    const n = Number(value)
    if (!Number.isSafeInteger(n) || n < (spec.minimum ?? -Infinity) || n > (spec.maximum ?? Infinity)) {
      return '请输入范围内的整数'
    }
  }
  if (spec.type === 'boolean' && !['true', 'false'].includes(value)) return '请选择是或否'
  if (Array.isArray(spec.enum) && !spec.enum.some((item: unknown) => String(item) === value)) return '请选择可用选项'
  if (value.length < (spec.minLength ?? 0) || value.length > (spec.maxLength ?? Infinity)) return '输入长度不符合要求'
  return ''
}
