import { api } from '../api'

export type PersonalRelayVisibility = 'private' | 'friends' | 'public'

export interface ProbeFamilyResult {
  ok: boolean
  tcp_ms: number | null
  tls_ms: number | null
  pin_match: boolean
  resolved_ip: string | null
  observed_spki: string | null
  error: string | null
}

export interface PersonalRelayProbeResponse {
  passed: boolean
  endpoint: string | null
  ipv6: ProbeFamilyResult | null
  ipv4: ProbeFamilyResult | null
  observed_ipv6_prefix56: string | null
  observed_ipv4: string | null
  probe_token: string | null
  expires_at: string | null
}

export interface PersonalRelayItem {
  edge_id: number
  node_id: number | null
  node_name: string | null
  os_name: string | null
  desktop_public_hint: string | null
  endpoint: string
  visibility: PersonalRelayVisibility
  enabled: boolean
  declared_state: string
  approval_state: string
  bandwidth_mbps: number
  max_pairs: number
  cost_tier: number
  billing_mode: 'free' | 'incentive_ratio'
  credit_ratio: number
  spki_sha256: string
  observed_ipv6_prefix56: string | null
  observed_ipv4: string | null
  inventory_revision: number
  last_probe_at: string | null
  valid_until: string | null
}

export interface PersonalRelayListResponse {
  scope: string
  items: PersonalRelayItem[]
  defaults: {
    bandwidth_mbps: number
    max_pairs: number
    cost_tier: number
    public_credit_ratio: number
  }
  incentive_summary: {
    total_raw_bytes: number
    total_credited_bytes: number
  }
}

export interface PersonalRelayEnrollPayload {
  node_id: number
  probe_token: string
  visibility: PersonalRelayVisibility
  bandwidth_mbps?: number
  max_pairs?: number
  region?: string
  replace_existing_edge_id?: number | null
}

export interface PersonalRelayUpdatePayload {
  enabled?: boolean
  visibility?: PersonalRelayVisibility
  bandwidth_mbps?: number
  max_pairs?: number
  replace_existing_edge_id?: number | null
}

export type ProxyExitScopeMode = 'disabled' | 'self_only' | 'friends'

export interface ProxyExitStatus {
  mode: string
  scope_mode: ProxyExitScopeMode
  billing_mode: 'free'
  platform_supported: boolean
  platform_os: string | null
  risk_acknowledged: boolean
  risk_ack_version: string | null
  risk_ack_at: string | null
  allowed_node_ids: string[]
  allowed_cidrs: string[]
  desired_enabled: boolean
  effective_enabled: boolean
  blocked_by: string | null
  blocked_reason: string | null
}

export interface ProxyExitUpdatePayload {
  mode: 'self_only' | 'friends'
  friend_ids: number[]
  risk_acknowledged: boolean
  risk_ack_version: string
}

export const PROXY_EXIT_RISK_VERSION = '2026-12-05'

export function isLinuxOrOpenWrtOs(osName: string | null | undefined): boolean {
  if (!osName || !osName.trim()) return true
  const lower = osName.trim().toLowerCase()
  return !['darwin', 'macos', 'mac os', 'osx', 'windows', 'win32', 'win64'].some((token) =>
    lower.includes(token)
  )
}

export function isDesktopOs(osName: string | null | undefined): boolean {
  if (!osName) return false
  const lower = osName.toLowerCase()
  return lower.includes('darwin') || lower.includes('mac') || lower.includes('win')
}

export const personalRelayService = {
  async list(): Promise<PersonalRelayListResponse> {
    const res = await api.get('/utc/personal-relays')
    if (!res.data?.success) {
      throw new Error(res.data?.message || '个人中转列表加载失败')
    }
    return res.data.data as PersonalRelayListResponse
  },

  async probe(payload: {
    node_id: number
    ipv6_endpoint?: string
    ipv4_endpoint?: string
    spki_sha256: string
  }): Promise<PersonalRelayProbeResponse> {
    const res = await api.post('/utc/personal-relays/probe', payload)
    if (!res.data?.success) {
      throw new Error(res.data?.message || '连通性测试失败')
    }
    return res.data.data as PersonalRelayProbeResponse
  },

  async enroll(payload: PersonalRelayEnrollPayload): Promise<PersonalRelayItem> {
    const res = await api.post('/utc/personal-relays/enroll', payload)
    if (!res.data?.success) {
      throw new Error(res.data?.message || '个人中转登记失败')
    }
    return res.data.data as PersonalRelayItem
  },

  async update(edgeId: number, payload: PersonalRelayUpdatePayload): Promise<PersonalRelayItem> {
    const res = await api.patch(`/utc/personal-relays/${edgeId}`, payload)
    if (!res.data?.success) {
      throw new Error(res.data?.message || '个人中转配置更新失败')
    }
    return res.data.data as PersonalRelayItem
  },

  async revoke(edgeId: number): Promise<void> {
    const res = await api.delete(`/utc/personal-relays/${edgeId}`)
    if (!res.data?.success) {
      throw new Error(res.data?.message || '个人中转撤销失败')
    }
  }
}

export const personalProxyExitService = {
  async get(nodeId: number): Promise<ProxyExitStatus> {
    const res = await api.get(`/nodes/${encodeURIComponent(String(nodeId))}/proxy-exit`)
    if (!res.data?.success) {
      throw new Error(res.data?.message || 'Proxy 出口状态查询失败')
    }
    return res.data.data as ProxyExitStatus
  },

  async update(nodeId: number, payload: ProxyExitUpdatePayload): Promise<ProxyExitStatus> {
    const res = await api.put(`/nodes/${encodeURIComponent(String(nodeId))}/proxy-exit`, payload)
    if (!res.data?.success) {
      throw new Error(res.data?.message || 'Proxy 出口设置失败')
    }
    return res.data.data as ProxyExitStatus
  },

  async revoke(nodeId: number): Promise<void> {
    const res = await api.delete(`/nodes/${encodeURIComponent(String(nodeId))}/proxy-exit`)
    if (!res.data?.success) {
      throw new Error(res.data?.message || 'Proxy 出口撤销失败')
    }
  }
}
