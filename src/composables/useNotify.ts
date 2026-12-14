import { Notify } from 'quasar'

const NOTIFY_DEDUP_WINDOW_MS = 2500
const recentNotifyTimestamps = new Map<string, number>()

function shouldDeduplicate(type: string, message: string, caption?: string): boolean {
  const now = Date.now()
  const key = `${type}|${message}|${caption || ''}`
  const prev = recentNotifyTimestamps.get(key)
  if (prev !== undefined && now - prev < NOTIFY_DEDUP_WINDOW_MS) {
    return true
  }
  recentNotifyTimestamps.set(key, now)
  return false
}

export function resetNotifyDedup() {
  recentNotifyTimestamps.clear()
}

export function notifyError(message: string, caption?: string) {
  if (shouldDeduplicate('negative', message, caption)) return
  Notify.create({
    type: 'negative',
    message,
    ...(caption ? { caption } : {}),
    position: 'top',
    timeout: 5000
  })
}

export function useNotify() {
  const success = (message: string) => {
    if (shouldDeduplicate('positive', message)) return
    Notify.create({
      type: 'positive',
      message,
      position: 'top',
      timeout: 3000
    })
  }

  const warning = (message: string) => {
    if (shouldDeduplicate('warning', message)) return
    Notify.create({
      type: 'warning',
      message,
      position: 'top',
      timeout: 4000
    })
  }

  const info = (message: string) => {
    if (shouldDeduplicate('info', message)) return
    Notify.create({
      type: 'info',
      message,
      position: 'top',
      timeout: 3000
    })
  }

  return {
    success,
    error: notifyError,
    warning,
    info
  }
}
