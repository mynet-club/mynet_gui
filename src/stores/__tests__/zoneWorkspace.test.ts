import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import { useZoneWorkspaceStore } from '../zoneWorkspace'

vi.mock('../auth', () => ({
  useAuthStore: () => ({ isAuthenticated: true, currentTenant: { tenant_id: 1 } })
}))
vi.mock('../../services/node/nodeService', () => ({ nodeService: { getNodes: async () => ({}) } }))
vi.mock('../../services/social/socialService', () => ({ socialService: { getOverview: async () => ({}) } }))
vi.mock('../../services/utc/utcService', () => ({ utcService: { getAcceleration: async () => ({}) } }))
vi.mock('../../services/route/routesService', () => ({
  routesService: {
    getOverview: async () => ({
      statistics: { pending_routes: 0 },
      requests: { pending: [{ id: 1 }], sent: [{ id: 2 }] }
    })
  }
}))

it('侧栏只统计收到的连接申请，不受待处理路由数为零影响', async () => {
  setActivePinia(createPinia())
  const store = useZoneWorkspaceStore()
  await store.refreshSummary()
  expect(store.pendingRoutes).toBe(1)
})
