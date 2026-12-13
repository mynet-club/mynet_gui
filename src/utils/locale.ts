export const LOCALE_STORAGE_KEY = 'app-locale'
export const LOCALE_PENDING_SYNC_KEY = 'app-locale-pending-sync'

// 获取初始语言设置（唯一权威来源：localStorage > 浏览器语言 > en-US）
export const getStoredLocale = (): 'zh-CN' | 'en-US' => {
  try {
    const stored = globalThis.localStorage?.getItem?.(LOCALE_STORAGE_KEY)
    if (stored === 'zh-CN' || stored === 'en-US') {
      return stored
    }
  } catch {
    // 浏览器禁止存储时仍可按系统语言发起请求。
  }
  if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
    if (navigator.language.toLowerCase().startsWith('zh')) {
      return 'zh-CN'
    }
  }
  return 'en-US'
}

export const markLocalePendingSync = (pending: boolean) => {
  if (typeof localStorage === 'undefined') return
  if (pending) {
    localStorage.setItem(LOCALE_PENDING_SYNC_KEY, '1')
  } else {
    localStorage.removeItem(LOCALE_PENDING_SYNC_KEY)
  }
}
