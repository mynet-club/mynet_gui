import { beforeEach, describe, expect, it, vi } from 'vitest'
import { localApi, localHttp } from '../localApi'

describe('localApi UTC action endpoint', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    [{ node_id: '101', operation: 'pair', peer_id: '202' }, 'paired'],
    [{ node_id: '101', operation: 'revoke', peer_id: '202' }, 'revoked'],
    [{ node_id: '101', operation: 'sync' }, 'synced'],
    [{ node_id: '101', operation: 'enable' }, 'enabled'],
    [{ node_id: '101', operation: 'enroll' }, 'enrolled']
  ] as const)('sends %s as one local action request', async (command, cloud) => {
    const requestSpy = vi.spyOn(localHttp, 'request').mockResolvedValue({
      status: 200,
      data: {
        success: true,
        data: { cloud, applied: true, message: cloud }
      }
    } as never)

    const result = await localApi.utcAction(command)

    expect(requestSpy).toHaveBeenCalledTimes(1)
    expect(requestSpy).toHaveBeenCalledWith({
      method: 'post',
      url: '/utc/actions',
      data: command,
      timeout: 80000
    })
    expect(result).toEqual({ cloud, applied: true, message: cloud })
  })

  it('does not fall back to the old multi-request orchestration after failure', async () => {
    const requestSpy = vi.spyOn(localHttp, 'request').mockRejectedValue(new Error('action failed'))

    await expect(localApi.utcAction({ node_id: '101', operation: 'pair', peer_id: '202' })).rejects.toThrow()

    expect(requestSpy).toHaveBeenCalledTimes(1)
  })
})
