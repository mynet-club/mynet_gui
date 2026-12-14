import { describe, expect, it } from 'vitest'
import { deploymentStatus } from './deploymentStatus'

describe('existing node deployment', () => {
  const checked_at = '2026-12-14T10:00:00Z'
  const node = { node_status: 2, checked_at, online: true }
  it('uses the server clock and includes exactly three minutes', () => {
    expect(deploymentStatus({ ...node, last_seen: '2026-12-14T09:57:00Z' }, 0)).toBe('online')
    expect(deploymentStatus({ ...node, last_seen: '2026-12-14T09:56:59Z' })).toBe('offline')
  })
  it.each([undefined, null, 'invalid', '2026-12-14T10:00:01Z'])('does not block uncertain evidence %s', last_seen => {
    expect(deploymentStatus({ ...node, last_seen })).toBe('unknown')
  })
  it('uses fallback heartbeat data but never blocks an explicitly offline node', () => {
    const fallback = { status: 'online', last_heartbeat_at: checked_at }
    expect(deploymentStatus(fallback, Date.parse(checked_at))).toBe('online')
    expect(deploymentStatus({ ...node, node_status: 1, last_seen: checked_at })).not.toBe('online')
  })
})
