import zh from '../i18n/zh-CN'
import en from '../i18n/en-US'
import { getStoredLocale } from './locale'

// 非组件调用也按当前语言取值，不在模块初始化时缓存语言。
export function feedback(key: keyof typeof zh.feedback) {
  return (getStoredLocale() === 'zh-CN' ? zh : en).feedback[key]
}

function detail(value: unknown) {
  if (typeof value !== 'string') return ''
  const text = value.trim()
  return /^(unknown error|network error|request failed with status code \d+|axioserror:|<!doctype|<html)/i.test(text) ? '' : text
}

export function errorMessage(error: unknown, fallback = feedback('failed')): string {
  const e = error as {
    needLogin?: boolean
    code?: string
    status?: number
    request?: unknown
    response?: { status?: number; data?: { message?: unknown; error?: unknown; errors?: unknown } }
  } | null
  if (e?.needLogin) return feedback('loginRequired')
  if (e?.code === 'ECONNABORTED' || e?.code === 'ETIMEDOUT') return feedback('timeout')
  if (e?.request && !e.response) return feedback('offline')
  const status = e?.response?.status ?? (typeof e?.status === 'number' ? e.status : undefined)
  const data = e?.response?.data
  if (status === 429) return feedback('limited')
  if (status && status >= 500) return feedback('server')
  const validation = data?.errors && typeof data.errors === 'object'
    ? Object.values(data.errors).flat().map(detail).filter(Boolean).join(', ') : ''
  const message = detail(data?.message) || validation || detail(data?.error)
  if (message) return message
  if (status === 410) return feedback('gone')
  if (status === 403) return feedback('forbidden')
  if (status === 422) return feedback('invalid')
  if (e?.response) return fallback
  return (error instanceof Error && error.name !== 'AxiosError' && !(error instanceof TypeError)
    ? detail(error.message) : '') || fallback
}

export function accountLabelFor(user?: { name?: string | null; email?: string | null } | null, expanded = false) {
  if (!user) return feedback('signedOut')
  const name = user.name?.trim()
  const email = user.email?.trim()
  if (expanded && name && email && name !== email) return `${name} (${email})`
  return name || email || feedback('signedIn')
}
