import { describe, expect, it } from 'vitest'
import type { AccelerationDevice } from '../../services/acceleration/accelerationDeviceService'
import { formatAccelerationDeviceName, mapAccelerationDevices } from './proxyExits'

function makeDevice(overrides: Partial<AccelerationDevice>): AccelerationDevice {
  return {
    node_id: '100',
    node_name: '默认网关',
    overlay_ip: '10.10.0.1',
    is_gateway: true,
    proxy_server_enabled: true,
    proxy_server_state: 'running',
    runtime_ingress_open: true,
    runtime_proxy_role: 'server',
    access_source: 'personal',
    access_source_label: '我的设备',
    owner_id: 1,
    owner_name: '我',
    platform_os: 'Linux',
    online: true,
    device_status: '在线',
    bound: true,
    linked_to_consumer: true,
    selectable: true,
    unavailable_reason: null,
    ...overrides,
  }
}

describe('完整版 AI 加速设备映射', () => {
  it('直接消费权威 API 列表，正确渲染 personal / friend / tenant 来源标签', () => {
    const list = mapAccelerationDevices([
      makeDevice({ node_id: 'a', node_name: '家里的路由', overlay_ip: '10.0.0.2', access_source: 'personal' }),
      makeDevice({ node_id: 'b', node_name: '办公室', overlay_ip: '10.0.0.3', access_source: 'friend', access_source_label: '好友共享', owner_name: '小明' }),
      makeDevice({ node_id: 'c', node_name: '公共网关', overlay_ip: '10.0.0.4', access_source: 'tenant', access_source_label: '网络区提供', owner_name: '' }),
    ])

    expect(list.map((d) => d.value)).toEqual(['a', 'b', 'c'])
    expect(list.map((d) => d.name)).toEqual(['家里的路由', '小明 · 办公室', '网络区提供 · 公共网关'])
    expect(list.map((d) => d.accessSourceLabel)).toEqual(['我的设备', '好友共享', '网络区提供'])
    expect(list[0]!.label).toBe('家里的路由 · 10.0.0.2')
    expect(formatAccelerationDeviceName(makeDevice({ node_id: 'x', node_name: '节点X', access_source: 'friend', owner_name: '小红' }))).toBe('小红 · 节点X')
  })

  it('离线/未登录导致权威列表为空时，按原顺序只读回显已保存的加速设备而不盲选普通 peer', () => {
    const list = mapAccelerationDevices(
      [],
      ['saved-1', 'saved-2'],
      { 'saved-1': '主旧加速设备', 'saved-2': '备旧加速设备' },
    )
    expect(list.map((d) => d.value)).toEqual(['saved-1', 'saved-2'])
    expect(list.map((d) => d.name)).toEqual(['主旧加速设备', '备旧加速设备'])
    expect(list.every((d) => d.fallback && !d.selectable)).toBe(true)
  })
})
