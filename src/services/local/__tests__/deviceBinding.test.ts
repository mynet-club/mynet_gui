import { beforeEach, describe, expect, it, vi } from 'vitest'
import { activateDevice, bindAndConnect, bindDevice, checkDeviceOnline } from '../deviceBinding'

const api = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn(), tenant: vi.fn() }))
vi.mock('../localApi', () => ({ localHttp: api, readLocalTenantId: api.tenant }))

describe('设备部署', () => {
  beforeEach(() => { vi.resetAllMocks() })
  it('使用绑定结果的网络区，connect 负责准备密钥，验证目标在线才算完成', async () => {
    api.post.mockResolvedValueOnce({ data: { success: true, data: { tenant_id: '123', node: { node_id: 45 } } } })
      .mockResolvedValue({ data: { success: true } })
    api.get.mockResolvedValue({ data: { data: { state: 'RUNNING', node_id: '45' } } })
    expect(await bindAndConnect('45', () => false)).toBe(true)
    expect(api.post.mock.calls.map(c => c[0])).toEqual(['/wizard/bind-machine', '/config/active', '/config/connect'])
    expect(api.post.mock.calls[1]?.[1]).toEqual({ tenant: '123', node: '45', setup_only: true })
    expect(api.tenant).not.toHaveBeenCalled()
  })
  it('绑定冲突或返回其他设备时不继续激活', async () => {
    api.post.mockRejectedValueOnce(new Error('conflict'))
    await expect(bindAndConnect('45', () => false)).rejects.toThrow('conflict')
    api.post.mockResolvedValueOnce({ data: { success: true, data: { node: { node_id: 46 } } } })
    await expect(bindDevice('45')).rejects.toThrow()
    expect(api.post).toHaveBeenCalledTimes(2)
  })
  it('缺少网络区时停止，旧设备在线也不能误报新配置上线', async () => {
    api.tenant.mockResolvedValue('')
    await expect(activateDevice('45')).rejects.toThrow()
    expect(api.post).not.toHaveBeenCalled()
    api.get.mockResolvedValue({ data: { data: { state: 'RUNNING', node_id: '46' } } })
    expect(await checkDeviceOnline('45')).toBe(false)
  })
})
