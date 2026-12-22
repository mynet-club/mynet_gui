import { createSSRApp, defineComponent, effectScope, h, nextTick } from 'vue'
import type { EffectScope } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GatewayDNSStatusResponse, PluginProxyStatus } from '../../types/local'

const mockState = vi.hoisted(() => ({
  isGateway: true,
  platform: 'linux/amd64',
  watcherScope: null as EffectScope | null,
  mountedCallbacks: [] as Array<() => unknown>,
  readSetting: vi.fn((_key: string, fn: () => Promise<unknown>) => fn()),
  invalidateSettings: vi.fn(),
  refreshAcceleration: vi.fn(() => Promise.resolve()),
  refreshAll: vi.fn(() => Promise.resolve()),
  getPluginProxy: vi.fn<[], Promise<PluginProxyStatus>>(),
  postPluginProxy: vi.fn<[unknown], Promise<unknown>>(),
  getProxyGatewayDns: vi.fn<[], Promise<GatewayDNSStatusResponse>>(),
  postProxyGatewayDns: vi.fn<[unknown], Promise<GatewayDNSStatusResponse>>(),
  runCommand: vi.fn()
}))

vi.mock('vue', async () => {
  const actual = await vi.importActual<typeof import('vue')>('vue')
  return {
    ...actual,
    useSSRContext: () => ({ modules: new Set<string>() }),
    watch: (source: unknown, cb: unknown, opts?: Record<string, unknown>) =>
      actual.watch(source as never, cb as never, { ...(opts || {}), flush: 'sync' }),
    onMounted: (cb: () => unknown) => {
      mockState.mountedCallbacks.push(cb)
    }
  }
})

vi.mock('../../stores/experience', () => ({
  useExperienceStore: () => ({
    get isGateway() {
      return mockState.isGateway
    },
    capabilities: {
      get platform() {
        return mockState.platform
      }
    },
    feature: (name: string) => ['proxy_policy', 'source_acl'].includes(name),
    readSetting: mockState.readSetting,
    invalidateSettings: mockState.invalidateSettings,
    refreshAcceleration: mockState.refreshAcceleration,
    refreshAll: mockState.refreshAll
  })
}))

vi.mock('../../services/local/localApi', () => ({
  LocalApiError: class LocalApiError extends Error {
    constructor(fail: { message: string }) {
      super(fail.message)
    }
  },
  localGatewayApi: {
    getPluginProxy: () => mockState.getPluginProxy(),
    postPluginProxy: (payload: unknown) => mockState.postPluginProxy(payload),
    getProxyGatewayDns: () => mockState.getProxyGatewayDns(),
    postProxyGatewayDns: (payload: unknown) => mockState.postProxyGatewayDns(payload),
    runCommand: (...args: unknown[]) => mockState.runCommand(...args)
  }
}))

vi.mock('../../utils/feedback', () => ({ errorMessage: String }))

vi.mock('../../components/mynet/MynetAsyncState.vue', () => ({
  default: defineComponent({
    setup: (_, { slots }) => () => h('div', { class: 'async-state' }, slots.default?.())
  })
}))

vi.mock('../../components/mynet/MynetConfigCard.vue', () => ({
  default: defineComponent({
    props: ['title', 'subtitle'],
    setup: (props, { slots }) => () => h('section', { 'data-card-title': props.title }, [
      props.title ? h('h3', props.title) : null,
      slots.default?.()
    ])
  })
}))

vi.mock('../../components/mynet/MynetFieldRow.vue', () => ({
  default: defineComponent({
    props: ['label', 'help'],
    setup: (props, { slots }) => () => h('div', { 'data-field': props.label }, slots.default?.())
  })
}))

import LocalSplitPage from './LocalSplitPage.vue'

function sampleProxyStatus(): PluginProxyStatus {
  return {
    local: {
      source: 'local',
      revision: 1,
      policy: {
        enabled: true,
        local_only: true,
        role: 'client',
        region: 'domestic',
        policy: 'whitelist',
        domain_rules: {
          platform_dns: 'dns.mynet.club',
          tunnel_server: '10.8.0.1',
          exit_dns: '1.1.1.1',
          upstream_proxied: 'fast',
          upstream_clean: ['clean.example.com'],
          proxied: ['base-proxy.example.com'],
          direct: ['base-direct.example.com'],
          custom_domains: ['force-proxy.example.com'],
          custom_direct: ['force-direct.example.com'],
          proxy_ips: ['1.0.0.0/24'],
          custom_ips: ['1.1.1.1/32'],
          custom_direct_ips: ['203.0.113.10/32']
        },
        doh_mode: 'allow',
        full_tunnel: false,
        foreign_dns_route: false
      }
    },
    effective: {
      source: 'local',
      revision: 1,
      policy: {
        enabled: true,
        local_only: true,
        role: 'client',
        region: 'domestic',
        policy: 'whitelist',
        split: { list_source: 'international', match_mode: 'normal' },
        domain_rules: {
          platform_dns: 'dns.mynet.club',
          tunnel_server: '10.8.0.1',
          exit_dns: '1.1.1.1',
          upstream_proxied: 'fast',
          upstream_clean: ['clean.example.com'],
          proxied: ['base-proxy.example.com'],
          direct: ['base-direct.example.com'],
          custom_domains: ['force-proxy.example.com'],
          custom_direct: ['force-direct.example.com'],
          proxy_ips: ['1.0.0.0/24'],
          custom_ips: ['1.1.1.1/32'],
          custom_direct_ips: ['203.0.113.10/32']
        },
        doh_mode: 'allow',
        full_tunnel: false,
        foreign_dns_route: false
      }
    }
  }
}

function sampleGwDnsStatus(): GatewayDNSStatusResponse {
  return {
    config: {
      mode: 'takeover',
      listen_addr: '127.0.0.1:1953',
      upstream_mode: 'smart',
      direct_upstreams: ['223.5.5.5', '119.29.29.29'],
      clean_upstreams: ['1.1.1.1', '1.0.0.1'],
      unified_upstreams: []
    },
    chain: {
      mode: 'takeover',
      takeover: true,
      ingress: 'dnsmasq[53]',
      mynet_addr: '127.0.0.1:1953',
      upstream_mode: 'smart',
      direct_upstreams: ['223.5.5.5', '119.29.29.29'],
      clean_upstreams: ['1.1.1.1', '1.0.0.1'],
      summary: 'dnsmasq[53] -> mynet[1953] -> [direct: 223.5.5.5, 119.29.29.29 | clean: 1.1.1.1, 1.0.0.1]'
    }
  }
}

type SetupBindings = {
  data: { value: PluginProxyStatus }
  gwDnsStatus: { value: GatewayDNSStatusResponse }
  draft: { value: Record<string, unknown> }
  gwDnsDraft: { value: Record<string, unknown> }
  dirty: { value: boolean }
  gwDnsDirty: { value: boolean }
  anyDirty: { value: boolean }
  gwDnsChainSummary: { value: string }
  customProxiedText: { value: string }
  customDirectText: { value: string }
  customProxyIpsText: { value: string }
  customDirectIpsText: { value: string }
  upstreamCleanText: { value: string }
  gwDirectUpstreamsText: { value: string }
  gwCleanUpstreamsText: { value: string }
  gwUnifiedUpstreamsText: { value: string }
  msg: { value: string }
  msgOk: { value: boolean }
  load: (force?: boolean) => Promise<void>
  resetDraft: () => void
  save: () => Promise<void>
}

async function mountPageSetup(): Promise<SetupBindings> {
  mockState.watcherScope?.stop()
  mockState.watcherScope = effectScope(true)
  mockState.mountedCallbacks = []
  const origSetup = (LocalSplitPage as unknown as {
    setup: (props: Record<string, unknown>, ctx: Record<string, unknown>) => SetupBindings
  }).setup
  const captured = mockState.watcherScope.run(() =>
    origSetup({}, { attrs: {}, slots: {}, emit: () => {}, expose: () => {} })
  )
  if (!captured) throw new Error('failed to capture LocalSplitPage setup bindings')
  return captured
}

async function renderPage(): Promise<string> {
  const app = createSSRApp(LocalSplitPage)
  app.component('QExpansionItem', defineComponent({ setup: (_, { slots }) => () => h('section', slots.default?.()) }))
  for (const name of ['QBadge', 'QCheckbox', 'QBanner', 'QInput', 'QSelect', 'QSpace', 'QToggle']) {
    app.component(name, () => null)
  }
  app.component('QBtn', { setup: () => () => h('button') })
  return renderToString(app)
}

describe('LocalSplitPage.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockState.isGateway = true
    mockState.platform = 'linux/amd64'
    mockState.mountedCallbacks = []
    mockState.getPluginProxy.mockResolvedValue(sampleProxyStatus())
    mockState.postPluginProxy.mockResolvedValue({ success: true })
    mockState.getProxyGatewayDns.mockResolvedValue(sampleGwDnsStatus())
    mockState.postProxyGatewayDns.mockResolvedValue(sampleGwDnsStatus())
  })

  afterEach(() => {
    mockState.watcherScope?.stop()
    mockState.watcherScope = null
  })

  it('hides gateway DNS takeover card when experience.isGateway is false and shows it when true', async () => {
    mockState.isGateway = false
    const pcHtml = await renderPage()
    expect(pcHtml).not.toContain('网关 DNS 接管')
    expect(pcHtml).not.toContain('当前解析链路')

    mockState.isGateway = true
    const gwHtml = await renderPage()
    expect(gwHtml).toContain('网关 DNS 接管')
    expect(gwHtml).toContain('当前解析链路')
    expect(gwHtml).toContain('接管模式')
  })

  it('marks gwDnsDirty and only calls postProxyGatewayDns when only gateway DNS config changes', async () => {
    const bindings = await mountPageSetup()
    await bindings.load()
    await nextTick()

    expect(bindings.anyDirty.value).toBe(false)
    expect(bindings.gwDnsChainSummary.value).toContain('dnsmasq[53] -> mynet[1953]')

    bindings.gwDnsDraft.value = {
      ...bindings.gwDnsDraft.value,
      upstream_mode: 'all'
    }
    bindings.gwUnifiedUpstreamsText.value = '127.0.0.1:6553, 8.8.8.8'
    await nextTick()

    expect(bindings.gwDnsDirty.value).toBe(true)
    expect(bindings.dirty.value).toBe(false)
    expect(bindings.anyDirty.value).toBe(true)

    await bindings.save()
    expect(mockState.postProxyGatewayDns).toHaveBeenCalledTimes(1)
    expect(mockState.postProxyGatewayDns).toHaveBeenCalledWith({
      mode: 'takeover',
      listen_addr: '127.0.0.1:1953',
      upstream_mode: 'all',
      direct_upstreams: ['223.5.5.5', '119.29.29.29'],
      clean_upstreams: ['1.1.1.1', '1.0.0.1'],
      unified_upstreams: ['127.0.0.1:6553', '8.8.8.8']
    })
    expect(mockState.postPluginProxy).not.toHaveBeenCalled()
    expect(bindings.msgOk.value).toBe(true)
  })

  it('calls postProxyGatewayDns before postPluginProxy when both gateway DNS and split rules change', async () => {
    const order: string[] = []
    mockState.postProxyGatewayDns.mockImplementation(async () => {
      order.push('gateway-dns')
      return sampleGwDnsStatus()
    })
    mockState.postPluginProxy.mockImplementation(async () => {
      order.push('plugin-proxy')
      return { success: true }
    })

    const bindings = await mountPageSetup()
    await bindings.load()
    await nextTick()

    bindings.gwDnsDraft.value = { ...bindings.gwDnsDraft.value, mode: 'passthrough' }
    bindings.customDirectText.value = 'direct-override.example.com\n'
    await nextTick()

    expect(bindings.gwDnsDirty.value).toBe(true)
    expect(bindings.dirty.value).toBe(true)

    await bindings.save()
    expect(order).toEqual(['gateway-dns', 'plugin-proxy'])
    expect(mockState.postProxyGatewayDns).toHaveBeenCalledTimes(1)
    expect(mockState.postPluginProxy).toHaveBeenCalledTimes(1)
  })

  it('maps four-layer rule inputs to ProxyDomainRules JSON fields on save and reset', async () => {
    const bindings = await mountPageSetup()
    await bindings.load()
    await nextTick()

    bindings.customProxiedText.value = 'a.example.com\n  b.example.com  \n'
    bindings.customDirectText.value = 'c.example.com\n'
    bindings.customProxyIpsText.value = '1.1.1.1/32\n8.8.8.0/24'
    bindings.customDirectIpsText.value = '203.0.113.5/32'
    bindings.upstreamCleanText.value = 'clean1.example.com\nclean2.example.com'
    await nextTick()

    expect(bindings.dirty.value).toBe(true)

    await bindings.save()
    expect(mockState.postPluginProxy).toHaveBeenCalledTimes(1)
    const savedPayload = mockState.postPluginProxy.mock.calls[0]?.[0] as {
      domain_rules: Record<string, unknown>
    }
    expect(savedPayload.domain_rules.custom_domains).toEqual(['a.example.com', 'b.example.com'])
    expect(savedPayload.domain_rules.custom_direct).toEqual(['c.example.com'])
    expect(savedPayload.domain_rules.custom_ips).toEqual(['1.1.1.1/32', '8.8.8.0/24'])
    expect(savedPayload.domain_rules.custom_direct_ips).toEqual(['203.0.113.5/32'])
    expect(savedPayload.domain_rules.upstream_clean).toEqual(['clean1.example.com', 'clean2.example.com'])

    // Modify again then verify resetDraft restores backend values cleanly
    bindings.customDirectText.value = 'temp.example.com'
    await nextTick()
    expect(bindings.dirty.value).toBe(true)
    bindings.resetDraft()
    await nextTick()
    expect(bindings.customDirectText.value).toBe('force-direct.example.com')
    expect(bindings.customProxiedText.value).toBe('force-proxy.example.com')
    expect(bindings.customProxyIpsText.value).toBe('1.1.1.1/32')
    expect(bindings.customDirectIpsText.value).toBe('203.0.113.10/32')
    expect(bindings.upstreamCleanText.value).toBe('clean.example.com')
    expect(bindings.anyDirty.value).toBe(false)
  })

  it('degrades gracefully when GET /plugin/proxy/gateway-dns returns 404/failure on legacy mynetd', async () => {
    mockState.getProxyGatewayDns.mockRejectedValueOnce(new Error('404 Not Found'))

    const bindings = await mountPageSetup()
    await expect(bindings.load()).resolves.toBeUndefined()
    await nextTick()

    expect(bindings.gwDnsChainSummary.value).toBe('—')
    expect(bindings.gwDnsDraft.value.mode).toBe('takeover')
    expect(bindings.anyDirty.value).toBe(false)

    // Other split config remains fully editable and saveable
    bindings.customDirectText.value = 'legacy-safe.example.com'
    await nextTick()
    await bindings.save()

    expect(mockState.postProxyGatewayDns).not.toHaveBeenCalled()
    expect(mockState.postPluginProxy).toHaveBeenCalledTimes(1)
    expect(bindings.msgOk.value).toBe(true)
  })
})
