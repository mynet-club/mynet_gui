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
  is_same_owner: boolean
  expires_at: string
  expires_in: number
}

export interface LocalShareConfig {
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

function unwrapShareData<T>(raw: unknown): T | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const rec = raw as Record<string, unknown>
  if (typeof rec.stdout === 'string') {
    try {
      return JSON.parse(rec.stdout) as T
    } catch {
      return undefined
    }
  }
  return raw as T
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
    return unwrapShareData<LocalShareConfig>((res.data as { data?: unknown }).data) || {
      enabled: false,
      allow_friends: true,
      path: '~/MyNet 共享',
      share_name: 'MyNetShare',
      username: 'mynetshare',
      running: false,
    }
  },

  async updateLocalShareConfig(payload: {
    path?: string
    share_name?: string
    enabled?: boolean
    allow_friends?: boolean
  }): Promise<LocalShareConfig> {
    const res = await localHttp.put('/share/config', payload)
    return unwrapShareData<LocalShareConfig>((res.data as { data?: unknown }).data) as LocalShareConfig
  },

  async toggleLocalShareServe(action: 'start' | 'stop', vip?: string): Promise<LocalShareConfig> {
    const res = await localHttp.post('/share/serve', {
      action,
      ...(vip ? { vip } : {}),
    })
    return unwrapShareData<LocalShareConfig>((res.data as { data?: unknown }).data) as LocalShareConfig
  },

  async openLocalShareDir(): Promise<{ opened?: boolean; path?: string }> {
    const res = await localHttp.post('/share/open')
    return unwrapShareData<{ opened?: boolean; path?: string }>((res.data as { data?: unknown }).data) || {}
  },

  async mountPeerShare(payload: {
    vip: string
    share_name?: string
    username?: string
    password?: string
  }): Promise<{ mounted?: boolean; url?: string; error_code?: string; guidance?: string }> {
    const res = await localHttp.post('/share/mount', payload)
    return ((res.data as { data?: Record<string, unknown> }).data || {}) as {
      mounted?: boolean
      url?: string
      error_code?: string
      guidance?: string
    }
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
