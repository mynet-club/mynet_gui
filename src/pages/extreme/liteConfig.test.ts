import { describe, expect, it } from 'vitest'
import type { QuickCreateNodeResponse } from '../../types/node'
import { accelerationDraft, canBind, createdDevice, isOwned, mergeAcceleration } from './liteConfig'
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
    const steps = manualStepsFor(id, 'test-only').join(' ')
    expect(prompt + steps).not.toContain('claim --gw')
    if (id === 'android' || id === 'iphone') {
      expect(prompt + steps).toContain('扫码')
      expect(prompt).not.toContain('test-only')
    } else {
      expect(prompt).toContain('mynet node claim --token test-only --node 456789')
      expect(prompt).toContain('MYNET_HOME')
      expect(prompt).not.toContain('--rebuild-keys')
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
