import { localHttp } from './localApi'

type BrowserPrompt = { authorize_url: string; handle: string }
type LoginState = {
  logged_in: boolean
  user_id: string
  tenant_id: string
  user_email?: string
  user_name?: string
}

// The Agent pins the browser destination and keeps the claim credentials in memory.
// Let start finish even if the view closes, so we can cancel its newly issued handle.
export async function desktopLogin(
  tenant: string,
  provider: string,
  signal: AbortSignal,
  prompt: (url: string) => void
): Promise<LoginState | undefined> {
  const response = await localHttp.post('/wizard/oauth/loopback/start', { tenant_id: tenant, provider })
  const flow: BrowserPrompt = response.data?.data
  if (!flow?.handle) throw new Error('无法创建桌面授权')
  const claim = { handle: flow.handle }
  let consumed = false
  try {
    if (signal.aborted) return
    const url = new URL(flow.authorize_url)
    const expected = provider === 'google' ? 'https://accounts.google.com/o/oauth2/v2/auth'
      : provider === 'github' ? 'https://github.com/login/oauth/authorize' : ''
    if (url.origin + url.pathname !== expected || url.username || url.password ||
        url.searchParams.get('redirect_uri') !== `http://127.0.0.1:8096/oauth/${provider}/callback`) {
      throw new Error('授权页面无效')
    }
    prompt(flow.authorize_url)
    // A single local request sleeps until the browser callback wakes the Agent.
    const result = await localHttp.post('/wizard/oauth/loopback/wait', claim, { signal, timeout: 190000 })
    if (signal.aborted) return
    const data = result.data?.data
    if (!data?.logged_in || String(data.tenant_id) !== tenant) throw new Error('登录状态与网络区不匹配')
    consumed = true
    return data as LoginState
  } finally {
    if (!consumed) {
      localHttp.post('/wizard/oauth/loopback/cancel', claim).catch(() => {
        // A competing claim may have consumed the ticket. Unreachable sessions expire in 180 s.
      })
    }
  }
}
