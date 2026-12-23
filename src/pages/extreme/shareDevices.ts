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

export type FriendFilter = 'all' | DeviceStatus
export function friendPage<T>(items: T[], filter: FriendFilter, page: number, status: (item: T) => DeviceStatus) {
  const counts = { all: items.length, online: 0, offline: 0, unmanaged: 0, unknown: 0 }
  const filtered = items.filter(item => {
    const state = status(item)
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
