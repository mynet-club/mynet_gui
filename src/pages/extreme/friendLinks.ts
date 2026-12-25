import type { RouteDataResponse } from '../../types'
import type { AvailablePeerShare } from '../../services/peer/peerSessionService'

function normId(id: unknown) {
  if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) return String(id)
  return typeof id === 'string' && /^[1-9]\d*$/.test(id) ? id : undefined
}

// Relationships are per configuration pair. An enabled route is not a reachability check.
export function linkState(data: RouteDataResponse | undefined, source: string, target: string) {
  const src = normId(source)
  const tgt = normId(target)
  if (!data || !src || !tgt || src === tgt) return 'unknown'
  const pairs = data.connected_pairs
  const sent = data.requests?.sent
  const pending = data.requests?.pending
  if (!Array.isArray(pairs)) return 'unknown'
  if (
    pairs.some((p) => {
      const a = normId(p?.node_id)
      const b = normId(p?.target_node_id)
      return (a === src && b === tgt) || (a === tgt && b === src)
    })
  )
    return 'linked'
  if (!Array.isArray(sent) || !Array.isArray(pending)) return 'unknown'
  if (
    sent.some(
      (r) =>
        r?.status === 'pending' && normId(r.source_node_id) === src && normId(r.target_node_id) === tgt,
    )
  )
    return 'sent'
  if (
    pending.some(
      (r) =>
        r?.status === 'pending' && normId(r.source_node_id) === tgt && normId(r.target_node_id) === src,
    )
  )
    return 'received'
  if (
    pairs.some((p) => !normId(p?.node_id) || !normId(p?.target_node_id)) ||
    [...sent, ...pending].some((r) => !normId(r?.source_node_id) || !normId(r?.target_node_id))
  )
    return 'unknown'
  return 'available'
}

export function allowedShare(
  data: RouteDataResponse | undefined,
  local: string,
  shares: AvailablePeerShare[],
  id: string,
  vip: string,
) {
  if (!vip || linkState(data, local, id) !== 'linked') return
  return shares.find(
    (s) =>
      normId(s?.node_id) === id &&
      s.vip === vip &&
      s.running === true &&
      s.is_friend === true &&
      s.allow_friends === true &&
      s.protocol === 'smb' &&
      s.share_name?.trim(),
  )
}

// Recheck the exact pair after confirmation, using the latest route snapshot.
export function friendRequest(
  data: RouteDataResponse,
  local: string,
  source: string,
  peer: { id: string; ownerId?: string },
  eligible: string[],
) {
  if (
    !normId(peer.ownerId) ||
    source === local ||
    !eligible.includes(source) ||
    linkState(data, local, peer.id) !== 'linked' ||
    linkState(data, source, peer.id) !== 'available'
  )
    return
  return { source_node_id: source, target_node_id: peer.id, target_user_id: peer.ownerId!, message: '' }
}

export function matchingSession(
  local: string,
  target: { id: string; vip: string; shareName?: string },
  session: {
    source_node_id: string
    target_node_id: string
    vip: string
    share_name: string
    protocol: string
  },
) {
  return (
    !!target.shareName &&
    normId(session.source_node_id) === local &&
    normId(session.target_node_id) === target.id &&
    session.vip === target.vip &&
    session.share_name === target.shareName &&
    session.protocol === 'smb'
  )
}
