import type { DevicePresence } from '../../utils/nodePresence'

export interface TrafficSample {
  node_id: string
  pid: number
  counters: Record<string, [number, number]> | null
}

export function changedPeers(before: TrafficSample | undefined, now: TrafficSample, observer: string) {
  const changed: string[] = []
  if (!observer || !before?.counters || !now?.counters || !now.pid ||
      before.pid !== now.pid || before.node_id !== observer || now.node_id !== observer) return changed
  for (const [id, pair] of Object.entries(now.counters)) {
    const old = before.counters[id]
    if (!old || ![...old, ...pair].every(n => Number.isSafeInteger(n) && n >= 0)) continue
    if (pair[0] < old[0] || pair[1] < old[1]) continue
    if (pair[0] > old[0] || pair[1] > old[1]) changed.push(id)
  }
  return changed
}

export function heartbeatAdvanced(prev: DevicePresence, next: DevicePresence, now: number) {
  const t = next.lastHeartbeatAt
  return next.deviceStatus === 'online' && prev.nodeId === next.nodeId &&
    prev.lastHeartbeatAt != null && t != null && t > prev.lastHeartbeatAt &&
    t <= now + 5 && now - t <= 180
}
