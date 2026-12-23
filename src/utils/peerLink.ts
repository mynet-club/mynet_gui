import {
  CONNECTION_STATUS_META,
  normalizeConnectionStatus,
  resolveSnapshotConnectionPresence,
} from './nodePresence'

export function peerLink(raw: unknown): string {
  const status = normalizeConnectionStatus(raw)
  return CONNECTION_STATUS_META[status].label
}

export function snapshotLink(row: Record<string, unknown> | null, now = Date.now()): string {
  const presence = resolveSnapshotConnectionPresence(row, { nowMs: now })
  return CONNECTION_STATUS_META[presence.connectionStatus].label
}
