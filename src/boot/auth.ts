import { setupRouteGuards } from '../router/middleware'
import { boot } from 'quasar/wrappers'
import debug from '../utils/debug'
import { LocalStorage } from 'quasar'
import { tokenManager, AUTH_EXPIRED_EVENT } from '../utils/tokenManager'
import { TENANT_SELECTION_KEY, LEGACY_TENANT_SELECTION_KEY } from '../config/app'
import { isLocalMode } from '../config/localMode'

// 立即执行的日志，确认文件被加载
debug.log('🔐 [Boot] Auth module loaded and executing...')

export default boot(async ({ router }) => {
  debug.log('🔐 [Boot] Auth boot starting...')

  debug.log('🔐 [Boot] About to import useAuthStore...')

  let authStore: any

  try {
    const { useAuthStore } = await import('../stores/auth')
    debug.log('🔐 [Boot] useAuthStore imported successfully')

    // 现在 Pinia 已经在 pinia.ts boot 文件中初始化了
    authStore = useAuthStore()
    debug.log('🔐 [Boot] Auth store initialized successfully')
  } catch (error) {
    debug.error('🔐 [Boot] Failed to initialize auth store:', error)
    throw error
  }

  // 本机模式：会话权威在 mynetd（credential.json），启动时以 /experience/state 同步，
  // 浏览器不保留长效 token，避免云端状态与本机状态分裂。
  if (isLocalMode()) {
    try {
      const { localHttp } = await import('../services/local/localApi')
      const { useExperienceStore } = await import('../stores/experience')
      const store = useExperienceStore()
      await store.refreshExperience(false)
      const d = store.experience?.wizard ?? (await localHttp.get('/wizard/state', { timeout: 5000 })).data?.data
      authStore.syncFromLocalSession(d || { logged_in: false })
      if (authStore.isAuthenticated) {
        authStore.restoreCurrentTenant().catch((err: unknown) => {
          debug.warn('本机租户资料暂不可用', err)
        })
      }
      let timer: ReturnType<typeof setTimeout>
      const refresh = () => {
        clearTimeout(timer)
        if (!document.hidden && authStore.isAuthenticated) {
          timer = setTimeout(() => { store.refreshRuntime() }, 60)
        }
      }
      window.addEventListener('focus', refresh)
      document.addEventListener('visibilitychange', refresh)
      // Long poll only the in-memory revision. Older daemons retain periodic polling.
      const watchRuntime = async () => {
        let since: number | undefined
        let reconnecting = false
        for (;;) {
          try {
            const res = await localHttp.get('/runtime/revision', { params: { since }, timeout: 22000 })
            const revision = res.data?.data
            if (typeof revision !== 'number') return
            // A heartbeat may land between the boot snapshot and the first subscription.
            if (reconnecting || (since ?? 0) !== revision) refresh()
            reconnecting = false
            since = revision
          } catch (err: any) {
            if (err.response?.status === 404) return
            reconnecting = true
            await new Promise(resolve => setTimeout(resolve, 3000))
          }
        }
      }
      watchRuntime()
    } catch (localErr) {
      debug.warn('🔐 [Boot] Local daemon unavailable during boot, keeping unauthenticated state:', localErr)
      authStore.syncFromLocalSession({ logged_in: false })
    }
  } else {
  // 检查本地存储的认证信息
  const token = tokenManager.getAccessToken()
  const userInfo = LocalStorage.getItem('user_info') as string | null
  const tokenExpiry = tokenManager.getTokenExpiry()

  debug.log('🔐 [Boot] Checking localStorage auth state:', {
    hasToken: !!token,
    hasUserInfo: !!userInfo,
    tokenExpiry: tokenExpiry,
    tokenExpiryDate: tokenExpiry ? new Date(tokenExpiry).toLocaleString() : null,
    currentTime: Date.now(),
    currentTimeDate: new Date().toLocaleString(),
    isTokenExpired: tokenManager.isTokenExpired(),
    token: token ? token.substring(0, 20) + '...' : null,
    userInfo: userInfo ? JSON.parse(userInfo.toString()) : null
  })

  // 检查token是否过期
  if (token && tokenManager.isTokenExpired()) {
    debug.log('🔐 [Boot] Token expired, clearing all auth data')
    // Token过期，清除所有认证数据
    tokenManager.clearTokens()
    LocalStorage.remove('user_info')
    LocalStorage.remove(TENANT_SELECTION_KEY)
    LocalStorage.remove(LEGACY_TENANT_SELECTION_KEY)
    debug.log('🔐 [Boot] Expired auth data cleared')
  } else if (token && userInfo) {
    debug.log('🔐 [Boot] Valid token found, restoring auth state...')

    try {
      // 从本地存储恢复用户数据
      const user = JSON.parse(userInfo.toString())
      debug.log('🔐 [Boot] Parsed user info:', user)

      // 确保user_id字段正确映射
      if (user && !user.user_id && user.id) {
        user.user_id = user.id
        debug.log('🔐 [Boot] Mapped id to user_id:', user.user_id)
        // 更新LocalStorage
        LocalStorage.set('user_info', JSON.stringify(user))
      }

      // 检查和修复头像URL
      if (user.avatar && user.avatar.startsWith('blob:')) {
        debug.log('🔐 [Boot] Blob avatar URL detected, clearing invalid blob reference')
        user.avatar = undefined
        // 更新LocalStorage
        LocalStorage.set('user_info', JSON.stringify(user))
      }

      // 设置认证状态
      authStore.user = user
      authStore.token = token

      // 恢复 token 过期时间（从 tokenManager 获取）
      authStore.tokenExpiry = tokenExpiry
      debug.log('🔐 [Boot] Token expiry restored:', {
        tokenExpiry: authStore.tokenExpiry,
        expiryDate: new Date(authStore.tokenExpiry).toLocaleString(),
        isExpired: tokenManager.isTokenExpired()
      })

      debug.log('🔐 [Boot] Auth state restored:', {
        user: authStore.user?.name,
        token: authStore.token ? '***' : null,
        tokenExpiry: authStore.tokenExpiry,
        isAuthenticated: authStore.isAuthenticated
      })

      // 恢复 token 刷新计时器
      tokenManager.restoreTokenRefreshTimer()
      debug.log('🔐 [Boot] Token refresh timer restored')

      debug.log('🔐 [Boot] Auto-login successful, restored user:', user.name)

    } catch (error) {
      debug.error('🔐 [Boot] Auto-login failed, clearing invalid credentials:', error)
      // 只有在严重错误时才清除认证信息
      try {
        await authStore.logout()
      } catch (logoutError) {
        debug.error('🔐 [Boot] Error during logout:', logoutError)
      }
    }

    // 单独处理网络区加载，不影响认证状态
    if (authStore.isAuthenticated) {
      debug.log('🔐 [Boot] Loading user tenants...')

      // 加载失败不要清除认证状态——网络区是可选上下文，认证才是硬条件
      try {
        const tenant = await authStore.restoreCurrentTenant()
        debug.log('🔐 [Boot] Current tenant:', tenant ? `${tenant.name} (${tenant.tenant_id})` : 'None')
      } catch (tenantError) {
        debug.warn('🔐 [Boot] Failed to load user tenants, but keeping auth state:', tenantError)
      }
    }
  } else {
    debug.log('🔐 [Boot] No valid auth data found, user not authenticated')
  }
  }

  // 认证恢复完毕后注册唯一守卫，避免 localStorage 与 store 判断分叉。
  setupRouteGuards(router, authStore)

  // 会话被服务端判死（refresh 被拒/无 refresh token）→ 收口跳登录。
  // 会话过期后不能留在云端空间看占位帐号；云端页（/cloud/* 或兼容 /app/*）回登录页并带上原路径，
  // 本机面板页（meta.local）不拦 —— 那边有 needs_login 横幅 + 登录框。
  const onAuthExpired = () => {
    if (isLocalMode()) {
      authStore.syncFromLocalSession({ logged_in: false })
    } else {
      authStore.user = null
      authStore.token = null
      authStore.tokenExpiry = 0
      LocalStorage.remove('user_info')
    }
    const cur = router.currentRoute.value
    const isCloud =
      cur.path === '/cloud' ||
      cur.path.startsWith('/cloud/') ||
      cur.path === '/app' ||
      cur.path.startsWith('/app/')
    if (!isCloud) return
    router.push({ path: '/auth/login', query: { redirect: cur.fullPath } })
  }
  window.addEventListener(AUTH_EXPIRED_EVENT, onAuthExpired)

  debug.log('🔐 [Boot] Auth system initialized successfully')
})
