import { ref, reactive, computed } from 'vue'
import debug from 'src/utils/debug'
import { resolveCallbackRedirect, resolveInternalRedirect } from 'src/utils/callbackGuard'
import { useRouter, useRoute } from 'vue-router'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '../stores/auth'
import { apiService } from '../services/api'
import { isLocalMode } from '../config/localMode'
import { readLocalTenantId } from '../services/local/localApi'
import type { ZoneContext } from '../types'

export function useAuth() {
  const router = useRouter()
  const route = useRoute()
  const $q = useQuasar()
  const { t } = useI18n()
  const authStore = useAuthStore()

  const isLoading = ref(false)
  const loginError = ref<string | null>(null)
  const zoneContext = ref<ZoneContext | null>(null)
  const zoneContextLoading = ref(false)
  const zoneResolveError = ref<string | null>(null)

  // 归一化网关地址：去掉协议头、路径与端口，仅保留主机名（如 gw.mynet.club）
  const normalizeGatewayHost = (raw: string): string => {
    const trimmed = raw.trim()
    if (!trimmed) return ''
    const withoutProto = trimmed.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '')
    const hostPort = withoutProto.split(/[/?#]/)[0] || ''
    return hostPort.replace(/:\d+$/, '').trim().toLowerCase()
  }

  // 登录表单：优先通过当前访问的网关域名自动识别网络区；未识别时输入网关地址（<slug>.mynet.club）
  const queryGatewayRaw = route.query.gateway ?? route.query.host
  const queryGateway = typeof queryGatewayRaw === 'string' ? normalizeGatewayHost(queryGatewayRaw) : ''
  const showManualZoneInput = ref(Boolean(queryGateway))
  const loginForm = reactive({
    zone: queryGateway || '',
    email: '',
    password: '',
    rememberMe: false
  })

  const zoneName = computed(() => {
    if (!zoneContext.value?.resolved) return ''
    return zoneContext.value.name || (zoneContext.value.is_default_gateway ? '默认网络区' : '网络区')
  })

  const zoneGatewayHost = computed(() => {
    if (!zoneContext.value?.resolved) return ''
    return zoneContext.value.gateway_host || ''
  })

  const isDefaultZone = computed(() => Boolean(zoneContext.value?.is_default_gateway))

  const resolvedZoneLabel = computed(() => {
    if (zoneContext.value?.resolved) {
      return zoneGatewayHost.value ? `${zoneName.value}（${zoneGatewayHost.value}）` : zoneName.value
    }
    return ''
  })

  const applyManualZone = async (): Promise<boolean> => {
    zoneResolveError.value = null
    const raw = loginForm.zone.trim()
    if (!raw) {
      zoneResolveError.value = '请输入网络区域名或网关地址'
      return false
    }
    if (/^\d+$/.test(raw)) {
      zoneContext.value = {
        resolved: true,
        tenant_id: raw,
        name: `网络区 #${raw}`,
        gateway_host: '',
        is_default_gateway: false
      } as ZoneContext
      showManualZoneInput.value = false
      return true
    }

    const gatewayHost = normalizeGatewayHost(raw)
    if (!gatewayHost) {
      zoneResolveError.value = '网关域名格式无效'
      return false
    }

    zoneContextLoading.value = true
    try {
      const ctx = await apiService.getZoneContext(gatewayHost)
      if (ctx?.resolved) {
        zoneContext.value = ctx
        window.localStorage?.setItem('login_gateway', gatewayHost)
        showManualZoneInput.value = false
        return true
      }
      zoneResolveError.value = '未识别到该域名对应的网络区，请检查输入'
      return false
    } catch (err: any) {
      if (err?.response?.status === 404) {
        window.localStorage?.setItem('login_gateway', gatewayHost)
        showManualZoneInput.value = false
        return true
      }
      zoneResolveError.value = err?.response?.data?.message || err?.message || '网络区识别失败，请稍后重试'
      return false
    } finally {
      zoneContextLoading.value = false
    }
  }

  const loadZoneContext = async (hostOverride?: string) => {
    zoneContextLoading.value = true
    try {
      const ctx = await apiService.getZoneContext(hostOverride)
      if (ctx) {
        zoneContext.value = ctx
        if (!ctx.resolved && !loginForm.zone) {
          const savedGateway = window.localStorage?.getItem('login_gateway') || ''
          loginForm.zone = savedGateway || ctx.default_gateway?.host || 'gw.mynet.club'
          showManualZoneInput.value = true
        }
      }
    } catch (error) {
      debug.warn('🔧 [useAuth] Failed to resolve gateway zone context:', error)
      if (!loginForm.zone) {
        loginForm.zone = window.localStorage?.getItem('login_gateway') || 'gw.mynet.club'
        showManualZoneInput.value = true
      }
    } finally {
      zoneContextLoading.value = false
    }
  }
  void loadZoneContext(queryGateway || undefined)

  // 注册表单
  const registerForm = reactive({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    agreeTerms: false,
    ageVerified: false,
    invite_code: '' // 框架口径的邀请码字段（旧实现叫 invitation，已随 2026-10-04 裁定下架）
  })

  // 忘记密码表单
  const forgotPasswordForm = reactive({
    email: ''
  })

  // 邮件验证表单
  const emailVerificationForm = reactive({
    email: '',
    verificationCode: ''
  })

  // 重置密码表单
  const resetPasswordForm = reactive({
    token: '',
    email: '',
    password: '',
    confirmPassword: ''
  })

  // 验证邮箱格式
  const validateEmail = (email: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    return emailRegex.test(email)
  }

  // 清除登录错误
  const clearError = () => {
    loginError.value = null
  }

  // 处理账户激活错误
  const handleActivationError = (code: number, email: string, message?: string) => {
    if (code === 4031) {
      // 4031: 提醒用户去邮箱激活（可选择重新发送）
      $q.dialog({
        title: t('auth.accountNeedsActivation'),
        message: message || t('auth.accountNeedsActivationMessage'),
        persistent: true,
        ok: {
          label: t('auth.gotoActivationPage'),
          color: 'primary'
        },
        cancel: {
          label: t('auth.resendActivationEmail'),
          color: 'secondary',
          flat: true
        }
      }).onOk(() => {
        router.push(`/auth/activate?email=${encodeURIComponent(email)}`)
      }).onCancel(() => {
        resendActivationEmail(email)
      })
    } else if (code === 4032) {
      // 4032: 激活邮件已失效，必须重新发送
      $q.dialog({
        title: t('auth.activationEmailExpired'),
        message: message || t('auth.activationEmailExpiredMessage'),
        persistent: true,
        ok: {
          label: t('auth.resendActivationEmail'),
          color: 'primary'
        },
        cancel: {
          label: t('auth.gotoActivationPage'),
          color: 'secondary',
          flat: true
        }
      }).onOk(() => {
        resendActivationEmail(email)
      }).onCancel(() => {
        router.push(`/auth/activate?email=${encodeURIComponent(email)}&expired=1`)
      })
    }
  }

  // 重新发送激活邮件
  const resendActivationEmail = async (email: string) => {
    try {
      const response = await apiService.resendActivationEmail({ email })

      if (response.data.success) {
        $q.notify({
          type: 'positive',
          message: t('auth.activationEmailResent'),
          timeout: 3000
        })

        // 跳转到激活页面
        router.push(`/auth/activate?email=${encodeURIComponent(email)}&resent=1`)
      } else {
        throw new Error(response.data.message || 'Failed to send')
      }
    } catch (error: any) {
      $q.notify({
        type: 'negative',
        message: error.message || t('auth.resendActivationFailed'),
        timeout: 3000
      })
    }
  }

  // 登录
  const login = async () => {
    isLoading.value = true
    loginError.value = null // 清除之前的错误
    try {
      let resolvedTenantId = ''
      let resolvedGatewayHost = ''
      const needManualGateway = showManualZoneInput.value || !zoneContext.value?.resolved

      if (needManualGateway) {
        const rawInput = loginForm.zone.trim()
        if (rawInput) {
          if (/^\d+$/.test(rawInput)) {
            resolvedTenantId = rawInput
          } else {
            const gatewayHost = normalizeGatewayHost(rawInput)
            resolvedGatewayHost = gatewayHost
            window.localStorage?.setItem('login_gateway', gatewayHost)
            try {
              const ctx = await apiService.getZoneContext(gatewayHost)
              if (ctx?.resolved && ctx?.tenant_id) {
                zoneContext.value = ctx
                resolvedTenantId = String(ctx.tenant_id)
              }
            } catch (ctxErr: any) {
              // 本地旧后端未注册 /system/zone-context（404）时降级直接透传 X-Original-Host 登录
              if (ctxErr?.response?.status !== 404) {
                throw ctxErr
              }
              debug.warn('🔧 [useAuth] /system/zone-context 404, falling back to direct login with X-Original-Host')
            }
          }
        }
      } else if (zoneContext.value?.tenant_id) {
        resolvedTenantId = String(zoneContext.value.tenant_id)
        resolvedGatewayHost = zoneContext.value.gateway_host || ''
      }

      await authStore.login({
        email: loginForm.email,
        password: loginForm.password,
        ...(resolvedTenantId ? { zone: resolvedTenantId } : {}),
        ...(resolvedGatewayHost ? { gatewayHost: resolvedGatewayHost } : {})
      })

      debug.log('🔧 [useAuth] Login successful, checking auth state:', {
        isAuthenticated: authStore.isAuthenticated,
        hasUser: !!authStore.user,
        hasToken: !!authStore.token,
        tokenExpiry: authStore.tokenExpiry,
        currentTime: Date.now(),
        tokenExpired: authStore.tokenExpiry <= Date.now()
      })

      // 确保认证状态已经更新
      if (authStore.isAuthenticated) {
        // 检查是否有外部回调（如 mynet_ctl setup 跳转登录）。
        // 目标必须过 resolveCallbackRedirect 白名单（同源/注册回调域），外域一律不跳（S1）
        const callback = resolveCallbackRedirect(route.query.callback, window.location.origin)
        if (callback) {
          debug.log('[useAuth] 外部回调目标通过白名单，跳回:', callback)
          const sep = callback.includes('?') ? '&' : '?'
          window.location.href = callback + sep + 'token=' + encodeURIComponent(authStore.token!)
          return
        }

        debug.log('🔧 [useAuth] Navigating to nodes...')
        // 回登录前的原页（守卫写入的 ?redirect=）。只收站内相对路径，
        // `//evil` / `/\evil` 是协议相对/反斜杠伪装，会跳出站 —— 一律回设备列表首屏。
        const target = resolveInternalRedirect(route.query.redirect) ?? '/cloud/nodes'
        await router.push(target)
        debug.log('🔧 [useAuth] Navigation completed')
      } else {
        debug.error('🔧 [useAuth] Login succeeded but not authenticated')
      }
    } catch (error: any) {
      debug.error('Login failed:', error)

      // 根据不同的错误类型显示不同的错误信息
      let errorMessage = 'Login failed. Please try again.'

      if (error.response) {
        // 服务器响应了错误状态码
        const { status, data } = error.response

        switch (status) {
          case 401:
            errorMessage = data?.message || 'Invalid email or password. Please check your credentials.'
            break
          case 403: {
            // 检查是否是账户激活相关的错误 (403 + error_code)
            // error_code 可能是字符串或数字，都要兼容
            const errorCode = data?.error_code
            if (errorCode === 4031 || errorCode === '4031' || errorCode === 4032 || errorCode === '4032') {
              // 统一转换为数字
              const numericCode = typeof errorCode === 'string' ? parseInt(errorCode) : errorCode
              handleActivationError(numericCode, loginForm.email, data.message)
              return // 不继续执行后面的错误处理
            }
            // 兼容处理：如果没有 error_code 但消息提示未激活，也进入激活流程
            else if (data?.message?.includes('not activated') || data?.message?.includes('activation')) {
              handleActivationError(4031, loginForm.email, data.message)
              return
            }
            errorMessage = data?.message || 'Account is disabled or access forbidden.'
            break
          }
          case 422:
            errorMessage = data?.message || 'Invalid input data. Please check your email and password format.'
            break
          case 429:
            errorMessage = 'Too many login attempts. Please try again later.'
            break
          case 500:
            errorMessage = 'Server error. Please try again later.'
            break
          default:
            errorMessage = data?.message || `Login failed (${status}). Please try again.`
        }
      } else if (error.request) {
        // 网络错误
        errorMessage = 'Network error. Please check your internet connection and try again.'
      } else {
        // 其他错误
        errorMessage = error.message || 'An unexpected error occurred. Please try again.'
      }

      // 设置错误状态供组件显示
      loginError.value = errorMessage

      // 也保留通知，但缩短显示时间
      $q.notify({
        type: 'negative',
        message: errorMessage,
        timeout: 3000, // 缩短通知时间
        position: 'top'
      })

      // 不刷新页面，让用户有机会重新尝试或查看错误信息
    } finally {
      isLoading.value = false
    }
  }

  // 注册
  const register = async () => {
    isLoading.value = true
    try {
      const response = await apiService.register({
        name: registerForm.name,
        email: registerForm.email,
        password: registerForm.password,
        password_confirmation: registerForm.confirmPassword,
        invite_code: registerForm.invite_code,
        device_name: 'Web Browser',
        activation_url: `${window.location.origin}/auth/activate`
      });

      $q.notify({
        type: 'positive',
        message: response.data.message || 'Registration successful! Please check your email or enter the activation code.',
        timeout: 5000
      });

      // 不再自动跳转，而是由调用组件处理后续逻辑
    } catch (error: any) {
      debug.error('Registration failed:', error);
      const errorMessage = error.response?.data?.message || error.message || 'Registration failed. Please try again.';
      $q.notify({
        type: 'negative',
        message: errorMessage,
        timeout: 3000
      });
      throw error; // 重新抛出错误供调用组件处理
    } finally {
      isLoading.value = false;
    }
  }

  // 忘记密码
  const forgotPassword = async (data?: { email: string; redirect_url?: string }) => {
    isLoading.value = true
    try {
      const email = data?.email || forgotPasswordForm.email
      const response = await apiService.forgotPassword({
        email,
        redirect_url: data?.redirect_url || `${window.location.origin}/auth/reset-password`
      })

      if (response.data.success) {
        return response.data
      } else {
        throw new Error(response.data.message || '发送重置邮件失败')
      }
    } catch (error: any) {
      debug.error('Forgot password failed:', error)
      throw error
    } finally {
      isLoading.value = false
    }
  }

  // 邮件验证
  const verifyEmail = async (email?: string) => {
    isLoading.value = true
    try {
      const emailToVerify = email || emailVerificationForm.email || forgotPasswordForm.email || registerForm.email
      if (!emailToVerify) {
        throw new Error('邮箱地址不能为空')
      }

      const response = await apiService.activateAccount({
        email: emailToVerify,
        token: emailVerificationForm.verificationCode
      })

      if (response.data.success) {
        $q.notify({
          type: 'positive',
          message: response.data.message || '邮箱验证成功！',
          timeout: 3000
        })

        return true
      } else {
        throw new Error(response.data.message || '邮箱验证失败')
      }
    } catch (error: any) {
      debug.error('Email verification failed:', error)
      $q.notify({
        type: 'negative',
        message: error.message || '邮箱验证失败，请检查验证码',
        timeout: 3000
      })
      return false
    } finally {
      isLoading.value = false
    }
  }

  // 重新发送验证码
  const resendCode = async (email?: string) => {
    try {
      const emailToSend = email || emailVerificationForm.email || forgotPasswordForm.email || registerForm.email
      if (!emailToSend) {
        throw new Error('邮箱地址不能为空')
      }

      const response = await apiService.resendActivationEmail({
        email: emailToSend,
        activation_url: `${window.location.origin}/auth/activate`
      })

      if (response.data.success) {
        $q.notify({
          type: 'positive',
          message: response.data.message || '验证码已重新发送',
          timeout: 3000
        })

        // 返回冷却时间（秒）
        return response.data.cooldown_seconds || 60
      } else {
        throw new Error(response.data.message || '重新发送验证码失败')
      }
    } catch (error: any) {
      debug.error('Resend verification code failed:', error)
      $q.notify({
        type: 'negative',
        message: error.message || '重新发送验证码失败，请稍后再试',
        timeout: 3000
      })
      return 0
    }
  }

  // 重置密码
  const resetPassword = async () => {
    isLoading.value = true
    try {
      const response = await apiService.resetPassword({
        token: resetPasswordForm.token,
        email: resetPasswordForm.email,
        password: resetPasswordForm.password,
        password_confirmation: resetPasswordForm.confirmPassword
      })

      if (response.data.success) {
        $q.notify({
          type: 'positive',
          message: response.data.message || '密码重置成功！',
          timeout: 3000
        })

        router.push('/auth/login')
      } else {
        throw new Error(response.data.message || '密码重置失败')
      }
    } catch (error: any) {
      debug.error('Reset password failed:', error)
      $q.notify({
        type: 'negative',
        message: error.message || '密码重置失败，请稍后再试',
        timeout: 3000
      })
    } finally {
      isLoading.value = false
    }
  }

  return {
    // 状态
    isLoading,
    loginError,
    zoneContext,
    zoneContextLoading,
    zoneResolveError,
    showManualZoneInput,
    zoneName,
    zoneGatewayHost,
    isDefaultZone,
    resolvedZoneLabel,
    applyManualZone,
    loginForm,
    registerForm,
    forgotPasswordForm,
    emailVerificationForm,
    resetPasswordForm,

    // 方法
    validateEmail,
    clearError,
    login,
    register,
    forgotPassword,
    verifyEmail,
    resendCode,
    resetPassword,
    handleActivationError,
    resendActivationEmail
  }
}
