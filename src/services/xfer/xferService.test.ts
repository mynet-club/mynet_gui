import { beforeEach, describe, expect, it, vi } from 'vitest'
import { xferService } from './xferService'

const client = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }))
vi.mock('../local/localApi', () => ({ localHttp: client }))
vi.mock('../api', () => ({ api: client }))
vi.mock('../../config/localMode', () => ({ isLocalMode: () => true }))

describe('Xfer without a native shell', () => {
  beforeEach(() => { vi.resetAllMocks() })

  it('does not expose a send action on old Agents', async () => {
    client.get.mockRejectedValueOnce(new Error('404'))
    expect(await xferService.available()).toBe(false)
    client.get.mockResolvedValueOnce({ data: { data: { protocol: 1 } } })
    expect(await xferService.available()).toBe(true)
  })

  it('streams chunks including empty files and queues only opaque IDs', async () => {
    client.post.mockImplementation(async (_path, blob, config) => ({
      data: { data: { id: config.params.name === '空' ? 'a' : 'b', offset: config.params.offset + blob.size } },
    }))
    const file = (name: string, size: number) => Object.assign(new Blob([new Uint8Array(size)]), { name }) as File
    const files = await xferService.stage([file('空', 0), file('文件', 4194305)], () => {})
    expect(client.post.mock.calls.map(c => c[1].size)).toEqual([0, 4194304, 1])
    expect(client.post.mock.calls[2]?.[2].params).toMatchObject({ id: 'b', offset: 4194304 })
    client.post.mockResolvedValueOnce({ data: {} })
    await xferService.queueSend('task', files)
    expect(client.post).toHaveBeenLastCalledWith('/xfer/queue', { id: 'task', files: ['a', 'b'] }, expect.anything())
  })

  it('refuses incomplete writes before creating a request', async () => {
    client.post.mockResolvedValueOnce({ data: { data: { id: 'id', offset: 0 } } })
    await expect(xferService.stage([new Blob(['x']) as File], () => {})).rejects.toThrow('暂存文件不完整')
  })
})
