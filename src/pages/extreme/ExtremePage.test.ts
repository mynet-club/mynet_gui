import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { expect, it, vi } from 'vitest'
import ExtremePage from './ExtremePage.vue'

vi.mock('vue-router', () => ({ useRouter: () => ({}), useRoute: () => ({ query: {} }) }))
vi.mock('quasar', () => ({ useQuasar: () => ({}) }))
vi.mock('../../stores/auth', () => ({ useAuthStore: () => ({}) }))
vi.mock('../../stores/experience', () => ({ useExperienceStore: () => ({}) }))
vi.mock('../../config/localMode', () => ({ isLocalMode: () => true }))
vi.mock('../local/LocalOnboardingPage.vue', () => ({ default: {} }))
vi.mock('../../components/mynet/UpdateEntry.vue', () => ({ default: {} }))

it('首轮请求前保留 Lite 布局，隐藏账号、设备计数和空状态', async () => {
  const html = await renderToString(createSSRApp(ExtremePage))
  expect(html).toContain('class="ex-shell" aria-busy="true"')
  expect(html).toContain('class="ex-sidebar ex-glass"')
  expect(html).toContain('class="ex-main"')
  expect(html).toContain('class="ex-inspector"')
  expect(html).toContain('正在加载设备')
  expect(html).not.toMatch(/我的配置 · 0|其他设备（仅查看）|ex-account-name|ex-empty/)
})
