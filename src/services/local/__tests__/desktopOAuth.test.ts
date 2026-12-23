import { beforeEach, describe, expect, it, vi } from 'vitest'
import { desktopLogin } from '../desktopOAuth'
const post = vi.hoisted(() => vi.fn())
vi.mock('../localApi', () => ({ localHttp: { post } }))

const prompt = vi.fn()
const claim = { handle: 'client-handle' }
const start = (url: string) => ({ data: { data: { ...claim, authorize_url: url } } })
const state = 'c'.repeat(64)
const authUrl = (provider: 'google' | 'github') => {
  const base = provider === 'google'
    ? 'https://accounts.google.com/o/oauth2/v2/auth'
    : 'https://github.com/login/oauth/authorize'
  const scope = provider === 'google' ? 'openid email profile' : 'read:user user:email'
  const query = new URLSearchParams({
    client_id: 'test-client',
    response_type: 'code',
    scope,
    state,
    code_challenge: 'challenge',
    code_challenge_method: 'S256',
    redirect_uri: `http://127.0.0.1:8096/oauth/${provider}/callback`
  })
  return `${base}?${query}`
}
const google = authUrl('google')
const github = authUrl('github')
const prefix = '/wizard/oauth/loopback/'

describe('Desktop OAuth loopback', () => {
  beforeEach(() => {
    post.mockReset().mockResolvedValue({})
    prompt.mockClear()
  })
  it.each([['google', google], ['github', github]] as const)('opens %s once and waits for one event', async (provider, url) => {
    const state = { logged_in: true, user_id: '1', tenant_id: '2' }
    post.mockResolvedValueOnce(start(url)).mockResolvedValueOnce({ data: { data: state } })
    const { signal } = new AbortController()
    expect(await desktopLogin('2', provider, signal, prompt)).toEqual(state)
    expect(prompt).toHaveBeenCalledWith(url)
    expect(post).toHaveBeenCalledTimes(2)
    expect(post).toHaveBeenLastCalledWith(prefix + 'wait', claim, { signal, timeout: 190000 })
  })
  it.each([
    github,
    google.replace('8096', '8097'),
    google.replace('accounts.google.com', 'example.org'),
    google.replace('code_challenge_method=S256', 'code_challenge_method=plain'),
    google.replace('response_type=code', 'response_type=token'),
    google.replace(state, 'short'),
    google.replace('scope=openid+email+profile', 'scope=openid')
  ])('rejects unexpected destinations or OAuth parameters', async url => {
    post.mockResolvedValueOnce(start(url))
    await expect(desktopLogin('2', 'google', new AbortController().signal, prompt)).rejects.toThrow()
    expect(prompt).not.toHaveBeenCalled()
    expect(post).toHaveBeenLastCalledWith(prefix + 'cancel', claim)
  })
  it('cancels even if start is in flight', async () => {
    post.mockResolvedValueOnce(start(google))
    const controller = new AbortController()
    const pending = desktopLogin('2', 'google', controller.signal, prompt)
    controller.abort()
    await pending
    expect(prompt).not.toHaveBeenCalled()
    expect(post).toHaveBeenLastCalledWith(prefix + 'cancel', claim)
  })
  it('does not retry on timeout', async () => {
    post.mockResolvedValueOnce(start(google)).mockRejectedValueOnce(new Error('timeout'))
    await expect(desktopLogin('2', 'google', new AbortController().signal, prompt)).rejects.toThrow('timeout')
    expect(post).toHaveBeenCalledTimes(3)
    expect(post).toHaveBeenLastCalledWith(prefix + 'cancel', claim)
  })
})
