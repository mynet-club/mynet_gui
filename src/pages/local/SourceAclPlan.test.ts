import { createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { expect, it, vi } from 'vitest'
import LocalSplitPage from './LocalSplitPage.vue'

const store = vi.hoisted(() => ({
  isGateway: true,
  capabilities: { platform: '' },
  feature: (name: string) => ['proxy_policy', 'source_acl'].includes(name)
}))
vi.mock('../../stores/experience', () => ({ useExperienceStore: () => store }))
vi.mock('../../services/local/localApi', () => ({ localGatewayApi: {} }))
vi.mock('../../utils/feedback', () => ({ errorMessage: String }))
vi.mock('../../components/mynet/MynetAsyncState.vue', () => ({ default: defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }) }))

vi.mock('../../components/mynet/MynetConfigCard.vue', () => ({ default: defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }) }))
vi.mock('../../components/mynet/MynetFieldRow.vue', () => ({ default: () => null }))

it.each([
  ['linux/amd64', true, true],
  ['openwrt/arm64', true, true],
  ['linux/amd64', false, false],
  ['freebsd/amd64', true, false],
  ['', false, false]
] as const)('renders the plan on supported gateways (%s, gateway=%s)', async (platform, gateway, visible) => {
  store.isGateway = gateway
  store.capabilities.platform = platform
  const app = createSSRApp(LocalSplitPage)
  app.component('QExpansionItem', defineComponent({ setup: (_, { slots }) => () => h('section', slots.default?.()) }))
  for (const name of ['QBadge', 'QCheckbox', 'QBanner', 'QInput', 'QSelect', 'QSpace', 'QToggle']) app.component(name, () => null)
  app.component('QBtn', { setup: () => () => h('button') })
  const html = await renderToString(app)
  expect(html.includes('来源条件如何组合')).toBe(visible)
  expect(html.includes('复用当前目标名单')).toBe(visible)
  if (visible) {
    expect(html).toContain('命中 A 组')
    expect(html).toContain('停用来源控制时恢复全局分流')
  }
})
