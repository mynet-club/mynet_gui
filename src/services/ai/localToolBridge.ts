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
  executeActionProposal,
  type ActionProposalCard,
  type ActionProposalKind,
  type ActionProposalParamRow,
} from './actionProposals'
import type { ByokToolDefinition } from './byokChat'

export { executeActionProposal, type ActionProposalCard, type ActionProposalKind, type ActionProposalParamRow }

export interface ToolExecutionResult {
  /** 回填给模型的脱敏 JSON 字符串 */
  content: string
  /** 若该工具属于需要 HITL 确认的高危提案，附带生成的确认卡片 */
  proposal?: ActionProposalCard
}

const MUTATING_REPAIR_ACTION_IDS = REPAIR_ACTIONS.filter((a) => a.mutating).map((a) => a.id)

export const LOCAL_AI_TOOL_LABELS: Record<string, string> = {
  get_onboarding_status: '检查当前新手上手进度（只读）',
  auth_status: '检查本机云端登录态与凭据状态',
  get_local_status: '查询本机节点与隧道状态',
  run_local_check: '运行本机健康检查 (mynet check)',
  run_local_parity: '检查对端配置一致性 (parity)',
  get_local_logs: '查阅本机脱敏运行日志',
  get_local_utc_relay_status: '查询本机个人 UTC 加密中转状态',
  get_local_remote_monitor_policy: '查询本机远程监控与指令策略',
  get_local_acceleration_status: '查询本机学习/AI 域名加速状态',
  mynet_list_devices: '列出本机可见组网设备与节点',
  mynet_manage_exit_domains: '管理学习与 AI 研发域名加速规则',
  mynet_list_share_files: '列出共享目录文件',
  mynet_read_share_file: '读取共享目录文件内容',
  mynet_write_share_file: '写入共享目录文件',
  get_upgrade_status: '查询本机版本与升级状态',
  check_upgrade: '检查本机可用更新',
  set_upgrade_config: '修改本机自动升级策略',
  run_upgrade: '执行本机安全升级（需确认）',
  get_remote_install_plan: '查询远端 Linux/OpenWrt 安装方案与真实包地址',
  remote_deploy_node: '通过 MCP 远程安装、免登录认领并可选开启旁路网关',
  get_gateway_proxy: '查询本机旁路网关代理分流策略',
  set_gateway_proxy: '配置并应用本机旁路网关代理分流策略',
  search_mynet_kb: '检索本地同步的 MyNet 知识库',
  get_cloud_nodes_summary: '查询云端节点精简列表（只读）',
  get_cloud_node_detail: '查询云端单节点与对端白名单（只读）',
  get_cloud_connections_summary: '查询云端路由与待审批摘要（只读）',
  get_cloud_utc_summary: '查询云端 UTC 加速与个人中转摘要（只读）',
  set_local_acceleration: '开关本机学习/AI 域名加速与 DNS 分流',
  set_local_utc_relay: '启停本机个人 UTC 加密中转',
  run_local_repair: '执行本机网络修复动作',
  propose_local_remote_monitor_policy: '生成本机远程指令策略变更卡片',
}

export const LOCAL_BYO_TOOLS: readonly ByokToolDefinition[] = [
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
          channel: { type: 'string', enum: ['stable', 'beta', 'dev'] },
        },
        required: ['target_os', 'arch'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remote_deploy_node',
      description: '通过本机 MCP 在远端 Linux 主机（SSH）或 OrbStack Ubuntu 虚拟机上自动探测架构、下载并校验安装包、安装 CLI、创建节点并免登录认领、启动隧道并可选开启旁路网关。未传 confirm=true 仅预览，传 confirm=true 才执行。',
      parameters: {
        type: 'object',
        properties: {
          transport: { type: 'string', enum: ['ssh', 'orb'] },
          target: { type: 'string', description: 'ssh 时为 user@host，orb 时为虚拟机名' },
          port: { type: 'integer' },
          channel: { type: 'string', enum: ['stable', 'beta', 'dev'] },
          node_id: { type: 'string' },
          node_name: { type: 'string' },
          enable_gateway: { type: 'boolean' },
          exit_node_id: { type: 'string' },
          region: { type: 'string', enum: ['domestic', 'international'] },
          policy: { type: 'string', enum: ['blacklist', 'whitelist'] },
          confirm: { type: 'boolean' },
        },
        required: ['transport', 'target'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_gateway_proxy',
      description: '读取本机旁路网关代理分流策略（role / region / policy / exits / dirty 状态，只读）。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_gateway_proxy',
      description: '配置并应用本机旁路网关代理分流策略（需要 confirm=true 才会写入并生效）。',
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
      description: '一次性检查用户当前的新手上手进度（是否已登录、本机节点是否绑定/运行、云端 IP 资源池数、节点数、好友数、路由数与待审批数；未登录时仅返回本机态且不触发云端请求，带缓存限流）。用户询问如何注册、上手、建资源池、配置节点、密钥同步、加好友或分享域名加速时优先调用。',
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
      description: '查询或管理本机「面向学习与 AI 研发场景」的域名加速规则列表（通过本机 MCP 执行）。',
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
      description: '立即向 ctl.mynet.club 检查本机组件是否有可用更新（只读探测，不替换二进制）。',
      parameters: { type: 'object', properties: {} },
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
      description: '执行本机安全升级（经 Ed25519 验签与 15s 看门狗回滚保护）。破坏性操作：必须先向用户确认并显式传入 confirm=true。',
      parameters: {
        type: 'object',
        properties: {
          confirm: { type: 'boolean', description: '必须为 true 以确认执行版本替换与重启' },
          channel: { type: 'string', enum: ['stable', 'beta', 'dev'], description: '可选：覆盖本次升级渠道' },
          component: { type: 'string', enum: ['all', 'agent', 'mynet', 'gnb', 'utc'], description: '可选：目标组件（默认 all）' },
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

function truncateRedacted(value: unknown, maxChars = 3500): string {
  const raw = typeof value === 'string' ? value : JSON.stringify(value)
  const clean = redactDiagnosticText(raw)
  return clean.length <= maxChars ? clean : `${clean.slice(0, maxChars)}\n…（已截断）`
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
  'remote_deploy_node',
  'get_gateway_proxy',
  'set_gateway_proxy',
])

let mcpRequestSeq = 1

function resolveLocalMcpUrl(): string {
  const env = (import.meta.env.VITE_LOCAL_API_BASE as string | undefined)?.trim()
  if (env) return env.replace(/\/$/, '') + '/mcp'
  return '/mcp'
}

/**
 * 尝试通过本机 `mynetd` 内置 `/mcp`（Streamable HTTP JSON-RPC 2.0）执行工具。
 * 若端点不存在、返回非 JSON-RPC 响应或发生传输异常，返回 `null` 触发回退。
 */
async function tryCallLocalMcpTool(
  name: string,
  args: Record<string, unknown>,
): Promise<ToolExecutionResult | null> {
  if (!MCP_DELEGATED_LOCAL_TOOLS.has(name)) return null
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
      { baseURL: '', timeout: 30000 },
    )
    const body = resp.data as {
      jsonrpc?: string
      error?: { code?: number; message?: string }
      result?: {
        content?: Array<{ type?: string; text?: string }>
        isError?: boolean
      }
    } | null
    if (!body || body.jsonrpc !== '2.0') return null
    if (body.error) {
      // -32601 (Method not found) 或未知工具回退至前端本地实现
      if (body.error.code === -32601) return null
      return { content: truncateRedacted({ error: body.error.message || 'MCP 工具执行失败' }) }
    }
    const textParts = (body.result?.content ?? [])
      .filter((c) => c && typeof c.text === 'string')
      .map((c) => c.text as string)
    if (textParts.length === 0) return null
    const merged = textParts.join('\n')
    return { content: truncateRedacted(merged) }
  } catch {
    return null
  }
}

/**
 * 执行一次由本机 BYO 模型发起的 tool call：
 * - 已下沉的本机工具优先通过 `mynetd /mcp` 执行，失败时无缝回退至 localapi 直连；
 * - 改变安全边界的高危动作（remote-monitor）仅生成 HITL 确认卡片。
 */
export async function dispatchLocalAiTool(name: string, rawArgs: string): Promise<ToolExecutionResult> {
  const args = safeJsonParse(rawArgs)

  if (MCP_DELEGATED_LOCAL_TOOLS.has(name)) {
    const delegated = await tryCallLocalMcpTool(name, args)
    if (delegated) return delegated
  }

  switch (name) {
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
        const resp = await localHttp.post('/upgrade/check', {})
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
      if (args.confirm !== true) {
        return {
          content: JSON.stringify({
            error: 'run_upgrade 会替换本机二进制并可能重启服务，请向用户确认后显式传入 confirm=true 再执行',
          }),
        }
      }
      const body: Record<string, unknown> = {}
      if (typeof args.channel === 'string' && args.channel.trim()) body.channel = args.channel.trim()
      if (typeof args.component === 'string' && args.component.trim()) body.component = args.component.trim()
      try {
        const resp = await localHttp.post('/upgrade/run', body, { timeout: 900000 })
        return { content: truncateRedacted({ success: true, data: resp.data?.data ?? resp.data }) }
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

    default:
      return { content: JSON.stringify({ error: `未注册的本机工具：${name}` }) }
  }
}
