import { expect, it } from 'vitest'
import { friendPage, friendRows, shareGroups } from './shareDevices'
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

it('keeps configured friends and marks only locally paired devices as linked', () => {
  const devices = [
    { ...device(1), isLocal: true },
    { ...device(2, '甲'), ownerId: '10' },
    { ...device(3, '甲'), ownerId: '10' },
    { ...device(4, '乙'), ownerId: '20' },
    { ...device(5, '其他配置'), ownerId: '30' },
  ]
  const groups = [
    { friend_id: 10, friend_name: '甲原名', friend_alias: '甲别名' },
    { friend_id: 20, friend_name: '乙' },
  ]
  const result = friendRows(devices, groups, [
    { node_id: '2', target_node_id: '1' },
    { node_id: '1', target_node_id: '3' },
    { node_id: '4', target_node_id: '6' },
    { node_id: '5', target_node_id: '1' },
  ], '1')

  expect(result).toEqual([
    devices[1], devices[2],
    { id: 'friend:20', name: '乙', emptyFriend: true },
  ])
})

it('retains zero-device and unpaired friends as empty rows', () => {
  expect(friendRows([], [
    { friend_id: 10, friend_name: '零设备' },
    { friend_id: 20, friend_alias: '尚未建联' },
  ], [], '1')).toEqual([
    { id: 'friend:10', name: '零设备', emptyFriend: true },
    { id: 'friend:20', name: '尚未建联', emptyFriend: true },
  ])
  expect(friendRows([{ ...device(2, '甲'), ownerId: '10' }],
    [{ friend_id: 10, friend_name: '甲' }], undefined, '1')).toEqual([
    { id: 'friend:10', name: '甲', emptyFriend: true },
  ])
})

it('keeps empty friend rows in all pagination without assigning device states', () => {
  const rows = friendRows([], Array.from({ length: 11 }, (_, i) => ({
    friend_id: i + 1, friend_name: '好友' + (i + 1),
  })), [], '1')
  const status = (row: (typeof rows)[number]) => 'emptyFriend' in row ? null : 'online' as const
  const all = friendPage(rows, 'all', 2, status)
  expect(all.items).toHaveLength(1)
  expect(all.items[0]).toEqual({ id: 'friend:11', name: '好友11', emptyFriend: true })
  expect(all.counts).toEqual({ all: 11, online: 0, offline: 0, unmanaged: 0, unknown: 0 })
  expect(friendPage(rows, 'online', 1, status).items).toEqual([])
  expect(friendPage(rows, 'online', 1, status).counts).toEqual(all.counts)
})
