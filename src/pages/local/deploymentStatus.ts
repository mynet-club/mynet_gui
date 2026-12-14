// A status flag without a recent heartbeat cannot establish that a device is in use.
export function deploymentStatus(node: Record<string, unknown>, now = Date.now()) {
  const raw = node.last_heartbeat_at ?? node.last_seen
  const seen = typeof raw === 'string' ? Date.parse(raw) : NaN
  const checked = typeof node.checked_at === 'string' ? Date.parse(node.checked_at) : now
  const age = checked - seen
  if (!Number.isFinite(age) || age < 0) return 'unknown'
  const online = node.node_status != null
    ? Number(node.node_status) === 2
    : node.status === 'online' || node.online === true
  if (online && age <= 180_000) return 'online'
  return age > 180_000 || node.online === false || node.status === 'offline' ? 'offline' : 'unknown'
}
