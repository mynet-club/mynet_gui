import type { ExtremeDevice } from './extremePresets'
import type { ExtremeIconName } from './ExtremeIcon.vue'

export const deviceLabels = {
  laptop: 'MacBook', macMini: 'Mac mini', mac: 'Mac', imac: 'iMac',
  windows: 'Windows', phone: 'iPhone', tablet: '平板电脑', android: 'Android',
  server: '服务器', linux: 'Linux', cloudHost: '云服务器', router: '路由器',
  nas: 'NAS', unknown: '设备类型未知', mobile: '手机'
} satisfies Partial<Record<ExtremeIconName, string>>

export type DeviceKind = keyof typeof deviceLabels

// Cloud kernel flavours are a display hint, never a capability or trust signal.
export function cloudKernel(version?: string): boolean {
  return /-(?:cloud(?:-[a-z0-9]+)?|aws|azure|gcp|oracle-cloud|aliyun)(?:[-.+]|$)/i.test(version ?? '')
}

function classify(text: string): DeviceKind | undefined {
  if (/openwrt|immortalwrt|istoreos|lede\b|router|路由器/i.test(text)) return 'router'
  if (/mac[ _-]*mini|Mac14,(?:3|12)\b|Mac16,(?:10|11)\b/i.test(text)) return 'macMini'
  if (/mac[ _-]*book|mac\s*笔记本/i.test(text)) return 'laptop'
  if (/imac/i.test(text)) return 'imac'
  if (/ipad|tablet|平板/i.test(text)) return 'tablet'
  if (/iphone|\bios\b/i.test(text)) return 'phone'
  if (/android|安卓|(?:xiaomi|redmi|pixel|小米|红米)[ _-]*\d/i.test(text)) return 'android'
  if (/synology|diskstation|qnap|truenas|群晖|威联通|\bnas\b/i.test(text)) return 'nas'
  if (/\b(?:vps|ec2|lightsail|aws|gcp|azure|aliyun|digitalocean)\b|cloud[ _-]*(?:server|host|vm)|云主机|云服务器|阿里云|腾讯云/i.test(text)) return 'cloudHost'
  if (/darwin|macos|mac os|\bmac\b/i.test(text)) return 'mac'
  if (/windows|\bwin(?:32|64|10|11)?\b/i.test(text)) return 'windows'
  if (/linux|ubuntu|debian|centos|fedora|alpine|rocky|red hat|archlinux/i.test(text)) return 'linux'
  if (/server|服务器/i.test(text)) return 'server'
  if (/手机|smartphone/i.test(text)) return 'mobile'
}

export function deviceKind(dev: Pick<ExtremeDevice, 'os' | 'name' | 'deviceName' | 'hardware'>): DeviceKind {
  const os = classify(dev.os)
  const hint = classify([dev.hardware, dev.deviceName, dev.name].filter(Boolean).join(' '))
  if (os === 'mac' && (hint === 'macMini' || hint === 'laptop' || hint === 'imac')) return hint
  if (os === 'linux' && (hint === 'router' || hint === 'nas' || hint === 'android')) return hint
  if ((!os || os === 'linux' || os === 'server' || os === 'windows') && hint === 'cloudHost') return hint
  return os ?? hint ?? 'unknown'
}

export function latencyTone(ms: number | null): 'good' | 'fair' | 'slow' | 'none' {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return 'none'
  return ms <= 150 ? 'good' : ms <= 400 ? 'fair' : 'slow'
}
