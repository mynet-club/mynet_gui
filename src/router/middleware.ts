/**
 * 路由中间件 - 认证和权限检查
 */

import { Router } from 'vue-router'
import debug from 'src/utils/debug'
import { resolveCallbackRedirect, resolveInternalRedirect } from 'src/utils/callbackGuard'
import { modeForRoutePath, syncUiModeToLocalApi } from 'src/services/uiModeSync'

function localHost(): boolean {
  // 内联判定，避免打包分块把 helper 抽走后语义漂移。
  try {
    const raw = typeof window !== 'undefined' && window.location ? window.location.hostname : ''
    const h = String(raw || '').toLowerCase()
    return h === '127.0.0.1' || h === 'localhost' || h === '[::1]' || h === '::1'
  } catch {
    return false
  }
}

/**
 * 设置路由守卫
 */
export interface RouteAuthState {
  readonly isAuthenticated: boolean
  readonly token: string | null
}

function isCloudPath(path: string): boolean {
  return (
    path === '/cloud' ||
    path.startsWith('/cloud/') ||
    path === '/app' ||
    path.startsWith('/app/')
  )
}

export function setupRouteGuards(router: Router, auth: RouteAuthState) {
  // 唯一认证判断来自已恢复的 store（包含用户、token 与过期时间）。
  router.beforeEach((to) => {
    const isAuthRoute = to.path.startsWith('/auth/')
    if (auth.isAuthenticated && isAuthRoute) {
      const callback = to.path === '/auth/login'
        ? resolveCallbackRedirect(to.query.callback, window.location.origin)
        : null
      if (callback && auth.token) {
        const target = new URL(callback)
        target.searchParams.set('token', auth.token)
        window.location.href = target.href
        return false
      }
      const internalRedirect = resolveInternalRedirect(to.query.redirect)
      if (internalRedirect) return internalRedirect
      return localHost() ? '/lite' : '/cloud/dashboard'
    }

    // 本机地址即本机面：本机面板路由不强制云端登录。
    // 但云端空间（/cloud/* 及兼容 /app/*）是云端页面 —— 会话过期/未登录一律去登录页，
    // 不许在本机地址上放行后顶着占位帐号留在云端空间（2026-11-03）。
    if (!auth.isAuthenticated && !isAuthRoute && to.path !== '/') {
      const isCloud = isCloudPath(to.path)
      if (localHost() && !isCloud) {
        return true
      }
      return { path: '/auth/login', query: { redirect: to.fullPath } }
    }

    // 只校验 URL 参数；资源属主与编辑授权由后端判定。
    if (to.path.includes('/nodes/') && to.params.id !== undefined) {
      const nodeId = to.params.id
      if (typeof nodeId !== 'string' || !isValidNodeId(nodeId)) {
        return '/cloud/nodes'
      }
    }
    return true
  })

  // 全局后置钩子 - 页面标题设置
  router.afterEach((to) => {
    // 动态设置页面标题
    if (to.meta?.title) {
      document.title = `${to.meta.title} | MyNet`
    } else {
      document.title = 'MyNet'
    }

    // 添加页面加载完成的类名（用于CSS动画）
    document.body.classList.add('page-loaded')

    // 同步当前 GUI 模式（极速/专家）到本机 mynetd，供系统托盘动态切换菜单
    const uiMode = modeForRoutePath(to.path)
    if (uiMode) {
      void syncUiModeToLocalApi(uiMode, 'gui')
    }

    // 滚动到顶部
    window.scrollTo(0, 0)
  })

  // 路由错误处理
  router.onError((error, to) => {
    debug.error('路由错误:', error)
    // 更新内嵌 GUI 后，旧窗口仍会请求上一版的懒加载文件。兼容 WebKit、Vite 和 Chromium。
    if (!/Loading (?:CSS )?chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(error.message)) return

    const target = new URL(router.resolve(to.fullPath).href, window.location.origin)
    // 直接打开目标页会重新取入口文件。已在目标页时停止，避免加载失败导致循环刷新。
    if (target.origin === window.location.origin && target.href !== window.location.href) {
      window.location.assign(target.href)
    }
  })
}

/**
 * 验证节点ID格式
 */
function isValidNodeId(nodeId: string): boolean {
  // 简单的节点ID验证，可以根据实际规则调整
  return /^[a-zA-Z0-9-_]+$/.test(nodeId) && nodeId.length > 0
}
