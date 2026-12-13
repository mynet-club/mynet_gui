import { afterEach, expect, it, vi } from 'vitest'
import { accountLabelFor, errorMessage, feedback } from '../feedback'
import { getStoredLocale, LOCALE_STORAGE_KEY } from '../locale'
import { LocalApiError, localHttp } from '../../services/local/localApi'
import { AxiosError } from 'axios'

afterEach(() => { vi.unstubAllGlobals() })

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
