import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const storage = new Map<string, unknown>()
const localHttpPost = vi.fn()
const localHttpGet = vi.fn()
const apiLogin = vi.fn()
const apiLogout = vi.fn()
const apiGetCurrentUser = vi.fn()
const getUserTenants = vi.fn()
const refreshAll = vi.fn()
let mockLocalMode = true

vi.mock('quasar', () => ({
  LocalStorage: {
    getItem: (k: string) => (storage.has(k) ? storage.get(k) : null),
    set: (k: string, v: unknown) => storage.set(k, v),
    remove: (k: string) => storage.delete(k)
  }
}))

vi.mock('../../config/localMode', () => ({
  isLocalMode: () => mockLocalMode
}))

vi.mock('../../services/local/localApi', () => ({
  localHttp: {
    post: (...args: unknown[]) => localHttpPost(...args),
    get: (...args: unknown[]) => localHttpGet(...args)
  }
}))

vi.mock('../../services/api', () => ({
  apiService: {
    login: (...args: unknown[]) => apiLogin(...args),
    logout: (...args: unknown[]) => apiLogout(...args),
    getCurrentUser: (...args: unknown[]) => apiGetCurrentUser(...args),
    updateUserProfile: vi.fn()
  }
}))

vi.mock('../../services/tenant/tenantService', () => ({
  tenantService: {
    getUserTenants: (...args: unknown[]) => getUserTenants(...args),
    switchTenant: vi.fn(),
    joinTenant: vi.fn()
  }
}))

vi.mock('../experience', () => ({
  useExperienceStore: () => ({
    resetSession: vi.fn(),
    refreshAll
  })
}))

import { useAuthStore } from '../auth'

describe('useAuthStore unified local session', () => {
  beforeEach(() => {
    storage.clear()
    vi.clearAllMocks()
    mockLocalMode = true
    setActivePinia(createPinia())
    apiGetCurrentUser.mockRejectedValue(new Error('optional'))
    getUserTenants.mockResolvedValue([{ tenant_id: 9001, name: 'Demo Zone' }])
    refreshAll.mockResolvedValue(undefined)
  })

  afterEach(() => {
    storage.clear()
  })

  it('accepts a completed desktop authorization without a password or a second login', async () => {
    const auth = useAuthStore()
    await auth.completeLocalLogin({ logged_in: true, user_id: '991122334455667799', user_email: 'demo@example.invalid', tenant_id: '9001' })
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.token).toBeNull()
    expect(storage.has('auth_token')).toBe(false)
    expect(localHttpPost).not.toHaveBeenCalled()
    expect(apiLogin).not.toHaveBeenCalled()
    expect(refreshAll).toHaveBeenCalledOnce()
    mockLocalMode = false
    await expect(auth.completeLocalLogin({ logged_in: true })).rejects.toThrow()
  })

  it('issues a single login via /wizard/login in local mode without storing tokens in browser storage', async () => {
    localHttpPost.mockResolvedValue({
      data: {
        success: true,
        data: {
          logged_in: true,
          user_id: '42',
          user_name: 'Demo User',
          user_email: 'demo@example.invalid',
          tenant_id: '9001'
        }
      }
    })

    localHttpGet.mockResolvedValueOnce({ data: { data: { resolved: true, tenant_id: '9001' } } })
    const auth = useAuthStore()
    await auth.login({ email: 'demo@example.invalid', password: 'not-a-real-password' })

    expect(localHttpPost).toHaveBeenCalledTimes(1)
    expect(localHttpPost).toHaveBeenCalledWith('/wizard/login', {
      email: 'demo@example.invalid',
      password: 'not-a-real-password',
      tenant_id: '9001'
    })
    expect(apiLogin).not.toHaveBeenCalled()
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.user?.email).toBe('demo@example.invalid')
    expect(auth.token).toBeNull()
    expect(storage.get('auth_token')).toBeUndefined()
    expect(storage.get('refresh_token')).toBeUndefined()
  })

  it('keeps a selected tenant instead of falling back to the relay host', async () => {
    localHttpPost.mockRejectedValueOnce(new Error('test stop'))
    await expect(useAuthStore().login({ email: 'a@example.invalid', password: 'test-only', zone: '1000000000000123' })).rejects.toThrow()
    expect(localHttpGet).not.toHaveBeenCalled()
    expect(localHttpPost).toHaveBeenCalledWith('/wizard/login', expect.objectContaining({ tenant_id: '1000000000000123' }))
  })

  it('does not send credentials for an unknown gateway', async () => {
    localHttpGet.mockResolvedValueOnce({ data: { data: { resolved: false } } })
    await expect(useAuthStore().login({ email: 'a@example.invalid', password: 'test-only' })).rejects.toThrow()
    expect(localHttpPost).not.toHaveBeenCalled()
  })

  it('clears previous tenant and user state when switching accounts or logging out in local mode', async () => {
    localHttpPost.mockResolvedValue({ data: { success: true } })
    const auth = useAuthStore()
    auth.syncFromLocalSession({
      logged_in: true,
      user_id: '1',
      user_email: 'first@example.invalid',
      tenant_id: '9001'
    })
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.user?.tenant_id).toBe(9001)

    auth.syncFromLocalSession({
      logged_in: true,
      user_id: '2',
      user_email: 'second@example.invalid',
      tenant_id: '9002'
    })
    expect(auth.user?.email).toBe('second@example.invalid')
    expect(auth.user?.tenant_id).toBe(9002)

    await auth.logout()
    expect(localHttpPost).toHaveBeenCalledWith('/wizard/logout')
    expect(apiLogout).not.toHaveBeenCalled()
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.user).toBeNull()
    expect(auth.currentTenant).toBeNull()
  })

  it('preserves independent pure Web login flow when isLocalMode is false', async () => {
    mockLocalMode = false
    apiLogin.mockResolvedValue({
      data: {
        auth_token: 'web-token-demo',
        refresh_token: 'web-refresh-demo',
        expires_at: Date.now() + 3600_000,
        user: { id: '7', user_id: '7', name: 'Web User', email: 'web@example.invalid', tenant_id: 9001 }
      }
    })

    const auth = useAuthStore()
    await auth.login({ email: 'web@example.invalid', password: 'not-a-real-password' })

    expect(apiLogin).toHaveBeenCalledTimes(1)
    expect(localHttpPost).not.toHaveBeenCalled()
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.token).toBe('web-token-demo')
  })
})
