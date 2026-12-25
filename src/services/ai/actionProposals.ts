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
import { LocalApiError, localApi, localHttp } from '../local/localApi'
import { runRepairAction, type RepairAction } from '../local/repairActions'
import { ACTION_REGISTRY, resolveProposalKindAction } from './actionRegistry'

export type ActionProposalKind =
  | 'byo_local_change'
  | 'local_repair'
  | 'local_utc_relay_toggle'
  | 'local_remote_monitor_policy'
  | 'local_acceleration_toggle'
  | 'remote_deploy_node'
  | 'remote_set_gateway_dns'
  | 'remote_deploy_openwrt'
  | 'apply_network_tuning'
  | 'contribute_kb_case'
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
  | 'update_personal_relay'
  | 'delete_personal_relay'

export type ActionProposalRiskLevel = 'normal' | 'danger'

export interface ActionProposalParamRow {
  label: string
  value: string
}

export interface ActionProposalStep {
  label: string
  status: 'pending' | 'running' | 'done' | 'error'
  detail?: string
}

export interface ActionProposalCard {
  id: string
  kind: ActionProposalKind
  actionId?: string
  riskLevel?: ActionProposalRiskLevel
  title: string
  summary: string
  impact: string
  paramsPreview: ActionProposalParamRow[]
  payload: Record<string, unknown>
  mutating: boolean
  status: 'pending' | 'running' | 'done' | 'error' | 'queued' | 'unknown' | 'cancelled'
  steps?: ActionProposalStep[]
  resultText?: string
  errorText?: string
}

const BACKEND_STEP_LABELS: Record<string, string> = {
  preflight: '探测目标机系统与架构',
  resolve_artifact: '解析官方安装包与校验和',
  download_and_push: '本机下载校验并 SSH 推送',
  install: '远端校验并安装二进制与服务',
  node_create: '云端创建节点',
  claim_and_start_tunnel: '免登录认领节点并启动隧道',
  gateway_setup: '装配旁路网关与防火墙',
  verify: '上线验收',
}

export function buildPlannedStepsForProposal(card: ActionProposalCard): ActionProposalStep[] {
  if (card.kind === 'remote_deploy_node') {
    const steps: ActionProposalStep[] = [
      { label: '探测目标机系统与架构', status: 'running' },
      { label: '本机下载校验并 SSH 推送安装包', status: 'pending' },
      { label: '远端安装二进制与 mynetd 服务', status: 'pending' },
      { label: '免登录认领节点并启动隧道', status: 'pending' },
    ]
    if (card.payload.enable_gateway === true) {
      steps.push({ label: '装配旁路网关与防火墙', status: 'pending' })
    }
    steps.push({ label: '上线验收', status: 'pending' })
    return steps
  }
  if (card.kind === 'remote_deploy_openwrt') {
    return [
      { label: '探测 OpenWrt 架构与包管理器', status: 'running' },
      { label: '本机下载校验并推送安装包', status: 'pending' },
      { label: '路由器安装并启动服务', status: 'pending' },
      { label: '认领节点并验收上线', status: 'pending' },
    ]
  }
  if (card.kind === 'remote_set_gateway_dns') {
    return [
      { label: '探测目标主机当前网络配置', status: 'running' },
      { label: '备份原默认网关与 DNS 配置', status: 'pending' },
      { label: '写入新默认网关与 DNS 并验证', status: 'pending' },
    ]
  }
  if (card.kind === 'apply_network_tuning') {
    return [
      { label: '备份当前网络与内核配置', status: 'running' },
      { label: '应用白名单调优参数', status: 'pending' },
      { label: '验证生效结果', status: 'pending' },
    ]
  }
  if (card.kind === 'contribute_kb_case') {
    return [
      { label: '校验敏感信息与网络标识脱敏', status: 'running' },
      { label: '写入本机知识库并更新检索索引', status: 'pending' },
    ]
  }
  return []
}

function formatBackendStepDetail(raw: Record<string, unknown>): string {
  const step = String(raw.step ?? '')
  if (step === 'preflight') {
    return [raw.os, raw.arch].filter(Boolean).join('/')
  }
  if (step === 'resolve_artifact') {
    return [raw.version, raw.file].filter(Boolean).join(' · ')
  }
  if (step === 'download_and_push') {
    const bytes = Number(raw.size_bytes ?? 0)
    const mb = bytes > 0 ? `${(bytes / (1024 * 1024)).toFixed(2)} MB` : ''
    return [mb, raw.sha256_verified ? 'SHA256 ✓' : ''].filter(Boolean).join(' · ')
  }
  if (step === 'node_create') {
    return [raw.node_name, raw.node_id ? `(${String(raw.node_id)})` : ''].filter(Boolean).join(' ')
  }
  if (step === 'claim_and_start_tunnel' && raw.node_id) {
    return `节点 ${String(raw.node_id)}`
  }
  return ''
}

function mapBackendStepsToProposalSteps(
  rawSteps: unknown,
  failedMessage?: string,
): ActionProposalStep[] | undefined {
  if (!Array.isArray(rawSteps) || rawSteps.length === 0) return undefined
  const mapped: ActionProposalStep[] = rawSteps
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .map((s) => {
      const key = String(s.step ?? '')
      const detail = formatBackendStepDetail(s)
      return {
        label: BACKEND_STEP_LABELS[key] ?? (key || '执行步骤'),
        status: 'done' as const,
        ...(detail ? { detail } : {}),
      }
    })
  if (failedMessage) {
    const firstLine = failedMessage.split('\n')[0]?.trim() || '当前步骤执行失败'
    mapped.push({
      label: firstLine.length > 48 ? `${firstLine.slice(0, 48)}…` : firstLine,
      status: 'error',
    })
  }
  return mapped
}

export const VALID_PROPOSAL_KINDS = new Set<ActionProposalKind>(
  ACTION_REGISTRY.actions.flatMap((a) => (a.legacy_mappings.proposal_kinds ?? []) as ActionProposalKind[]),
)

const VALID_KINDS = VALID_PROPOSAL_KINDS

export const DANGER_PROPOSAL_KINDS = new Set<ActionProposalKind>(
  ACTION_REGISTRY.actions
    .filter((a) => a.risk_level === 'L3' || a.confirmation_policy === 'explicit_danger')
    .flatMap((a) => (a.legacy_mappings.proposal_kinds ?? []) as ActionProposalKind[]),
)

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
  if (kind === 'byo_local_change' || !VALID_KINDS.has(kind)) return null
  const actionDef = resolveProposalKindAction(kind)
  if (!actionDef) return null
  if (raw.action_id !== undefined && String(raw.action_id).trim() !== actionDef.action_id) return null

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
    actionId: actionDef.action_id,
    riskLevel,
    title,
    summary,
    impact,
    paramsPreview,
    payload,
    mutating: true,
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
  if (confirmed !== true) {
    throw new Error('写操作必须先勾选确认后才能执行')
  }
  const actionDef = resolveProposalKindAction(proposal.kind)
  if (!actionDef) {
    throw new Error(`未注册的提案动作：${String(proposal.kind)}`)
  }
  if (proposal.actionId && proposal.actionId !== actionDef.action_id) {
    throw new Error(`提案动作标识不匹配：${proposal.actionId} != ${actionDef.action_id}`)
  }

  switch (proposal.kind) {
    case 'byo_local_change':
      throw new Error('仅允许从本机助手确认此变更')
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

    case 'local_utc_relay_toggle': {
      const enabled = Boolean(proposal.payload.enabled)
      await localHttp.put('/api/v1/utc/relay/toggle', { enabled })
      return enabled
        ? '已开启本机个人 UTC 加密中转（utc-edge）。'
        : '已暂停本机个人 UTC 加密中转（utc-edge）。'
    }

    case 'remote_deploy_node':
    case 'remote_set_gateway_dns':
    case 'remote_deploy_openwrt': {
      const deployArgs = { ...proposal.payload, confirm: true }
      const envBase = (import.meta.env.VITE_LOCAL_API_BASE as string | undefined)?.trim()
      const mcpUrl = envBase ? `${envBase.replace(/\/$/, '')}/mcp` : '/mcp'
      const resp = await localHttp.post(
        mcpUrl,
        {
          jsonrpc: '2.0',
          id: `proposal-remote-${Date.now()}`,
          method: 'tools/call',
          params: {
            name: proposal.kind,
            arguments: deployArgs,
          },
        },
        { baseURL: '', timeout: 240000 },
      )
      const body = resp.data as {
        error?: { message?: string }
        result?: { content?: Array<{ text?: string }>; isError?: boolean }
      } | null
      if (body?.error) {
        throw new Error(body.error.message || '远程操作失败')
      }
      const text = (body?.result?.content ?? []).map((c) => c.text ?? '').join('\n').trim()
      rejectPreviewOnly(text)
      if (body?.result?.isError) {
        let msg = text
        try {
          const parsed = JSON.parse(text) as { error?: string; output?: string; steps?: unknown }
          msg = [parsed.error, parsed.output].filter(Boolean).join('\n') || text
          const mappedSteps = mapBackendStepsToProposalSteps(parsed.steps, parsed.error || msg)
          if (mappedSteps) {
            proposal.steps = mappedSteps
          }
        } catch {
          /* raw */
        }
        throw new Error(msg || '远程操作执行失败')
      }
      try {
        const parsed = JSON.parse(text) as {
          version?: string
          node_id?: string
          node_name?: string
          target?: string
          gateway_ip?: string
          dns_ip?: string
          pkg_mgr?: string
          verify?: Record<string, string>
          steps?: unknown
        }
        const mappedSteps = mapBackendStepsToProposalSteps(parsed.steps)
        if (mappedSteps) {
          proposal.steps = mappedSteps
        }
        if (proposal.kind === 'remote_set_gateway_dns') {
          return `已设置 ${parsed.target ?? ''} 的默认网关为 ${parsed.gateway_ip ?? ''}，DNS 为 ${parsed.dns_ip ?? ''}`
        }
        const v = parsed.verify ?? {}
        const parts = [
          `操作完成：${parsed.target ?? ''}`,
          parsed.version ? `版本：${parsed.version}` : '',
          parsed.pkg_mgr ? `包管理：${parsed.pkg_mgr}` : '',
          parsed.node_id ? `节点：${parsed.node_name || ''} (${parsed.node_id})` : '',
          v.mynetd ? `守护进程=${v.mynetd}` : '',
          v.mynet_gnb ? `隧道=${v.mynet_gnb}` : '',
          v.tun_ip ? `虚拟 IP=${v.tun_ip}` : '',
        ].filter(Boolean)
        return parts.join(' · ')
      } catch {
        return text || '远程操作已完成'
      }
    }

    case 'apply_network_tuning':
    case 'contribute_kb_case': {
      const mcpArgs = { ...proposal.payload, confirm: true }
      const envBase = (import.meta.env.VITE_LOCAL_API_BASE as string | undefined)?.trim()
      const mcpUrl = envBase ? `${envBase.replace(/\/$/, '')}/mcp` : '/mcp'
      const resp = await localHttp.post(
        mcpUrl,
        {
          jsonrpc: '2.0',
          id: `proposal-kb-${Date.now()}`,
          method: 'tools/call',
          params: {
            name: proposal.kind,
            arguments: mcpArgs,
          },
        },
        { baseURL: '', timeout: 90000 },
      )
      const body = resp.data as {
        error?: { message?: string }
        result?: { content?: Array<{ text?: string }>; isError?: boolean }
      } | null
      if (body?.error) {
        throw new Error(body.error.message || '执行失败')
      }
      const text = (body?.result?.content ?? []).map((c) => c.text ?? '').join('\n').trim()
      rejectPreviewOnly(text)
      if (body?.result?.isError) {
        try {
          const parsed = JSON.parse(text) as { error?: string }
          throw new Error(parsed.error || text || '执行失败')
        } catch (e) {
          if (e instanceof Error && e.message !== text) throw e
          throw new Error(text || '执行失败')
        }
      }
      try {
        const parsed = JSON.parse(text) as {
          title?: string
          verify_detail?: string
          backup_path?: string
          markdown_path?: string
        }
        if (proposal.kind === 'contribute_kb_case') {
          return `已脱敏沉淀到本机知识库：${parsed.title ?? ''}${parsed.markdown_path ? ` (${parsed.markdown_path})` : ''}`
        }
        return [
          `调优已完成：${parsed.title ?? String(proposal.payload.action ?? '')}`,
          parsed.verify_detail ? `验证：${parsed.verify_detail}` : '',
          parsed.backup_path ? `备份：${parsed.backup_path}` : '',
        ].filter(Boolean).join(' · ')
      } catch {
        return text || '操作已完成'
      }
    }

    case 'local_remote_monitor_policy': {
      const enabled = Boolean(proposal.payload.enabled)
      await localHttp.put('/api/v1/policy/remote-monitor', { enabled })
      return enabled
        ? '已允许本机接收云端远程监控与运维指令。'
        : '已关闭本机远程监控与指令接收（仅允许本机操作）。'
    }

    case 'local_acceleration_toggle': {
      const enabled = Boolean(proposal.payload.enabled)
      const current = await localApi.getAcceleration()
      const next = {
        ...current,
        enabled,
        // 遵守 localapi ValidateDNSSplit：关闭加速时必须同步关闭 dns_enabled
        dns_enabled: enabled ? (current.dns_enabled ?? true) : false,
      }
      await localApi.putAcceleration(next)
      await localApi.applyAcceleration()
      return enabled
        ? '已开启本机加速并应用 DNS 分流规则。'
        : '已关闭本机加速并恢复系统 DNS/路由。'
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
      const rawMode = String(proposal.payload.mode ?? (friendIds.length > 0 ? 'friends' : 'self_only')).toLowerCase()
      if (rawMode === 'open' || rawMode === 'public') {
        throw new Error('个人 AI 加速设备禁止公开共享，仅支持 self_only 或 friends')
      }
      const mode = rawMode === 'friends' ? 'friends' : 'self_only'
      if (mode === 'friends' && friendIds.length === 0) {
        throw new Error('friends 模式至少需要指定一位好友')
      }
      const riskAckVersion = String(proposal.payload.risk_ack_version ?? '2026-12-05')
      await api.put(`/nodes/${encodeURIComponent(nodeId)}/proxy-exit`, {
        mode,
        friend_ids: mode === 'friends' ? friendIds : [],
        risk_acknowledged: true,
        risk_ack_version: riskAckVersion,
      })
      return mode === 'friends'
        ? `已更新设备 ${nodeId} 的 AI 加速设备白名单（授权 ${friendIds.length} 位好友，0 计费）。`
        : `已将设备 ${nodeId} 的 AI 加速设备设为仅自己使用（self_only，0 计费）。`
    }

    case 'revoke_proxy_exit': {
      const nodeId = String(proposal.payload.node_id ?? '')
      await api.delete(`/nodes/${encodeURIComponent(nodeId)}/proxy-exit`)
      return `已撤销设备 ${nodeId} 的全部 AI 加速设备许可。`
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

    // ── Personal UTC Relay ──
    case 'update_personal_relay': {
      const edgeId = Number(proposal.payload.edge_id)
      if (!Number.isFinite(edgeId) || edgeId <= 0) {
        throw new Error('缺少有效的 edge_id')
      }
      const body: Record<string, unknown> = {}
      if (typeof proposal.payload.enabled === 'boolean') body.enabled = proposal.payload.enabled
      if (typeof proposal.payload.visibility === 'string') {
        const vis = proposal.payload.visibility.trim().toLowerCase()
        if (!['private', 'friends', 'public'].includes(vis)) {
          throw new Error('visibility 仅支持 private / friends / public')
        }
        body.visibility = vis
      }
      if (proposal.payload.bandwidth_mbps !== undefined) body.bandwidth_mbps = Number(proposal.payload.bandwidth_mbps)
      if (proposal.payload.max_pairs !== undefined) body.max_pairs = Number(proposal.payload.max_pairs)
      await api.patch(`/utc/personal-relays/${encodeURIComponent(String(edgeId))}`, body)
      return `已更新个人 UTC 加密中转 Edge #${edgeId} 的配置。`
    }

    case 'delete_personal_relay': {
      const edgeId = Number(proposal.payload.edge_id)
      if (!Number.isFinite(edgeId) || edgeId <= 0) {
        throw new Error('缺少有效的 edge_id')
      }
      await api.delete(`/utc/personal-relays/${encodeURIComponent(String(edgeId))}`)
      return `已撤销并下线个人 UTC 加密中转 Edge #${edgeId}。`
    }
  }
}

function rejectPreviewOnly(text: string): void {
  let result
  try { result = JSON.parse(text) } catch { return }
  if (result?.preview_only === true || result?.dry_run === true) {
    throw new Error('当前连接仅提供预览，未执行。请在设备管理页操作。')
  }
}

export function repairProposal(action: RepairAction): ActionProposalCard {
  return {
    id: action.id + '-' + Date.now(), kind: 'local_repair', title: action.title, summary: action.description,
    impact: action.impact, mutating: action.mutating, status: 'pending',
    paramsPreview: [{ label: '本机命令', value: 'mynet ' + action.argv.join(' ') }],
    payload: { action_id: action.id },
  }
}
