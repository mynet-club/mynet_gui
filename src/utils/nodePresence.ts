import type { LocalPeer } from '../types/local'

/**
 * MyNet 节点双状态统一模型（前端唯一权威解析与能力门禁）
 *
 * 永久架构原则：
 * 「设备状态是节点属性，连接状态是节点之间的关系。」
 *
 * - DeviceStatus 描述目标设备自身 MyNet 管理服务（mynetd）的运行状态，
 *   禁止通过本机 GNB 链路/延迟/路由反推或覆盖。
 * - ConnectionStatus 描述本机观察者（localNodeId）与目标节点（remoteNodeId）之间
 *   的数据面连接关系，禁止通过云端心跳在线/离线直接推断。
 */

export type DeviceStatus = 'online' | 'offline' | 'unmanaged' | 'unknown'

export type ConnectionStatus = 'direct' | 'relay' | 'disconnected' | 'connecting' | 'unknown'

export interface DevicePresence {
  nodeId: string
  deviceStatus: DeviceStatus
  /** 最后一次云端心跳时间戳（Unix 秒）；无心跳或未托管时为 null */
  lastHeartbeatAt: number | null
  /** 是否明确支持 MyNet 管理服务（mynetd）；未知时为 null */
  managementSupported: boolean | null
}

export interface ConnectionPresence {
  localNodeId: string
  remoteNodeId: string
  connectionStatus: ConnectionStatus
  /** 仅直连有效且测得正值时提供（ms）；中继/断开/未测得为 null */
  latencyMs: number | null
  /** 最后一次有效链路收包确认时间（Unix 秒）；不同于 observedAt */
  lastConfirmedAt: number | null
  /** 本次状态采集时间（Unix 秒） */
  observedAt: number | null
  /** 内核路由是否已安装（独立维度，不等于已连接） */
  routed: boolean | null
}

export interface StatusDisplayMeta {
  label: string
  color: 'green' | 'blue' | 'yellow' | 'gray' | 'neutral'
  tooltip: string
}

/** GNB 默认链路确认窗口（秒），对齐 mynet_gnb GNB_NODE_UPDATE_INTERVAL_SEC = 37*2+1 */
export const DEFAULT_LINK_FRESHNESS_SEC = 75
/** 允许的时钟微偏（秒） */
export const DEFAULT_CLOCK_SKEW_SEC = 5
/** 云端心跳默认在线窗口（秒），对齐 mynet_api Node::isRecentlyOnline() 3 分钟 */
export const DEFAULT_HEARTBEAT_WINDOW_SEC = 180

export const DEVICE_STATUS_TOOLTIP_BASE = '设备状态反映 MyNet 管理服务的运行情况。'
export const CONNECTION_STATUS_TOOLTIP_BASE = '连接状态反映本机与目标设备之间的实际组网链路。'

export const DEVICE_STATUS_META: Record<DeviceStatus, StatusDisplayMeta> = {
  online: {
    label: '在线',
    color: 'green',
    tooltip: `${DEVICE_STATUS_TOOLTIP_BASE}当前管理服务心跳正常。`,
  },
  offline: {
    label: '离线',
    color: 'gray',
    tooltip: `${DEVICE_STATUS_TOOLTIP_BASE}当前已托管设备心跳超时。`,
  },
  unmanaged: {
    label: '未托管',
    color: 'neutral',
    tooltip: '该设备未接入 MyNet 管理服务，仍可通过组网正常访问。',
  },
  unknown: {
    label: '未知',
    color: 'neutral',
    tooltip: `${DEVICE_STATUS_TOOLTIP_BASE}当前缺少有效状态信息。`,
  },
}

export const CONNECTION_STATUS_META: Record<ConnectionStatus, StatusDisplayMeta> = {
  direct: {
    label: '直连',
    color: 'green',
    tooltip: `${CONNECTION_STATUS_TOOLTIP_BASE}当前存在有效直连链路。`,
  },
  relay: {
    label: '中继',
    color: 'blue',
    tooltip: `${CONNECTION_STATUS_TOOLTIP_BASE}当前通过中继链路通信。`,
  },
  connecting: {
    label: '连接中',
    color: 'yellow',
    tooltip: `${CONNECTION_STATUS_TOOLTIP_BASE}正在建立连接。`,
  },
  disconnected: {
    label: '未连接',
    color: 'gray',
    tooltip: `${CONNECTION_STATUS_TOOLTIP_BASE}当前无有效链路。`,
  },
  unknown: {
    label: '未知',
    color: 'neutral',
    tooltip: `${CONNECTION_STATUS_TOOLTIP_BASE}当前无法获取可靠连接状态。`,
  },
}

export function getCombinedStatusTooltip(
  deviceStatus: DeviceStatus,
  connectionStatus: ConnectionStatus
): string {
  if (deviceStatus === 'offline' && isConnectionActive(connectionStatus)) {
    return '设备管理服务当前离线，网络连接仍然可用。'
  }
  if (deviceStatus === 'unmanaged') {
    return '该设备未接入 MyNet 管理服务，仍可通过组网正常访问。'
  }
  return `${DEVICE_STATUS_META[deviceStatus].tooltip} ${CONNECTION_STATUS_META[connectionStatus].tooltip}`
}

export function isConnectionActive(status: ConnectionStatus): boolean {
  return status === 'direct' || status === 'relay'
}

function parseTimestampSec(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    // 兼容毫秒级与秒级时间戳
    return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value)
  }
  if (typeof value === 'string' && value.trim()) {
    const num = Number(value.trim())
    if (Number.isFinite(num) && num > 0) {
      return num > 1e12 ? Math.floor(num / 1000) : Math.floor(num)
    }
    const parsed = Date.parse(value.trim())
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed / 1000)
    }
  }
  return null
}

function normalizeDeviceStatusEnum(raw: unknown): DeviceStatus | null {
  const s = String(raw ?? '').trim().toLowerCase()
  if (s === 'online' || s === 'offline' || s === 'unmanaged' || s === 'unknown') {
    return s
  }
  return null
}

/**
 * 归一化原始连接状态枚举（不依赖任何云端心跳或路由字段）。
 */
export function normalizeConnectionStatus(raw: unknown): ConnectionStatus {
  const value = String(raw ?? '').trim().toLowerCase()
  if (['direct', 'direct_ipv4', 'direct_ipv6', 'dual_stack', 'p2p'].includes(value)) {
    return 'direct'
  }
  if (value === 'relay' || value === 'derp') {
    return 'relay'
  }
  if (value === 'connecting') {
    return 'connecting'
  }
  if (value === 'offline' || value === 'disconnected' || value === 'indirect') {
    return 'disconnected'
  }
  return 'unknown'
}

/**
 * 从云端节点记录解析 DevicePresence。
 * 严格遵循：
 * 1. 优先消费后端权威字段 device_presence / device_status / management_supported；
 * 2. 兼容旧版云端 API：有托管证据（machine_id / last_seen / node_app_version）→ online/offline；
 *    无托管证据但有完整纯组网配置证据（node_status>=1 + virtual IP + legacy_binding 或显式无 machine_id）→ unmanaged；
 *    字段不足或未配置（node_status=-1）→ unknown；
 * 3. 严禁读取任何本机 GNB 链路/延迟/路由字段。
 */
export function resolveDevicePresence(
  raw: Record<string, unknown> | null | undefined,
  options?: { nowSec?: number; heartbeatWindowSec?: number }
): DevicePresence {
  const nodeId = String(raw?.node_id ?? raw?.id ?? '')
  if (!raw || typeof raw !== 'object') {
    return {
      nodeId,
      deviceStatus: 'unknown',
      lastHeartbeatAt: null,
      managementSupported: null,
    }
  }

  const nowSec = options?.nowSec ?? Math.floor(Date.now() / 1000)
  const heartbeatWindowSec = options?.heartbeatWindowSec ?? DEFAULT_HEARTBEAT_WINDOW_SEC

  const nested =
    raw.device_presence && typeof raw.device_presence === 'object'
      ? (raw.device_presence as Record<string, unknown>)
      : null

  const lastHeartbeatAt =
    parseTimestampSec(nested?.last_heartbeat_at) ??
    parseTimestampSec(raw.last_heartbeat_ts) ??
    parseTimestampSec(raw.last_heartbeat_at) ??
    parseTimestampSec(raw.last_seen)

  const explicitStatus =
    normalizeDeviceStatusEnum(nested?.device_status) ??
    normalizeDeviceStatusEnum(raw.device_status)

  const explicitMgmt =
    typeof nested?.management_supported === 'boolean'
      ? nested.management_supported
      : typeof raw.management_supported === 'boolean'
        ? raw.management_supported
        : null

  if (explicitStatus !== null) {
    return {
      nodeId: String(nested?.node_id ?? nodeId),
      deviceStatus: explicitStatus,
      lastHeartbeatAt,
      managementSupported:
        explicitMgmt !== null
          ? explicitMgmt
          : explicitStatus === 'online' || explicitStatus === 'offline'
            ? true
            : explicitStatus === 'unmanaged'
              ? false
              : null,
    }
  }

  // ── 旧版云端 API 兼容回退 ─────────────────────────────────
  const hasMachineId =
    raw.machine_bound === true ||
    (typeof raw.machine_id === 'string' && raw.machine_id.trim() !== '')
  const hasAppVersion =
    typeof raw.node_app_version === 'string' && raw.node_app_version.trim() !== ''
  const hasDeviceMeta = raw.os_name != null && String(raw.os_name).trim() !== ''
  const hasManagedEvidence =
    hasMachineId || lastHeartbeatAt !== null || hasAppVersion || hasDeviceMeta

  const nodeStatusNum =
    typeof raw.node_status === 'number'
      ? raw.node_status
      : typeof raw.node_status === 'string' && raw.node_status.trim() !== ''
        ? Number(raw.node_status)
        : null

  const recentlyOnline =
    raw.recently_online === true ||
    raw.online === true ||
    (nodeStatusNum === 2 &&
      lastHeartbeatAt !== null &&
      lastHeartbeatAt <= nowSec + DEFAULT_CLOCK_SKEW_SEC &&
      nowSec - lastHeartbeatAt <= heartbeatWindowSec)

  if (hasManagedEvidence) {
    return {
      nodeId,
      deviceStatus: recentlyOnline ? 'online' : 'offline',
      lastHeartbeatAt,
      managementSupported: true,
    }
  }

  // 无任何托管证据时，只有在明确具备纯 GNB 组网配置证据时才判定 unmanaged
  const hasVirtualIp = Boolean(raw.node_ip || raw.virtual_ip || raw.vpn_ip || raw.vip)
  const isMeshConfigured = hasVirtualIp && (explicitMgmt === false || raw.legacy_binding === true)

  if (isMeshConfigured) {
    return {
      nodeId,
      deviceStatus: 'unmanaged',
      lastHeartbeatAt: null,
      managementSupported: false,
    }
  }

  return {
    nodeId,
    deviceStatus: 'unknown',
    lastHeartbeatAt: null,
    managementSupported: null,
  }
}

export interface ResolveConnectionContext {
  localNodeId: string
  /** 本机 GNB 进程与 tun 接口是否处于运行态 */
  localRunning: boolean
  /** 本次采集时间（Unix 秒） */
  observedAtSec?: number | null | undefined
  /** 链路确认有效期（秒），默认 75s */
  freshnessWindowSec?: number | undefined
  /** 当前时间（Unix 秒，用于测试注入） */
  nowSec?: number | undefined
}

/**
 * 从本机 `/api/v1/node-status` 单条 peer 解析 ConnectionPresence。
 * 严格遵循：
 * 1. 绝不凭 routed===true / latency_ms>0 / 云端 online 判定已连接；
 * 2. 若本机 GNB 未运行，直接返回 disconnected；
 * 3. 若存在 last_confirmed_at 且超出有效期窗口，视为历史残留 → disconnected 并清空 latencyMs；
 * 4. 延迟缺失/为 0 但直连有效时，仍保持 direct 且 latencyMs=null。
 */
export function resolveConnectionPresence(
  peer: LocalPeer | Record<string, unknown> | null | undefined,
  context: ResolveConnectionContext
): ConnectionPresence {
  const localNodeId = String(peer?.local_node_id ?? context.localNodeId ?? '')
  const remoteNodeId = String(peer?.node_id ?? '')
  const observedAt =
    parseTimestampSec(peer?.observed_at) ??
    (context.observedAtSec != null ? parseTimestampSec(context.observedAtSec) : null)
  const routed = typeof peer?.routed === 'boolean' ? peer.routed : null

  if (!context.localRunning) {
    return {
      localNodeId,
      remoteNodeId,
      connectionStatus: 'disconnected',
      latencyMs: null,
      lastConfirmedAt: null,
      observedAt,
      routed,
    }
  }

  if (!peer) {
    return {
      localNodeId,
      remoteNodeId,
      connectionStatus: 'unknown',
      latencyMs: null,
      lastConfirmedAt: null,
      observedAt,
      routed: null,
    }
  }

  const rawStatus =
    peer.connection_status !== undefined && peer.connection_status !== ''
      ? peer.connection_status
      : peer.link

  let connectionStatus = normalizeConnectionStatus(rawStatus)
  const lastConfirmedAt = parseTimestampSec(peer.last_confirmed_at)
  const nowSec = context.nowSec ?? Math.floor(Date.now() / 1000)
  const freshnessWindowSec = context.freshnessWindowSec ?? DEFAULT_LINK_FRESHNESS_SEC

  if (isConnectionActive(connectionStatus) && lastConfirmedAt !== null) {
    const isFresh =
      lastConfirmedAt > 0 &&
      lastConfirmedAt <= nowSec + DEFAULT_CLOCK_SKEW_SEC &&
      nowSec - lastConfirmedAt <= freshnessWindowSec
    if (!isFresh) {
      connectionStatus = 'disconnected'
    }
  }

  const rawLat = peer.latency_ms
  const parsedLat =
    typeof rawLat === 'number' && Number.isFinite(rawLat) && rawLat > 0
      ? Math.round(rawLat)
      : null

  return {
    localNodeId,
    remoteNodeId,
    connectionStatus,
    latencyMs: connectionStatus === 'direct' ? parsedLat : null,
    lastConfirmedAt: isConnectionActive(connectionStatus) ? lastConfirmedAt : null,
    observedAt,
    routed,
  }
}

/**
 * 解析云端历史连接快照（用于 ActiveRoutesPage / useNodeSummary）。
 * 历史快照必须同时满足 online===true 且 seen_at 在新鲜窗口内，
 * 否则视为 disconnected，避免把已过期的历史直连记录当成当前连接。
 */
export function resolveSnapshotConnectionPresence(
  row: Record<string, unknown> | null | undefined,
  options?: { localNodeId?: string; nowMs?: number; freshnessWindowMs?: number }
): ConnectionPresence {
  const localNodeId = String(options?.localNodeId ?? row?.node_id ?? '')
  const remoteNodeId = String(row?.peer_id ?? '')
  const nowMs = options?.nowMs ?? Date.now()
  const freshnessWindowMs = options?.freshnessWindowMs ?? DEFAULT_LINK_FRESHNESS_SEC * 1000
  const seenMs = row?.seen_at ? Date.parse(String(row.seen_at)) : Number.NaN
  const isFresh =
    row?.online === true &&
    Number.isFinite(seenMs) &&
    seenMs <= nowMs + DEFAULT_CLOCK_SKEW_SEC * 1000 &&
    nowMs - seenMs <= freshnessWindowMs

  if (!isFresh) {
    return {
      localNodeId,
      remoteNodeId,
      connectionStatus: row?.online === false || (row?.online === true && Number.isFinite(seenMs) && seenMs < nowMs)
        ? 'disconnected' : 'unknown',
      latencyMs: null,
      lastConfirmedAt: null,
      observedAt: Math.floor(nowMs / 1000),
      routed: null,
    }
  }

  const connStatus = normalizeConnectionStatus(row?.conn_type)
  const rawLat = Number(row?.latency ?? 0)
  return {
    localNodeId,
    remoteNodeId,
    connectionStatus: connStatus,
    latencyMs: connStatus === 'direct' && Number.isFinite(rawLat) && rawLat > 0 ? Math.round(rawLat) : null,
    lastConfirmedAt: Math.floor(seenMs / 1000),
    observedAt: Math.floor(nowMs / 1000),
    routed: null,
  }
}

/**
 * 观察者隔离 + 单调请求序号保护的连接状态存储。
 *
 * 解决：
 * - 多本机节点/身份切换后的缓存污染（按 localNodeId 隔离）；
 * - 异步旧请求晚返回覆盖新状态（requestSeq 单调守卫）；
 * - 本机 API 失败时不把所有远端批量判定离线（状态保持 unknown 或标记采集异常）。
 */
export class ConnectionPresenceStore {
  private currentLocalNodeId = ''
  private latestSeq = 0
  private localApiHealthy = true
  private localRunning = false
  private byObserver = new Map<string, Map<string, ConnectionPresence>>()
  private ipIndexByObserver = new Map<string, Map<string, ConnectionPresence>>()

  nextRequestSeq(): number {
    this.latestSeq += 1
    return this.latestSeq
  }

  isLatestSeq(seq: number): boolean {
    return seq === this.latestSeq
  }

  getLocalNodeId(): string {
    return this.currentLocalNodeId
  }

  isLocalApiHealthy(): boolean {
    return this.localApiHealthy
  }

  isLocalRunning(): boolean {
    return this.localRunning
  }

  /**
   * 写入一次本机 `/api/v1/node-status` 采集快照。
   * 返回 false 表示该响应已过期（旧请求晚返回）被丢弃。
   */
  applyLocalNodeStatus(
    seq: number,
    status: {
      active_node_id?: string | null
      node_id?: string | null
      state?: string | null
      process_up?: boolean
      tun_up?: boolean
      observed_at?: number | null
      link_freshness_sec?: number | null
      peers?: Array<LocalPeer | Record<string, unknown>>
    } | null,
    nowSec?: number
  ): boolean {
    if (seq < this.latestSeq) {
      return false
    }
    this.latestSeq = seq
    if (!status) {
      this.localApiHealthy = false
      return true
    }

    const localNodeId = String(status.node_id ?? '')
    const active = String(status.active_node_id ?? '')
    if (active && active !== localNodeId) return this.markLocalApiFailure(seq)
    this.localApiHealthy = true
    this.currentLocalNodeId = localNodeId
    const stateUpper = String(status.state ?? '').toUpperCase()
    if (stateUpper === 'UNAVAILABLE' || (!stateUpper && status.process_up == null && status.tun_up == null)) {
      return this.markLocalApiFailure(seq)
    }
    const localRunning =
      typeof status.process_up === 'boolean' && typeof status.tun_up === 'boolean'
        ? status.process_up && status.tun_up
        : stateUpper === 'RUNNING' || stateUpper === 'DEGRADED'
    this.localRunning = localRunning

    const nodeMap = new Map<string, ConnectionPresence>()
    const ipMap = new Map<string, ConnectionPresence>()
    const freshnessWindowSec =
      typeof status.link_freshness_sec === 'number' && status.link_freshness_sec > 0
        ? status.link_freshness_sec
        : DEFAULT_LINK_FRESHNESS_SEC

    const ambiguous = new Set<string>()
    for (const peer of status.peers ?? []) {
      if (peer.is_self || (peer.local_node_id && String(peer.local_node_id) !== localNodeId)) continue
      const presence = resolveConnectionPresence(peer, {
        localNodeId,
        localRunning,
        observedAtSec: status.observed_at ?? null,
        freshnessWindowSec,
        nowSec,
      })
      if (presence.remoteNodeId) {
        nodeMap.set(presence.remoteNodeId, presence)
      }
      const overlay = String(peer.overlay ?? '').trim()
      if (overlay && !ambiguous.has(overlay)) {
        if (ipMap.has(overlay)) {
          ambiguous.add(overlay)
          ipMap.delete(overlay)
        } else {
          ipMap.set(overlay, presence)
        }
      }
    }

    this.byObserver.set(localNodeId, nodeMap)
    this.ipIndexByObserver.set(localNodeId, ipMap)
    return true
  }

  /**
   * 本机 API 请求失败时调用：绝不将远端设备批量标记离线，而是置采集状态为不可用。
   */
  markLocalApiFailure(seq: number): boolean {
    if (seq < this.latestSeq) {
      return false
    }
    this.latestSeq = seq
    this.localApiHealthy = false
    return true
  }

  /**
   * 切换本机节点身份：立即切换当前观察者上下文，不污染其他观察者缓存。
   */
  switchObserver(localNodeId: string): void {
    if (localNodeId !== this.currentLocalNodeId) this.latestSeq++
    this.currentLocalNodeId = String(localNodeId ?? '')
  }

  /**
   * 读取当前观察者对目标节点的连接状态。
   */
  get(remoteNodeId: string, remoteOverlayIp?: string | null, observerNodeId?: string): ConnectionPresence {
    const localNodeId = observerNodeId !== undefined ? String(observerNodeId) : this.currentLocalNodeId
    const targetId = String(remoteNodeId ?? '')

    if (!this.localApiHealthy) {
      return {
        localNodeId,
        remoteNodeId: targetId,
        connectionStatus: 'unknown',
        latencyMs: null,
        lastConfirmedAt: null,
        observedAt: null,
        routed: null,
      }
    }

    const nodeMap = this.byObserver.get(localNodeId)
    if (nodeMap && targetId && nodeMap.has(targetId)) {
      return nodeMap.get(targetId)!
    }

    const ipMap = this.ipIndexByObserver.get(localNodeId)
    const ip = String(remoteOverlayIp ?? '').trim()
    const candidate = ipMap?.get(ip)
    if (candidate && (!targetId || !candidate.remoteNodeId)) {
      return candidate
    }

    return {
      localNodeId,
      remoteNodeId: targetId,
      connectionStatus: this.localRunning ? 'unknown' : 'disconnected',
      latencyMs: null,
      lastConfirmedAt: null,
      observedAt: null,
      routed: null,
    }
  }
}

// ── 第九章：功能可用性统一判断 ────────────────────────────────────────────

export interface CapabilityDecision {
  allowed: boolean
  reason: string | null
}

/**
 * 网络访问类功能可用性（Ping / SSH / RDP / SMB / 浏览器 / 虚拟 IP / 数据面传输）。
 * 严禁仅因 deviceStatus 为 offline / unmanaged / unknown 而禁用！
 */
export function canAttemptNetworkAccess(input: {
  hasVirtualIp: boolean
  authorized?: boolean
  localNetworkReady?: boolean
  deviceStatus?: DeviceStatus
  connectionStatus?: ConnectionStatus
}): CapabilityDecision {
  if (!input.hasVirtualIp) {
    return { allowed: false, reason: '目标设备未分配虚拟 IP，无法发起网络访问' }
  }
  if (input.authorized === false) {
    return { allowed: false, reason: '未获得该设备的网络访问授权' }
  }
  if (input.localNetworkReady === false) {
    return { allowed: false, reason: '本机组网服务未就绪，请先启动本机网络' }
  }
  return { allowed: true, reason: null }
}

/**
 * 远程管理类功能可用性（远程配置同步 / 远程升级 / 远程重启 / 托管诊断 / 远程服务管理）。
 * 必须依赖目标设备的 mynetd 管理服务在线。
 */
export function canUseManagementService(
  device: Pick<DevicePresence, 'deviceStatus' | 'managementSupported'> | DeviceStatus
): CapabilityDecision {
  const status: DeviceStatus = typeof device === 'string' ? device : device.deviceStatus
  const supported = typeof device === 'string' ? null : device.managementSupported

  if (status === 'unmanaged' || supported === false) {
    return { allowed: false, reason: '该设备未接入 MyNet 管理服务，不支持远程管理' }
  }
  if (status === 'offline') {
    return { allowed: false, reason: '设备管理服务当前离线，暂不支持远程管理' }
  }
  if (status === 'unknown') {
    return { allowed: false, reason: '设备管理状态未知，暂不支持远程管理' }
  }
  return { allowed: true, reason: null }
}

// ── 第九章：统计、筛选、排序（严格区分两个维度） ─────────────────────────

export interface DualStatusSummary {
  total: number
  deviceOnline: number
  deviceOffline: number
  deviceUnmanaged: number
  deviceUnknown: number
  connected: number
  direct: number
  relay: number
  connecting: number
  disconnected: number
  connectionUnknown: number
}

export function summarizeDualStatus(
  items: Array<{ deviceStatus: DeviceStatus; connectionStatus: ConnectionStatus }>
): DualStatusSummary {
  const summary: DualStatusSummary = {
    total: items.length,
    deviceOnline: 0,
    deviceOffline: 0,
    deviceUnmanaged: 0,
    deviceUnknown: 0,
    connected: 0,
    direct: 0,
    relay: 0,
    connecting: 0,
    disconnected: 0,
    connectionUnknown: 0,
  }
  for (const item of items) {
    switch (item.deviceStatus) {
      case 'online':
        summary.deviceOnline += 1
        break
      case 'offline':
        summary.deviceOffline += 1
        break
      case 'unmanaged':
        summary.deviceUnmanaged += 1
        break
      default:
        summary.deviceUnknown += 1
        break
    }
    switch (item.connectionStatus) {
      case 'direct':
        summary.direct += 1
        summary.connected += 1
        break
      case 'relay':
        summary.relay += 1
        summary.connected += 1
        break
      case 'connecting':
        summary.connecting += 1
        break
      case 'disconnected':
        summary.disconnected += 1
        break
      default:
        summary.connectionUnknown += 1
        break
    }
  }
  return summary
}

export type DualStatusFilter =
  | 'all'
  | 'connected'
  | 'direct'
  | 'relay'
  | 'disconnected'
  | 'device_online'
  | 'device_offline'
  | 'device_unmanaged'

export function matchesDualStatusFilter(
  item: { deviceStatus: DeviceStatus; connectionStatus: ConnectionStatus },
  filter: DualStatusFilter
): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'connected':
      return isConnectionActive(item.connectionStatus)
    case 'direct':
      return item.connectionStatus === 'direct'
    case 'relay':
      return item.connectionStatus === 'relay'
    case 'disconnected':
      return item.connectionStatus === 'disconnected'
    case 'device_online':
      return item.deviceStatus === 'online'
    case 'device_offline':
      return item.deviceStatus === 'offline'
    case 'device_unmanaged':
      return item.deviceStatus === 'unmanaged'
  }
}

const CONNECTION_SORT_WEIGHT: Record<ConnectionStatus, number> = {
  direct: 0,
  relay: 1,
  connecting: 2,
  disconnected: 3,
  unknown: 4,
}

const DEVICE_SORT_WEIGHT: Record<DeviceStatus, number> = {
  online: 0,
  unmanaged: 1,
  offline: 2,
  unknown: 3,
}

export function compareByDualStatus(
  a: { deviceStatus: DeviceStatus; connectionStatus: ConnectionStatus; latencyMs?: number | null },
  b: { deviceStatus: DeviceStatus; connectionStatus: ConnectionStatus; latencyMs?: number | null }
): number {
  const connDiff =
    CONNECTION_SORT_WEIGHT[a.connectionStatus] - CONNECTION_SORT_WEIGHT[b.connectionStatus]
  if (connDiff !== 0) return connDiff
  if (a.connectionStatus === 'direct' && b.connectionStatus === 'direct') {
    const latA = a.latencyMs ?? Number.MAX_SAFE_INTEGER
    const latB = b.latencyMs ?? Number.MAX_SAFE_INTEGER
    if (latA !== latB) return latA - latB
  }
  return DEVICE_SORT_WEIGHT[a.deviceStatus] - DEVICE_SORT_WEIGHT[b.deviceStatus]
}
