/**
 * 云端 AI（/cloud）与本机 BYO AI（/local）共享的 HITL 操作确认卡片协议与执行器。
 *
 * 四道安全闸：
 * 1. 所有变更操作必须生成结构化 ActionProposalCard，标注风险级别（normal / danger）与影响说明；
 * 2. mutating 动作必须由用户勾选确认（confirmed === true）后才执行；
 * 3. 本机修复动作走本机 localapi（runRepairAction），不经云端；
 * 4. 云端控制面动作由前端携带当前登录用户 JWT 直接调 mynet_api REST 接口，服务端 AI 工具永不直接写库。
 */
import { api } from '../api'
import { LocalApiError } from '../local/localApi'
import { runRepairAction } from '../local/repairActions'

export type ActionProposalKind =
  | 'local_repair'
  | 'create_node'
  | 'rename_node'
  | 'update_node_status'
  | 'update_auto_mesh'
  | 'update_mesh_peers'
  | 'create_claim_token'
  | 'publish_node_bundle'
  | 'delete_node'
  | 'send_route_request'
  | 'approve_route_request'
  | 'reject_route_request'
  | 'delete_route'
  | 'create_service'
  | 'delete_service'
  | 'share_service_with_friends'
  | 'update_proxy_exit'
  | 'revoke_proxy_exit'
  | 'approve_friend_request'
  | 'reject_friend_request'
  | 'remove_friend'
  | 'allocate_ip_pool'
  | 'release_ip_pool'
  | 'switch_tenant'

export type ActionProposalRiskLevel = 'normal' | 'danger'

export interface ActionProposalParamRow {
  label: string
  value: string
}

export interface ActionProposalCard {
  id: string
  kind: ActionProposalKind
  riskLevel?: ActionProposalRiskLevel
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

const VALID_KINDS = new Set<ActionProposalKind>([
  'local_repair',
  'create_node',
  'rename_node',
  'update_node_status',
  'update_auto_mesh',
  'update_mesh_peers',
  'create_claim_token',
  'publish_node_bundle',
  'delete_node',
  'send_route_request',
  'approve_route_request',
  'reject_route_request',
  'delete_route',
  'create_service',
  'delete_service',
  'share_service_with_friends',
  'update_proxy_exit',
  'revoke_proxy_exit',
  'approve_friend_request',
  'reject_friend_request',
  'remove_friend',
  'allocate_ip_pool',
  'release_ip_pool',
  'switch_tenant',
])

export const DANGER_PROPOSAL_KINDS = new Set<ActionProposalKind>([
  'delete_node',
  'delete_route',
  'delete_service',
  'revoke_proxy_exit',
  'remove_friend',
  'release_ip_pool',
])

/**
 * 从云端 SSE tool-result 中安全提取结构化提案卡片。
 */
export function extractProposalFromToolResult(result: unknown): ActionProposalCard | null {
  if (!result || typeof result !== 'object') return null
  const record = result as Record<string, unknown>
  const raw = (record.proposal && typeof record.proposal === 'object')
    ? (record.proposal as Record<string, unknown>)
    : record

  const kind = String(raw.kind ?? '') as ActionProposalKind
  if (!VALID_KINDS.has(kind)) return null

  const id = String(raw.id ?? `prop_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)
  const title = String(raw.title ?? '')
  const summary = String(raw.summary ?? '')
  const impact = String(raw.impact ?? '')
  if (!title) return null

  const paramsPreview: ActionProposalParamRow[] = Array.isArray(raw.paramsPreview)
    ? raw.paramsPreview
        .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object'))
        .map((row) => ({
          label: String(row.label ?? ''),
          value: String(row.value ?? ''),
        }))
        .filter((row) => row.label !== '')
    : []

  const payload = raw.payload && typeof raw.payload === 'object'
    ? (raw.payload as Record<string, unknown>)
    : {}

  const riskLevel: ActionProposalRiskLevel =
    raw.riskLevel === 'danger' || DANGER_PROPOSAL_KINDS.has(kind) ? 'danger' : 'normal'

  return {
    id,
    kind,
    riskLevel,
    title,
    summary,
    impact,
    paramsPreview,
    payload,
    mutating: raw.mutating !== false,
    status: 'pending',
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

    // ── Nodes ──
    case 'create_node': {
      const nodeName = String(proposal.payload.node_name ?? '').trim()
      const vpnType = String(proposal.payload.vpn_type ?? 'gnb')
      const description = proposal.payload.description ? String(proposal.payload.description) : undefined
      const resp = await api.post('/nodes/quick-create', {
        node_name: nodeName,
        vpn_type: vpnType,
        ...(description ? { description } : {}),
      })
      const created = resp.data?.data?.node ?? resp.data?.node ?? {}
      const nid = String(created.node_id ?? '')
      const ip = created.node_ip ? `，VPN IP: ${created.node_ip}` : ''
      return `已创建节点「${nodeName}」${nid ? ` (ID: ${nid})` : ''}${ip}。`
    }

    case 'rename_node': {
      const nodeId = String(proposal.payload.node_id ?? '')
      const body: Record<string, unknown> = {}
      if (proposal.payload.node_name) body.node_name = String(proposal.payload.node_name)
      if (proposal.payload.description !== undefined && proposal.payload.description !== null) {
        body.description = String(proposal.payload.description)
      }
      await api.put(`/nodes/${encodeURIComponent(nodeId)}`, body)
      return `已更新节点 ${nodeId} 的基本信息。`
    }

    case 'update_node_status': {
      const nodeId = String(proposal.payload.node_id ?? '')
      const status = Number(proposal.payload.status)
      await api.patch(`/nodes/${encodeURIComponent(nodeId)}/status`, { status })
      return `已将节点 ${nodeId} 状态更新为 ${status}，对端拓扑将自动刷新。`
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

    case 'publish_node_bundle': {
      const nodeId = String(proposal.payload.node_id ?? '')
      await api.post(`/nodes/${encodeURIComponent(nodeId)}/bundle/publish`)
      return `已为节点 ${nodeId} 重新生成并发布最新配置包（Bundle）。`
    }

    case 'delete_node': {
      const nodeId = String(proposal.payload.node_id ?? '')
      await api.delete(`/nodes/${encodeURIComponent(nodeId)}`)
      return `已永久删除节点 ${nodeId}。`
    }

    // ── Routes ──
    case 'send_route_request': {
      const resp = await api.post('/route/send-request', {
        source_node_id: Number(proposal.payload.source_node_id),
        target_node_id: Number(proposal.payload.target_node_id),
        target_user_id: Number(proposal.payload.target_user_id),
        vpn_type: String(proposal.payload.vpn_type ?? 'gnb'),
        ...(proposal.payload.message ? { message: String(proposal.payload.message) } : {}),
      })
      const reqId = resp.data?.data?.id ?? ''
      return `已发送好友节点连接申请${reqId ? ` (#${reqId})` : ''}，等待对方确认。`
    }

    case 'approve_route_request': {
      const requestId = String(proposal.payload.request_id ?? '')
      const responseMessage = String(proposal.payload.response_message ?? '')
      await api.post(`/route/accept-request/${encodeURIComponent(requestId)}`, {
        response_message: responseMessage || undefined,
      })
      return `已批准路由连接请求 #${requestId}，相关节点拓扑配置将自动下发。`
    }

    case 'reject_route_request': {
      const requestId = String(proposal.payload.request_id ?? '')
      const reason = String(proposal.payload.response_message ?? proposal.payload.reason ?? '')
      await api.post(`/route/reject-request/${encodeURIComponent(requestId)}`, {
        reason: reason || undefined,
      })
      return `已拒绝路由连接请求 #${requestId}。`
    }

    case 'delete_route': {
      const routeId = String(proposal.payload.route_id ?? '')
      await api.delete(`/route/${encodeURIComponent(routeId)}`)
      return `已删除路由 #${routeId}。`
    }

    // ── Services & Proxy Exit ──
    case 'create_service': {
      const resp = await api.post('/services/create', {
        service_name: String(proposal.payload.service_name ?? ''),
        service_type: String(proposal.payload.service_type ?? 'netbridge'),
        service_address: String(proposal.payload.service_address ?? ''),
        service_port: Number(proposal.payload.service_port),
        service_protocol: String(proposal.payload.service_protocol ?? 'tcp'),
        ...(proposal.payload.service_description
          ? { service_description: String(proposal.payload.service_description) }
          : {}),
      })
      const sid = resp.data?.data?.service_id ?? ''
      return `已发布服务「${String(proposal.payload.service_name ?? '')}」${sid ? ` (ID: ${sid})` : ''}。`
    }

    case 'delete_service': {
      const serviceId = String(proposal.payload.service_id ?? '')
      await api.delete(`/services/delete/${encodeURIComponent(serviceId)}`)
      return `已删除服务 #${serviceId}。`
    }

    case 'share_service_with_friends': {
      const serviceId = String(proposal.payload.service_id ?? '')
      const friendIds = Array.isArray(proposal.payload.friend_ids)
        ? proposal.payload.friend_ids.map((x) => Number(x)).filter((n) => Number.isFinite(n))
        : []
      await api.post(`/services/share/${encodeURIComponent(serviceId)}`, { friend_ids: friendIds })
      return `已将服务 #${serviceId} 分享给 ${friendIds.length} 位好友。`
    }

    case 'update_proxy_exit': {
      const nodeId = String(proposal.payload.node_id ?? '')
      const friendIds = Array.isArray(proposal.payload.friend_ids)
        ? proposal.payload.friend_ids.map((x) => Number(x)).filter((n) => Number.isFinite(n))
        : []
      await api.put(`/nodes/${encodeURIComponent(nodeId)}/proxy-exit`, { friend_ids: friendIds })
      return friendIds.length > 0
        ? `已更新节点 ${nodeId} 的代理出口白名单（授权 ${friendIds.length} 位好友）。`
        : `已将节点 ${nodeId} 的代理出口设为网络区开放模式。`
    }

    case 'revoke_proxy_exit': {
      const nodeId = String(proposal.payload.node_id ?? '')
      await api.delete(`/nodes/${encodeURIComponent(nodeId)}/proxy-exit`)
      return `已撤销节点 ${nodeId} 的全部代理出口许可。`
    }

    // ── Social ──
    case 'approve_friend_request': {
      const requestId = Number(proposal.payload.request_id)
      await api.post('/social/friend-request/accept', { request_id: requestId })
      return `已同意好友申请 #${requestId}。`
    }

    case 'reject_friend_request': {
      const requestId = Number(proposal.payload.request_id)
      await api.post('/social/friend-request/reject', { request_id: requestId })
      return `已拒绝好友申请 #${requestId}。`
    }

    case 'remove_friend': {
      const friendUserId = Number(proposal.payload.friend_user_id)
      await api.post('/social/friend/remove', { friend_user_id: friendUserId })
      return `已解除与用户 ${friendUserId} 的好友关系。`
    }

    // ── IP Pools & Tenants ──
    case 'allocate_ip_pool': {
      const groupCount = Number(proposal.payload.group_count ?? 1)
      const preferContinuous = Boolean(proposal.payload.prefer_continuous)
      await api.post('/ippools', {
        group_count: groupCount,
        prefer_continuous: preferContinuous,
      })
      return `已成功申请 ${groupCount} 组新 IP 资源段。`
    }

    case 'release_ip_pool': {
      const sequence = Number(proposal.payload.sequence)
      await api.delete(`/ippools/${encodeURIComponent(String(sequence))}`)
      return `已释放 IP 资源段 #${sequence}。`
    }

    case 'switch_tenant': {
      const tenantId = Number(proposal.payload.tenant_id)
      const tenantName = String(proposal.payload.tenant_name ?? tenantId)
      await api.post('/user/tenants/switch', { tenant_id: tenantId })
      return `已切换当前活动网络区至「${tenantName}」，刷新页面后生效。`
    }
  }
}
