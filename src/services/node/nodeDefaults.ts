export function validNodeType(mask: number): boolean {
  return Number.isInteger(mask) && mask >= 1 && mask <= 255
}

export function recognizedOS(platform: string): string {
  const os = platform.trim().toLowerCase().split('/')[0]
  return os && ['linux', 'openwrt', 'ios', 'android'].includes(os) ? os : ''
}
