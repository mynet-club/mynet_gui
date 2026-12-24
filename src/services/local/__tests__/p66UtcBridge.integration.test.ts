// @vitest-environment node
import axios from 'axios'
import { afterAll, describe, expect, it } from 'vitest'
import { localApi, localHttp } from '../localApi'

const bridge = process.env.MYNET_P66_BRIDGE_URL
const originalBaseURL = localHttp.defaults.baseURL
const originalAdapter = localHttp.defaults.adapter
const originalRedirects = localHttp.defaults.maxRedirects
const originalProxy = localHttp.defaults.proxy

describe.skipIf(!bridge)('P66 GUI to localapi bridge', () => {
  afterAll(() => {
    localHttp.defaults.baseURL = originalBaseURL
    localHttp.defaults.adapter = originalAdapter
    localHttp.defaults.maxRedirects = originalRedirects
    localHttp.defaults.proxy = originalProxy
    delete localHttp.defaults.headers.common.Cookie
    delete localHttp.defaults.headers.common.Origin
  })

  it('enrolls through Laravel and syncs the resulting projection through the real loopback route', async () => {
    if (!bridge || !/^http:\/\/127\.0\.0\.1:\d+$/.test(bridge)) throw new Error('Expected a loopback bridge')

    const cookieResponse = await axios.get(bridge + '/', { adapter: 'http', proxy: false, maxRedirects: 0 })
    const setCookie = cookieResponse.headers['set-cookie']
    const cookie = Array.isArray(setCookie) ? setCookie[0]?.split(';', 1)[0] : undefined
    if (!cookie) throw new Error('localapi did not issue a session cookie')

    localHttp.defaults.baseURL = bridge + '/api/v1'
    localHttp.defaults.adapter = 'http'
    localHttp.defaults.proxy = false
    localHttp.defaults.maxRedirects = 0
    localHttp.defaults.headers.common.Origin = bridge
    localHttp.defaults.headers.common.Cookie = cookie

    const enrolled = await localApi.utcAction({ node_id: '3764021915150630', operation: 'enroll' })
    expect(enrolled.cloud).toBe('enrolled')
    expect(enrolled.applied).toBe(true)

    const repeated = await localApi.utcAction({ node_id: '3764021915150630', operation: 'enroll' })
    expect(repeated.cloud).toBe('enrolled')
    expect(repeated.applied).toBe(true)

    const synced = await localApi.utcAction({ node_id: '3764021915150630', operation: 'sync' })
    expect(synced.cloud).toBe('synced')
    expect(synced.applied).toBe(true)
  })
})
