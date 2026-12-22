export function peerLink(raw: unknown) {
  const value = String(raw ?? '').trim().toLowerCase()
  if (['direct', 'direct_ipv4', 'direct_ipv6', 'dual_stack', 'p2p'].includes(value)) return '直连'
  if (value === 'relay' || value === 'derp') return '中继'
  return '未连接'
}

export function snapshotLink(row: Record<string, unknown> | null, now = Date.now()) {
  if (row?.online !== true) return '未连接'
  const age = now - Date.parse(String(row.seen_at || ''))
  return age >= 0 && age <= 75000 ? peerLink(row.conn_type) : '未连接'
}
