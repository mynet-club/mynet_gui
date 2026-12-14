export type AssistantUiMode = 'lite' | 'pro'

const PRO_MODE_PATTERNS: RegExp[] = [
  /切(?:换|回)?(?:到|去)?\s*(?:专业|pro)\s*(?:模式|版|控制台|视图)?/i,
  /打开\s*(?:专业|pro)\s*(?:模式|版|控制台|视图)/i,
  /进入\s*(?:专业|pro)\s*(?:模式|版|控制台|视图)/i,
  /去\s*(?:专业|pro)\s*(?:模式|版|控制台|视图)/i,
  /^\/pro\b/i,
]

const LITE_MODE_PATTERNS: RegExp[] = [
  /切(?:换|回)?(?:到|去)?\s*(?:极致|lite)\s*(?:模式|版|视图)?/i,
  /^\/lite\b/i,
]

/** 根据当前路由路径判断是否处于极致版（/lite）。 */
export function isLiteRoutePath(path: string): boolean {
  const clean = (path || '').trim()
  return clean === '/lite' || clean.startsWith('/lite/')
}

/** 判断用户是否明确要求切换到专业模式。 */
export function userRequestedProMode(text: string): boolean {
  const trimmed = (text || '').trim()
  if (!trimmed) return false
  return PRO_MODE_PATTERNS.some((re) => re.test(trimmed))
}

/** 判断用户是否明确要求切回极致版（Lite）模式。 */
export function userRequestedLiteMode(text: string): boolean {
  const trimmed = (text || '').trim()
  if (!trimmed) return false
  return LITE_MODE_PATTERNS.some((re) => re.test(trimmed))
}

/**
 * 将 markdown 或按钮里的 href 规范化为站内路由路径；外部链接返回 null。
 */
export function extractInternalAppPath(href: string): string | null {
  const raw = (href || '').trim()
  if (!raw) return null
  if (raw.startsWith('#/')) {
    return raw.slice(1)
  }
  if (raw.startsWith('/')) {
    return raw
  }
  try {
    const parsed = new URL(raw, window.location.origin)
    if (parsed.origin !== window.location.origin) {
      return null
    }
    if (parsed.hash && parsed.hash.startsWith('#/')) {
      return parsed.hash.slice(1)
    }
    return parsed.pathname + parsed.search + parsed.hash
  } catch {
    return null
  }
}

export interface AssistantRouteDecision {
  target: string
  blockedByLite: boolean
  original: string
}

/**
 * 统一裁决 AI 小助手发起的站内导航目标：
 * - 非 lite 模式：直接放行原目标
 * - lite 模式且用户已明确要求切到专业模式：放行原目标
 * - lite 模式且未明确要求切到专业模式：始终留在 /lite
 */
export function resolveAssistantRoute(
  rawRoute: string,
  uiMode: AssistantUiMode,
  allowProMode: boolean,
): AssistantRouteDecision {
  const target = (rawRoute || '').trim() || '/lite'
  if (uiMode !== 'lite' || allowProMode) {
    return { target, blockedByLite: false, original: rawRoute }
  }
  if (isLiteRoutePath(target)) {
    return { target, blockedByLite: false, original: rawRoute }
  }
  return {
    target: '/lite',
    blockedByLite: true,
    original: rawRoute,
  }
}
