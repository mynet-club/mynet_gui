import { expect, it } from 'vitest'
import { friendPage, shareGroups } from './shareDevices'
import type { ExtremeDevice } from './extremePresets'

function device(id: number, ownerName = ''): ExtremeDevice {
  return { id: String(id), name: '设备' + id, isLocal: id === 1, vip: '10.0.0.' + id, online: id % 2 === 0,
    isFriend: !!ownerName, ownerName, os: '', isExitCandidate: false }
}

it('groups verified peers, deduplicates IPs, and keeps unavailable grants removable', () => {
  const groups = shareGroups([device(1), device(2), device(3, '孙鹏'), device(4, '孙鹏'), device(5, '笑南'),
    device(3, '孙鹏'), { ...device(6), unverified: true }, { ...device(7), bound: false }],
  '10.0.0.1', ['10.0.0.3', '10.0.0.8'])
  expect(groups.map(g => [g.owner, g.items.map(i => i.ip)])).toEqual([
    ['自己', ['10.0.0.2']], ['孙鹏', ['10.0.0.3', '10.0.0.4']], ['笑南', ['10.0.0.5']],
    ['已授权 · 当前不在列表', ['10.0.0.8']],
  ])
})

it('filters before pagination and clamps after device counts change', () => {
  const devices = Array.from({ length: 23 }, (_, i) => device(i + 2, '好友'))
  const online = (d: ExtremeDevice) => d.online ? 'online' as const : 'offline' as const
  expect(friendPage(devices, 'all', 1, online).items).toHaveLength(10)
  expect(friendPage(devices, 'all', 3, online).items).toHaveLength(3)
  const last = friendPage(devices, 'online', 3, online)
  expect(last.counts).toEqual({ all: 23, online: 12, offline: 11, unknown: 0, unmanaged: 0 })
  expect(last.current).toBe(2)
  expect(last.items).toHaveLength(2)
  expect(friendPage(devices, 'offline', 2, online).items.map(d => d.id)).toEqual(['23'])
  expect(friendPage([], 'all', 1, online).items).toEqual([])
})

it('excludes unmanaged and unknown devices from offline counts', () => {
  const states = ['offline', 'unmanaged', 'unknown'] as const
  const result = friendPage([...states], 'offline', 1, state => state)
  expect(result.items).toEqual(['offline'])
  expect(result.counts).toEqual({ all: 3, online: 0, offline: 1, unmanaged: 1, unknown: 1 })
})
