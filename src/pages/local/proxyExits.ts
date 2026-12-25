import { peerDisplayName, type NodeNameSource } from '../../utils/nodeDisplay'

export interface FriendGroup {
  friend_alias?: string
  friend_name?: string
  nodes?: { id?: string | number; node_id?: string | number; name?: string; vpn_ip?: string }[]
}

type Peer = Parameters<typeof peerDisplayName>[0]

export function mergeExitPeers(peers: Peer[], names: NodeNameSource, local: string, linked: Set<string>, groups: FriendGroup[]) {
  const byId = new Map<string, Peer>()
  const self = new Set([local, ...peers.filter(p => p.is_self).map(p => String(p.node_id))])
  for (const p of peers) {
    const id = String(p.node_id || '').trim()
    if (!id || self.has(id) || (p.overlay?.endsWith('.0') && !linked.has(id))) continue
    byId.set(id, p)
  }
  for (const id of linked) {
    if (id && !self.has(id) && !byId.has(id)) byId.set(id, { node_id: id })
  }
  for (const group of groups) {
    if (!Array.isArray(group?.nodes)) continue
    for (const node of group.nodes) {
      const id = String(node?.id ?? node?.node_id ?? '')
      const peer = byId.get(id)
      if (!peer) continue
      const owner = group.friend_alias || group.friend_name || '好友'
      const name = node.name || peerDisplayName(peer, names)
      byId.set(id, { node_id: id, node_name: `${owner} · ${name}`, overlay: peer.overlay || node.vpn_ip || '' })
    }
  }
  return Array.from(byId, ([value, peer]) => {
    const ip = peer.overlay || ''
    const name = peerDisplayName(peer, names)
    return { value, name, ip, label: ip ? `${name} · ${ip}` : name }
  })
}
