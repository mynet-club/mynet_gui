import type { DeviceStatus } from '../../utils/nodePresence'
import type { ExtremeDevice } from './extremePresets'

export function shareGroups(devices: ExtremeDevice[], localIP: string, saved: string[]) {
  const groups = new Map<string, {owner: string; devices: ExtremeDevice[]}>()
  const seen = new Set<string>()
  for (const device of devices) {
    const ip = device.vip.split('/')[0]?.trim() || ''
    if (device.isLocal || device.unverified || device.bound === false || ip === localIP || seen.has(ip)) continue
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || ip.split('.').some(x => Number(x) > 255) || ip === '0.0.0.0') continue
    const owner = device.isFriend ? device.ownerName || '好友' : '自己'
    const key = device.isFriend ? 'friend:' + (device.ownerId || owner) : 'self'
    if (!groups.has(key)) groups.set(key, { owner, devices: [] })
    groups.get(key)!.devices.push({ ...device, vip: ip })
    seen.add(ip)
  }
  const result = Array.from(groups, ([key, group]) => ({
    key, owner: group.owner, items: group.devices.map(d => ({ name: d.name, ip: d.vip, online: d.online })),
  }))
  const missing = saved.filter(ip => !seen.has(ip))
  if (missing.length) result.push({
    key: 'missing', owner: '已授权 · 当前不在列表',
    items: missing.map(ip => ({ name: '未识别设备', ip, online: false })),
  })
  return result
}

type FriendGroup = { friend_id: string | number; friend_alias?: string; friend_name?: string }
type Pair = { node_id: string | number; target_node_id: string | number }

export function friendRows(devices: ExtremeDevice[], groups: FriendGroup[], pairs: Pair[] | undefined, localId: string) {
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
  const owners = new Map<string, string>()
  for (const group of groups) {
    const id = String(group?.friend_id ?? '')
    if (id) owners.set(id, group.friend_alias || group.friend_name || '好友')
  }
  const linked = devices.filter(d => d.isFriend && d.ownerId && owners.has(d.ownerId) && peers.has(d.id))
  for (const d of linked) owners.delete(d.ownerId!)
  return [...linked, ...Array.from(owners, ([id, name]) => ({
    id: 'friend:' + id, name, emptyFriend: true as const,
  }))]
}

export type FriendFilter = 'all' | DeviceStatus
export function friendPage<T>(items: T[], filter: FriendFilter, page: number, status: (item: T) => DeviceStatus | null) {
  const counts = { all: items.length, online: 0, offline: 0, unmanaged: 0, unknown: 0 }
  const filtered = items.filter(item => {
    const state = status(item)
    if (state === null) return filter === 'all'
    counts[state]++
    return filter === 'all' || filter === state
  })
  const pages = Math.max(1, Math.ceil(filtered.length / 10))
  const current = Math.max(1, Math.min(page, pages))
  return {
    counts,
    items: filtered.slice((current - 1) * 10, current * 10), pages, current, total: filtered.length,
  }
}
