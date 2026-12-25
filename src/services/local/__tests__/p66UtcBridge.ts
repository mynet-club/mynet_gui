import axios from 'axios'
import { onTestFinished } from 'vitest'
import { localHttp } from '../localApi'

export const bridge = process.env.MYNET_P66_BRIDGE_URL

export async function attachBridge() {
  if (!bridge || !/^http:\/\/127\.0\.0\.1:\d+$/.test(bridge)) throw new Error('Expected a loopback bridge')
  const cookieResponse = await axios.get(bridge + '/', { adapter: 'http', proxy: false, maxRedirects: 0 })
  const setCookie = cookieResponse.headers['set-cookie']
  const cookie = Array.isArray(setCookie) ? setCookie[0]?.split(';', 1)[0] : undefined
  if (!cookie) throw new Error('localapi did not issue a session cookie')

  // Scope loopback routing and credentials to this test without changing Axios defaults.
  const interceptor = localHttp.interceptors.request.use(config => {
    config.baseURL = bridge + '/api/v1'
    config.adapter = 'http'
    config.proxy = false
    config.maxRedirects = 0
    config.headers.set('Origin', bridge)
    config.headers.set('Cookie', cookie)
    return config
  })
  onTestFinished(() => localHttp.interceptors.request.eject(interceptor))
}
