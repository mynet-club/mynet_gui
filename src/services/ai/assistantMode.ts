/**
 * 统一助手服务模式管理（AS14 / AS15）。
 *
 * 三种入口共享同一交互壳层与可信确认边界：
 * - `quick`：本机快捷助手（无模型、无 Key、无外网也能执行确定性操作与本地知识库检索）
 * - `official`：官方云端助手（登录后开箱即用，首次使用展示隐私与上下文说明）
 * - `byo`：自带模型（BYO）助手（直连用户自配模型）
 *
 * 严格隔离原则：
 * - BYO 失败绝不自动切到官方云端；
 * - 官方云端失败绝不偷偷调用用户的 BYO Key。
 */

export type AssistantServiceMode = 'quick' | 'official' | 'byo'

const MODE_STORAGE_KEY = 'mynet.assistant.service-mode.v1'
const OFFICIAL_NOTICE_ACK_KEY = 'mynet.assistant.official-notice-ack.v1'

export interface ServiceModeOption {
  value: AssistantServiceMode
  label: string
  caption: string
}

export const SERVICE_MODE_OPTIONS: ServiceModeOption[] = [
  {
    value: 'quick',
    label: '本机快捷',
    caption: '无需模型与联网，支持常用操作与帮助检索',
  },
  {
    value: 'official',
    label: '官方云端',
    caption: '登录即用，免配 Key，支持云端账号与设备问答',
  },
  {
    value: 'byo',
    label: '自带模型',
    caption: '使用你自己配置的模型与 API Key',
  },
]

export function loadSavedServiceMode(): AssistantServiceMode | null {
  try {
    const raw = localStorage.getItem(MODE_STORAGE_KEY)
    if (raw === 'quick' || raw === 'official' || raw === 'byo') return raw
    return null
  } catch {
    return null
  }
}

export function saveServiceMode(mode: AssistantServiceMode): void {
  try {
    localStorage.setItem(MODE_STORAGE_KEY, mode)
  } catch {
    /* ignore storage disabled */
  }
}

export function resolveDefaultServiceMode(opts: {
  loggedIn: boolean
  byokConfigured: boolean
}): AssistantServiceMode {
  const saved = loadSavedServiceMode()
  if (saved) return saved
  if (opts.byokConfigured) return 'byo'
  if (opts.loggedIn) return 'official'
  return 'quick'
}

export function isOfficialNoticeAcknowledged(): boolean {
  try {
    return localStorage.getItem(OFFICIAL_NOTICE_ACK_KEY) === '1'
  } catch {
    return false
  }
}

export function acknowledgeOfficialNotice(): void {
  try {
    localStorage.setItem(OFFICIAL_NOTICE_ACK_KEY, '1')
  } catch {
    /* ignore storage disabled */
  }
}

export const OFFICIAL_CLOUD_PRIVACY_NOTICE =
  '官方云端助手会将你的提问与必要的脱敏设备/账号摘要发送至 MyNet 云端服务，不会上传本机私钥或敏感凭据。涉及设备修改的操作仍需由你在本机明确确认后才会执行。'
