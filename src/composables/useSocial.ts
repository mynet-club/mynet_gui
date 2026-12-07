import { ref, computed } from 'vue'
import debug from 'src/utils/debug'
import { socialService } from '../services/social/socialService'
import { useNotify } from './useNotify'
import { useI18n } from 'vue-i18n'
import { useZoneWorkspaceStore } from '../stores/zoneWorkspace'
import type { 
  Friend, 
  FriendRequest, 
  SearchUser, 
  SocialOverview,
  SocialStats,
  SocialDataResponse
} from '../types'

export function useSocial() {
  const { t } = useI18n()
  const notify = useNotify()
  const zoneWorkspaceStore = useZoneWorkspaceStore()

  // 响应式状态
  const loading = ref(false)
  let overviewReqSeq = 0
  const overview = ref<SocialOverview>({
    friend_count: 0,
    pending_requests: 0,
    connected_nodes: 0,
    active_routes: 0
  })
  
  const allFriends = ref<Friend[]>([])
  const friends = ref<Friend[]>([])
  const friendRequests = ref<FriendRequest[]>([])
  const sentRequests = ref<FriendRequest[]>([])
  const searchResults = ref<SearchUser[]>([])
  const searchLoading = ref(false)
  const currentRequestType = ref<'received' | 'sent'>('received')

  // 分页状态 
  const currentPage = ref(1)
  const perPage = ref(10)
  const totalPages = ref(1)
  const totalItems = ref(0)

  // 计算属性
  const hasMoreFriends = computed(() => currentPage.value < totalPages.value)
  const onlineFriends = computed(() => friends.value.filter(f => f.status === 'online'))
  const offlineFriends = computed(() => friends.value.filter(f => f.status === 'offline'))
  
  // 根据当前请求类型返回相应的请求列表
  const currentRequests = computed(() => {
    return currentRequestType.value === 'received' ? friendRequests.value : sentRequests.value
  })

  // 获取组网概览数据
  const fetchOverview = async () => {
    const reqSeq = ++overviewReqSeq
    try {
      loading.value = true
      const response = await socialService.getOverview()
      if (reqSeq !== overviewReqSeq) return false
      
      // 设置概览数据
      overview.value = {
        friend_count: response.stats?.friends_count || response.friends?.length || 0,
        pending_requests: response.stats?.pending_count || response.pending_requests?.length || 0,
        connected_nodes: response.stats?.connected_nodes || 0,
        active_routes: response.stats?.active_routes || 0
      }
      zoneWorkspaceStore.pendingFriends = overview.value.pending_requests
      
      // 直接使用 /social/data 已聚合的节点统计（nodes_count / online_nodes_count），
      // 消除原先对每个好友串行/并发 N 次调用 /social/friends/{id}/nodes 造成的 2s+ 瀑布延迟。
      if (response.friends) {
        const normalizedFriends = response.friends.map((friend: any) => ({
          ...friend,
          friendship_date: friend.created_at,
          node_count: Number(friend.nodes_count ?? friend.node_count ?? 0),
          online_node_count: Number(friend.online_nodes_count ?? friend.online_node_count ?? 0),
          available_node_count: Number(friend.nodes_count ?? friend.available_node_count ?? 0)
        }))
        allFriends.value = normalizedFriends
        friends.value = normalizedFriends
        currentPage.value = 1
        totalPages.value = 1
        totalItems.value = normalizedFriends.length
      } else {
        allFriends.value = []
        friends.value = []
        totalItems.value = 0
      }
      
      // 设置好友请求数据
      if (response.pending_requests) {
        friendRequests.value = response.pending_requests.map(request => {
          if (!request.status) {
            debug.error('好友请求状态缺失:', request);
            notify.error(t('social.friendRequests.statusError'));
          }
          return {
            ...request,
            status: request.status || 'undefined' // 保留原始逻辑，但记录错误
          };
        });
      }

      // 设置发送的请求数据
      if (response.outgoing_requests) {
        sentRequests.value = response.outgoing_requests.map(request => {
          if (!request.status) {
            debug.error('发送的好友请求状态缺失:', request);
            notify.error(t('social.friendRequests.statusError'));
          }
          return {
            ...request,
            status: request.status || 'undefined' // 保留原始逻辑，但记录错误
          };
        });
      }
      return true
    } catch (error) {
      debug.error('获取组网概览失败:', error)
      notify.error((error as { friendlyMessage?: string })?.friendlyMessage || t('social.fetchOverviewError'))
      return false
    } finally {
      if (reqSeq === overviewReqSeq) {
        loading.value = false
      }
    }
  }

  // 获取好友列表（基于全量副本过滤，避免反复搜索截断源列表或清空时误发全量请求）
  const fetchFriends = async (page = 1, search = '') => {
    try {
      const keyword = search.trim().toLowerCase()
      if (allFriends.value.length === 0) {
        await fetchOverview()
      }
      if (keyword) {
        const filteredFriends = allFriends.value.filter(friend => {
          const name = (friend.name || '').toLowerCase()
          const email = (friend.email || '').toLowerCase()
          const alias = ((friend as any).alias || '').toLowerCase()
          const id = String(friend.id || '')
          return name.includes(keyword) || email.includes(keyword) || alias.includes(keyword) || id.includes(keyword)
        })
        friends.value = filteredFriends
        currentPage.value = 1
        totalPages.value = 1
        totalItems.value = filteredFriends.length
      } else {
        friends.value = allFriends.value
        currentPage.value = 1
        totalPages.value = 1
        totalItems.value = allFriends.value.length
      }
    } catch (error) {
      debug.error('获取好友列表失败:', error)
      notify.error(t('social.fetchFriendsError'))
    }
  }

  // 搜索用户
  const searchUsers = async (query: string) => {
    if (!query.trim()) {
      searchResults.value = []
      return
    }
    
    try {
      searchLoading.value = true
      const response = await socialService.searchUsers(query)
      searchResults.value = response
    } catch (error) {
      debug.error('搜索用户失败:', error)
      notify.error(t('social.searchUsersError'))
    } finally {
      searchLoading.value = false
    }
  }

  // 获取好友请求（现在从已缓存的数据中获取）
  const fetchFriendRequests = async (type: 'received' | 'sent' = 'received') => {
    try {
      loading.value = true
      currentRequestType.value = type
      
      // 如果还没有数据，先获取overview数据
      if (friendRequests.value.length === 0 && sentRequests.value.length === 0) {
        await fetchOverview()
      }
      
      // 数据已经通过 fetchOverview 设置，currentRequests 计算属性会自动返回正确的数据
      
    } catch (error) {
      debug.error('获取好友请求失败:', error)
      notify.error(t('social.fetchRequestsError'))
    } finally {
      loading.value = false
    }
  }

  // 处理好友请求类型变化
  const handleRequestTypeChange = (type: 'received' | 'sent') => {
    currentRequestType.value = type
    fetchFriendRequests(type)
  }

  // 发送好友请求
  const sendFriendRequest = async (targetId: string | number, message?: string): Promise<boolean> => {
    try {
      loading.value = true
      const targetStr = String(targetId)
      const response = await socialService.sendFriendRequest(targetStr, message)
      if (response.success) {
        notify.success(t('social.friendRequestSent'))
        // 更新搜索结果中的状态（后端返回字段为 user_id，兼容 id）
        const userIndex = searchResults.value.findIndex(
          (u: any) => String(u.user_id ?? u.id) === targetStr
        )
        if (userIndex !== -1 && searchResults.value[userIndex]) {
          searchResults.value[userIndex].has_pending_request = true
        }
        await fetchOverview()
        return true
      } else {
        notify.error(response.message || t('social.friendRequestError'))
        return false
      }
    } catch (error: any) {
      debug.error('发送好友请求失败:', error)
      notify.error(error?.response?.data?.message || error?.friendlyMessage || t('social.friendRequestError'))
      return false
    } finally {
      loading.value = false
    }
  }

  // 接受好友请求
  const acceptFriendRequest = async (requestId: string | number): Promise<boolean> => {
    try {
      loading.value = true
      const reqIdStr = String(requestId)
      const response = await socialService.acceptFriendRequest(reqIdStr)
      if (response.success) {
        notify.success(t('social.friendRequestAccepted'))
        // 从请求列表中移除
        friendRequests.value = friendRequests.value.filter(r => String(r.request_id) !== reqIdStr)
        // 刷新好友列表和概览
        await fetchOverview()
        return true
      } else {
        notify.error(response.message || t('social.friendRequestAcceptError'))
        return false
      }
    } catch (error: any) {
      debug.error('接受好友请求失败:', error)
      notify.error(error?.response?.data?.message || error?.friendlyMessage || t('social.friendRequestAcceptError'))
      return false
    } finally {
      loading.value = false
    }
  }

  // 拒绝好友请求
  const rejectFriendRequest = async (requestId: string | number): Promise<boolean> => {
    try {
      loading.value = true
      const reqIdStr = String(requestId)
      const response = await socialService.rejectFriendRequest(reqIdStr)
      if (response.success) {
        notify.success(t('social.friendRequestRejected'))
        // 从请求列表中移除
        friendRequests.value = friendRequests.value.filter(r => String(r.request_id) !== reqIdStr)
        // 刷新概览
        await fetchOverview()
        return true
      } else {
        notify.error(response.message || t('social.friendRequestRejectError'))
        return false
      }
    } catch (error: any) {
      debug.error('拒绝好友请求失败:', error)
      notify.error(error?.response?.data?.message || error?.friendlyMessage || t('social.friendRequestRejectError'))
      return false
    } finally {
      loading.value = false
    }
  }

  // 删除好友
  const removeFriend = async (friendId: string | number, friendName: string): Promise<boolean> => {
    try {
      loading.value = true
      const idStr = String(friendId)
      const response = await socialService.removeFriend(friendId)
      if (response.success) {
        notify.success(t('social.friendRemoved', { name: friendName }))
        // 从好友列表中移除
        allFriends.value = allFriends.value.filter(f => String(f.id) !== idStr)
        friends.value = friends.value.filter(f => String(f.id) !== idStr)
        // 刷新概览
        await fetchOverview()
        return true
      } else {
        notify.error(response.message || t('social.friendRemoveError'))
        return false
      }
    } catch (error: any) {
      debug.error('删除好友失败:', error)
      notify.error(error?.response?.data?.message || error?.friendlyMessage || t('social.friendRemoveError'))
      return false
    } finally {
      loading.value = false
    }
  }

  // 获取好友的节点
  const getFriendNodes = async (friendId: string, throwOnError = false) => {
    try {
      const response = await socialService.getFriendNodes(friendId)
      return response
    } catch (error) {
      debug.error('获取好友节点失败:', error)
      if (throwOnError) throw error
      notify.error(t('social.fetchFriendNodesError'))
      return []
    }
  }

  // 获取所有好友的节点
  const getAllFriendNodes = async () => {
    try {
      const response = await socialService.getAllFriendNodes()
      return response
    } catch (error) {
      debug.error('获取所有好友节点失败:', error)
      notify.error(t('social.fetchAllFriendNodesError'))
      return null
    }
  }

  // 初始化数据
  const init = async () => {
    // 只需要调用 fetchOverview，它会获取所有必要的数据
    await fetchOverview()
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'accepted':
        return 'positive';
      case 'rejected':
        return 'negative';
      case 'pending':
        return 'orange';
      case 'undefined':
        return 'grey';
      default:
        return 'grey';
    }
  };

  const getStatusDescription = (status: string) => {
    switch (status) {
      case 'accepted':
        return t('social.friendRequests.status.accepted');
      case 'rejected':
        return t('social.friendRequests.status.rejected');
      case 'pending':
        return t('social.friendRequests.status.pending');
      case 'undefined':
        return t('social.friendRequests.status.undefined');
      default:
        return t('social.friendRequests.status.undefined');
    }
  };

  // 取消好友请求
  const cancelFriendRequest = async (requestId: number): Promise<boolean> => {
    try {
      loading.value = true
      const response = await socialService.cancelFriendRequest(requestId)
      if (response.success) {
        notify.success(t('social.friendRequestCancelled'))
        // 从发送的请求列表中移除
        sentRequests.value = sentRequests.value.filter(r => r.request_id !== requestId)
        // 刷新概览
        await fetchOverview()
        return true
      } else {
        notify.error(response.message || t('social.friendRequestCancelError'))
        return false
      }
    } catch (error: any) {
      debug.error('取消好友请求失败:', error)
      notify.error(error?.response?.data?.message || error?.friendlyMessage || t('social.friendRequestCancelError'))
      return false
    } finally {
      loading.value = false
    }
  }

  return {
    // 状态
    loading,
    overview,
    friends,
    friendRequests: currentRequests,
    receivedRequests: friendRequests,
    sentRequests,
    searchResults,
    searchLoading,
    currentPage,
    perPage,
    totalPages,
    totalItems,
    currentRequestType,
    
    // 计算属性
    hasMoreFriends,
    onlineFriends,
    offlineFriends,
    
    // 方法
    fetchOverview,
    fetchFriends,
    searchUsers,
    fetchFriendRequests,
    sendFriendRequest,
    acceptFriendRequest,
    rejectFriendRequest,
    cancelFriendRequest,
    removeFriend,
    getFriendNodes,
    getAllFriendNodes,
    handleRequestTypeChange,
    init,
    getStatusColor,
    getStatusDescription
  }
}
