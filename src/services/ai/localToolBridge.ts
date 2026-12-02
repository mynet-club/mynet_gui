/**
 * 本机 BYO AI 的前端 Tool Bridge（借鉴 multi-tenant-saas-front UI Card Protocol v1 + HITL 确认闭环）。
 *
 * 严格分层：
 * - 只读工具（read）：JSClient 自动调用 Local API / Cloud API，经 redactDiagnosticText 脱敏后回填给模型，
 *   支持多轮追查（状态 → 健康检查 → 对端一致性 → 日志 → 云端节点与互通白名单）。
 * - 写入工具（propose_*）：**绝不自动执行**！只生成结构化 `ActionProposalCard` 渲染到对话区，
 *   展示精确参数与影响说明，必须由用户勾选确认后才执行。
 */
import { api } from '../api'
import { localApi, localGatewayApi, localHttp, listCloudNodes, LocalApiError } from '../local/localApi'
import { REPAIR_ACTIONS, getRepairAction, runRepairAction } from '../local/repairActions'
import { redactDiagnosticText } from './localContext'
import type { ByokToolDefinition } from './byokChat'

export type ActionProposalKind =
  | 'local_repair'
  | 'update_auto_mesh'
  | 'update_mesh_peers'
  | 'create_claim_token'

export interface ActionProposalParamRow {
  label: string
  value: string
}

export interface ActionProposalCard {
  id: string
  kind: ActionProposalKind
  title: string
  summary: string
  impact: string
  paramsPreview: ActionProposalParamRow[]
  payload: Record<string, unknown>
  mutating: boolean
  status: 'pending' | 'running' | 'done' | 'error'
  resultText?: string
  errorText?: string
}

export interface ToolExecutionResult {
  /** 回填给模型的脱敏 JSON 字符串 */
  content: string
  /** 若该工具属于写入提案，附带生成的 HITL 确认卡片 */
  proposal?: ActionProposalCard
}

const REPAIR_ACTION_IDS = REPAIR_ACTIONS.map((a) => a.id)

export const LOCAL_AI_TOOL_LABELS: Record<string, string> = {
  get_local_status: '查询本机节点与隧道状态',
  run_local_check: '运行本机健康检查 (mynet check)',
  run_local_parity: '检查对端配置一致性 (parity)',
  get_local_logs: '查阅本机脱敏运行日志',
  list_cloud_nodes: '获取云端节点列表',
  get_node_mesh_peers: '查询节点按需互通白名单',
  propose_local_repair: '生成本机修复确认卡片',
  propose_update_auto_mesh: '生成节点互通模式变更卡片',
  propose_update_mesh_peers: '生成节点互通白名单变更卡片',
  propose_create_claim_token: '生成一次性装机 Token 卡片',
}

export const LOCAL_BYO_TOOLS: readonly ByokToolDefinition[] = [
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
      name: 'list_cloud_nodes',
      description: '列出当前用户云端所有节点（含节点 ID、名称、在线状态、VPN IP，只读）。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_node_mesh_peers',
      description: '查询指定节点的 auto_mesh 开关及按需互通白名单对端（只读）。',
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
      name: 'propose_local_repair',
      description: '提案执行一个本机修复动作（会渲染确认卡片由用户点击后执行）。',
      parameters: {
        type: 'object',
        properties: {
          action_id: {
            type: 'string',
            enum: REPAIR_ACTION_IDS,
            description: '动作目录 ID',
          },
          reason: { type: 'string', description: '为什么建议执行该动作（简洁中文）' },
        },
        required: ['action_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_update_auto_mesh',
      description: '提案修改指定节点的「默认全网互通 (auto_mesh)」开关（渲染确认卡片由用户确认后执行）。',
      parameters: {
        type: 'object',
        properties: {
          node_id: { type: 'string', description: '目标节点 ID' },
          node_name: { type: 'string', description: '目标节点名称（用于卡片展示）' },
          auto_mesh: { type: 'boolean', description: 'true=默认全网互通；false=仅按需触达' },
          reason: { type: 'string', description: '变更原因' },
        },
        required: ['node_id', 'auto_mesh'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_update_mesh_peers',
      description: '提案更新指定节点的「按需互通白名单对端」列表（渲染确认卡片由用户确认后执行）。',
      parameters: {
        type: 'object',
        properties: {
          node_id: { type: 'string', description: '目标节点 ID' },
          node_name: { type: 'string', description: '目标节点名称' },
          peer_node_ids: {
            type: 'array',
            items: { type: 'string' },
            description: '允许互通的本人其他节点 ID 列表',
          },
          reason: { type: 'string', description: '变更原因' },
        },
        required: ['node_id', 'peer_node_ids'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_create_claim_token',
      description: '提案为指定节点签发 10 分钟一次性装机 Token（免密入网用，渲染确认卡片由用户确认后签发）。',
      parameters: {
        type: 'object',
        properties: {
          node_id: { type: 'string', description: '目标节点 ID' },
          node_name: { type: 'string', description: '目标节点名称' },
        },
        required: ['node_id'],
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

/**
 * 执行一次由模型发起的 tool call：
 * - 只读工具直接执行并返回脱敏结果；
 * - propose_* 工具只构造 HITL 确认卡片，绝不自动改配置。
 */
export async function dispatchLocalAiTool(name: string, rawArgs: string): Promise<ToolExecutionResult> {
  const args = safeJsonParse(rawArgs)

  switch (name) {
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

    case 'list_cloud_nodes': {
      try {
        const nodes = await listCloudNodes()
        const slim = nodes.slice(0, 30).map((n) => ({
          node_id: n.node_id ?? n.id ?? '',
          name: n.node_name ?? n.name ?? '',
          status: (n as Record<string, unknown>).node_status ?? (n as Record<string, unknown>).status,
          auto_mesh: (n as Record<string, unknown>).auto_mesh,
          vpn_ip: (n as Record<string, unknown>).vpn_ip,
        }))
        return { content: truncateRedacted({ count: nodes.length, items: slim }) }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'get_node_mesh_peers': {
      const nodeId = String(args.node_id ?? '').trim()
      if (!nodeId) return { content: JSON.stringify({ error: 'node_id required' }) }
      try {
        const resp = await api.get(`/nodes/${encodeURIComponent(nodeId)}/mesh-peers`)
        return { content: truncateRedacted(resp.data?.data ?? resp.data) }
      } catch (e) {
        return { content: truncateRedacted({ error: (e as Error).message }) }
      }
    }

    case 'propose_local_repair': {
      const actionId = String(args.action_id ?? '').trim()
      const action = getRepairAction(actionId)
      if (!action) {
        return { content: JSON.stringify({ error: `未知修复动作：${actionId}` }) }
      }
      const proposal: ActionProposalCard = {
        id: makeProposalId(),
        kind: 'local_repair',
        title: action.title,
        summary: String(args.reason ?? action.description),
        impact: action.impact,
        paramsPreview: [
          { label: '执行命令', value: `mynet ${action.argv.join(' ')}` },
        ],
        payload: { action_id: action.id },
        mutating: action.mutating,
        status: 'pending',
      }
      return {
        content: JSON.stringify({ proposed: true, proposal_id: proposal.id, status: 'awaiting_user_confirmation' }),
        proposal,
      }
    }

    case 'propose_update_auto_mesh': {
      const nodeId = String(args.node_id ?? '').trim()
      const nodeName = String(args.node_name ?? nodeId)
      const autoMesh = Boolean(args.auto_mesh)
      if (!nodeId) return { content: JSON.stringify({ error: 'node_id required' }) }
      const proposal: ActionProposalCard = {
        id: makeProposalId(),
        kind: 'update_auto_mesh',
        title: autoMesh ? '开启默认全网互通' : '切换为按需触达模式',
        summary: String(args.reason ?? `将节点「${nodeName}」的 auto_mesh 设为 ${autoMesh ? '开启' : '关闭'}`),
        impact: autoMesh
          ? '该节点将与名下其他开启全网互通的节点自动建立 P2P 连接，并自动触发配置下发。'
          : '该节点将仅与明确选中的白名单对端通信，减少内存与连接开销，并自动触发配置下发。',
        paramsPreview: [
          { label: '节点', value: `${nodeName} (${nodeId})` },
          { label: 'auto_mesh', value: autoMesh ? 'true（默认全网互通）' : 'false（按需触达）' },
        ],
        payload: { node_id: nodeId, auto_mesh: autoMesh },
        mutating: true,
        status: 'pending',
      }
      return {
        content: JSON.stringify({ proposed: true, proposal_id: proposal.id, status: 'awaiting_user_confirmation' }),
        proposal,
      }
    }

    case 'propose_update_mesh_peers': {
      const nodeId = String(args.node_id ?? '').trim()
      const nodeName = String(args.node_name ?? nodeId)
      const peerIds = Array.isArray(args.peer_node_ids)
        ? args.peer_node_ids.map((x) => String(x).trim()).filter(Boolean)
        : []
      if (!nodeId) return { content: JSON.stringify({ error: 'node_id required' }) }
      const proposal: ActionProposalCard = {
        id: makeProposalId(),
        kind: 'update_mesh_peers',
        title: '更新按需互通白名单',
        summary: String(args.reason ?? `更新节点「${nodeName}」的互通白名单（共 ${peerIds.length} 个对端）`),
        impact: '将替换该节点的显式本人互通对端列表，并向相关节点重新生成拓扑配置。',
        paramsPreview: [
          { label: '节点', value: `${nodeName} (${nodeId})` },
          { label: '白名单对端', value: peerIds.length > 0 ? peerIds.join(', ') : '（清空，仅保留网关可达）' },
        ],
        payload: { node_id: nodeId, peer_node_ids: peerIds },
        mutating: true,
        status: 'pending',
      }
      return {
        content: JSON.stringify({ proposed: true, proposal_id: proposal.id, status: 'awaiting_user_confirmation' }),
        proposal,
      }
    }

    case 'propose_create_claim_token': {
      const nodeId = String(args.node_id ?? '').trim()
      const nodeName = String(args.node_name ?? nodeId)
      if (!nodeId) return { content: JSON.stringify({ error: 'node_id required' }) }
      const proposal: ActionProposalCard = {
        id: makeProposalId(),
        kind: 'create_claim_token',
        title: '生成一次性装机 Token',
        summary: `为节点「${nodeName}」签发 10 分钟有效的一次性免密装机凭证`,
        impact: '签发后 10 分钟内可用于新设备执行 mynet node claim --token 绑定，使用一次即自动作废。',
        paramsPreview: [
          { label: '节点', value: `${nodeName} (${nodeId})` },
          { label: '有效期', value: '10 分钟 · 单次有效' },
        ],
        payload: { node_id: nodeId },
        mutating: true,
        status: 'pending',
      }
      return {
        content: JSON.stringify({ proposed: true, proposal_id: proposal.id, status: 'awaiting_user_confirmation' }),
        proposal,
      }
    }

    default:
      return { content: JSON.stringify({ error: `未注册的工具：${name}` }) }
  }
}

/**
 * 用户在确认卡片点击确认后执行提案（服务层强制二次校验 confirmed === true）。
 */
export async function executeActionProposal(
  proposal: ActionProposalCard,
  confirmed: boolean,
): Promise<string> {
  if (proposal.mutating && !confirmed) {
    throw new Error('写操作必须先勾选确认后才能执行')
  }

  switch (proposal.kind) {
    case 'local_repair': {
      const actionId = String(proposal.payload.action_id ?? '')
      try {
        const res = await runRepairAction(actionId, { confirmed: true })
        return ((res.stdout || '') + (res.stderr ? `\n${res.stderr}` : '')).trim() || '执行完成'
      } catch (e) {
        if (e instanceof LocalApiError) {
          throw new Error(e.stdout || e.stderr || e.message)
        }
        throw e
      }
    }

    case 'update_auto_mesh': {
      const nodeId = String(proposal.payload.node_id ?? '')
      const autoMesh = Boolean(proposal.payload.auto_mesh)
      await api.put(`/nodes/${encodeURIComponent(nodeId)}`, { auto_mesh: autoMesh })
      return `已将节点 ${nodeId} 的 auto_mesh 更新为 ${autoMesh ? '默认全网互通' : '按需触达'}，拓扑配置将自动刷新。`
    }

    case 'update_mesh_peers': {
      const nodeId = String(proposal.payload.node_id ?? '')
      const peerIds = Array.isArray(proposal.payload.peer_node_ids) ? proposal.payload.peer_node_ids : []
      await api.put(`/nodes/${encodeURIComponent(nodeId)}/mesh-peers`, { peer_node_ids: peerIds })
      return `已更新节点 ${nodeId} 的按需互通白名单（${peerIds.length} 个对端）。`
    }

    case 'create_claim_token': {
      const nodeId = String(proposal.payload.node_id ?? '')
      const resp = await api.post(`/nodes/${encodeURIComponent(nodeId)}/claim-token`)
      const data = resp.data?.data ?? resp.data ?? {}
      const token = String(data.claim_token ?? '')
      const expiresAt = String(data.expires_at ?? '10 分钟后')
      if (!token) throw new Error('服务端未返回 claim_token')
      return `一次性装机命令（有效期至 ${expiresAt}，用后即焚）：\nmynet node claim --token ${token}`
    }
  }
}
