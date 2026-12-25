import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useExperienceStore } from '../experience'

const api = vi.hoisted(() => ({
  getExperienceState: vi.fn(), getCapabilities: vi.fn(), getAccelerationStatus: vi.fn(),
  getNodeStatus: vi.fn(), get: vi.fn(), getNodeNames: vi.fn(), refreshNodeNames: vi.fn()
}))
vi.mock('../../services/local/localApi', () => ({
  localApi: api, localGatewayApi: api, localHttp: api, LocalApiError: class extends Error {}
}))

describe('本机状态缓存', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetAllMocks()
    setActivePinia(createPinia())
    vi.stubGlobal('sessionStorage', {
      getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn()
    })
    api.getExperienceState.mockResolvedValue({ state: 'READY', node: { state: 'RUNNING' } })
    api.getNodeNames.mockResolvedValue({ names: { '1': 'alpha' } })
    api.getNodeStatus.mockResolvedValue({ state: 'RUNNING' })
    api.get.mockResolvedValue({ data: { data: { node_name: 'test' } } })
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('本机首屏不等云端名称，复用身份，操作后同步节点和加速', async () => {
    const store = useExperienceStore()
    api.getNodeNames.mockReturnValue(new Promise(() => {}))
    api.getExperienceState.mockResolvedValue({
      wizard: { identity: { node_name: 'local' } }, node: { state: 'RUNNING' }
    })
    await store.refreshExperience(false)
    await store.refreshAll(false)
    expect(store.identityName).toBe('local')
    expect(api.get).not.toHaveBeenCalled()
    expect(api.getExperienceState).toHaveBeenCalledTimes(1)
    api.getExperienceState.mockResolvedValue({ node: { state: 'STOPPED' } })
    api.getAccelerationStatus.mockResolvedValue({ enabled: false })
    await store.refreshRuntime()
    expect(store.nodeStatus.state).toBe('STOPPED')
    expect(store.acceleration?.enabled).toBe(false)
  })

  it('首屏复用聚合结果，反复切页与后台检查只按运行周期读取运行态', async () => {
    const store = useExperienceStore()
    await Promise.all([store.refreshAll(false), store.refreshAll(false)])
    vi.advanceTimersByTime(4_999)
    await store.refreshNode(false)
    expect(api.getNodeStatus).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    api.getNodeStatus.mockResolvedValue({ state: 'STOPPED', peers: [{ latency_ms: 73 }] })
    await Promise.all([store.refreshNode(false), store.refreshNode(false)])
    expect(api.getNodeStatus).toHaveBeenCalledTimes(1)
    expect(store.nodeStatus.peers?.[0]?.latency_ms).toBe(73)
    expect(store.nodeStatus.state).toBe('STOPPED')
    api.getAccelerationStatus.mockResolvedValue({ enabled: true })
    await Promise.all([store.refreshAcceleration(false), store.refreshAcceleration(false)])
    expect(store.acceleration?.enabled).toBe(true)
    expect(api.getAccelerationStatus).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(7 * 86400_000)
    await store.refreshAll(false)
    for (const fn of [api.getExperienceState, api.getCapabilities, api.get, api.getNodeNames]) {
      expect(fn).toHaveBeenCalledTimes(1)
    }
    await store.refreshAll()
    expect(api.getCapabilities).toHaveBeenCalledTimes(2)
    expect(api.getAccelerationStatus).toHaveBeenCalledTimes(4)
  })

  it('切回 Lite 复用在途与已完成请求，过期、写入或失败后重新获取', async () => {
    const store = useExperienceStore()
    const read = vi.fn().mockResolvedValue(1)
    const get = () => store.readSetting('lite:devices', read, false, 300_000)
    await Promise.all([get(), get()])
    await store.readSetting('lite:share', read)
    store.invalidateSettings('lite:share')
    vi.advanceTimersByTime(299_999)
    await get()
    expect(read).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(1)
    read.mockRejectedValueOnce(new Error('offline'))
    await expect(get()).rejects.toThrow('offline')
    await get()
    expect(read).toHaveBeenCalledTimes(4)
    await store.readSetting('lite:devices', read, true)
    expect(read).toHaveBeenCalledTimes(5)
  })

  it('状态迁移后下个周期复用 Agent 判定，不重复采集', async () => {
    const store = useExperienceStore()
    await store.refreshAll(false)
    vi.advanceTimersByTime(60_000)
    api.getNodeStatus.mockResolvedValue({ state: 'STOPPED' })
    await store.refreshNode(false)
    api.getExperienceState.mockResolvedValue({ state: 'READY_OFFLINE', node: { state: 'STOPPED' } })
    vi.advanceTimersByTime(60_000)
    await store.refreshNode(false)
    expect(store.experience?.state).toBe('READY_OFFLINE')
    expect(api.getExperienceState).toHaveBeenCalledTimes(2)
    expect(api.getNodeStatus).toHaveBeenCalledTimes(1)
    expect(api.getAccelerationStatus).toHaveBeenCalledTimes(1)
  })

  it('显式刷新名称替换旧记录，写入、登出使配置缓存失效', async () => {
    const store = useExperienceStore()
    await store.refreshAll(false)
    expect(store.nodeNames).toEqual({ '1': 'alpha' })
    api.refreshNodeNames.mockResolvedValue({ names: { '2': 'new' } })
    await store.refreshNames()
    expect(store.nodeNames).toEqual({ '2': 'new' })
    const load = vi.fn().mockResolvedValue(true)
    await store.readSetting('dns', load)
    await store.readSetting('dns', load)
    expect(load).toHaveBeenCalledTimes(1)
    store.invalidateSettings()
    await store.readSetting('dns', load)
    store.resetSession()
    await store.readSetting('dns', load)
    expect(load).toHaveBeenCalledTimes(3)
  })

  it('操作前的慢响应不能回滚新值，断线保留旧值，自动重试也限频', async () => {
    const store = useExperienceStore()
    let finish!: (v: unknown) => void
    api.getNodeStatus.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockResolvedValue({ rx_bytes: 2, node_id: 'private' })
    const slow = store.refreshNode(false)
    await store.refreshNode()
    finish({ rx_bytes: 1 })
    await slow
    expect(store.nodeStatus.rx_bytes).toBe(2)
    expect(sessionStorage.setItem).toHaveBeenCalledTimes(1)
    expect(vi.mocked(sessionStorage.setItem).mock.calls[0]![1]).not.toContain('private')
    api.getNodeStatus.mockRejectedValueOnce(new Error('offline'))
    await store.refreshNode()
    expect(store.nodeStale).toBe(true)
    expect(store.nodeStatus.rx_bytes).toBe(2)
    await store.refreshNode(false)
    expect(store.nodeStale).toBe(true)
    vi.advanceTimersByTime(60_000)
    await store.refreshNode(false)
    expect(store.nodeStale).toBe(false)
  })

  it('重载只恢复近期展示字段，退出后丢弃在途结果', async () => {
    vi.mocked(sessionStorage.getItem).mockReturnValue(JSON.stringify({
      at: Date.now(), state: 'RUNNING', peers_total: 3, node_id: 'private'
    }))
    const store = useExperienceStore()
    expect(store.nodeStatus.state).toBe('RUNNING')
    expect(store.nodeReady).toBe(false)
    expect(store.nodeStatus.peers_total).toBe(3)
    expect(store.nodeStatus.node_id).toBeUndefined()
    api.getNodeStatus.mockResolvedValue({ peers_total: 5 })
    const pending = store.refreshNode()
    store.resetSession()
    await pending
    expect(store.nodeStatus).toEqual({})
    expect(sessionStorage.removeItem).toHaveBeenCalled()
    vi.advanceTimersByTime(86400_000)
    setActivePinia(createPinia())
    expect(useExperienceStore().nodeStatus).toEqual({})
  })
})
