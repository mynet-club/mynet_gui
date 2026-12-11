import { api } from '../api'

export interface PairingCodeResponse {
  code: string
  node_id: string
  node_name: string
  expires_at: string
  expires_in: number
}

export interface PairingRequestItem {
  id: number | string
  source_node_id: number | string
  source_node_name?: string
  source_user_id: number | string
  source_user_name?: string
  target_node_id: number | string
  target_node_name?: string
  target_user_id: number | string
  target_user_name?: string
  status: string
  request_message?: string
  created_at?: string
  expired_at?: string
}

export interface PairingSettings {
  outbound_used: number
  outbound_limit: number
  max_outbound_limit: number
}

export const pairingService = {
  async createCode(nodeId: string | number, renew = false): Promise<PairingCodeResponse> {
    const res = await api.post('/pairing/codes', {
      node_id: Number(nodeId),
      renew,
    })
    return res.data.data
  },

  async createRequest(payload: {
    code: string
    source_node_id: string | number
    message?: string
  }): Promise<{
    request_id: string
    source_node_id: string
    target_node_id: string
    target_node_name: string
    target_user_id: string
    status: string
    expires_at?: string
  }> {
    const res = await api.post('/pairing/requests', {
      code: payload.code.trim(),
      source_node_id: Number(payload.source_node_id),
      ...(payload.message ? { message: payload.message } : {}),
    })
    return res.data.data
  },

  async listRequests(): Promise<{
    incoming: PairingRequestItem[]
    outgoing: PairingRequestItem[]
  }> {
    const res = await api.get('/pairing/requests')
    return res.data.data || { incoming: [], outgoing: [] }
  },

  async respondRequest(
    requestId: string | number,
    action: 'accept' | 'reject',
    reason?: string
  ): Promise<unknown> {
    const res = await api.post(`/pairing/requests/${requestId}/respond`, {
      action,
      ...(reason ? { reason } : {}),
    })
    return res.data.data
  },

  async getSettings(): Promise<PairingSettings> {
    const res = await api.get('/pairing/settings')
    return res.data.data
  },

  async updateSettings(outboundLimit: number): Promise<PairingSettings> {
    const res = await api.put('/pairing/settings', {
      outbound_limit: outboundLimit,
    })
    return res.data.data
  },
}
