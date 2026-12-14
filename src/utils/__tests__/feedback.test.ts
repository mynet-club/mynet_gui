import { afterEach, expect, it, vi } from 'vitest'
import { Notify } from 'quasar'
import { accountLabelFor, errorMessage, feedback } from '../feedback'
import {
  getStoredLocale,
  setStoredLocale,
  markLocalePendingSync,
  isLocalePendingSync,
  resetLocaleMemoryForTest,
  LOCALE_STORAGE_KEY,
} from '../locale'
import { notifyError, resetNotifyDedup } from '../../composables/useNotify'
import { LocalApiError, localHttp } from '../../services/local/localApi'
import { AxiosError } from 'axios'

it('keeps the new choice when storage is readable but writes fail', () => {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => key === LOCALE_STORAGE_KEY ? 'zh-CN' : '1',
    setItem: () => { throw new Error('quota') },
    removeItem: () => { throw new Error('denied') },
  })
  setStoredLocale('en-US')
  markLocalePendingSync(false)
  expect(getStoredLocale()).toBe('en-US')
  expect(isLocalePendingSync()).toBe(false)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resetLocaleMemoryForTest()
  resetNotifyDedup()
})

it('uses browser locale until an explicit choice, including subsequent requests', async () => {
  vi.stubGlobal('navigator', { language: 'zh-Hans' })
  vi.stubGlobal('localStorage', { getItem: () => null })
  expect(getStoredLocale()).toBe('zh-CN')
  const limited = { response: { status: 429, data: { message: 'raw' } } }
  expect(errorMessage(limited)).toContain('频繁')
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === LOCALE_STORAGE_KEY ? 'en-US' : null })
  expect(errorMessage(limited)).toContain('Too many')
  const adapter = async (config: import('axios').InternalAxiosRequestConfig) => ({
    config, data: config.headers.get('Accept-Language'), status: 200, statusText: 'OK', headers: {}
  })
  expect((await localHttp.get('/', { adapter })).data).toBe('en-US')
  expect((await localHttp.get('/', { adapter, headers: { 'Accept-Language': 'zh-CN' } })).data).toBe('zh-CN')
})

it('keeps field validation but suppresses transport and server internals', () => {
  expect(errorMessage({ response: { status: 422, data: { errors: { email: ['invalid email'] } } } })).toBe('invalid email')
  expect(errorMessage({ response: { status: 500, data: { message: 'trace' } } })).toBe(feedback('server'))
  expect(errorMessage(new AxiosError('raw', 'ECONNABORTED'))).toBe(feedback('timeout'))
  expect(errorMessage(new Error('Unknown Error'), 'fallback')).toBe('fallback')
  expect(errorMessage(null, 'fallback')).toBe('fallback')
})

it('recognizes LocalApiError top-level status codes consistently with Axios errors (Q08)', () => {
  vi.stubGlobal('localStorage', { getItem: () => 'en-US' })
  const err500 = new LocalApiError({ success: false, message: 'internal stack' }, 500)
  expect(errorMessage(err500)).toBe(feedback('server'))
  const err429 = new LocalApiError({ success: false, message: 'slow down' }, 429)
  expect(errorMessage(err429)).toBe(feedback('limited'))
  const err403 = new LocalApiError({ success: false, message: 'denied' }, 403)
  expect(errorMessage(err403)).toBe(feedback('forbidden'))
  const err410 = new LocalApiError({ success: false, message: 'gone' }, 410)
  expect(errorMessage(err410)).toBe(feedback('gone'))
})

it('deduplicates identical notifications within the dedup window (Q08)', () => {
  const createMock = vi.fn()
  const notifyObj = Notify as unknown as { create?: typeof createMock }
  const prevCreate = notifyObj.create
  notifyObj.create = createMock
  try {
    notifyError('Duplicate network error')
    notifyError('Duplicate network error')
    notifyError('Different network error')
    expect(createMock).toHaveBeenCalledTimes(2)
  } finally {
    if (prevCreate) {
      notifyObj.create = prevCreate
    } else {
      delete notifyObj.create
    }
  }
})

it('falls back to in-memory locale and pending sync when localStorage throws (Q08)', () => {
  const throwingStorage = {
    getItem: () => { throw new Error('SecurityError') },
    setItem: () => { throw new Error('SecurityError') },
    removeItem: () => { throw new Error('SecurityError') },
  }
  vi.stubGlobal('localStorage', throwingStorage)
  vi.stubGlobal('navigator', { language: 'en-US' })

  expect(getStoredLocale()).toBe('en-US')
  expect(() => setStoredLocale('zh-CN')).not.toThrow()
  expect(getStoredLocale()).toBe('zh-CN')
  expect(() => markLocalePendingSync(true)).not.toThrow()
  expect(isLocalePendingSync()).toBe(true)
  expect(() => markLocalePendingSync(false)).not.toThrow()
  expect(isLocalePendingSync()).toBe(false)
})

it('retains command output separately when login is required', () => {
  const err = new LocalApiError({ success: false, reason_code: 'NEED_LOGIN', message: 'raw', stdout: 'report', stderr: 'details' })
  expect(err.needLogin).toBe(true)
  expect(err.retryable).toBe(false)
  expect(errorMessage(err)).toBe(feedback('loginRequired'))
  expect([err.stdout, err.stderr]).toEqual(['report', 'details'])
})

it('uses one account order with optional non-duplicate email', () => {
  const user = { name: ' Alice ', email: 'a@example.org' }
  expect(accountLabelFor(user)).toBe('Alice')
  expect(accountLabelFor(user, true)).toBe('Alice (a@example.org)')
  expect(accountLabelFor({ ...user, name: user.email }, true)).toBe(user.email)
  expect(accountLabelFor({ ...user, name: ' ' })).toBe(user.email)
})
