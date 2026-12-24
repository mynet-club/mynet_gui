import { beforeEach, describe, expect, it, vi } from 'vitest'
import { activateAndConnect, activateDevice, autoCreateAndConnect, bindAndConnect, bindDevice, checkDeviceOnline, deployAndConnect } from '../deviceBinding'

const api = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn(), tenant: vi.fn() }))
vi.mock('../localApi', () => ({ localHttp: api, readLocalTenantId: api.tenant }))

describe('设备部署', () => {
  beforeEach(() => { vi.resetAllMocks() })
  it('使用绑定结果的网络区，connect 负责准备密钥，验证目标在线才算完成', async () => {
    api.post.mockResolvedValue({ data: { success: true, stage: 'started' } })
    api.get.mockResolvedValue({ data: { target_running: true } })
    expect(await bindAndConnect('45', () => false)).toBe(true)
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post).toHaveBeenCalledWith('/wizard/deploy-connect', { node_id: '45' }, { timeout: 300000 })
    expect(api.get).toHaveBeenCalledWith('/node-status', { params: { expected_node_id: '45' }, timeout: 8000 })
    expect(api.tenant).not.toHaveBeenCalled()
  })
  it('原子部署支持携带 separate_from 与 private_hex，自动创建支持 connect=true', async () => {
    api.post.mockResolvedValueOnce({ data: { success: true, stage: 'started' } })
    const res1 = await deployAndConnect('45', { separateFrom: 'm-old', privateHex: 'abcd' })
    expect(res1.success).toBe(true)
    expect(api.post).toHaveBeenCalledWith('/wizard/deploy-connect', {
      node_id: '45',
      separate_from: 'm-old',
      private_hex: 'abcd'
    }, { timeout: 300000 })

    api.post.mockResolvedValueOnce({ data: { success: true, stage: 'started', data: { created: true, node: { node_id: '46' } } } })
    const res2 = await autoCreateAndConnect({ nodeName: 'Mac', separateFrom: 'm-old' })
    expect(res2.data?.node?.node_id).toBe('46')
    expect(api.post).toHaveBeenCalledWith('/wizard/create-connect', {
      node_name: 'Mac',
      separate_from: 'm-old',
      vpn_type: 'gnb',
      connect: true
    }, { timeout: 300000 })
  })
  it('仅完成配置不能视为已启动，已有节点允许返回选择页', async () => {
    api.post.mockResolvedValueOnce({ data: { success: true } })
    await expect(deployAndConnect('45')).rejects.toThrow()
    api.post.mockResolvedValueOnce({ data: { success: true } })
    await expect(activateAndConnect('abc', '45')).rejects.toThrow()
    expect(api.post).toHaveBeenLastCalledWith('/config/activate-connect', expect.objectContaining({ node: '45' }), { timeout: 180000 })
    api.post.mockResolvedValueOnce({ data: { success: true, data: { created: false } } })
    expect((await autoCreateAndConnect({ nodeName: 'Mac' })).data?.created).toBe(false)
    expect(await checkDeviceOnline('')).toBe(false)
    expect(api.get).not.toHaveBeenCalled()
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
