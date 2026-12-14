import { errorMessage } from '../utils/feedback'
import { ref, computed } from 'vue'
import debug from 'src/utils/debug'
import { routesService } from '../services/route/routesService'
import { useNotify } from './useNotify'
import { useI18n } from 'vue-i18n'
import { useZoneWorkspaceStore } from '../stores/zoneWorkspace'
import type { 
  Route, 
  PendingConnection, 
  FriendNode, 
  RouteOverview,
  RouteConnection,
  RouteDataResponse
} from '../types'
import type { RouteRequest } from '../types/api'

export function useRoutes() {
  const { t } = useI18n()
  const notify = useNotify()
  const zoneWorkspaceStore = useZoneWorkspaceStore()

  // 响应式状态
  const loading = ref(false)
  let overviewReqSeq = 0
  const inFlightConnectionIds = new Set<string>()
  const overview = ref<RouteOverview>({
    active_routes: 0,
    total_routes: 0,
    pending_connections: 0,
    total_bandwidth: '0 MB/s'
  })
  
  const activeRoutes = ref<Route[]>([])
  const pendingConnections = ref<PendingConnection[]>([])
  const outgoingConnections = ref<PendingConnection[]>([])
  const friendNodes = ref<FriendNode[]>([])
  const currentConnectionType = ref<'incoming' | 'outgoing'>('incoming')

  // 计算属性
  const hasActiveRoutes = computed(() => activeRoutes.value.length > 0)
  const hasPendingConnections = computed(() => pendingConnections.value.length > 0)
  const connectedFriendNodes = computed(() => 
    friendNodes.value.filter(node => node.connection_status === 'connected')
  )
  const availableFriendNodes = computed(() => 
    friendNodes.value.filter(node => node.connection_status === 'available')
  )
  
  // 根据当前连接类型返回相应的连接列表
  const currentConnections = computed(() => {
    return currentConnectionType.value === 'incoming' ? pendingConnections.value : outgoingConnections.value
  })

  // 获取路由概览数据
  const fetchOverview = async () => {
    const reqSeq = ++overviewReqSeq
    try {
      loading.value = true
      const response = await routesService.getOverview()
      if (reqSeq !== overviewReqSeq) return false
      
      debug.log('路由概览原始数据:', response)
      
      const totalRoutes = response.statistics?.total_routes ?? 0
      const activeRouteCount = response.statistics?.active_routes ?? 0
      // 根据新的数据结构设置概览统计（total_routes 为路由总数，不再误映射为连接节点数）
      overview.value = {
        active_routes: activeRouteCount,
        total_routes: totalRoutes,
        pending_connections: (response.requests?.pending?.length || 0) + (response.requests?.sent?.length || 0),
        total_bandwidth: '0 MB/s' // 新API暂时没有带宽数据
      }
      
      // /route/data 仅在后端返回 routes 数组时更新，不将缺失字段误当成权威列表
      activeRoutes.value = Array.isArray(response.routes) ? response.routes : []
      
      // 设置待处理连接数据（incoming）
      pendingConnections.value = response.requests?.pending || []
      
      // 设置发出的连接数据（outgoing）
      outgoingConnections.value = response.requests?.sent || []

      // 同步更新网络区工作台徽章
      zoneWorkspaceStore.activeRoutes = overview.value.active_routes
      zoneWorkspaceStore.pendingRoutes = pendingConnections.value.length
      
      debug.log('解析后的路由数据:', {
        activeRoutes: activeRoutes.value,
        pendingConnections: pendingConnections.value,
        outgoingConnections: outgoingConnections.value,
        overview: overview.value
      })
      
      return true
    } catch (error) {
      debug.error('获取路由概览失败:', error)
      notify.error(errorMessage(error, t('routes.fetchOverviewError')))
      return false
    } finally {
      if (reqSeq === overviewReqSeq) {
        loading.value = false
      }
    }
  }

  // 获取活跃路由列表
  const fetchActiveRoutes = async () => {
    try {
      loading.value = true
      
      // 如果还没有数据，先获取overview数据
      if (activeRoutes.value.length === 0) {
        await fetchOverview()
      }
      
    } catch (error) {
      debug.error('获取活跃路由失败:', error)
      notify.error(t('routes.fetchActiveRoutesError'))
    } finally {
      loading.value = false
    }
  }

  // 获取待处理连接列表
  const fetchPendingConnections = async (type: 'incoming' | 'outgoing' = 'incoming') => {
    try {
      loading.value = true
      currentConnectionType.value = type
      
      // 如果还没有数据，先获取overview数据
      if (pendingConnections.value.length === 0 && outgoingConnections.value.length === 0) {
        await fetchOverview()
      }
      
    } catch (error) {
      debug.error('获取待处理连接失败:', error)
      notify.error(t('routes.fetchPendingConnectionsError'))
    } finally {
      loading.value = false
    }
  }

  // 获取好友节点列表
  const fetchFriendNodes = async () => {
    try {
      loading.value = true
      
      // 如果还没有数据，先获取overview数据
      if (friendNodes.value.length === 0) {
        await fetchOverview()
      }
      
    } catch (error) {
      debug.error('获取好友节点失败:', error)
      notify.error(t('routes.fetchFriendNodesError'))
    } finally {
      loading.value = false
    }
  }

  // 获取路由配置 - 暂时注释掉，因为新API结构中没有这个方法
  // const fetchRouteConfig = async () => {
  //   try {
  //     loading.value = true
  //     const response = await routesService.getConfig()
  //     routeConfig.value = response.data
  //   } catch (error) {
  //     debug.error('获取路由配置失败:', error)
  //     notify.error(t('routes.fetchConfigError'))
  //   } finally {
  //     loading.value = false
  //   }
  // }

  // 连接到节点

  // 批准连接（按 connectionId 去重防连点）
  const approveConnection = async (connectionId: string | number): Promise<boolean> => {
    const idStr = String(connectionId)
    if (inFlightConnectionIds.has(idStr)) return false
    inFlightConnectionIds.add(idStr)
    try {
      loading.value = true
      const response = await routesService.approveConnection(idStr)
      if (response.success) {
        notify.success(t('routes.connectionApproved'))
        pendingConnections.value = pendingConnections.value.filter(c => String(c.id) !== idStr)
        await fetchOverview()
        return true
      } else {
        notify.error(response.message || t('routes.connectionApproveError'))
        return false
      }
    } catch (error: any) {
      debug.error('批准连接失败:', error)
      notify.error(errorMessage(error, t('routes.connectionApproveError')))
      return false
    } finally {
      inFlightConnectionIds.delete(idStr)
      loading.value = false
    }
  }

  // 拒绝连接（按 connectionId 去重防连点）
  const rejectConnection = async (connectionId: string | number): Promise<boolean> => {
    const idStr = String(connectionId)
    if (inFlightConnectionIds.has(idStr)) return false
    inFlightConnectionIds.add(idStr)
    try {
      loading.value = true
      const response = await routesService.rejectConnection(idStr)
      if (response.success) {
        notify.success(t('routes.connectionRejected'))
        pendingConnections.value = pendingConnections.value.filter(c => String(c.id) !== idStr)
        await fetchOverview()
        return true
      } else {
        notify.error(response.message || t('routes.connectionRejectError'))
        return false
      }
    } catch (error: any) {
      debug.error('拒绝连接失败:', error)
      notify.error(errorMessage(error, t('routes.connectionRejectError')))
      return false
    } finally {
      inFlightConnectionIds.delete(idStr)
      loading.value = false
    }
  }

  // 断开路由（返回布尔值，失败时保持原状态与弹窗）
  const disconnectRoute = async (routeId: string): Promise<boolean> => {
    try {
      loading.value = true
      const response = await routesService.disconnectRoute(routeId)
      if (response.success) {
        notify.success(t('routes.routeDisconnected'))
        // 从活跃路由中移除
        activeRoutes.value = activeRoutes.value.filter(r => r.route_id !== routeId)
        // 刷新概览
        await fetchOverview()
        return true
      } else {
        notify.error(response.message || t('routes.routeDisconnectError'))
        return false
      }
    } catch (error) {
      debug.error('断开路由失败:', error)
      notify.error(errorMessage(error, t('routes.routeDisconnectError')))
      return false
    } finally {
      loading.value = false
    }
  }

  // 下载路由配置 - 暂时注释掉，因为新API结构中没有这个方法
  // const downloadRouteConfig = async () => {
  //   try {
  //     loading.value = true
  //     const response = await routesService.downloadConfig()
      
  //     if (response) {
  //       // 创建下载链接
  //       const blob = new Blob([response], { type: 'text/plain' })
  //       const url = window.URL.createObjectURL(blob)
  //       const link = document.createElement('a')
  //       link.href = url
  //       link.download = 'route.conf'
  //       document.body.appendChild(link)
  //       link.click()
  //       document.body.removeChild(link)
  //       window.URL.revokeObjectURL(url)
        
  //       notify.success(t('routes.configDownloaded'))
  //     }
  //   } catch (error) {
  //     debug.error('下载路由配置失败:', error)
  //     notify.error(t('routes.configDownloadError'))
  //   } finally {
  //     loading.value = false
  //   }
  // }

  // 刷新路由配置 - 暂时注释掉，因为新API结构中没有这个方法
  // const refreshRouteConfig = async () => {
  //   try {
  //     loading.value = true
  //     const response = await routesService.refreshConfig()
  //     if (response.success) {
  //       notify.success(t('routes.configRefreshed'))
  //       // 重新获取配置
  //       await fetchRouteConfig()
  //     } else {
  //       notify.error(response.message || t('routes.configRefreshError'))
  //     }
  //   } catch (error) {
  //     debug.error('刷新路由配置失败:', error)
  //     notify.error(t('routes.configRefreshError'))
  //   } finally {
  //     loading.value = false
  //   }
  // }

  // 处理连接类型变化
  const handleConnectionTypeChange = (type: 'incoming' | 'outgoing') => {
    currentConnectionType.value = type
    fetchPendingConnections(type)
  }

  // 获取路由详情
  const getRouteDetails = async (routeId: string) => {
    try {
      const response = await routesService.getRouteDetails(routeId)
      return response
    } catch (error) {
      debug.error('获取路由详情失败:', error)
      notify.error(t('routes.fetchRouteDetailsError'))
      return null
    }
  }

  // 获取连接统计

  // 初始化数据
  const init = async () => {
    await fetchOverview()
  }

  // 创建路由请求
  const createRouteRequest = async (requestData: RouteRequest) => {
    try {
      loading.value = true
      const response = await routesService.createRouteRequest(requestData)
      if (response.success) {
        notify.success(t('routes.create.requestSubmitted'))
        return response
      } else {
        throw new Error(response.message || t('routes.create.submitError'))
      }
    } catch (error) {
      debug.error('创建路由请求失败:', error)
      throw error
    } finally {
      loading.value = false
    }
  }

  return {
    // 状态
    loading,
    overview,
    activeRoutes,
    pendingConnections: currentConnections, // 使用计算属性返回当前类型的连接
    friendNodes,
    currentConnectionType,
    
    // 原始连接数据（用于判断状态）
    incomingConnections: pendingConnections,
    outgoingConnections,
    
    // 计算属性
    hasActiveRoutes,
    hasPendingConnections,
    connectedFriendNodes,
    availableFriendNodes,
    
    // 方法
    fetchOverview,
    fetchActiveRoutes,
    fetchPendingConnections,
    fetchFriendNodes,
    approveConnection,
    rejectConnection,
    disconnectRoute,
    handleConnectionTypeChange,
    getRouteDetails,
    createRouteRequest,
    init
  }
}
