import { defineStore } from 'pinia'
import { ref } from 'vue'
import { useAuthStore } from './auth'
import { nodeService } from '../services/node/nodeService'
import { routesService } from '../services/route/routesService'
import { utcService } from '../services/utc/utcService'
import { socialService } from '../services/social/socialService'
import { NODE_STATUS } from '../types/node'
import { normalizeNodeStatus } from '../utils/nodeStatus'

/**
 * 当前网络区工作台共享摘要状态
 * 供左侧网络树角标、单网络区顶栏 KPI 卡共享，避免重复拉取与数据口径漂移。
 */
export const useZoneWorkspaceStore = defineStore('zoneWorkspace', () => {
  const totalNodes = ref(0)
  const onlineNodes = ref(0)
  const activeRoutes = ref(0)
  const pendingRoutes = ref(0)
  const utcEnabled = ref(0)
  const utcTotal = ref(0)
  const utcEffectiveNodeIds = ref<Set<string>>(new Set())
  const pendingFriends = ref(0)

  const loading = ref(false)
  const lastTenantId = ref<number | null>(null)
  const lastFetchedAt = ref(0)

  function setNodeCounts(total: number, online: number) {
    totalNodes.value = total
    onlineNodes.value = online
  }

  function reset() {
    totalNodes.value = 0
    onlineNodes.value = 0
    activeRoutes.value = 0
    pendingRoutes.value = 0
    utcEnabled.value = 0
    utcTotal.value = 0
    utcEffectiveNodeIds.value = new Set()
    pendingFriends.value = 0
    lastTenantId.value = null
    lastFetchedAt.value = 0
  }

  async function refreshSummary(force = false) {
    const authStore = useAuthStore()
    if (!authStore.isAuthenticated) return

    const tenantId = authStore.currentTenant?.tenant_id ?? null
    const now = Date.now()
    if (
      !force &&
      tenantId !== null &&
      lastTenantId.value === tenantId &&
      now - lastFetchedAt.value < 20_000
    ) {
      return
    }

    loading.value = true
    try {
      const [nodesRes, routesRes, utcRes, socialRes] = await Promise.allSettled([
        nodeService.getNodes({ page: 1, per_page: 200 }, force),
        routesService.getOverview(),
        utcService.getAcceleration(),
        socialService.getOverview()
      ])

      if (nodesRes.status === 'fulfilled') {
        const raw = nodesRes.value as any
        const list = raw?.data?.nodes?.data ?? (Array.isArray(raw?.data) ? raw.data : [])
        const total = raw?.data?.nodes?.total ?? list.length
        const online = list.filter((n: any) => normalizeNodeStatus(n.node_status, n.status) === NODE_STATUS.ONLINE).length
        totalNodes.value = total
        onlineNodes.value = online
      }

      if (routesRes.status === 'fulfilled') {
        const raw = routesRes.value as any
        const stats = raw?.data?.statistics ?? raw?.statistics
        const routesList = raw?.data?.routes ?? raw?.routes ?? []
        const pendingList = raw?.data?.requests?.pending ?? raw?.requests?.pending ?? []
        activeRoutes.value = stats?.active_routes ?? routesList.length ?? 0
        // pending_routes 统计路由表，收件箱只统计发给我的设备连接申请。
        pendingRoutes.value = pendingList.length
      }

      if (utcRes.status === 'fulfilled') {
        const items = utcRes.value?.items ?? []
        utcTotal.value = items.length
        const effective = items.filter((item) => item.effective_enabled)
        utcEnabled.value = effective.length
        const idSet = new Set<string>()
        effective.forEach((item) => {
          if (item.transport_id) idSet.add(String(item.transport_id))
        })
        utcEffectiveNodeIds.value = idSet
      }

      if (socialRes.status === 'fulfilled') {
        const res = socialRes.value as any
        pendingFriends.value = res?.stats?.pending_count ?? res?.pending_requests?.length ?? 0
      }

      lastTenantId.value = tenantId
      lastFetchedAt.value = Date.now()
    } finally {
      loading.value = false
    }
  }

  function isNodeUtcAccelerated(nodeId: string | number): boolean {
    return utcEffectiveNodeIds.value.has(String(nodeId))
  }

  return {
    totalNodes,
    onlineNodes,
    activeRoutes,
    pendingRoutes,
    utcEnabled,
    utcTotal,
    utcEffectiveNodeIds,
    pendingFriends,
    loading,
    lastTenantId,
    setNodeCounts,
    refreshSummary,
    isNodeUtcAccelerated,
    reset
  }
})
