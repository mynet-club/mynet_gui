import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AccelerationDeviceService,
  accessSourceLabel,
  accessSourcePriority,
  resolveAuthoritativeAccelerationState,
  validateSelectedAccelerationDevices,
  type AccelerationDevice,
} from '../accelerationDeviceService'
import { api } from '../../api'

vi.mock('../../api', () => ({
  api: {
    get: vi.fn(),
  },
}))

describe('AccelerationDeviceService', () => {
  const service = new AccelerationDeviceService()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('请求 /acceleration/devices 并规范化 personal / friend / tenant 三类来源', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          capability: {
            desired_enabled: true,
            effective_enabled: true,
            blocked_by: null,
            blocked_reason: null,
          },
          devices: [
            {
              node_id: 101,
              node_name: 'home-gw',
              overlay_ip: '10.10.0.1',
              is_gateway: true,
              proxy_server_enabled: true,
              proxy_server_state: 'running',
              runtime_ingress_open: true,
              runtime_proxy_role: 'server',
              access_source: 'personal',
              access_source_label: '',
              owner_id: 1,
              owner_name: 'Me',
              platform_os: 'Linux',
              online: true,
              device_status: '在线',
              bound: true,
              linked_to_consumer: true,
              selectable: true,
              unavailable_reason: null,
            },
            {
              node_id: '102',
              node_name: 'friend-gw',
              overlay_ip: '10.10.0.2',
              is_gateway: true,
              proxy_server_enabled: true,
              proxy_server_state: 'running',
              runtime_ingress_open: true,
              runtime_proxy_role: 'both',
              access_source: 'friend',
              access_source_label: '好友共享',
              owner_id: 2,
              owner_name: '小明',
              platform_os: 'OpenWrt',
              online: true,
              device_status: '在线',
              bound: true,
              linked_to_consumer: true,
              selectable: true,
              unavailable_reason: null,
            },
            {
              node_id: '103',
              node_name: 'zone-gw',
              overlay_ip: '10.10.0.3',
              is_gateway: true,
              proxy_server_enabled: true,
              proxy_server_state: 'configured',
              runtime_ingress_open: null,
              runtime_proxy_role: null,
              access_source: 'tenant',
              access_source_label: '',
              owner_id: null,
              owner_name: '',
              platform_os: 'Linux',
              online: false,
              device_status: '启用',
              bound: true,
              linked_to_consumer: false,
              selectable: false,
              unavailable_reason: '设备当前离线',
            },
          ],
        },
      },
    } as never)

    const res = await service.listDevices({ consumerNodeId: '999', includeOffline: true })
    expect(api.get).toHaveBeenCalledWith('/acceleration/devices', {
      params: { consumer_node_id: '999', include_offline: 1 },
    })
    expect(res.capability.effective_enabled).toBe(true)
    expect(res.devices.map((d) => d.node_id)).toEqual(['101', '102', '103'])
    expect(res.devices.map((d) => d.access_source_label)).toEqual(['我的设备', '好友共享', '网络区提供'])
  })

  it('能力被阻断时透传 blocked_by 与空设备列表', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          capability: {
            desired_enabled: false,
            effective_enabled: false,
            blocked_by: 'tenant',
            blocked_reason: '当前网络区未开启该服务',
          },
          devices: [],
        },
      },
    } as never)

    const res = await service.listDevices()
    expect(res.capability.effective_enabled).toBe(false)
    expect(res.capability.blocked_by).toBe('tenant')
    expect(res.devices).toEqual([])
  })

  it('服务端未返回 capability 时默认 fail-closed（effective_enabled=false）', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          devices: [],
        },
      },
    } as never)

    const res = await service.listDevices()
    expect(res.capability.effective_enabled).toBe(false)
    expect(res.capability.blocked_by).toBe('auth')
  })

  it('来源标签与优先级映射正确', () => {
    expect(accessSourceLabel('personal')).toBe('我的设备')
    expect(accessSourceLabel('friend')).toBe('好友共享')
    expect(accessSourceLabel('tenant')).toBe('网络区提供')
    expect(accessSourcePriority('personal')).toBeLessThan(accessSourcePriority('friend'))
    expect(accessSourcePriority('friend')).toBeLessThan(accessSourcePriority('tenant'))
  })
})


describe('AI 加速门控与设备选择校验（fail-closed）', () => {
  const sampleDevices: AccelerationDevice[] = [
    {
      node_id: '501',
      node_name: '家里网关',
      overlay_ip: '10.10.0.1',
      is_gateway: true,
      proxy_server_enabled: true,
      proxy_server_state: 'running',
      runtime_ingress_open: true,
      runtime_proxy_role: 'server',
      access_source: 'personal',
      access_source_label: '我的设备',
      owner_id: 1,
      owner_name: 'Me',
      platform_os: 'Linux',
      online: true,
      device_status: '在线',
      bound: true,
      linked_to_consumer: true,
      selectable: true,
      unavailable_reason: null,
    },
    {
      node_id: '502',
      node_name: '离线网关',
      overlay_ip: '10.10.0.2',
      is_gateway: true,
      proxy_server_enabled: true,
      proxy_server_state: 'configured',
      runtime_ingress_open: null,
      runtime_proxy_role: null,
      access_source: 'friend',
      access_source_label: '好友共享',
      owner_id: 2,
      owner_name: '小明',
      platform_os: 'OpenWrt',
      online: false,
      device_status: '启用',
      bound: true,
      linked_to_consumer: true,
      selectable: false,
      unavailable_reason: '设备当前离线',
    },
  ]

  it('首载前、未登录、请求失败或能力关闭时均严格 fail-closed 并清空设备', () => {
    const loggedOut = resolveAuthoritativeAccelerationState(null, false, false)
    expect(loggedOut.devices).toEqual([])
    expect(loggedOut.blockedReason).toContain('登录')

    const pending = resolveAuthoritativeAccelerationState(null, true, false)
    expect(pending.devices).toEqual([])
    expect(pending.blockedReason).toBeTruthy()

    const failed = resolveAuthoritativeAccelerationState(null, true, true)
    expect(failed.devices).toEqual([])
    expect(failed.capability).toBeNull()
    expect(failed.blockedReason).toContain('无法获取')

    const disabled = resolveAuthoritativeAccelerationState(
      {
        capability: {
          desired_enabled: false,
          effective_enabled: false,
          blocked_by: 'tenant',
          blocked_reason: '租户已关闭 AI 加速',
        },
        devices: sampleDevices,
      },
      true,
      false,
    )
    expect(disabled.devices).toEqual([])
    expect(disabled.capability?.effective_enabled).toBe(false)
    expect(disabled.blockedReason).toBe('租户已关闭 AI 加速')

    const enabled = resolveAuthoritativeAccelerationState(
      {
        capability: {
          desired_enabled: true,
          effective_enabled: true,
          blocked_by: null,
          blocked_reason: null,
        },
        devices: sampleDevices,
      },
      true,
      false,
    )
    expect(enabled.devices).toHaveLength(2)
    expect(enabled.blockedReason).toBeNull()
  })

  it('onConfirmExits 校验拦截门控阻断、selectable=false 与越权/未知设备 ID', () => {
    expect(validateSelectedAccelerationDevices(['501'], sampleDevices, '当前网络区未开启 AI 加速')).toBe('当前网络区未开启 AI 加速')
    expect(validateSelectedAccelerationDevices(['502'], sampleDevices, null)).toContain('设备当前离线')
    expect(validateSelectedAccelerationDevices(['999'], sampleDevices, null)).toContain('不可用')
    expect(validateSelectedAccelerationDevices(['501'], sampleDevices, null)).toBeNull()
  })
})
