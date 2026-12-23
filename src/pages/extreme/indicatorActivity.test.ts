import { expect, it } from 'vitest'
import { changedPeers, heartbeatAdvanced, type TrafficSample } from './indicatorActivity'

it('only pulses the peer with growing counters in the same process', () => {
  const sample: TrafficSample = { node_id: 'A', pid: 5, counters: { B: [1, 2], C: [3, 4] } }
  const next: TrafficSample = { ...sample, counters: { B: [1, 3], C: [3, 4] } }
  expect(changedPeers(undefined, sample, 'A')).toEqual([])
  expect(changedPeers(sample, sample, 'A')).toEqual([])
  expect(changedPeers(sample, next, 'A')).toEqual(['B'])
  expect(changedPeers(next, sample, 'A')).toEqual([])
  expect(changedPeers(sample, next, 'X')).toEqual([])
  expect(changedPeers(sample, { ...next, pid: 9 }, 'A')).toEqual([])
  expect(changedPeers(sample, { ...next, counters: { C: [5, 4] } }, 'A')).toEqual(['C'])
})
it('requires a new real heartbeat for the same device', () => {
  const prev = { nodeId: 'A', deviceStatus: 'online' as const, lastHeartbeatAt: 90, managementSupported: true }
  const next = { ...prev, lastHeartbeatAt: 100 }
  expect(heartbeatAdvanced(prev, next, 101)).toBe(true)
  expect(heartbeatAdvanced(prev, prev, 101)).toBe(false)
  expect(heartbeatAdvanced(prev, next, 300)).toBe(false)
  expect(heartbeatAdvanced(prev, { ...next, deviceStatus: 'offline' }, 101)).toBe(false)
  expect(heartbeatAdvanced(prev, { ...next, nodeId: 'B' }, 101)).toBe(false)
})
