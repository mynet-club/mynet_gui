/**
 * AI 加速 —— 权威加速设备发现服务
 *
 * 消费 mynet_api `GET /api/v1/acceleration/devices`，由云端唯一裁决三条件：
 *  1) 具备网关类型（NODE_TYPE_GATEWAY）
 *  2) 开启了 Proxy Server
 *  3) 当前用户具备使用权限（personal / friend / tenant 扩展点）
 */

import { api } from '../api'
import type { ApiResponse } from '../../types/api'

export type AccelerationAccessSource = 'personal' | 'friend' | 'tenant' | (string & {})

export interface AccelerationCapabilityState {
  desired_enabled: boolean
  effective_enabled: boolean
  blocked_by: string | null
  blocked_reason: string | null
}

export interface AccelerationDevice {
  node_id: string
  node_name: string
  overlay_ip: string
  is_gateway: boolean
  proxy_server_enabled: boolean
  proxy_server_state: 'running' | 'configured'
  runtime_ingress_open: boolean | null
  runtime_proxy_role: string | null
  access_source: AccelerationAccessSource
  access_source_label: string
  owner_id: number | null
  owner_name: string
  platform_os: string | null
  online: boolean
  device_status: string
  bound: boolean
  linked_to_consumer: boolean | null
  selectable: boolean
  unavailable_reason: string | null
}

export interface AccelerationDevicesPayload {
  capability: AccelerationCapabilityState
  devices: AccelerationDevice[]
}

export interface ListAccelerationDevicesParams {
  consumerNodeId?: string | number | null | undefined
  includeOffline?: boolean | undefined
}

const DEFAULT_CAPABILITY: AccelerationCapabilityState = {
  desired_enabled: false,
  effective_enabled: false,
  blocked_by: 'auth',
  blocked_reason: '请先登录云端账号后再使用 AI 加速',
}

export function accessSourceLabel(source: AccelerationAccessSource, fallbackLabel?: string): string {
  if (fallbackLabel && fallbackLabel.trim()) return fallbackLabel.trim()
  if (source === 'personal') return '我的设备'
  if (source === 'friend') return '好友共享'
  if (source === 'tenant') return '网络区提供'
  return source || '加速设备'
}

export function accessSourcePriority(source: AccelerationAccessSource): number {
  if (source === 'personal') return 1
  if (source === 'friend') return 2
  if (source === 'tenant') return 3
  return 10
}

export class AccelerationDeviceService {
  async listDevices(params: ListAccelerationDevicesParams = {}): Promise<AccelerationDevicesPayload> {
    const query: Record<string, string | number> = {}
    if (params.consumerNodeId !== undefined && params.consumerNodeId !== null && String(params.consumerNodeId).trim() !== '') {
      query.consumer_node_id = String(params.consumerNodeId).trim()
    }
    if (params.includeOffline !== undefined) {
      query.include_offline = params.includeOffline ? 1 : 0
    }

    const response = await api.get<ApiResponse<AccelerationDevicesPayload>>('/acceleration/devices', {
      params: Object.keys(query).length ? query : undefined,
    })

    const body = response.data
    if (!body?.success || !body.data) {
      throw new Error(body?.message || '获取加速设备列表失败')
    }

    const devices = Array.isArray(body.data.devices)
      ? body.data.devices.map((item) => ({
          ...item,
          node_id: String(item.node_id),
          access_source_label: accessSourceLabel(item.access_source, item.access_source_label),
        }))
      : []

    return {
      capability: body.data.capability ?? DEFAULT_CAPABILITY,
      devices,
    }
  }
}

export const accelerationDeviceService = new AccelerationDeviceService()

export default accelerationDeviceService


export const ACCEL_LOGIN_REQUIRED_REASON = '请先登录云端账号后再开启 AI 加速'
export const ACCEL_CHECKING_REASON = '正在校验云端 AI 加速权限...'
export const ACCEL_FETCH_FAILED_REASON = '无法获取云端 AI 加速权限，请稍后重试'
export const ACCEL_CAPABILITY_DISABLED_REASON = '当前网络区未开启 AI 加速'

/**
 * 统一计算权威 AI 加速门控状态（严格 fail-closed）：
 * - 未登录 -> 阻断
 * - 请求失败 -> 清空设备并阻断
 * - capability.effective_enabled !== true -> 清空设备并阻断
 */
export function resolveAuthoritativeAccelerationState(
  payload: AccelerationDevicesPayload | null,
  loggedIn: boolean,
  failed = false,
): { devices: AccelerationDevice[]; capability: AccelerationCapabilityState | null; blockedReason: string | null } {
  if (!loggedIn) {
    return { devices: [], capability: null, blockedReason: ACCEL_LOGIN_REQUIRED_REASON }
  }
  if (failed) {
    return { devices: [], capability: null, blockedReason: ACCEL_FETCH_FAILED_REASON }
  }
  if (!payload) {
    return { devices: [], capability: null, blockedReason: ACCEL_CHECKING_REASON }
  }
  const cap = payload.capability ?? DEFAULT_CAPABILITY
  if (!cap.effective_enabled) {
    return {
      devices: [],
      capability: cap,
      blockedReason: cap.blocked_reason || ACCEL_CAPABILITY_DISABLED_REASON,
    }
  }
  return {
    devices: payload.devices,
    capability: cap,
    blockedReason: null,
  }
}

/**
 * 校验用户确认保存的加速设备 ID 列表：必须无门控阻断，且每个所选设备均在权威列表中且 selectable===true。
 */
export function validateSelectedAccelerationDevices(
  selectedIds: string[],
  devices: AccelerationDevice[],
  blockedReason: string | null,
): string | null {
  if (blockedReason) return blockedReason
  const byId = new Map(devices.map((d) => [String(d.node_id), d]))
  for (const rawId of selectedIds) {
    const id = String(rawId || '').trim()
    const device = byId.get(id)
    if (!device || !device.selectable) {
      return device?.unavailable_reason
        ? `所选加速设备不可用：${device.unavailable_reason}`
        : '所选加速设备不可用或无使用权限，请重新选择'
    }
  }
  return null
}
