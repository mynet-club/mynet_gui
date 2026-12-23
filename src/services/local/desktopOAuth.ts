import { isAxiosError } from 'axios'
import { localHttp } from './localApi'

type BrowserPrompt = { authorize_url: string; digits: string; handle: string }
type LoginState = {
  logged_in: boolean
  user_id: string
  tenant_id: string
  user_email?: string
  user_name?: string
}

function waitForPoll(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const timer = setTimeout(done, ms)
    function done() {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    signal.addEventListener('abort', done, { once: true })
  })
}

// The Agent pins the browser destination and keeps the claim credentials in memory.
// Let start finish even if the view closes, so we can cancel its newly issued handle.
export async function desktopLogin(
  tenant: string,
  provider: string,
  signal: AbortSignal,
  prompt: (url: string, digits: string) => void
): Promise<LoginState | undefined> {
  const deadline = Date.now() + 180000
  const response = await localHttp.post('/wizard/oauth/start', { tenant_id: tenant, provider })
  const flow: BrowserPrompt = response.data?.data
  if (!flow?.handle) throw new Error('无法创建桌面授权')
  const claim = { handle: flow.handle }
  let consumed = false
  try {
    if (signal.aborted) return
    if (!/^\d{6}$/.test(flow.digits) || !flow.authorize_url?.startsWith('https://')) {
      throw new Error('授权页面无效')
    }
    prompt(flow.authorize_url, flow.digits)
    let delay = 2000
    while (!signal.aborted && Date.now() < deadline) {
      await waitForPoll(Math.min(deadline - Date.now(), delay), signal)
      if (signal.aborted) return
      if (Date.now() >= deadline) break
      try {
        const poll = await localHttp.post('/wizard/oauth/poll', claim, { signal })
        if (signal.aborted) return
        const data = poll.data?.data
        delay = 2000
        if (data?.status === 'pending') continue
        if (!data?.logged_in || String(data.tenant_id) !== tenant) throw new Error('登录状态与网络区不匹配')
        consumed = true
        return data as LoginState
      } catch (err) {
        if (!isAxiosError(err) || err.response?.status !== 429) throw err
        delay = Math.max(2, Number(err.response.headers['retry-after']) || 2) * 1000
      }
    }
    if (!signal.aborted) throw new Error('登录已超时，请重试')
  } finally {
    if (!consumed) {
      localHttp.post('/wizard/oauth/cancel', claim).catch(() => {
        // A competing claim may have consumed the ticket. Unreachable sessions expire in 180 s.
      })
    }
  }
}
