// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { localApi } from '../localApi'
import { attachBridge, bridge } from './p66UtcBridge'

describe.skipIf(!bridge)('P66 GUI to localapi bridge', () => {
  it('enrolls through Laravel and syncs the resulting projection through the real loopback route', async () => {
    await attachBridge()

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
