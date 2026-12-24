import { api } from '../api'
import { localHttp } from '../local/localApi'

export interface ShareSessionResponse {
  session_id: string
  source_node_id: string
  target_node_id: string
  target_node_name: string
  vip: string
  port: number
  protocol: string
  share_name: string
  username: string
  auth_mode?: string
  is_same_owner: boolean
  expires_at: string
  expires_in: number
}

export interface AvailablePeerShare {
  node_id: string
  node_name: string
  vip: string
  os: string
  online: boolean
  is_friend: boolean
  owner_name?: string
  share_name: string
  protocol: string
  port: number
  username: string
  auth_mode?: string
  running: boolean
  allow_friends: boolean
  updated_at?: string | null
}

export interface LocalShareConfig {
  writable?: boolean
  allowed_ips?: string[]
  enabled: boolean
  allow_friends: boolean
  path: string
  share_name: string
  username: string
  bind_vip?: string
  running: boolean
  error_code?: string
  guidance?: string
  updated_at?: string
}

export interface RemoteDesktopSession {
  session_id: string
  status: 'pending' | 'approved' | 'rejected' | 'expired' | 'ended'
  source_user_id: string
  source_user_name: string
  source_node_id: string
  source_node_name: string
  source_vip?: string
  target_user_id: string
  target_node_id: string
  target_node_name: string
  vip: string
  port: number
  protocol: 'vnc' | 'rdp' | string
  message?: string
  expires_at?: string | null
  expires_in: number
  reject_reason?: string | null
  one_time_password?: string
}

export interface LocalRemoteDesktopResult {
  active?: boolean
  running?: boolean
  protocol?: string
  port?: number
  peer_vip?: string
  session_id?: string
  error_code?: string
  guidance?: string
  url?: string
  launched?: boolean
}

export interface LocalShareOpenResult {
  opened: boolean
  launch_requested?: boolean
  path?: string
}

export interface LocalShareMountResult {
  mounted: boolean
  path?: string
  vip?: string
  share_name?: string
  url?: string
  backend?: string
  error_code?: string
  guidance?: string
}

export interface LocalShareMountEntry {
  vip: string
  share_name: string
  path: string
  backend?: string
}

export interface LocalShareUnmountResult {
  unmounted: boolean
  path?: string
  vip?: string
  share_name?: string
  error_code?: string
  guidance?: string
}

// Older daemons sometimes signal a failed operation in a 200 response.
function shareResponseData(body: unknown): unknown {
  if (!body || typeof body !== 'object') return undefined
  if ('success' in body && body.success !== true) {
    const info = parseShareErrorPayload({ data: body })
    throw Object.assign(new Error(info.message || '共享操作失败'), { data: body })
  }
  return 'data' in body ? body.data : undefined
}

function unwrapShareObject(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const rec = raw as Record<string, unknown>
  if (typeof rec.stdout === 'string') {
    const text = rec.stdout.trim()
    if (!text) return undefined
    try {
      const parsed: unknown = JSON.parse(text)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
      return parsed as Record<string, unknown>
    } catch {
      return undefined
    }
  }
  return rec
}

export function parseLocalShareConfig(raw: unknown): LocalShareConfig | undefined {
  const obj = unwrapShareObject(raw)
  if (!obj) return undefined
  if (typeof obj.path !== 'string' || obj.path.trim() === '') return undefined
  if (typeof obj.running !== 'boolean') return undefined
  return {
    enabled: obj.enabled === true,
    writable: obj.writable === true,
    allowed_ips: Array.isArray(obj.allowed_ips) ? obj.allowed_ips.filter((ip): ip is string => typeof ip === 'string') : [],
    allow_friends: obj.allow_friends !== false,
    path: obj.path,
    share_name: typeof obj.share_name === 'string' && obj.share_name.trim() ? obj.share_name : 'MyNetShare',
    username: typeof obj.username === 'string' && obj.username.trim() ? obj.username : 'mynetshare',
    running: obj.running,
    ...(typeof obj.bind_vip === 'string' && obj.bind_vip ? { bind_vip: obj.bind_vip } : {}),
    ...(typeof obj.error_code === 'string' && obj.error_code ? { error_code: obj.error_code } : {}),
    ...(typeof obj.guidance === 'string' && obj.guidance ? { guidance: obj.guidance } : {}),
    ...(typeof obj.updated_at === 'string' && obj.updated_at ? { updated_at: obj.updated_at } : {}),
  }
}

export function parseLocalShareOpenResult(raw: unknown): LocalShareOpenResult | undefined {
  const obj = unwrapShareObject(raw)
  if (!obj || typeof obj.opened !== 'boolean') return undefined
  return {
    opened: obj.opened,
    ...(obj.launch_requested === true ? { launch_requested: true } : {}),
    ...(typeof obj.path === 'string' && obj.path ? { path: obj.path } : {}),
  }
}

export interface ShareErrorInfo {
  status?: number
  reason_code?: string
  error_code?: string
  guidance?: string
  message?: string
  retryable?: boolean
  config?: LocalShareConfig
}

export function parseShareErrorPayload(err: unknown): ShareErrorInfo {
  const e = err as {
    status?: number
    message?: string
    response?: { status?: number; data?: Record<string, unknown> }
    data?: Record<string, unknown>
  }
  const status = e?.response?.status ?? e?.status
  const envelope = (e?.response?.data ?? e?.data) as Record<string, unknown> | undefined
  const nestedData = envelope?.data
  const unwrapped = unwrapShareObject(nestedData)
  const validConfig = parseLocalShareConfig(nestedData)

  const errorCode =
    (typeof envelope?.error_code === 'string' && envelope.error_code) ||
    (typeof envelope?.reason_code === 'string' && envelope.reason_code) ||
    (typeof unwrapped?.error_code === 'string' && unwrapped.error_code) ||
    undefined
  const guidance =
    (typeof envelope?.guidance === 'string' && envelope.guidance) ||
    (typeof unwrapped?.guidance === 'string' && unwrapped.guidance) ||
    validConfig?.guidance ||
    undefined
  const message =
    guidance ||
    (typeof envelope?.message === 'string' && envelope.message) ||
    (typeof unwrapped?.message === 'string' && unwrapped.message) ||
    (typeof e?.message === 'string' && e.message) ||
    undefined

  return {
    ...(status !== undefined ? { status } : {}),
    ...(typeof envelope?.reason_code === 'string' ? { reason_code: envelope.reason_code } : {}),
    ...(errorCode ? { error_code: errorCode } : {}),
    ...(guidance ? { guidance } : {}),
    ...(message ? { message } : {}),
    ...(typeof envelope?.retryable === 'boolean' ? { retryable: envelope.retryable } : {}),
    ...(validConfig ? { config: validConfig } : {}),
  }
}

export function parseLocalShareMountResult(raw: unknown): LocalShareMountResult | undefined {
  const obj = unwrapShareObject(raw)
  if (!obj || typeof obj.mounted !== 'boolean') return undefined
  return {
    mounted: obj.mounted,
    ...(typeof obj.path === 'string' && obj.path ? { path: obj.path } : {}),
    ...(typeof obj.vip === 'string' && obj.vip ? { vip: obj.vip } : {}),
    ...(typeof obj.share_name === 'string' && obj.share_name ? { share_name: obj.share_name } : {}),
    ...(typeof obj.url === 'string' && obj.url ? { url: obj.url } : {}),
    ...(typeof obj.backend === 'string' && obj.backend ? { backend: obj.backend } : {}),
    ...(typeof obj.error_code === 'string' && obj.error_code ? { error_code: obj.error_code } : {}),
    ...(typeof obj.guidance === 'string' && obj.guidance ? { guidance: obj.guidance } : {}),
  }
}

export function parseLocalShareMountsResult(raw: unknown): LocalShareMountEntry[] | undefined {
  let list: unknown
  if (Array.isArray(raw)) {
    list = raw
  } else {
    const obj = unwrapShareObject(raw)
    if (!obj) return undefined
    if (Array.isArray(obj.items)) {
      list = obj.items
    } else if (Array.isArray(obj.mounts)) {
      list = obj.mounts
    } else {
      return undefined
    }
  }
  const entries: LocalShareMountEntry[] = []
  for (const item of list as unknown[]) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const rec = item as Record<string, unknown>
    if (typeof rec.vip !== 'string' || !rec.vip.trim()) continue
    if (typeof rec.path !== 'string' || !rec.path.trim()) continue
    entries.push({
      vip: rec.vip,
      share_name: typeof rec.share_name === 'string' && rec.share_name.trim() ? rec.share_name : 'MyNetShare',
      path: rec.path,
      ...(typeof rec.backend === 'string' && rec.backend ? { backend: rec.backend } : {}),
    })
  }
  return entries
}

export function parseLocalShareUnmountResult(raw: unknown): LocalShareUnmountResult | undefined {
  const obj = unwrapShareObject(raw)
  if (!obj || typeof obj.unmounted !== 'boolean') return undefined
  return {
    unmounted: obj.unmounted,
    ...(typeof obj.path === 'string' && obj.path ? { path: obj.path } : {}),
    ...(typeof obj.vip === 'string' && obj.vip ? { vip: obj.vip } : {}),
    ...(typeof obj.share_name === 'string' && obj.share_name ? { share_name: obj.share_name } : {}),
    ...(typeof obj.error_code === 'string' && obj.error_code ? { error_code: obj.error_code } : {}),
    ...(typeof obj.guidance === 'string' && obj.guidance ? { guidance: obj.guidance } : {}),
  }
}

export const peerSessionService = {
  // ===== Cloud Signaling (M3 / M4) =====

  async openShare(payload: {
    source_node_id: string | number
    target_node_id: string | number
    share_name?: string
  }): Promise<ShareSessionResponse> {
    const res = await api.post('/peer-sessions/share/open', {
      source_node_id: Number(payload.source_node_id),
      target_node_id: Number(payload.target_node_id),
      ...(payload.share_name ? { share_name: payload.share_name } : {}),
    })
    return res.data.data
  },

  async listAvailablePeerShares(sourceNodeId?: string | number): Promise<AvailablePeerShare[]> {
    const params = sourceNodeId ? { source_node_id: Number(sourceNodeId) } : undefined
    const res = await api.get('/peer-sessions/share/available', ...(params ? [{ params }] : []))
    const shares = res.data?.data?.shares
    return Array.isArray(shares) ? (shares as AvailablePeerShare[]) : []
  },

  async reportLocalShareStatus(payload: {
    node_id: string | number
    running: boolean
    allow_friends?: boolean
    share_name?: string
    port?: number
  }): Promise<void> {
    await api.put('/peer-sessions/share/status', {
      node_id: Number(payload.node_id),
      running: payload.running,
      ...(payload.allow_friends !== undefined ? { allow_friends: payload.allow_friends } : {}),
      ...(payload.share_name ? { share_name: payload.share_name } : {}),
      ...(payload.port !== undefined ? { port: payload.port } : {}),
    })
  },

  async requestRemoteDesktop(payload: {
    source_node_id: string | number
    target_node_id: string | number
    message?: string
  }): Promise<RemoteDesktopSession> {
    const res = await api.post('/peer-sessions/remote/request', {
      source_node_id: Number(payload.source_node_id),
      target_node_id: Number(payload.target_node_id),
      ...(payload.message ? { message: payload.message } : {}),
    })
    return res.data.data
  },

  async listIncomingRemote(): Promise<{
    pending: RemoteDesktopSession[]
    active: RemoteDesktopSession[]
  }> {
    const res = await api.get('/peer-sessions/remote/incoming')
    return res.data.data || { pending: [], active: [] }
  },

  async getRemoteDesktopSession(sessionId: string): Promise<RemoteDesktopSession> {
    const res = await api.get(`/peer-sessions/remote/${encodeURIComponent(sessionId)}`)
    return res.data.data
  },

  async respondRemoteDesktop(
    sessionId: string,
    action: 'approve' | 'reject' | 'end',
    reason?: string
  ): Promise<RemoteDesktopSession> {
    const res = await api.post(`/peer-sessions/remote/${encodeURIComponent(sessionId)}/respond`, {
      action,
      ...(reason ? { reason } : {}),
    })
    return res.data.data
  },

  // ===== Local Daemon API (M3 / M4) =====

  async getLocalShareConfig(): Promise<LocalShareConfig> {
    const res = await localHttp.get('/share/config')
    const parsed = parseLocalShareConfig(shareResponseData(res.data))
    if (!parsed) {
      throw new Error('共享目录配置返回格式异常')
    }
    return parsed
  },

  async updateLocalShareConfig(payload: {
    writable?: boolean
    allowed_ips?: string[]
    path?: string
    share_name?: string
    enabled?: boolean
    allow_friends?: boolean
  }): Promise<LocalShareConfig> {
    const res = await localHttp.put('/share/config', payload)
    const parsed = parseLocalShareConfig(shareResponseData(res.data))
    if (!parsed) {
      throw new Error('保存共享目录配置返回格式异常')
    }
    return parsed
  },

  async toggleLocalShareServe(action: 'start' | 'stop', vip?: string): Promise<LocalShareConfig> {
    const res = await localHttp.post('/share/serve', {
      action,
      ...(vip ? { vip } : {}),
    })
    const parsed = parseLocalShareConfig(shareResponseData(res.data))
    if (!parsed) {
      throw new Error('操作共享服务返回格式异常')
    }
    return parsed
  },

  async openLocalShareDir(): Promise<LocalShareOpenResult> {
    const res = await localHttp.post('/share/open')
    const parsed = parseLocalShareOpenResult(shareResponseData(res.data))
    if (!parsed) {
      throw new Error('打开共享目录返回格式异常')
    }
    return parsed
  },

  async mountPeerShare(payload: {
    vip: string
    share_name?: string
    username?: string
    password?: string
  }): Promise<LocalShareMountResult> {
    const res = await localHttp.post('/share/mount', payload, { timeout: 120000 })
    const parsed = parseLocalShareMountResult(shareResponseData(res.data))
    if (!parsed) {
      throw new Error('挂载共享目录返回格式异常')
    }
    return parsed
  },

  async listMountedPeerShares(): Promise<LocalShareMountEntry[]> {
    const res = await localHttp.get('/share/mounts')
    const parsed = parseLocalShareMountsResult(shareResponseData(res.data))
    if (!parsed) {
      throw new Error('获取已挂载共享列表返回格式异常')
    }
    return parsed
  },

  async unmountPeerShare(payload: {
    vip?: string
    share_name?: string
    path?: string
  }): Promise<LocalShareUnmountResult> {
    const res = await localHttp.post('/share/unmount', payload, { timeout: 30000 })
    const parsed = parseLocalShareUnmountResult(shareResponseData(res.data))
    if (!parsed) {
      throw new Error('推出共享目录返回格式异常')
    }
    return parsed
  },

  async getLocalRemoteDesktopStatus(): Promise<LocalRemoteDesktopResult> {
    const res = await localHttp.get('/remote-desktop/status')
    return ((res.data as { data?: LocalRemoteDesktopResult }).data || {}) as LocalRemoteDesktopResult
  },

  async startLocalRemoteDesktop(payload: {
    peer_vip?: string
    session_id?: string
    port?: number
  }): Promise<LocalRemoteDesktopResult> {
    const res = await localHttp.post('/remote-desktop/start', payload)
    return ((res.data as { data?: LocalRemoteDesktopResult }).data || {}) as LocalRemoteDesktopResult
  },

  async stopLocalRemoteDesktop(sessionId?: string): Promise<LocalRemoteDesktopResult> {
    const res = await localHttp.post('/remote-desktop/stop', {
      ...(sessionId ? { session_id: sessionId } : {}),
    })
    return ((res.data as { data?: LocalRemoteDesktopResult }).data || {}) as LocalRemoteDesktopResult
  },

  async openNativeRemoteDesktop(payload: {
    vip: string
    port?: number
    protocol?: string
  }): Promise<LocalRemoteDesktopResult> {
    const res = await localHttp.post('/remote-desktop/open', payload)
    return ((res.data as { data?: LocalRemoteDesktopResult }).data || {}) as LocalRemoteDesktopResult
  },
}
