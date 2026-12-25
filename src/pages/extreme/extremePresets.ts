import type { BatchDeviceInfoItem, NodeDeviceInfo } from '../../types/node'
import type { ExtremeIconName } from './ExtremeIcon.vue'

export interface ExtremeDevice {
  gateway?: boolean
  network?: BatchDeviceInfoItem['network']
  info?: NodeDeviceInfo
  id: string
  name: string
  vip: string
  os: string
  online: boolean
  isLocal: boolean
  isFriend: boolean
  isExitCandidate: boolean
  authoritativeExit?: boolean
  accessSource?: string
  accessSourceLabel?: string
  proxyServerState?: 'running' | 'configured'
  selectable?: boolean
  unavailableReason?: string | null
  exitDenied?: boolean
  exitConnected?: boolean
  unverified?: boolean
  bound?: boolean
  legacyBinding?: boolean
  machineId?: string | null
  cloudLabel?: string
  deviceName?: string
  hardware?: string
  ownerName?: string
  ownerId?: string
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
  { id: 'ai', label: 'AI 模型与助手', sub: 'Claude · Gemini · OpenAI', domains: ['claude.ai', 'api.anthropic.com', 'gemini.google.com', 'openai.com', 'chatgpt.com'] },
  { id: 'dev', label: '开发与代码托管', sub: 'GitHub · Cursor · npm', domains: ['github.com', 'api.github.com', 'cursor.sh', 'npmjs.org'] },
  { id: 'media', label: '视频与海外媒体', sub: 'YouTube · X', domains: ['youtube.com', 'googlevideo.com', 'x.com'] },
  { id: 'collab', label: '国际办公协作', sub: 'Slack · Notion · Figma', domains: ['slack.com', 'notion.so', 'figma.com'] },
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
    windows: 'Windows（安装 MyNet Desktop 安装包并以管理员权限运行）',
    macos: 'macOS（安装 MyNet Desktop 桌面端安装包）',
    iphone: 'iPhone（打开 MyNet iOS 客户端扫描认领二维码或输入认领口令）',
    android: 'Android（打开 MyNet Android 客户端扫描认领二维码或输入认领口令）',
    linux: 'Linux 服务器（通过一键脚本安装 mynet-cli 并注册 systemd 服务）',
    openwrt: 'OpenWrt 路由器（通过一键脚本安装 mynet-cli + luci-app-mynet）',
  }
  if (plat === 'iphone' || plat === 'android') {
    return `请指导我在${platMap[plat]}中扫码认领「${name}」，不要在电脑上执行认领命令。已有密钥时先向我确认。`
  }
  const nodeFlag = cfg?.id ? ` --node ${cfg.id}` : ''
  const installStep =
    plat === 'linux'
      ? '1. 若尚未安装，执行一键安装（跳过交互登录向导）：curl -fsSL https://ctl.mynet.club/d/install/linux.sh | sudo sh -s -- --skip-onboard；确认 MYNET_HOME（默认 /opt/mynet，CLI 路径 /opt/mynet/bin/mynet）；'
      : plat === 'openwrt'
        ? '1. 若尚未安装，执行一键安装（自动按 25.12+ 走 apk / 23.05–24.10 走 opkg 安装 mynet-cli 与 luci-app-mynet）：wget -qO- https://ctl.mynet.club/d/install/openwrt.sh | sh；确认 MYNET_HOME（默认 /etc/mynet，CLI 路径 /usr/sbin/mynet）；'
        : plat === 'macos'
          ? '1. 安装 MyNet Desktop macOS 安装包并完成初始化，确认 MYNET_HOME（默认 /opt/mynet，CLI 路径 /opt/mynet/bin/mynet）；'
          : '1. 安装 MyNet Desktop Windows 安装包并完成初始化，确认 MYNET_HOME（默认 C:\\ProgramData\\MyNet，CLI 路径 C:\\Program Files\\MyNet\\bin\\mynet.exe）；'
  const restartHint =
    plat === 'linux'
      ? 'sudo systemctl restart mynetd'
      : plat === 'openwrt'
        ? '/etc/init.d/mynetd restart'
        : plat === 'macos'
          ? 'sudo launchctl kickstart -k system/club.mynet.mynetd'
          : 'Restart-Service mynetd'
  const cliCmd =
    plat === 'linux'
      ? 'sudo /opt/mynet/bin/mynet'
      : plat === 'openwrt'
        ? '/usr/sbin/mynet'
        : plat === 'macos'
          ? 'sudo /opt/mynet/bin/mynet'
          : '& "C:\\Program Files\\MyNet\\bin\\mynet.exe"'
  return [
    `请帮我将当前 ${platMap[plat]} 设备绑定到 MyNet 配置「${name}」（组网 IP：${ip}）：`,
    installStep,
    `2. 核对网关 ${gatewayHost}，确保 mynetd 已运行后执行认领：${cliCmd} node claim --token ${token}${nodeFlag}`,
    '如提示已有密钥，先停止并向我确认，未经确认禁止重建密钥。',
    `3. 认领成功后执行 ${restartHint} 自动拉取配置包，并验证组网 IP ${ip} 在线。`,
    '（此认领令牌 10 分钟内单次有效，绑定完成后立即失效）',
  ].join('\n')
}

export function manualStepsFor(
  plat: TargetPlatformId,
  token: string,
  email?: string,
  gatewayHost = 'gw.mynet.club',
  nodeId?: string,
): string[] {
  if (plat === 'iphone' || plat === 'android') {
    return [
      `在${plat === 'iphone' ? ' App Store / TestFlight ' : '应用商店或官网'}下载并打开 MyNet 客户端`,
      '点「扫码绑定设备」，扫描上方二维码（或直接登录同一账号）',
      '允许系统添加 VPN 配置，几秒后自动上线',
    ]
  }
  const nodeFlag = nodeId ? ` --node ${nodeId}` : ''
  if (plat === 'linux') {
    return [
      '在目标 Linux 主机终端执行一键安装：curl -fsSL https://ctl.mynet.club/d/install/linux.sh | sudo sh -s -- --skip-onboard',
      `确认 MYNET_HOME（默认 /opt/mynet）和网关 ${gatewayHost} 后执行认领：mynet node claim --token ${token}${nodeFlag}`,
      '若提示已有密钥，请先确认旧设备已停用并了解换钥影响。认领后执行 sudo systemctl restart mynetd 并刷新查看状态',
    ]
  }
  if (plat === 'openwrt') {
    return [
      '在目标 OpenWrt 路由器终端执行一键安装：wget -qO- https://ctl.mynet.club/d/install/openwrt.sh | sh',
      `确认 MYNET_HOME（默认 /etc/mynet）和网关 ${gatewayHost} 后执行认领：mynet node claim --token ${token}${nodeFlag}`,
      '若提示已有密钥，请先确认旧设备已停用并了解换钥影响。认领后执行 /etc/init.d/mynetd restart 并刷新查看状态',
    ]
  }
  return [
    `下载并安装 MyNet ${plat === 'macos' ? 'macOS' : 'Windows'} 桌面端`,
    `登录账号${email ? ` ${email}` : ''}，在提示中选择接管这个未绑定配置`,
    '点「绑定到本机」，状态变为在线即完成',
  ]
}
