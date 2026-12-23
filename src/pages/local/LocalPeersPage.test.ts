import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { expect, it, vi } from 'vitest'
import LocalPeersPage from './LocalPeersPage.vue'

const store = vi.hoisted(() => ({
  nodeReady: true, nodeStale: false, nodeNames: {},
  nodeStatus: {
    node_id: 'A', state: 'RUNNING',
    peers: [{ node_id: 'B', connection_status: 'direct', latency_ms: 42, routed: false }]
  }
}))
vi.mock('../../stores/experience', () => ({ useExperienceStore: () => store }))
vi.mock('../../components/mynet/MynetAsyncState.vue', () => ({ default: { template: '<slot />' } }))
vi.mock('../../components/mynet/MynetConfigCard.vue', () => ({ default: { template: '<slot />' } }))

async function renderRows() {
  const app = createSSRApp(LocalPeersPage)
  for (const name of ['q-td', 'q-badge', 'q-tooltip']) app.component(name, { render: () => null })
  app.component('q-table', (props: { rows: Array<Record<string, string>> }) => {
    const row = props.rows[0]!
    return h('div', [row.connectionLabel, row.latency, row.routeLabel].join('/'))
  })
  return renderToString(app)
}

it('renders local peer evidence independently of routing and discards stale snapshots', async () => {
  expect(await renderRows()).toContain('直连/42 ms/缺路由')
  store.nodeStale = true
  expect(await renderRows()).toContain('未知/—/未知')
})
