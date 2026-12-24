import { getStoredLocale } from '../utils/locale'
import { defineStore } from 'pinia'
import debug from 'src/utils/debug'
import { ref, computed } from 'vue'
import { LocalStorage } from 'quasar'
import { apiService } from '../services/api'
import { tenantService } from '../services/tenant/tenantService'
import { tokenManager } from '../utils/tokenManager'
import { TENANT_SELECTION_KEY, LEGACY_TENANT_SELECTION_KEY } from '../config/app'
import { isLocalMode } from '../config/localMode'
import type { User, Tenant } from '../types'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const token = ref<string | null>(null)
  const localAuthenticated = ref(false)
  const isLoading = ref(false)
  const currentTenant = ref<Tenant | null>(null)
  const availableTenants = ref<Tenant[]>([])
  const tokenExpiry = ref(0)

  // 当前网络区选择的本地持久化：键名常量在 config/app.ts（单点），
  // 这里只负责读旧键 `current_zone`（存的是整个对象）并迁移成新键（只存 tenant_id）。
  const readSavedTenantId = (): number | null => {
    const saved = LocalStorage.getItem(TENANT_SELECTION_KEY)
    if (saved !== null && saved !== undefined && saved !== '') return Number(saved)

    const legacy = LocalStorage.getItem(LEGACY_TENANT_SELECTION_KEY)
    if (legacy === null || legacy === undefined || legacy === '') return null

    try {
      // 旧值有两种写法：JSON 串（多数写入点）与对象本体（原 setCurrentTenant）
      const parsed = typeof legacy === 'string' ? JSON.parse(legacy) : legacy
      const legacyId = parsed?.tenant_id ?? parsed?.zone_id
      if (legacyId) {
        LocalStorage.set(TENANT_SELECTION_KEY, Number(legacyId))
        debug.log('🔧 [AUTH] Migrated saved tenant selection from `current_zone`:', legacyId)
      }
      return legacyId ? Number(legacyId) : null
    } catch (error) {
      debug.warn('🔧 [AUTH] Unparseable legacy tenant selection:', error)
      return null
    }
  }

  const persistTenantId = (tenantId: number) => {
    LocalStorage.set(TENANT_SELECTION_KEY, tenantId)
    LocalStorage.remove(LEGACY_TENANT_SELECTION_KEY)
  }
  
  // 修改认证状态的判断逻辑：
  // 本机桌面模式由 mynetd 持有唯一会话（localAuthenticated），浏览器不保存长效 token；
  // 纯 Web 模式继续按 token + tokenExpiry 判断。
  const isAuthenticated = computed(() => {
    const hasUser = !!user.value
    if (localAuthenticated.value && hasUser) {
      return true
    }
    const hasValidToken = !!token.value && tokenExpiry.value > Date.now()
    debug.log('🔧 [AUTH] Authentication check:', { 
      hasValidToken, 
      hasUser, 
      token: token.value ? '***' : null, 
      user: user.value?.name,
      tokenExpiry: tokenExpiry.value,
      currentTime: Date.now(),
      tokenExpired: tokenExpiry.value <= Date.now()
    })
    return hasValidToken && hasUser
  })

  const syncFromLocalSession = (state?: {
    logged_in?: boolean | undefined
    user_email?: string | undefined
    user_name?: string | undefined
    user_id?: string | number | undefined
    tenant_id?: string | number | undefined
  } | null) => {
    // 本机模式浏览器零持有长效 token，清理任何历史残留避免与 mynetd 会话分裂
    tokenManager.clearTokens()
    token.value = null
    tokenExpiry.value = 0

    if (!state?.logged_in) {
      localAuthenticated.value = false
      user.value = null
      currentTenant.value = null
      availableTenants.value = []
      LocalStorage.remove('user_info')
      LocalStorage.remove(TENANT_SELECTION_KEY)
      LocalStorage.remove(LEGACY_TENANT_SELECTION_KEY)
      return
    }

    const nextEmail = String(state.user_email ?? '').trim()
    const nextUserId = state.user_id !== undefined && state.user_id !== null && String(state.user_id).trim() !== ''
      ? String(state.user_id).trim()
      : (user.value?.user_id !== undefined ? String(user.value.user_id) : '')
    const prevEmail = String(user.value?.email ?? '').trim()
    const prevUserId = user.value?.user_id !== undefined ? String(user.value.user_id) : ''
    const accountChanged = Boolean(
      (prevEmail && nextEmail && prevEmail !== nextEmail) ||
      (prevUserId && nextUserId && prevUserId !== nextUserId)
    )
    if (accountChanged) {
      currentTenant.value = null
      availableTenants.value = []
      LocalStorage.remove(TENANT_SELECTION_KEY)
      LocalStorage.remove(LEGACY_TENANT_SELECTION_KEY)
    }

    const parsedTenant = state.tenant_id !== undefined && state.tenant_id !== null && /^\d+$/.test(String(state.tenant_id).trim())
      ? Number(String(state.tenant_id).trim())
      : (accountChanged ? undefined : user.value?.tenant_id)
    const fallbackName = String(state.user_name ?? '').trim() ||
      (!accountChanged && user.value?.name ? user.value.name : '') ||
      (nextEmail ? nextEmail.split('@')[0] || nextEmail : 'MyNet')

    const nextUser: User = {
      ...(accountChanged ? {} : (user.value || {})),
      id: nextUserId || (accountChanged ? '' : (user.value?.id ?? '')),
      user_id: nextUserId || (accountChanged ? '' : (user.value?.user_id ?? '')),
      name: fallbackName,
      email: nextEmail || (accountChanged ? '' : (user.value?.email ?? '')),
      ...(parsedTenant ? { tenant_id: parsedTenant } : {})
    } as User

    user.value = nextUser
    localAuthenticated.value = true
    LocalStorage.set('user_info', JSON.stringify(nextUser))
  }
  
  const isTokenExpired = computed(() => {
    return tokenExpiry.value <= Date.now()
  })
  
  const completeLocalLogin = async (state: Parameters<typeof syncFromLocalSession>[0], skipLocalSync = false) => {
    if (!isLocalMode() || !state?.logged_in) throw new Error('未建立本机登录会话')
    syncFromLocalSession(state)
    try {
      await refreshUserData()
    } catch (profileErr) {
      debug.warn('🔧 [AUTH] Profile refresh skipped after local login:', profileErr)
    }
    try {
      await restoreCurrentTenant()
    } catch (tenantError) {
      debug.warn('🔧 [AUTH] Tenant context unavailable after local login:', tenantError)
    }
    if (!skipLocalSync) {
      try {
        const { useExperienceStore } = await import('./experience')
        useExperienceStore().resetSession()
        await useExperienceStore().refreshAll()
      } catch (expError) {
        debug.warn('🔧 [AUTH] Experience refresh skipped after local login:', expError)
      }
    }
  }

  const login = async (
    credentials: { email: string; password: string; zone?: string; gatewayHost?: string },
    options?: { skipLocalSync?: boolean }
  ) => {
    isLoading.value = true
    try {
      // 本机模式统一走 mynetd /wizard/login，只签发一次会话且浏览器零持有长效 token
      if (isLocalMode()) {
        const { localHttp } = await import('../services/local/localApi')
        // 登录面板已识别的网络区优先。极致版未传 ID 时，先按本机网关解析。
        let tenantId = credentials.zone?.trim()
        if (!tenantId) {
          const response = await localHttp.get('/wizard/zone-context')
          const zone = response.data?.data ?? response.data
          if (zone?.resolved && zone.tenant_id) tenantId = String(zone.tenant_id)
        }
        if (!tenantId || !/^[1-9]\d*$/.test(tenantId)) {
          throw new Error('未识别到网关对应的网络区，请检查入口域名或联系管理员')
        }
        const res = await localHttp.post('/wizard/login', {
          email: credentials.email.trim(),
          password: credentials.password,
          tenant_id: tenantId
        })
        const body = res.data as {
          success?: boolean
          message?: string
          data?: {
            logged_in?: boolean
            user_email?: string
            user_name?: string
            user_id?: string | number
            tenant_id?: string | number
          }
        }
        if (body?.success === false) {
          throw new Error(body.message || '登录失败')
        }
        await completeLocalLogin({
          logged_in: true,
          user_email: body?.data?.user_email || credentials.email.trim(),
          user_name: body?.data?.user_name,
          user_id: body?.data?.user_id,
          tenant_id: body?.data?.tenant_id
        }, options?.skipLocalSync)
        return {
          auth_token: '',
          refresh_token: '',
          user: user.value,
          expires_at: 0
        }
      }

      const response = await apiService.login(credentials)
      
      debug.log('🔧 [AUTH] Login response received:', response.data)
      
      token.value = response.data.auth_token
      user.value = response.data.user
      
      // 确保user_id字段正确映射
      if (user.value && !user.value.user_id && user.value.id) {
        user.value.user_id = user.value.id
        debug.log('🔧 [AUTH] Mapped id to user_id:', user.value.user_id)
      }
      
      tokenExpiry.value = response.data.expires_at
      
      debug.log('🔧 [AUTH] Token set:', token.value ? token.value.substring(0, 20) + '...' : null)
      debug.log('🔧 [AUTH] Token expiry set:', tokenExpiry.value)
      debug.log('🔧 [AUTH] Token expiry (human readable):', new Date(tokenExpiry.value).toLocaleString())
      debug.log('🔧 [AUTH] Current time:', Date.now())
      debug.log('🔧 [AUTH] Token expired check:', tokenExpiry.value <= Date.now())
      
      // tokenManager 已经在 apiService.login 中保存了 token，这里不需要再次保存
      
      // 存储用户信息
      if (user.value) {
        LocalStorage.set('user_info', JSON.stringify(user.value))
        debug.log('🔧 [AUTH] Saved user info to LocalStorage:', user.value)
        
        // 应用用户偏好设置
        if (user.value.preferences) {
          // 应用主题设置
          if (user.value.preferences.theme) {
            LocalStorage.set('user_theme', user.value.preferences.theme)
            debug.log('🔧 [AUTH] Applied user theme from server:', user.value.preferences.theme)
            
            // 立即应用主题
            try {
              const { useTheme } = await import('../composables/useTheme')
              const { setThemeMode } = useTheme()
              setThemeMode(user.value.preferences.theme as any)
              debug.log('🎨 [AUTH] Theme applied immediately:', user.value.preferences.theme)
            } catch (error) {
              debug.error('🎨 [AUTH] Failed to apply theme:', error)
            }
          }
          
          // 应用语言设置：若用户在登录/注册页显式切过语言，优先保留并回写服务端；
          // 否则按服务端偏好同步本地。
          try {
            const { setLocale, markLocalePendingSync, isLocalePendingSync } = await import('../boot/i18n')
            const hasPendingLocalLocale = isLocalePendingSync()
            const serverLang = user.value.preferences.language
            if (hasPendingLocalLocale) {
              const localLang = getStoredLocale()
              setLocale(localLang)
              if (localLang !== serverLang) {
                await apiService.updateUserProfile({ language: localLang })
              }
              markLocalePendingSync(false)
              debug.log('🌐 [AUTH] Synced pending login-page language to server:', localLang)
            } else if (serverLang === 'zh-CN' || serverLang === 'en-US') {
              setLocale(serverLang)
              debug.log('🌐 [AUTH] Language applied from server:', serverLang)
            }
          } catch (error) {
            debug.error('🌐 [AUTH] Failed to apply/sync language:', error)
          }
          
          // 应用时区设置
          if (user.value.preferences.timezone) {
            LocalStorage.set('user_timezone', user.value.preferences.timezone)
            debug.log('🔧 [AUTH] Applied user timezone from server:', user.value.preferences.timezone)
          }
        }
      }
      
      // 网络区上下文：拉归属列表 + 定当前选中。失败不阻断登录——
      // 认证是硬条件，网络区只是请求上下文（此前列表接口一挂就把登录一起带崩）。
      try {
        await restoreCurrentTenant()
      } catch (tenantError) {
        debug.warn('🔧 [AUTH] Tenant context unavailable after login:', tenantError)
      }
      
      debug.log('🔧 [AUTH] Login completed successfully:', {
        user: user.value?.name,
        token: token.value ? '***' : null,
        isAuthenticated: isAuthenticated.value
      })

      return response.data
    } finally {
      isLoading.value = false
    }
  }

  const logout = async (options?: { skipLocalSync?: boolean }) => {
    if (isLocalMode()) {
      if (!options?.skipLocalSync) {
        try {
          const { localHttp } = await import('../services/local/localApi')
          await localHttp.post('/wizard/logout')
        } catch (localLogoutError) {
          debug.warn('🔧 [AUTH] Local daemon logout sync skipped:', localLogoutError)
        }
      }
      syncFromLocalSession({ logged_in: false })
      if (!options?.skipLocalSync) {
        try {
          const { useExperienceStore } = await import('./experience')
          useExperienceStore().resetSession()
          await useExperienceStore().refreshAll()
        } catch {
          /* ignore */
        }
      }
      debug.log('🔧 [AUTH] Cleared local unified auth data')
      return
    }

    try {
      await apiService.logout()
    } catch (error) {
      debug.error('Logout error:', error)
    }

    // 清除本地数据
    user.value = null
    token.value = null
    localAuthenticated.value = false
    currentTenant.value = null
    availableTenants.value = []
    tokenExpiry.value = 0

    // 使用 tokenManager 清除所有 token
    tokenManager.clearTokens()

    // 清除其他本地存储
    LocalStorage.remove('user_info')
    LocalStorage.remove(TENANT_SELECTION_KEY)
    LocalStorage.remove(LEGACY_TENANT_SELECTION_KEY)

    debug.log('🔧 [AUTH] Cleared all auth data')
  }
  
  const loadUserTenants = async () => {
    const owner = user.value?.user_id || user.value?.email
    const tenants = await tenantService.getUserTenants()
    if (owner !== (user.value?.user_id || user.value?.email)) return false
    availableTenants.value = tenants
    return true
  }

  /**
   * 登录后确定「当前网络区」：本地已选 > 后端记的 user.tenant_id > 归属列表第一个。
   * 找不到就把 currentTenant 置空并说清楚，不要再伪装成「有一个叫 Global 的网络区」
   * ——那会让 X-Tenant-ID 指向一个用户并不归属的租户。
   */
  const restoreCurrentTenant = async () => {
    if (availableTenants.value.length === 0) {
      if (!await loadUserTenants()) return null
    }

    const savedId = readSavedTenantId()
    const fallbackId = user.value?.tenant_id
    const target =
      availableTenants.value.find(z => z.tenant_id === savedId) ??
      availableTenants.value.find(z => z.tenant_id === fallbackId) ??
      availableTenants.value[0] ??
      null

    currentTenant.value = target
    if (target) {
      persistTenantId(target.tenant_id)
      debug.log('🔧 [AUTH] Current tenant:', `${target.name} (${target.tenant_id})`)
    } else {
      debug.warn('🔧 [AUTH] No tenant available for this user; 网络区相关功能将提示无归属')
    }
    return target
  }

  const switchTenant = async (tenantId: number) => {
    debug.log('🔧 [AUTH] Switching to tenant:', tenantId)
    
    // 先从可用网络区列表中找到目标（列表本身就是后端按成员关系算出来的）
    const targetTenant = availableTenants.value.find(z => z.tenant_id === tenantId)
    if (!targetTenant) {
      throw new Error('Tenant not found in available tenants')
    }
    
    const result = await tenantService.switchTenant(tenantId)
    if (result?.tenant_id !== tenantId) {
      // 服务端确认的落点与请求不一致时不能继续往下改本地状态，
      // 否则界面在一个网络区、请求头在另一个，且没有任何报错线索。
      throw new Error(`服务端确认的网络区与请求不一致：${JSON.stringify(result)}`)
    }

    // 后端确认成功后才改本地状态，顺序不能反：先改本地，请求失败就留下
    // 「界面在 A 网络区、请求还打 B 网络区」的分裂态。
    currentTenant.value = targetTenant
    debug.log('🔧 [AUTH] Updated current tenant to:', targetTenant.name)

    // 更新用户信息中的 tenant_id（X-Tenant-ID 的三个注入点都读它）
    if (user.value) {
      user.value.tenant_id = tenantId
      debug.log('🔧 [AUTH] Updated user tenant_id:', user.value.tenant_id)

      // 拦截器读的是本地存储里的 user_info，不是这个 ref，必须一起落盘
      LocalStorage.set('user_info', JSON.stringify(user.value))
      debug.log('🔧 [AUTH] Saved user info to LocalStorage')
    } else {
      debug.warn('🔧 [AUTH] No in-memory user; X-Tenant-ID 会继续用本地存储里的旧值')
    }
    
    // 持久化保存当前选择的网络区
    persistTenantId(tenantId)
    debug.log('🔧 [AUTH] Tenant switched successfully to:', targetTenant.name)
    return targetTenant
  }
  
  /**
   * 凭邀请码加入网络区，并把「当前网络区」切过去。
   *
   * 这条链路只对**当前无归属**的账号成立：后端对 `users.tenant_id` 已指向别的区的人
   * 回 422（多区归属由 console 加成员，见 `ZoneInviteDomainService::join`）。
   *
   * 顺序与 `switchTenant` 同理：**先拿服务端确认，再动本地状态**。加入成功后
   * 后端做了两件事——成员关系置活跃、`users.tenant_id` 指向新区；本地必须同时
   * 跟上这三处（内存 user、LocalStorage 的 user_info、选区记录），否则界面还在
   * 旧区而 `X-Tenant-ID` 已是新区，节点列表会莫名其妙空掉。
   *
   * 归属列表要**强制重取**：新加入的区此刻才出现，用缓存的旧列表找不到它。
   */
  const joinTenant = async (code: string) => {
    debug.log('🔧 [AUTH] Joining tenant by invite code')

    const result = await tenantService.joinTenant(code)
    const tenantId = Number(result?.tenant_id)
    if (!Number.isFinite(tenantId) || tenantId <= 0) {
      throw new Error(`服务端确认的网络区异常：${JSON.stringify(result)}`)
    }

    await loadUserTenants()

    const targetTenant = availableTenants.value.find(z => Number(z.tenant_id) === tenantId)
    if (!targetTenant) {
      // 后端说进来了、归属列表却查不到 = 成员关系没真写上。
      // 不兜一个假对象继续跑：那会让界面显示「已加入」而请求全打在进不去的区上。
      throw new Error(`加入后归属列表里没有网络区 ${tenantId}（${result.name}）`)
    }

    currentTenant.value = targetTenant

    if (user.value) {
      user.value.tenant_id = tenantId
      LocalStorage.set('user_info', JSON.stringify(user.value))
    } else {
      debug.warn('🔧 [AUTH] No in-memory user; X-Tenant-ID 会继续用本地存储里的旧值')
    }

    persistTenantId(tenantId)
    debug.log('🔧 [AUTH] Joined tenant:', targetTenant.name)
    return targetTenant
  }

  const refreshUserData = async () => {
    try {
      debug.log('🔧 [AUTH] Refreshing user data...')
      const response = await apiService.getCurrentUser()
      debug.log('🔧 [AUTH] Got user data response:', response.data)
      const oldAvatar = user.value?.avatar
      const newUserData = response.data
      
      // 确保user_id字段正确映射
      if (newUserData && !newUserData.user_id && newUserData.id) {
        newUserData.user_id = newUserData.id
        debug.log('🔧 [AUTH] Mapped id to user_id in refresh:', newUserData.user_id)
      }
      
      // 如果新数据没有avatar字段，但当前用户有avatar，则保持当前avatar
      if (!newUserData.avatar && oldAvatar) {
        debug.log('🔧 [AUTH] Backend has no avatar field, preserving current avatar')
        newUserData.avatar = oldAvatar
      }
      
      user.value = newUserData
      debug.log('🔧 [AUTH] Avatar changed from:', oldAvatar, 'to:', user.value?.avatar)
      
      // 同时更新LocalStorage
      if (user.value) {
        LocalStorage.set('user_info', JSON.stringify(user.value))
        debug.log('🔧 [AUTH] Updated user_info in LocalStorage after refresh')
        
        // 检查用户偏好设置是否与本地不同
        if (user.value.preferences) {
          // 检查主题设置
          if (user.value.preferences.theme) {
            const currentLocalTheme = LocalStorage.getItem('user_theme')
            if (currentLocalTheme !== user.value.preferences.theme) {
              debug.log('🔧 [AUTH] User theme from server differs from local:', {
                server: user.value.preferences.theme,
                local: currentLocalTheme
              })
              // 记录差异但不自动覆盖，避免用户体验突变
            }
          }
          
          // 检查语言设置
          if (user.value.preferences.language) {
            const currentLocalLanguage = getStoredLocale()
            if (currentLocalLanguage !== user.value.preferences.language) {
              debug.log('🔧 [AUTH] User language from server differs from local:', {
                server: user.value.preferences.language,
                local: currentLocalLanguage
              })
            }
          }
          
          // 检查时区设置
          if (user.value.preferences.timezone) {
            const currentLocalTimezone = LocalStorage.getItem('user_timezone')
            if (currentLocalTimezone !== user.value.preferences.timezone) {
              debug.log('🔧 [AUTH] User timezone from server differs from local:', {
                server: user.value.preferences.timezone,
                local: currentLocalTimezone
              })
            }
          }
        }
      }
    } catch (error) {
      debug.error('Refresh user data error:', error)
    }
  }
  
  const checkTokenExpiry = () => {
    if (token.value && tokenExpiry.value <= Date.now()) {
      debug.log('Token expired, will be refreshed automatically by API interceptor')
      return false
    }
    return true
  }
  
  // 初始化认证状态 - 现在由 boot/auth.ts 处理
  const initializeAuth = async () => {
    debug.log('🔧 [AUTH] Auth store initialized')
  }
  
  // 权限检查：曾有 hasPermission() / hasRole() 两个 helper，读 user.permissions。
  // 2026-10-05 裁定 B3 起删除 —— 用户面只有「自己 + 本租户作用域」这一种权限语义
  // （权限矩阵 R2），后端用户面响应里从来没有 permissions 这一列（tenant_admin 闸门
  // 只挂在 console 面的 tenant.permission:tenant_admin），且两处零调用点。
  // 留着就是「假门椒」：看着能挡，实际恒 false，误用时表现为「功能莫名不见了」。

  return {
    user,
    token,
    localAuthenticated,
    isLoading,
    currentTenant,
    availableTenants,
    tokenExpiry,
    isAuthenticated,
    isTokenExpired,
    syncFromLocalSession,
    completeLocalLogin,
    login,
    logout,
    switchTenant,
    joinTenant,
    refreshUserData,
    checkTokenExpiry,
    initializeAuth,
    loadUserTenants,
    restoreCurrentTenant
  }
})
