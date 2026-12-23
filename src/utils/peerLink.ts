import {
  CONNECTION_STATUS_META,
  normalizeConnectionStatus,
  resolveSnapshotConnectionPresence,
} from './nodePresence'

export function peerLink(raw: unknown): string {
  const status = normalizeConnectionStatus(raw)
  if (status === 'direct') return CONNECTION_STATUS_META.direct.label
  if (status === 'relay') return CONNECTION_STATUS_META.relay.label
  if (status === 'connecting') return CONNECTION_STATUS_META.connecting.label
  return CONNECTION_STATUS_META.disconnected.label
}

export function snapshotLink(row: Record<string, unknown> | null, now = Date.now()): string {
  const presence = resolveSnapshotConnectionPresence(row, { nowMs: now })
  if (presence.connectionStatus === 'unknown') {
    return CONNECTION_STATUS_META.disconnected.label
  }
  return CONNECTION_STATUS_META[presence.connectionStatus].label
}
