export function linkedPeerIds(pairs: Array<{ node_id: string | number; target_node_id: string | number }> | undefined, localId: string) {
  const peers = new Set<string>()
  if (localId && Array.isArray(pairs)) {
    for (const pair of pairs) {
      const a = String(pair?.node_id ?? '')
      const b = String(pair?.target_node_id ?? '')
      if (!a || !b || a === b) continue
      if (a === localId) peers.add(b)
      if (b === localId) peers.add(a)
    }
  }
  return peers
}
