import type { ExtremeDevice } from './extremePresets'
import { deviceKind, deviceLabels } from './deviceKind'

export function gatewayRole(value: unknown) {
  return value === 'Gateway' || (Number(value) & 4) !== 0
}

export function desktopTarget(dev: ExtremeDevice) {
  return /^(Windows|macOS)$/i.test(dev.os) &&
    !/server|服务器/i.test(dev.info?.os_name || dev.hardware || '') &&
    ['windows', 'mac', 'macMini', 'imac', 'laptop'].includes(deviceKind(dev))
}

export function deviceSummary(dev: ExtremeDevice) {
  const flag = dev.info?.ip_forwarding
  const forwarding = flag === true || flag === 1 ? '已开启'
    : flag === false || flag === 0 ? '已关闭' : '未上报'
  return [...new Set([deviceLabels[deviceKind(dev)], dev.os,
    dev.gateway && '系统转发' + forwarding].filter(Boolean))].join(' · ')
}

export function addresses(dev: ExtremeDevice) {
  const fixed = [...new Set(dev.network?.public_ips || [])]
  const observed = dev.info?.public_ip?.trim()
  const extra = observed && !fixed.some(ip => ip.split('/')[0] === observed) ? [observed] : []
  const cloud = deviceKind(dev) === 'cloudHost'
  return [
    { label: '组网 IP', icon: 'devices', values: [dev.vip].filter(Boolean) },
    { label: '局域网 IP', icon: 'router', values: dev.gateway ? dev.network?.lan_ips || [] : [] },
    { label: '公网 IP · 固定', icon: 'globe', values: fixed },
    { label: cloud ? '公网 IP · 固定（推测）' : '公网 IP · 动态', icon: 'globe', values: extra },
  ] as const
}

export function reportDetails(dev: ExtremeDevice) {
  const d = dev.info
  return [dev.deviceName, d?.os_name, d?.os_version, d?.system_arch, d?.cpu_model,
    d?.cpu_threads && d.cpu_threads + ' 线程', d?.memory_total_mb && d.memory_total_mb + ' MB 内存',
    d?.virtualization, d?.mynetd_version && 'mynetd ' + d.mynetd_version,
    d?.gnb_version && 'GNB ' + d.gnb_version].filter(Boolean).join(' · ')
}
