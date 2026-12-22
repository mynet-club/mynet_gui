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

export function accelerationDraft(config: AccelerationConfig, utcEnabled: boolean) {
  const domains = config.custom_domains || []
  const matched = SERVICE_PACKS.filter(p => p.domains.every(d => domains.includes(d)))
  const covered = new Set(matched.flatMap(p => p.domains))
  return {
    enabled: config.enabled,
    exitPeer: config.exit_peer || '',
    packIds: matched.map(p => p.id),
    customDomainsText: domains.filter(d => !covered.has(d)).join('\n'),
    utcEnabled,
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
  if (after.enabled && !next.exit_peer && (toggle || exit)) throw new Error('请先选择一个可用出口')
  if (domains) {
    const packs = SERVICE_PACKS.filter(p => after.packIds.includes(p.id))
    const extra = after.customDomainsText.toLowerCase().split(/[\s,;]+/).filter(Boolean)
    next.custom_domains = [...new Set([...packs.flatMap(p => p.domains), ...extra])]
  }
  return next
}
