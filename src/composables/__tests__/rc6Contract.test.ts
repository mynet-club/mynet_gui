import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const mockGetOverview = vi.fn()
const mockDisconnectRoute = vi.fn()
const mockGetNodeConfig = vi.fn()

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('../useNotify', () => ({
  useNotify: () => ({
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  }),
}))

vi.mock('../../services/route/routesService', () => ({
  routesService: {
    getOverview: (...args: unknown[]) => mockGetOverview(...args),
    disconnectRoute: (...args: unknown[]) => mockDisconnectRoute(...args),
  },
}))

vi.mock('../../services/node/nodeConfigService', () => ({
  nodeConfigService: {
    getNodeConfig: (...args: unknown[]) => mockGetNodeConfig(...args),
    updateNodeConfig: vi.fn(),
  },
}))

vi.mock('../../services/node/bundleEnvelopeService', () => ({
  bundleEnvelopeService: {
    publishAfterChange: vi.fn(),
  },
}))

import { useRoutes } from '../useRoutes'
import { useNodeConfig } from '../useNodeConfig'

describe('RC6 composable contracts (Q05/Q06/Q07)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('刷新已有记录时再次请求，保留当前方向并更新收到的申请', async () => {
    const routes = useRoutes()
    mockGetOverview.mockResolvedValueOnce({ requests: { pending: [], sent: [{ id: 1 }] } })
    await routes.fetchPendingConnections('outgoing')
    mockGetOverview.mockResolvedValueOnce({
      statistics: { pending_routes: 0 },
      requests: { pending: [{ id: 2 }], sent: [{ id: 1 }] }
    })
    await routes.fetchPendingConnections()
    expect(mockGetOverview).toHaveBeenCalledTimes(2)
    expect(routes.incomingConnections.value).toEqual([{ id: 2 }])
    expect(routes.pendingConnections.value).toEqual([{ id: 1 }])
  })

  it('Q05: maps statistics.total_routes to overview.total_routes and handles absent routes field', async () => {
    mockGetOverview.mockResolvedValueOnce({
      statistics: {
        tenant_id: 1,
        total_routes: 5,
        active_routes: 2,
        inactive_routes: 1,
        pending_routes: 1,
        rejected_routes: 1,
      },
      requests: { pending: [{ id: 10 }], sent: [] },
      tenant_id: 1,
      timestamp: '2026-12-13T00:00:00Z',
    })

    const { overview, activeRoutes, fetchOverview } = useRoutes()
    const ok = await fetchOverview()
    expect(ok).toBe(true)
    expect(overview.value.total_routes).toBe(5)
    expect(overview.value.active_routes).toBe(2)
    expect(overview.value).not.toHaveProperty('connected_nodes')
    expect(activeRoutes.value).toEqual([])
  })

  it('Q06: disconnectRoute returns false on failure and true only on confirmed success', async () => {
    mockDisconnectRoute.mockResolvedValueOnce({ success: false, message: 'denied' })
    const { disconnectRoute } = useRoutes()
    expect(await disconnectRoute('route-1')).toBe(false)

    mockDisconnectRoute.mockRejectedValueOnce(new Error('network down'))
    expect(await disconnectRoute('route-1')).toBe(false)

    mockDisconnectRoute.mockResolvedValueOnce({ success: true })
    mockGetOverview.mockResolvedValueOnce({
      statistics: { tenant_id: 1, total_routes: 0, active_routes: 0, inactive_routes: 0, pending_routes: 0, rejected_routes: 0 },
      requests: { pending: [], sent: [] },
      tenant_id: 1,
      timestamp: '2026-12-13T00:00:00Z',
    })
    expect(await disconnectRoute('route-1')).toBe(true)
  })

  it('Q07: useNodeConfig does not trigger unimplemented template errors and returns explicit unsupported results', async () => {
    mockGetNodeConfig.mockResolvedValueOnce({
      data: {
        node_id: 'n1',
        vpn_type: 'gnb',
        vpn_version: '1.0',
        config_mode: 'base',
        config_version: '1.0',
        network: { interface_name: 'gnb0', listen_address: '0.0.0.0', listen_port: 9001, mtu: 1420 },
        basic_config: {},
      },
    })

    const cfg = useNodeConfig('n1')
    const tmplRes = await cfg.loadTemplates()
    expect(tmplRes).toEqual({ supported: false, templates: [] })

    const applyRes = await cfg.applyTemplate({ template_id: 't1', overwrite: false } as never)
    expect(applyRes).toBe(false)
    expect(cfg.error.value).toContain('暂不支持')

    const importRes = await cfg.importConfig('{}', 'json')
    expect(importRes).toBe(false)
    expect(cfg.error.value).toContain('暂不支持')

    const validRes = await cfg.validateConfig()
    expect(validRes.valid).toBe(true)
    expect(validRes.warnings.length).toBeGreaterThan(0)
  })
})
