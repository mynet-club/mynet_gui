import { linkedPeerIds } from '../../utils/linkedPeerIds'
import { describe, expect, it } from 'vitest'
import type { QuickCreateNodeResponse } from '../../types/node'
import { availableExits, initialExit, validateAcceleration, accelerationDraft, machineBound, canBind, createdDevice, isOwned, mergeAcceleration } from './liteConfig'
import { buildAgentPrompt, manualStepsFor, SERVICE_PACKS, TARGET_PLATFORMS } from './extremePresets'

const config = {
  enabled: true, global_mode: true, dns_enabled: false, dns_sources: ['custom'],
  custom_dns: ['1.1.1.1'], exit_peer: '456789', custom_domains: ['github.com', 'example.org'],
}
const device = {
  id: '456789', name: 'Example', vip: '10.12.13.2', os: '', online: false,
  isLocal: false, isFriend: false, isExitCandidate: false,
}

describe('Lite 配置管理', () => {
  it('从快速创建返回的 data.node 读取配置', () => {
    const res = { success: true, data: { node: {
      node_id: 456789, node_name: device.name, node_ip: device.vip,
    } } } as QuickCreateNodeResponse
    expect(createdDevice(res)).toEqual({ id: device.id, name: device.name, vip: device.vip })
    expect(() => createdDevice({ ...res, success: false })).toThrow()
  })

  it('未知归属、好友、在线设备及本机不可换入', () => {
    expect(isOwned({ ...device, unverified: true })).toBe(false)
    for (const flags of [{ unverified: true }, { isFriend: true }, { isLocal: true }, { online: true }]) {
      expect(canBind({ ...device, ...flags })).toBe(false)
    }
    expect(canBind(device)).toBe(true)
  })

  it.each(TARGET_PLATFORMS)('认领指引符合 $id 平台', ({ id }) => {
    const prompt = buildAgentPrompt(device, 'test-only', id)
    const steps = manualStepsFor(id, 'test-only', undefined, undefined, device.id).join(' ')
    expect(prompt + steps).not.toContain('claim --gw')
    if (id === 'android' || id === 'iphone') {
      expect(prompt + steps).toContain('扫码')
      expect(prompt).not.toContain('test-only')
    } else {
      expect(prompt).toContain('node claim --token test-only --node 456789')
      expect(prompt).toContain('MYNET_HOME')
      expect(prompt).not.toContain('--rebuild-keys')
      expect(prompt).not.toContain('brew')
    }
    if (id === 'macos') {
      expect(prompt).toContain('club.mynet.mynetd')
      expect(prompt).toContain('/opt/mynet/bin/mynet')
    }
    if (id === 'windows') {
      expect(prompt).toContain('C:\\ProgramData\\MyNet')
      expect(prompt).toContain('Restart-Service mynetd')
    }
    if (id === 'linux') {
      expect(prompt).toContain('https://ctl.mynet.club/d/install/linux.sh | sudo sh -s -- --skip-onboard')
      expect(steps).toContain('https://ctl.mynet.club/d/install/linux.sh | sudo sh -s -- --skip-onboard')
      expect(steps).toContain('mynet node claim --token test-only --node 456789')
      expect(steps).toContain('systemctl restart mynetd')
    }
    if (id === 'openwrt') {
      expect(prompt).toContain('https://ctl.mynet.club/d/install/openwrt.sh | sh')
      expect(steps).toContain('https://ctl.mynet.club/d/install/openwrt.sh | sh')
      expect(steps).toContain('mynet node claim --token test-only --node 456789')
      expect(steps).toContain('/etc/init.d/mynetd restart')
    }
  })
})

describe('加速设置往返', () => {
  it('部分命中域名包时不丢失自定义域名，未编辑或仅改 UTC 不提交 PUT', () => {
    const draft = accelerationDraft(config, false)
    expect(draft.packIds).toEqual([])
    expect(draft.customDomainsText).toBe('github.com\nexample.org')
    expect(mergeAcceleration(config, draft, draft)).toBeNull()
    expect(mergeAcceleration(config, draft, { ...draft, utcEnabled: true })).toBeNull()
  })
  it('只改域名时保留全局模式、DNS 开关及最新的解析服务器', () => {
    const draft = accelerationDraft(config, true)
    const current = { ...config, custom_dns: ['192.0.2.1'] }
    const next = mergeAcceleration(current, draft, { ...draft, customDomainsText: 'example.net' })
    expect(next).toEqual({ ...current, custom_domains: ['example.net'] })
  })
  it('移除完整服务包仅移除其域名，关闭加速不重置其他配置', () => {
    const current = { ...config, custom_domains: [...SERVICE_PACKS[0]!.domains, 'extra.org'] }
    const draft = accelerationDraft(current, false)
    expect(mergeAcceleration(current, draft, { ...draft, packIds: [] })?.custom_domains).toEqual(['extra.org'])
    expect(mergeAcceleration(current, draft, { ...draft, enabled: false })).toEqual({ ...current, enabled: false })
  })
  it('已有出口不代表加速已启用', () => {
    expect(accelerationDraft({ ...config, enabled: false }, false).enabled).toBe(false)
  })
})

describe('Lite 加速出口', () => {
  const live = { ...device, id: 'live', online: true, bound: true, isExitCandidate: true }
  const offline = { ...live, id: 'offline', online: false }
  const free = { ...device, id: 'free', bound: false }
  const pending = { ...free, id: 'pending' }
  it('只列出可用权限范围内的出口和自有空配置，在线优先', () => {
    const list = availableExits([free, offline, pending, live, { ...live, isLocal: true },
      { ...live, unverified: true }, { ...free, isFriend: true }, device], pending.id)
    expect(list).toEqual([live, offline, pending, free])
    expect(initialExit(list, true, offline.id, pending.id)).toBe(offline.id)
    expect(initialExit(list, false, offline.id, pending.id)).toBe(pending.id)
    expect(initialExit(list, false, 'missing', '')).toBe(live.id)
    expect(initialExit([free], false, '', '')).toBe('')
  })
  it('双向好友配对只匹配本机，管理离线时仍可使用已连接出口', () => {
    const linked = linkedPeerIds([
      { node_id: 'local', target_node_id: 'a' },
      { node_id: 'b', target_node_id: 'local' },
      { node_id: 'other', target_node_id: 'c' },
    ], 'local')
    expect([...linked]).toEqual(['a', 'b'])
    const friend = { ...offline, id: 'b', isFriend: true, os: '', exitConnected: true }
    expect(availableExits([friend, { ...friend, id: 'a', exitDenied: true }])).toEqual([friend])
    const draft = accelerationDraft({ ...config, exit_peer: friend.id }, false)
    expect(() => validateAcceleration(friend, draft)).not.toThrow()
    expect(() => validateAcceleration({ ...friend, exitDenied: true }, draft)).toThrow()
  })
  it('开启需要在线出口和服务，关闭不依赖出口状态', () => {
    const draft = accelerationDraft({ ...config, exit_peer: live.id }, false)
    expect(() => validateAcceleration(live, draft)).not.toThrow()
    expect(() => validateAcceleration(offline, { ...draft, exitPeer: offline.id })).toThrow('在线')
    expect(() => validateAcceleration(live, { ...draft, customDomainsText: ' , ' })).toThrow('服务')
    expect(() => validateAcceleration(undefined, { ...draft, enabled: false })).not.toThrow()
  })
})

it('仅依机器绑定信息判定，历史设备信息不影响可用性', () => {
  expect(machineBound({ machine_id: null, os: 'linux', last_seen: '2026-01-01' })).toBe(false)
  expect(machineBound({ machine_id: 'v1:abcd' })).toBe(true)
  expect(machineBound({ machine_bound: true })).toBe(true)
})
