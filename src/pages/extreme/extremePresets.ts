export interface ExtremeDevice {
  id: string
  name: string
  vip: string
  os: string
  online: boolean
  isLocal: boolean
  isFriend: boolean
  isExitCandidate: boolean
  ownerName?: string
  routeId?: string
  shareName?: string
}

export interface ServicePack {
  id: string
  label: string
  domains: string[]
}

export const SERVICE_PACKS: ServicePack[] = [
  { id: 'ai', label: 'AI 工具', domains: ['openai.com', 'chatgpt.com', 'claude.ai', 'anthropic.com', 'gemini.google.com'] },
  { id: 'github', label: 'GitHub', domains: ['github.com', 'githubusercontent.com', 'githubassets.com'] },
  { id: 'youtube', label: 'YouTube', domains: ['youtube.com', 'googlevideo.com', 'ytimg.com'] },
  { id: 'steam', label: 'Steam', domains: ['steampowered.com', 'steamcommunity.com', 'steamstatic.com'] },
  { id: 'dev', label: 'Slack / 开发', domains: ['slack.com', 'npmjs.org', 'docker.io'] },
]

export function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function formatPairingCode(code: string): string {
  const clean = code.replace(/\s+/g, '')
  if (clean.length === 6) return `${clean.slice(0, 3)} ${clean.slice(3)}`
  return clean
}

export function isLinuxOrRouter(osText: string): boolean {
  const s = (osText || '').toLowerCase()
  if (!s) return false
  if (/(windows|darwin|macos|mac os|ios|android)/i.test(s)) return false
  return /(linux|openwrt|ubuntu|debian|centos|alpine|router|gateway|server)/i.test(s)
}

export function deviceEmoji(dev: ExtremeDevice): string {
  const os = (dev.os || '').toLowerCase()
  if (os.includes('openwrt') || os.includes('router')) return '📡'
  if (os.includes('linux') || os.includes('server')) return '🖥️'
  if (os.includes('mac') || os.includes('darwin')) return '💻'
  if (os.includes('win')) return '🪟'
  if (os.includes('ios') || os.includes('android')) return '📱'
  return dev.isFriend ? '🤝' : '💻'
}

export function buildShareAddress(vip: string, shareName = 'MyNetShare'): string {
  if (!vip) return '等待分配 Overlay IP'
  const cleanName = shareName.trim() || 'MyNetShare'
  return ['smb', '://', vip, '/', cleanName].join('')
}

export function buildDesktopAddress(vip: string): string {
  if (!vip) return '等待分配 Overlay IP'
  return ['vnc', '://', vip].join('')
}

export function buildMcpHttpSnippet(port = 8096): string {
  const endpoint = ['http', '://127.0.0.1:', String(port), '/mcp'].join('')
  return JSON.stringify({ mcpServers: { mynet: { url: endpoint } } }, null, 2)
}

export function buildMcpStdioSnippet(): string {
  return JSON.stringify({ mcpServers: { mynet: { command: 'mynet', args: ['mcp', 'serve', '--stdio'] } } }, null, 2)
}
