import { api } from '../api'
import { localHttp } from '../local/localApi'
import { isLocalMode } from '../../config/localMode'

const headers = { 'X-MyNet-Xfer': '1' }

async function command<T>(op: string, body: object = {}): Promise<T> {
  const { data } = await localHttp.post('/xfer/' + op, body, { headers })
  return data.data as T
}

export interface XferPublicKey {
  verifying_key_hex: string
  algorithm: string
  proto_ver: number
  default_port: number
}

export interface XferSignedTicket {
  payload_json: string
  sig_ed25519_b64: string
  verifying_key_hex: string
}

export interface XferRequestRecord {
  request_id: string
  status: 'pending' | 'approved' | 'ready' | 'rejected' | 'cancelled' | 'expired'
  sender_user_id: string
  sender_user_name: string
  sender_node_id: string
  sender_node_name: string
  receiver_user_id: string
  receiver_node_id: string
  receiver_node_name: string
  receiver_vip: string
  receiver_port: number | null
  manifest_digest: string
  max_files: number
  max_bytes: number
  preview_names: string[]
  message: string
  ticket: XferSignedTicket | null
  expires_at: string | null
  expires_in: number
  reject_reason: string | null
}

export interface XferLocalFileInput {
  rel_path: string
  id: string
}

export interface XferPreparedManifest {
  manifest_digest: string
  total_files: number
  total_bytes: number
  preview_names: string[]
}

export interface XferIdentityInfo {
  node_id: string
  cert_sha256: string
  listen_addr: string
  listen_port: number
}

export type XferSessionState =
  | 'pending'
  | 'running'
  | 'paused'
  | 'completed'
  | 'cancelled'
  | 'failed'

export interface XferTaskSummary {
  session_id: string
  direction: 'send' | 'receive' | string
  state: XferSessionState
  total_files: number
  committed_files: number
  total_bytes: number
  transferred_bytes: number
  bytes_per_sec: number
  downloads?: string[]
  error: string | null
}

export interface XferErrorInfo {
  status?: number
  errorCode?: string
  message: string
}

export function parseXferError(err: unknown): XferErrorInfo {
  const e = err as {
    message?: string
    response?: {
      status?: number
      data?: { message?: string; error_code?: string }
    }
  }
  const status = e?.response?.status
  const errorCode = e?.response?.data?.error_code
  const message =
    e?.response?.data?.message ||
    (typeof e?.message === 'string' && e.message) ||
    (typeof err === 'string' ? err : '文件快传操作失败')
  return {
    ...(status !== undefined ? { status } : {}),
    ...(errorCode ? { errorCode } : {}),
    message,
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let idx = 0
  let val = bytes
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx += 1
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`
}

export const xferService = {
  // ===== Cloud Control Plane API =====

  async createRequest(payload: {
    sender_node_id: string | number
    receiver_node_id: string | number
    sender_cert_sha256: string
    manifest_digest: string
    max_files: number
    max_bytes: number
    preview_names?: string[]
    message?: string
  }): Promise<XferRequestRecord> {
    const res = await api.post('/social/xfer/requests', {
      sender_node_id: String(payload.sender_node_id),
      receiver_node_id: String(payload.receiver_node_id),
      sender_cert_sha256: payload.sender_cert_sha256,
      manifest_digest: payload.manifest_digest,
      max_files: payload.max_files,
      max_bytes: payload.max_bytes,
      ...(payload.preview_names ? { preview_names: payload.preview_names } : {}),
      ...(payload.message ? { message: payload.message } : {}),
    })
    return res.data.data as XferRequestRecord
  },

  async listRequests(): Promise<{
    incoming: XferRequestRecord[]
    outgoing: XferRequestRecord[]
  }> {
    const res = await api.get('/social/xfer/requests')
    const data = res.data?.data || {}
    return {
      incoming: Array.isArray(data.incoming) ? (data.incoming as XferRequestRecord[]) : [],
      outgoing: Array.isArray(data.outgoing) ? (data.outgoing as XferRequestRecord[]) : [],
    }
  },

  async getRequest(requestId: string): Promise<XferRequestRecord> {
    const res = await api.get(`/social/xfer/requests/${encodeURIComponent(requestId)}`)
    return res.data.data as XferRequestRecord
  },

  async approveRequest(
    requestId: string,
    payload: { receiver_port: number; receiver_cert_sha256: string }
  ): Promise<XferRequestRecord> {
    const res = await api.post(`/social/xfer/requests/${encodeURIComponent(requestId)}/approve`, payload)
    return res.data.data as XferRequestRecord
  },

  async markReady(requestId: string): Promise<XferRequestRecord> {
    const res = await api.post(`/social/xfer/requests/${encodeURIComponent(requestId)}/ready`)
    return res.data.data as XferRequestRecord
  },

  async rejectRequest(requestId: string, reason?: string): Promise<XferRequestRecord> {
    const res = await api.post(`/social/xfer/requests/${encodeURIComponent(requestId)}/reject`, {
      ...(reason ? { reason } : {}),
    })
    return res.data.data as XferRequestRecord
  },

  async cancelRequest(requestId: string): Promise<XferRequestRecord> {
    const res = await api.post(`/social/xfer/requests/${encodeURIComponent(requestId)}/cancel`)
    return res.data.data as XferRequestRecord
  },


  async available(): Promise<boolean> {
    if (!isLocalMode()) return false
    try {
      const { data } = await localHttp.get('/xfer/capabilities')
      return data?.data?.protocol === 1
    } catch { return false }
  },

  getIdentity: () => command<XferIdentityInfo>('identity'),

  async stage(files: File[], progress: (bytes: number) => void): Promise<XferLocalFileInput[]> {
    const uploaded: XferLocalFileInput[] = []
    let total = 0
    for (const file of files) {
      let id = ''
      let offset = 0
      do {
        const chunk = file.slice(offset, offset + 4 * 1024 * 1024)
        const { data } = await localHttp.post('/xfer/upload', chunk, {
          headers: { ...headers, 'Content-Type': 'application/octet-stream' },
          params: { name: file.name, offset, id },
        })
        if (!data.data.id || data.data.offset !== offset + chunk.size) throw new Error('暂存文件不完整')
        id = data.data.id
        offset = data.data.offset
        total += chunk.size
        progress(total)
      } while (offset < file.size)
      uploaded.push({ id, rel_path: file.name })
    }
    return uploaded
  },

  prepareManifest: (files: XferLocalFileInput[]) =>
    command<XferPreparedManifest>('manifest', { files: files.map(f => f.id) }),
  acceptTicket: (id: string) => command<string>('accept', { id }),
  queueSend: (id: string, files: XferLocalFileInput[]) =>
    command<void>('queue', { id, files: files.map(f => f.id) }),
  listTasks: () => command<XferTaskSummary[]>('tasks'),
  pause: (id: string) => command<void>('pause', { id }),
  resume: (id: string) => command<void>('resume', { id }),
  cancel: (id: string) => command<void>('cancel', { id }),
  setRateLimit: (rate: number) => command<void>('rate', { rate }),
  download: (id: string, name: string) =>
    localHttp.getUri({ url: '/xfer/download', params: { id, name } }),
}
