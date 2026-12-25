import { loadPersistedNames, mergePersistedNames, replacePersistedNames } from '../utils/nodeDisplay'
import { localRead, runtimeInterval } from './localRead'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { LocalApiError, localApi, localGatewayApi, localHttp } from '../services/local/localApi'
import { mapExperienceToUiState, describeUiState } from '../utils/experienceState'
import type {
  AccelerationConfig,
  AccelerationStatus,
  ExperienceStatePayload,
  LocalCapabilities,
  LocalNodeStatus,
  UiState
} from '../types/local'

/**
 * 本机体验状态 store。
 * 页面只读这里，不自行拼多个低层接口；不通过错误字符串推断状态。
 */
export const useExperienceStore = defineStore('experience', () => {
  const loading = ref(false)
  const error = ref<LocalApiError | null>(null)
  const experience = ref<ExperienceStatePayload | null>(null)
  const capabilities = ref<LocalCapabilities | null>(null)
  const acceleration = ref<AccelerationStatus | null>(null)
  const applying = ref(false)

  const uiState = computed<UiState>(() => {
    if (loading.value && !experience.value) return 'loading'
    if (applying.value) return 'applying'
    // 云端会话失效优先于本机 READY —— 否则用户看不到要登录
    if (error.value?.needLogin) return 'needs_login'
    if (error.value && !experience.value) return 'error'
    if (experience.value) return mapExperienceToUiState(experience.value.state)
    return 'loading'
  })

  const uiStateLabel = computed(() => describeUiState(uiState.value))
  const isDesktop = computed(() => capabilities.value?.form === 'pc' || !capabilities.value?.form)
  const isGateway = computed(() => capabilities.value?.form === 'gw')
  const primaryAction = computed(() => experience.value?.primary_action || '')

  const feature = (name: keyof LocalCapabilities['features']): boolean => {
    if (!capabilities.value) return false
    return !!capabilities.value.features[name]
  }

  function captureError(e: unknown) {
    const err = e instanceof LocalApiError ? e : new LocalApiError({
      success: false,
      message: e instanceof Error ? e.message : String(e)
    })
    error.value = err
    return err
  }

  // 只保存本标签页的展示字段。重载时先展示旧摘要，等待本机确认后才允许操作。
  const snapshotKey = 'mynet.node.metrics.v1'
  const nodeStatus = ref<LocalNodeStatus>({})
  const nodeReady = ref(false)
  const nodeError = ref<LocalApiError | null>(null)
  const nodeStale = ref(false)
  const identityInfo = ref<Record<string, string>>({})
  const identityName = computed(() => identityInfo.value.node_name || '')
  const nodeNames = ref(loadPersistedNames())
  const names = localRead(() => localApi.getNodeNames(), res => {
    nodeNames.value = mergePersistedNames(res.names || {})
  }, () => {})

  async function refreshNames() {
    const epoch = sessionEpoch
    const res = await localApi.refreshNodeNames()
    if (epoch !== sessionEpoch) return
    replacePersistedNames(res.names || {})
    names.prime(res)
  }

  // 页面级只读配置缓存，仅驻留内存。登录切换、显式刷新和配置写入时清空。
  const settings = new Map<string, { task: Promise<unknown>; expires: number }>()
  let sessionEpoch = 0
  function readSetting<T>(key: string, fetchValue: () => Promise<T>, force = false, ttl = Infinity): Promise<T> {
    const cached = settings.get(key)
    if (!force && cached && Date.now() < cached.expires) return cached.task as Promise<T>
    const task = fetchValue().catch(e => {
      if (settings.get(key)?.task === task) settings.delete(key)
      throw e
    })
    settings.set(key, { task, expires: Date.now() + ttl })
    return task
  }
  function invalidateSettings(key?: string) {
    if (key === undefined) settings.clear()
    else settings.delete(key)
  }

  function syncNames() {
    nodeNames.value = loadPersistedNames()
  }

  try {
    const data = JSON.parse(sessionStorage.getItem(snapshotKey) || 'null')
    const age = Date.now() - data?.at
    if (age >= 0 && age < 24 * 60 * 60_000) {
      const { state, driver, overlay_ip, routes_ok, tun_up, rx_bytes, tx_bytes, peers_total, peers_routed } = data
      nodeStatus.value = { state, driver, overlay_ip, routes_ok, tun_up, rx_bytes, tx_bytes, peers_total, peers_routed }
      nodeStale.value = true
    }
  } catch { /* WebView 可能禁用存储 */ }

  // 运行态发生迁移后，下一个周期改取 Agent 的聚合判定，同一周期只采集一次。
  const node = localRead(async () => {
    if (nodeReady.value && experience.value && experience.value.node?.state !== nodeStatus.value.state) {
      const aggregate = await localApi.getExperienceState()
      if (aggregate.node?.state === 'UNAVAILABLE') throw new Error('节点状态不可用')
      return { value: aggregate.node, aggregate }
    }
    return { value: await localGatewayApi.getNodeStatus(), aggregate: undefined }
  }, ({ value, aggregate }) => {
    if (aggregate) experience.value = aggregate
    else if (experience.value?.node?.state === value.state && experience.value) experience.value.node = value
    nodeReady.value = true
    nodeError.value = null
    nodeStatus.value = value
    nodeStale.value = false
    const { state, driver, overlay_ip, routes_ok, tun_up, rx_bytes, tx_bytes, peers_total, peers_routed } = value
    try {
      sessionStorage.setItem(snapshotKey, JSON.stringify({
        at: Date.now(), state, driver, overlay_ip, routes_ok, tun_up, rx_bytes, tx_bytes, peers_total, peers_routed
      }))
    } catch { /* 仍可使用内存缓存 */ }
  }, e => {
    nodeStale.value = true
    nodeError.value = captureError(e)
  }, runtimeInterval)
  const identity = localRead(async () => {
    const res = await localHttp.get('/config/identity')
    const { node_id, node_name, tenant_name, user_email, driver } = res.data?.data || {}
    return { node_id, node_name, tenant_name, user_email, driver }
  }, info => { identityInfo.value = info }, () => {})
  let stateStarted = 0
  const state = localRead(() => {
    stateStarted = Date.now()
    error.value = null
    return localApi.getExperienceState()
  }, value => {
    experience.value = value
    const info = value.wizard?.identity
    if (info) {
      const { node_id, node_name, tenant_name, user_email, driver } = info
      identity.prime({ node_id, node_name, tenant_name, user_email, driver })
    }
    // /experience/state 内含同一次 node-status --json 输出，首屏与操作后无需再执行一次。
    if (value.node?.state && value.node.state !== 'UNAVAILABLE') node.prime({ value: value.node, aggregate: value }, stateStarted)
    else {
      node.invalidate()
      nodeStale.value = true
      nodeReady.value = false
    }
  }, captureError)
  const caps = localRead(() => localApi.getCapabilities(), value => {
    capabilities.value = value
  }, e => {
    if (e instanceof LocalApiError && e.status === 404) capabilities.value = null
    else captureError(e)
  })
  const accel = localRead(() => localApi.getAccelerationStatus(), value => {
    acceleration.value = value
  }, captureError, runtimeInterval)

  let generation = 0
  async function refreshExperience(force = true) {
    const current = ++generation
    loading.value = force || !experience.value
    try {
      await state.read(force)
    } finally {
      if (current === generation) loading.value = false
    }
  }

  function refreshCapabilities() { return caps.read(true) }
  function refreshAcceleration(force = true) { return accel.read(force) }
  function refreshNode(force = true) { return node.read(force) }

  async function refreshAll(force = true) {
    if (force) invalidateSettings()
    const session = sessionEpoch
    // /peers/names may refill an expired cache from the cloud.
    void names.read()
    await Promise.all([refreshExperience(force), caps.read(force), accel.read(force)])
    if (session === sessionEpoch && !experience.value?.wizard?.identity) await identity.read(force)
  }

  function refreshRuntime() {
    node.invalidate()
    invalidateSettings()
    return Promise.all([refreshExperience(), refreshAcceleration()])
  }

  function resetSession() {
    sessionEpoch++
    invalidateSettings()
    nodeNames.value = replacePersistedNames({})
    for (const resource of [node, identity, state, caps, accel, names]) resource.invalidate()
    generation++
    loading.value = false
    error.value = null
    experience.value = capabilities.value = acceleration.value = null
    identityInfo.value = {}
    nodeStatus.value = {}
    nodeReady.value = false
    nodeError.value = null
    nodeStale.value = false
    try { sessionStorage.removeItem(snapshotKey) } catch { /* optional */ }
  }

  async function applyAcceleration(cfg: AccelerationConfig) {
    applying.value = true
    error.value = null
    try {
      await localApi.putAcceleration(cfg)
      invalidateSettings()
      await localApi.applyAcceleration()
      await refreshAcceleration()
    } catch (e) {
      error.value = e instanceof LocalApiError ? e : new LocalApiError({
        success: false,
        message: e instanceof Error ? e.message : String(e)
      })
      throw e
    } finally {
      applying.value = false
    }
  }

  return {
    readSetting, invalidateSettings, identityInfo, nodeNames, refreshNames, syncNames,
    nodeStatus, nodeReady, nodeError, nodeStale, identityName, refreshNode, refreshRuntime, resetSession,
    loading,
    applying,
    error,
    experience,
    capabilities,
    acceleration,
    uiState,
    uiStateLabel,
    isDesktop,
    isGateway,
    primaryAction,
    feature,
    refreshExperience,
    refreshCapabilities,
    refreshAcceleration,
    refreshAll,
    applyAcceleration
  }
})
