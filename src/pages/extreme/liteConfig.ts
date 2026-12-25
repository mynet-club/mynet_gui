import type { AccelerationConfig } from '../../types/local'
import type { QuickCreateNodeResponse } from '../../types/node'
import { SERVICE_PACKS, type ExtremeDevice } from './extremePresets'

export function createdDevice(result: QuickCreateNodeResponse) {
  const node = result.data?.node
  if (!result.success || !node?.node_id) throw new Error(result.message || '未能确认新配置，请先刷新列表')
  return { id: String(node.node_id), name: node.node_name, vip: node.node_ip || '' }
}

export function isOwned(d: ExtremeDevice) {
  return !d.isFriend && !d.unverified
}

export function canBind(d: ExtremeDevice) {
  return isOwned(d) && !d.isLocal && !d.online
}

export function accelerationDraft(config: AccelerationConfig) {
  const domains = config.custom_domains || []
  const matched = SERVICE_PACKS.filter(p => p.domains.every(d => domains.includes(d)))
  const covered = new Set(matched.flatMap(p => p.domains))
  return {
    enabled: config.enabled,
    exitPeer: config.exit_peer || '',
    packIds: matched.map(p => p.id),
    customDomainsText: domains.filter(d => !covered.has(d)).join('\n'),
  }
}

type Draft = ReturnType<typeof accelerationDraft>

// PUT replaces the entire document. Only merge fields explicitly changed in Lite.
export function mergeAcceleration(current: AccelerationConfig, before: Draft, after: Draft) {
  const toggle = before.enabled !== after.enabled
  const exit = before.exitPeer !== after.exitPeer
  const domains = before.customDomainsText !== after.customDomainsText ||
    SERVICE_PACKS.some(p => before.packIds.includes(p.id) !== after.packIds.includes(p.id))
  if (!toggle && !exit && !domains) return null
  const next = { ...current }
  if (toggle) {
    next.enabled = after.enabled
    if (!after.enabled) next.dns_enabled = false
    else if (!current.global_mode) {
      next.dns_enabled = true
      if (!next.dns_sources?.length) next.dns_sources = ['peer', 'clean_public']
    }
  }
  if (exit || (toggle && after.enabled)) next.exit_peer = after.exitPeer
  if (after.enabled && !next.exit_peer && (toggle || exit)) throw new Error('请先选择一个可用的加速设备')
  if (domains) {
    const packs = SERVICE_PACKS.filter(p => after.packIds.includes(p.id))
    const extra = after.customDomainsText.toLowerCase().split(/[\s,;]+/).filter(Boolean)
    next.custom_domains = [...new Set([...packs.flatMap(p => p.domains), ...extra])]
  }
  return next
}

export function exitReady(d?: ExtremeDevice) {
  return !!d && (d.selectable === true || (d.selectable !== false && d.online))
}

function sourceRank(source?: string): number {
  if (source === 'personal') return 0
  if (source === 'friend') return 1
  if (source === 'tenant') return 2
  return 3
}

/**
 * 仅消费云端权威接口返回的加速设备（authoritativeExit === true），
 * 不再在前端混入未绑定空配置或自行按 OS / node_type / peers 猜测候选设备。
 */
export function availableExits(devices: ExtremeDevice[], _waiting = '') {
  return devices
    .filter(d => !d.isLocal && !d.unverified && !d.exitDenied && d.bound !== false && d.authoritativeExit === true && d.isExitCandidate)
    .sort((a, b) => {
      const readyCmp = Number(exitReady(b)) - Number(exitReady(a))
      if (readyCmp !== 0) return readyCmp
      const srcCmp = sourceRank(a.accessSource) - sourceRank(b.accessSource)
      if (srcCmp !== 0) return srcCmp
      return a.id.localeCompare(b.id)
    })
}

export function initialExit(exits: ExtremeDevice[], enabled: boolean, saved: string, waiting: string) {
  return [enabled && saved, waiting, saved].find(id => id && exits.some(d => d.id === id)) ||
    exits.find(d => exitReady(d))?.id || exits[0]?.id || ''
}

export function validateAcceleration(exit: ExtremeDevice | undefined, draft: Draft) {
  if (!draft.enabled) return
  if (!exit || !exitReady(exit) || exit.exitDenied || exit.bound === false || exit.id !== draft.exitPeer || !exit.isExitCandidate || exit.authoritativeExit !== true)
    throw new Error('请选择一个在线的加速设备')
  if (!draft.packIds.length && !draft.customDomainsText.split(/[\s,;]+/).some(Boolean))
    throw new Error('请至少选择一个要加速的服务')
}

export function machineBound(item: Record<string, unknown>) {
  return 'machine_id' in item ? Boolean(String(item.machine_id ?? '').trim()) : item.machine_bound === true
}
