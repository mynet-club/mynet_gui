// @vitest-environment node
import axios from 'axios'
import { afterAll, describe, expect, it } from 'vitest'
import { localApi, localHttp } from '../localApi'

const bridge = process.env.MYNET_P66_BRIDGE_URL
const originalBaseURL = localHttp.defaults.baseURL
const originalAdapter = localHttp.defaults.adapter
const originalRedirects = localHttp.defaults.maxRedirects
const originalProxy = localHttp.defaults.proxy

async function action(command: Parameters<typeof localApi.utcAction>[0]) {
  try {
    return await localApi.utcAction(command)
  } catch (error) {
    const localError = error as { reasonCode?: unknown; status?: unknown }
    throw new Error(`local action ${command.operation} peer=${command.peer_id ?? '-'} rejected: ${String(localError.reasonCode ?? `HTTP_${String(localError.status ?? 'unknown')}`)}`)
  }
}

describe.skipIf(!bridge)('P66 GUI to one Laravel pair database', () => {
  afterAll(() => {
    localHttp.defaults.baseURL = originalBaseURL
    localHttp.defaults.adapter = originalAdapter
    localHttp.defaults.maxRedirects = originalRedirects
    localHttp.defaults.proxy = originalProxy
    delete localHttp.defaults.headers.common.Cookie
    delete localHttp.defaults.headers.common.Origin
  })

  it('pairs A-B idempotently, syncs, adds A-C, then revokes both peers in order', async () => {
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
    const node = '3764021915150630'
    const peerB = '3764021915150631'
    const peerC = '3764021915150632'

    for (const result of [
      await action({ node_id: node, operation: 'pair', peer_id: peerB }),
      await action({ node_id: node, operation: 'pair', peer_id: peerB }),
    ]) {
      expect(result.cloud).toBe('paired')
      expect(result.applied).toBe(true)
    }
    const restored = await action({ node_id: node, operation: 'sync' })
    expect(restored.cloud).toBe('synced')
    expect(restored.applied).toBe(true)
    const pairC = await action({ node_id: node, operation: 'pair', peer_id: peerC })
    expect(pairC.cloud).toBe('paired')
    expect(pairC.applied).toBe(true)
    const repeatAfterPolicyChange = await action({ node_id: node, operation: 'pair', peer_id: peerB })
    expect(repeatAfterPolicyChange.cloud).toBe('paired')
    expect(repeatAfterPolicyChange.applied).toBe(true)

    const revokeB = await action({ node_id: node, operation: 'revoke', peer_id: peerB })
    expect(revokeB.cloud).toBe('revoked')
    expect(revokeB.applied).toBe(true)
    const repeatRevokeB = await action({ node_id: node, operation: 'revoke', peer_id: peerB })
    expect(repeatRevokeB.cloud).toBe('not_found')
    const baselineStopped = await localApi.putUtcAcceleration(false)
    expect(baselineStopped.enabled).toBe(false)
    expect(baselineStopped.running).toBe(false)
    const enabled = await action({ node_id: node, operation: 'enable' })
    expect(enabled.applied).toBe(true)
    const enabledAgain = await action({ node_id: node, operation: 'enable' })
    expect(enabledAgain.applied).toBe(true)
    const stopped = await localApi.putUtcAcceleration(false)
    expect(stopped.enabled).toBe(false)
    expect(stopped.running).toBe(false)
    const revokeC = await action({ node_id: node, operation: 'revoke', peer_id: peerC })
    expect(revokeC.cloud).toBe('revoked')
    expect(revokeC.applied).toBe(true)
  }, 60000)
})
