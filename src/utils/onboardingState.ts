import type { ExperienceStatePayload, LocalNodeStatus } from '../types/local'
import type { LocalApiError } from '../services/local/localApi'

/**
 * 统一本机初始化状态机（跨 ExtremePage / LocalOnboardingPage / LocalLayout 共享）。
 *
 * 严禁仅靠 credential.json 或 node_id 存在就判定初始化完成；
 * 必须综合本机服务可达性、登录态、配置态与节点运行态给出确定状态。
 */
export type OnboardingPhase =
  | 'probing'
  | 'service_unavailable'
  | 'needs_login'
  | 'needs_device_setup'
  | 'node_configured_offline'
  | 'needs_install'
  | 'online'

export interface OnboardingStateInput {
  isLocalMode: boolean
  loading: boolean
  daemonError?: LocalApiError | null
  experience?: ExperienceStatePayload | null
  authAuthenticated: boolean
  localNodeId: string
  hasConfirmedLocalDevice: boolean
  localDeviceOnline: boolean
}

export interface OnboardingResolution {
  phase: OnboardingPhase
  needsOnboarding: boolean
  needsLogin: boolean
  daemonUnavailable: boolean
}

export function resolveOnboardingState(input: OnboardingStateInput): OnboardingResolution {
  if (!input.isLocalMode) {
    return {
      phase: 'online',
      needsOnboarding: false,
      needsLogin: false,
      daemonUnavailable: false
    }
  }

  if (input.loading && !input.experience && !input.daemonError) {
    return {
      phase: 'probing',
      needsOnboarding: false,
      needsLogin: false,
      daemonUnavailable: false
    }
  }

  if (input.daemonError && !input.experience) {
    if (input.daemonError.needLogin) {
      return {
        phase: 'needs_login',
        needsOnboarding: true,
        needsLogin: true,
        daemonUnavailable: false
      }
    }
    return {
      phase: 'service_unavailable',
      needsOnboarding: false,
      needsLogin: false,
      daemonUnavailable: true
    }
  }

  const expState = input.experience?.state
  const wizardLoggedIn = input.experience?.wizard?.logged_in === true
  const wizardConfigured = input.experience?.wizard?.node_configured === true
  const nodeState = String(input.experience?.node?.state || '').toUpperCase()
  const nodeExplicitlyUnconfigured =
    input.experience?.node?.configured === false ||
    (nodeState === 'INSTALLED' && !wizardConfigured)
  const hasRealLocalNode = Boolean(input.localNodeId) || input.hasConfirmedLocalDevice

  if (expState === 'NEEDS_INSTALL' || nodeState === 'UNINSTALLED') {
    return {
      phase: 'needs_install',
      needsOnboarding: true,
      needsLogin: false,
      daemonUnavailable: false
    }
  }

  if (
    expState === 'READY' ||
    (hasRealLocalNode && (input.localDeviceOnline || nodeState === 'RUNNING'))
  ) {
    return {
      phase: 'online',
      needsOnboarding: false,
      needsLogin: false,
      daemonUnavailable: false
    }
  }

  if (
    !nodeExplicitlyUnconfigured &&
    (expState === 'DEGRADED' ||
      (expState === 'READY_OFFLINE' && (hasRealLocalNode || wizardConfigured)) ||
      (hasRealLocalNode && wizardConfigured))
  ) {
    return {
      phase: 'node_configured_offline',
      needsOnboarding: false,
      needsLogin: false,
      daemonUnavailable: false
    }
  }

  if (expState === 'NEEDS_LOGIN' || (!wizardLoggedIn && !input.authAuthenticated && !hasRealLocalNode)) {
    return {
      phase: 'needs_login',
      needsOnboarding: true,
      needsLogin: true,
      daemonUnavailable: false
    }
  }

  // 已登录但尚无有效本机节点（即使云端账号下有远端设备，也绝不能把远端设备当成本机）
  if (expState === 'NEEDS_CONFIGURATION' || !hasRealLocalNode || !wizardConfigured) {
    return {
      phase: 'needs_device_setup',
      needsOnboarding: true,
      needsLogin: false,
      daemonUnavailable: false
    }
  }

  return {
    phase: 'node_configured_offline',
    needsOnboarding: false,
    needsLogin: false,
    daemonUnavailable: false
  }
}

export function isNodeStatusOnline(status: LocalNodeStatus | Record<string, unknown> | null | undefined, expectedNodeId: string): boolean {
  if (!status || typeof status !== 'object') return false
  const rec = status as Record<string, unknown>
  const state = String(rec.state ?? '').toUpperCase()
  if (!expectedNodeId || String(rec.node_id ?? '') !== expectedNodeId) return false
  if (rec.active_node_id && String(rec.active_node_id) !== expectedNodeId) return false
  if (rec.online === false) return false
  return state === 'RUNNING' || (!state && rec.online === true)
}
