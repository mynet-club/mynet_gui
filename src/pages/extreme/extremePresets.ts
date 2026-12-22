import type { ExtremeIconName } from './ExtremeIcon.vue'

export interface ExtremeDevice {
  id: string
  name: string
  vip: string
  os: string
  online: boolean
  isLocal: boolean
  isFriend: boolean
  isExitCandidate: boolean
  unverified?: boolean
  bound?: boolean
  deviceName?: string
  ownerName?: string
  routeId?: string
  shareName?: string
  shareRunning?: boolean
}

export interface ServicePack {
  id: string
  label: string
  sub: string
  domains: string[]
}

export const SERVICE_PACKS: ServicePack[] = [
  {
    id: 'ai',
    label: 'AI 模型',
    sub: 'OpenAI · Claude · Gemini',
    domains: ['openai.com', 'chatgpt.com', 'claude.ai', 'anthropic.com', 'gemini.google.com'],
  },
  {
    id: 'github',
    label: 'GitHub',
    sub: '代码托管与资源',
    domains: ['github.com', 'githubusercontent.com', 'githubassets.com'],
  },
  {
    id: 'youtube',
    label: 'YouTube',
    sub: '视频与媒体流',
    domains: ['youtube.com', 'googlevideo.com', 'ytimg.com'],
  },
  {
    id: 'steam',
    label: 'Steam',
    sub: '商店与社区',
    domains: ['steampowered.com', 'steamcommunity.com', 'steamstatic.com'],
  },
  {
    id: 'dev',
    label: '开发工具',
    sub: 'Slack · npm · Docker',
    domains: ['slack.com', 'npmjs.org', 'docker.io'],
  },
]

export type TargetPlatformId = 'macos' | 'windows' | 'iphone' | 'android' | 'linux' | 'openwrt'

export interface TargetPlatformDef {
  id: TargetPlatformId
  label: string
  kind: ExtremeIconName
}

export const TARGET_PLATFORMS: TargetPlatformDef[] = [
  { id: 'macos', label: 'macOS', kind: 'laptop' },
  { id: 'windows', label: 'Windows', kind: 'desktop' },
  { id: 'iphone', label: 'iPhone', kind: 'phone' },
  { id: 'android', label: '安卓', kind: 'phone' },
  { id: 'linux', label: 'Linux', kind: 'server' },
  { id: 'openwrt', label: 'OpenWrt', kind: 'router' },
]

export function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function formatPairingCode(code: string): string {
  const clean = code.replace(/[\s-]+/g, '').toUpperCase()
  if (clean.length === 6) return `${clean.slice(0, 3)}-${clean.slice(3)}`
  return clean
}

export function isLinuxOrRouter(osText: string): boolean {
  const s = (osText || '').toLowerCase()
  if (!s) return false
  if (/(windows|darwin|macos|mac os|ios|android)/i.test(s)) return false
  return /(linux|openwrt|ubuntu|debian|centos|alpine|router|gateway|server)/i.test(s)
}

export function osKind(os: string, bound = true): ExtremeIconName {
  if (!bound) return 'unknown'
  const o = (os || '').toLowerCase()
  if (!o) return 'laptop'
  if (o.includes('mac') || o.includes('darwin')) return 'laptop'
  if (o.includes('win')) return 'desktop'
  if (o === 'ios' || o.includes('iphone') || o.includes('android')) return 'phone'
  if (o.includes('openwrt') || o.includes('router')) return 'router'
  if (o.includes('linux') || o.includes('server') || o.includes('ubuntu') || o.includes('debian')) return 'server'
  return 'laptop'
}

export function hashHue(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  const palette = [210, 260, 150, 25, 340, 185, 45, 285]
  return palette[h % palette.length] ?? 210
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
  if (!vip) return '等待分配组网 IP'
  const cleanName = shareName.trim() || 'MyNetShare'
  return ['smb', '://', vip, '/', cleanName].join('')
}

export function buildDesktopAddress(vip: string): string {
  if (!vip) return '等待分配组网 IP'
  return ['vnc', '://', vip].join('')
}

export function buildMcpHttpSnippet(port = 8096): string {
  const endpoint = ['http', '://127.0.0.1:', String(port), '/mcp'].join('')
  return JSON.stringify({ mcpServers: { mynet: { url: endpoint } } }, null, 2)
}

export function buildMcpStdioSnippet(): string {
  return JSON.stringify({ mcpServers: { mynet: { command: 'mynet', args: ['mcp', 'serve', '--stdio'] } } }, null, 2)
}

export function buildPairingQrPayload(code: string): string {
  const clean = formatPairingCode(code)
  return `mynet://pair?code=${encodeURIComponent(clean)}`
}

export function buildAgentPrompt(
  cfg: { name: string; vip?: string; id?: string } | null,
  token: string,
  plat: TargetPlatformId,
  gatewayHost = 'gw.mynet.club',
): string {
  const name = cfg?.name || '新配置'
  const ip = cfg?.vip || '自动分配'
  const platMap: Record<TargetPlatformId, string> = {
    windows: 'Windows（安装 MyNet Desktop / Agent 并以管理员权限运行）',
    macos: 'macOS（安装 MyNet Desktop 或 brew / 二进制 mynet-agent）',
    iphone: 'iPhone（打开 MyNet iOS 客户端扫描认领二维码或输入认领口令）',
    android: 'Android（打开 MyNet Android 客户端扫描认领二维码或输入认领口令）',
    linux: 'Linux 服务器（安装 mynet-agent 并注册 systemd 服务）',
    openwrt: 'OpenWrt 路由器（安装 mynet-agent + luci-app-mynet）',
  }
  if (plat === 'iphone' || plat === 'android') {
    return `请指导我在${platMap[plat]}中扫码认领「${name}」，不要在电脑上执行认领命令。已有密钥时先向我确认。`
  }
  return [
    `请帮我将当前 ${platMap[plat]} 设备绑定到 MyNet 配置「${name}」（组网 IP：${ip}）：`,
    '1. 检查 MyNet 安装与 MYNET_HOME，确认使用目标设备的工作目录；',
    `2. 核对网关 ${gatewayHost}，执行认领：mynet node claim --token ${token}${cfg?.id ? ' --node ' + cfg.id : ''}`,
    '如提示已有密钥，先停止并向我确认，未经确认禁止重建密钥。',
    `3. 启动服务并验证组网 IP ${ip} 在线。`,
    '（此认领令牌 10 分钟内单次有效，绑定完成后立即失效）',
  ].join('\n')
}

export function manualStepsFor(
  plat: TargetPlatformId,
  token: string,
  email?: string,
  gatewayHost = 'gw.mynet.club',
): string[] {
  if (plat === 'iphone' || plat === 'android') {
    return [
      `在${plat === 'iphone' ? ' App Store / TestFlight ' : '应用商店或官网'}下载并打开 MyNet 客户端`,
      '点「扫码绑定设备」，扫描上方二维码（或直接登录同一账号）',
      '允许系统添加 VPN 配置，几秒后自动上线',
    ]
  }
  if (plat === 'linux' || plat === 'openwrt') {
    return [
      `在目标${plat === 'openwrt' ? ' OpenWrt 路由器' : ' Linux 主机'}终端下载并安装 MyNet Agent`,
      `确认 MYNET_HOME 和网关 ${gatewayHost} 后执行：mynet node claim --token ${token}`,
      '若提示已有密钥，请先确认旧设备已停用并了解换钥影响。启动服务后刷新查看状态',
    ]
  }
  return [
    `下载并安装 MyNet ${plat === 'macos' ? 'macOS' : 'Windows'} 桌面端`,
    `登录账号${email ? ` ${email}` : ''}，在提示中选择接管这个未绑定配置`,
    '点「绑定到本机」，状态变为在线即完成',
  ]
}
