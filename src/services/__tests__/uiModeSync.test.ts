import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  fetchUiModeFromLocalApi,
  modeForRoutePath,
  normalizeSharedUiMode,
  resetUiModeSyncCache,
  syncUiModeToLocalApi,
} from '../uiModeSync'

describe('uiModeSync', () => {
  beforeEach(() => {
    resetUiModeSyncCache()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('normalizes mode aliases consistently', () => {
    expect(normalizeSharedUiMode('lite')).toBe('lite')
    expect(normalizeSharedUiMode('pro')).toBe('expert')
    expect(normalizeSharedUiMode('expert')).toBe('expert')
    expect(normalizeSharedUiMode('')).toBe('lite')
  })

  it('maps routes to lite vs expert mode', () => {
    expect(modeForRoutePath('/lite')).toBe('lite')
    expect(modeForRoutePath('/local/home')).toBe('expert')
    expect(modeForRoutePath('/cloud/nodes')).toBe('expert')
    expect(modeForRoutePath('/diagnostics')).toBe('expert')
    expect(modeForRoutePath('/auth/login')).toBeNull()
  })

  it('syncs and fetches mode via localapi when on localhost', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { mode: 'expert' } }),
    })
    const setItem = vi.fn()
    vi.stubGlobal('window', { location: { hostname: '127.0.0.1' } })
    vi.stubGlobal('localStorage', { setItem })
    vi.stubGlobal('fetch', fetchMock)

    const ok = await syncUiModeToLocalApi('expert', 'gui')
    expect(ok).toBe(true)
    expect(setItem).toHaveBeenCalledWith('mynet_ui_mode', 'pro')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/ui/mode',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ mode: 'expert', source: 'gui' }),
      })
    )

    // 重复同步同一模式去重
    await syncUiModeToLocalApi('expert', 'gui')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // 读取模式
    const got = await fetchUiModeFromLocalApi()
    expect(got).toBe('expert')
  })
})
