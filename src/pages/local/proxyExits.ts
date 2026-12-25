import {
  accessSourceLabel,
  type AccelerationAccessSource,
  type AccelerationDevice,
} from '../../services/acceleration/accelerationDeviceService'

export interface ExitDeviceOption {
  value: string
  name: string
  ip: string
  label: string
  meta: string
  accessSource: AccelerationAccessSource | 'saved'
  accessSourceLabel: string
  ownerName: string
  online: boolean
  selectable: boolean
  unavailableReason: string | null
  proxyServerState: 'running' | 'configured' | null
  fallback?: boolean
}

export function formatAccelerationDeviceName(device: AccelerationDevice): string {
  const baseName = (device.node_name || '').trim() || `设备 ${device.node_id}`
  if (device.access_source === 'friend') {
    const owner = (device.owner_name || '').trim() || '好友'
    return `${owner} · ${baseName}`
  }
  if (device.access_source === 'tenant') {
    const tag = accessSourceLabel(device.access_source, device.access_source_label)
    return `${tag} · ${baseName}`
  }
  return baseName
}

/**
 * 将云端权威接口返回的加速设备映射为纯展示选项，并保留当前已选但暂不在候选集中的只读兜底项。
 * 不再在前端基于 peers / friends / node_type 自行猜测候选设备。
 */
export function mapAccelerationDevices(
  devices: AccelerationDevice[],
  selectedIds: string[] = [],
  nameFallback: Record<string, string> = {},
): ExitDeviceOption[] {
  const list: ExitDeviceOption[] = []
  const seen = new Set<string>()

  for (const d of devices) {
    const id = String(d.node_id || '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)

    const name = formatAccelerationDeviceName(d)
    const ip = (d.overlay_ip || '').trim()
    const sourceTag = accessSourceLabel(d.access_source, d.access_source_label)
    const statusText = d.online ? '在线' : (d.unavailable_reason || '离线')
    const metaParts = [sourceTag, ip || `ID ${id}`, statusText].filter(Boolean)

    list.push({
      value: id,
      name,
      ip,
      label: ip ? `${name} · ${ip}` : name,
      meta: metaParts.join(' · '),
      accessSource: d.access_source,
      accessSourceLabel: sourceTag,
      ownerName: d.owner_name || '',
      online: Boolean(d.online),
      selectable: Boolean(d.selectable),
      unavailableReason: d.unavailable_reason ?? null,
      proxyServerState: d.proxy_server_state ?? null,
    })
  }

  // 已选兜底（例如离线未登录本地模式回显当前生效设备，或该设备权限已被撤回）
  // 保持 selectedIds 原始优先级顺序（禁止使用 unshift 反转顺序）
  const fallbacks: ExitDeviceOption[] = []
  for (const raw of selectedIds) {
    const id = String(raw || '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    const name = (nameFallback[id] || '').trim() || `加速设备 ${id}`
    fallbacks.push({
      value: id,
      name,
      ip: '',
      label: name,
      meta: `当前已选 · ID ${id}`,
      accessSource: 'saved',
      accessSourceLabel: '当前已选',
      ownerName: '',
      online: false,
      selectable: false,
      unavailableReason: '未在云端可用加速设备列表中',
      proxyServerState: null,
      fallback: true,
    })
  }

  return [...fallbacks, ...list]
}
