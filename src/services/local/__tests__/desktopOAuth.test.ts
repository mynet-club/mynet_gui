import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { desktopLogin } from '../desktopOAuth'
const post = vi.hoisted(() => vi.fn())
vi.mock('../localApi', () => ({ localHttp: { post } }))

const prompt = vi.fn()
const url = 'https://example.org/api/v1/auth/desktop/authorize/test'
const claim = { handle: 'client-handle' }
const start = { data: { data: { ...claim, authorize_url: url, digits: '123456' } } }
const pending = { data: { data: { status: 'pending' } } }

describe('Desktop OAuth', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    post.mockReset().mockResolvedValue(pending).mockResolvedValueOnce(start)
    prompt.mockClear()
  })
  afterEach(() => { vi.useRealTimers() })

  it('opens the supplied URL, polls with a local handle and backs off on 429', async () => {
    const state = { logged_in: true, user_id: '1', tenant_id: '2' }
    post.mockRejectedValueOnce({ isAxiosError: true, response: { status: 429, headers: { 'retry-after': 6 } } })
      .mockResolvedValueOnce(pending).mockResolvedValueOnce({ data: { data: state } })
    const result = desktopLogin('2', 'google', new AbortController().signal, prompt)
    await vi.advanceTimersByTimeAsync(1999)
    expect(prompt).toHaveBeenCalledWith(url, '123456')
    expect(post).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(6000)
    expect(post).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(2001)
    expect(await result).toEqual(state)
    expect(post).toHaveBeenCalledTimes(4)
    expect(post).toHaveBeenLastCalledWith('/wizard/oauth/poll', claim, expect.anything())
  })

  it('cancels even if the login window closes during start', async () => {
    const controller = new AbortController()
    const result = desktopLogin('2', 'github', controller.signal, prompt)
    controller.abort()
    await result
    expect(prompt).not.toHaveBeenCalled()
    expect(post).toHaveBeenLastCalledWith('/wizard/oauth/cancel', claim)
  })

  it('stops at 180 seconds', async () => {
    const result = expect(desktopLogin('2', 'google', new AbortController().signal, prompt)).rejects.toThrow('超时')
    await vi.advanceTimersByTimeAsync(180000)
    await result
    expect(post).toHaveBeenCalledTimes(91)
    expect(post).toHaveBeenLastCalledWith('/wizard/oauth/cancel', claim)
  })
})
