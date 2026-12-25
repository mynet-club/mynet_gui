export type RequestKind = 'xfer_request' | 'friend_request' | 'node_route_request'
export interface RequestItem {
  id: string
  type: RequestKind
  status: 'pending' | 'accepted' | 'rejected'
  summary: string
  unread: boolean
  expires_at: number | null
}
export interface RequestSummary {
  user_id: string
  tenant_id: string
  node_id: string
  latest_cursor: string
  latest_items: RequestItem[]
  unread_count: number
  pending_xfer_count: number
  pending_route_count: number
  pending_friend_count: number
}

export function inboxView(summary: RequestSummary, now: number) {
  const items = summary.latest_items.filter(i => !i.expires_at || i.expires_at > now)
  const expired = summary.latest_items.filter(i => i.expires_at && i.expires_at <= now)
  const groups = [
    { type: 'xfer_request', label: '文件快传', count: summary.pending_xfer_count },
    { type: 'node_route_request', label: '设备组网', count: summary.pending_route_count },
    { type: 'friend_request', label: '好友申请', count: summary.pending_friend_count },
  ] as const
  const pending = groups.map(g => ({ ...g, count: g.count - expired.filter(i => i.type === g.type).length }))
    .filter(g => g.count > 0)
  const unread = Math.max(0, summary.unread_count - expired.filter(i => i.unread).length)
  const count = pending.reduce((n, g) => n + g.count, 0)
  return { items, pending, unread, count }
}

export function requestTarget(type: RequestKind, stamp: string) {
  if (type === 'node_route_request') return { name: 'extreme-home', query: { pairing: stamp } }
  return { name: 'social-friends', query: { tab: type === 'friend_request' ? 'requests' : 'friends', inbox: stamp, kind: type } }
}
