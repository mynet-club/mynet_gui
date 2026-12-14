export const LOCALE_STORAGE_KEY = 'app-locale'
export const LOCALE_PENDING_SYNC_KEY = 'app-locale-pending-sync'

type SupportedLocale = 'zh-CN' | 'en-US'

let memoryLocale: SupportedLocale | null = null
let memoryPendingSync: boolean | null = null

// 获取初始语言设置（唯一权威来源：会话选择 > localStorage > 浏览器语言 > en-US）
export const getStoredLocale = (): SupportedLocale => {
  if (memoryLocale) return memoryLocale
  try {
    const stored = globalThis.localStorage?.getItem?.(LOCALE_STORAGE_KEY)
    if (stored === 'zh-CN' || stored === 'en-US') {
      return stored
    }
  } catch {
    // 浏览器禁止存储时回退至当前会话内存选择或系统语言。
  }
  if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
    if (navigator.language.toLowerCase().startsWith('zh')) {
      return 'zh-CN'
    }
  }
  return 'en-US'
}

export const setStoredLocale = (locale: SupportedLocale) => {
  memoryLocale = locale
  try {
    globalThis.localStorage?.setItem?.(LOCALE_STORAGE_KEY, locale)
  } catch {
    // 存储受限时保留内存选择，保证当前会话内语言一致。
  }
}

export const markLocalePendingSync = (pending: boolean) => {
  memoryPendingSync = pending
  try {
    if (pending) {
      globalThis.localStorage?.setItem?.(LOCALE_PENDING_SYNC_KEY, '1')
    } else {
      globalThis.localStorage?.removeItem?.(LOCALE_PENDING_SYNC_KEY)
    }
  } catch {
    // 存储受限时回退至内存标记。
  }
}

export const isLocalePendingSync = (): boolean => {
  if (memoryPendingSync !== null) return memoryPendingSync
  try {
    const raw = globalThis.localStorage?.getItem?.(LOCALE_PENDING_SYNC_KEY)
    if (raw !== null && raw !== undefined) {
      return raw === '1'
    }
  } catch {
    // 存储受限时回退至内存标记。
  }
  return false
}

export const resetLocaleMemoryForTest = () => {
  memoryLocale = null
  memoryPendingSync = null
}
