import { describe, expect, it } from 'vitest'
import { LocalApiError } from '../../services/local/localApi'
import { isNodeStatusOnline, resolveOnboardingState } from '../onboardingState'

describe('resolveOnboardingState', () => {
  it('shows onboarding for returning user on new machine even when cloud has remote devices', () => {
    const res = resolveOnboardingState({
      isLocalMode: true,
      loading: false,
      authAuthenticated: true,
      localNodeId: '',
      hasConfirmedLocalDevice: false,
      localDeviceOnline: false,
      experience: {
        state: 'NEEDS_CONFIGURATION',
        primary_action: 'configure',
        wizard: { logged_in: true, node_configured: false },
        node: { state: 'UNCONFIGURED' }
      }
    })
    expect(res.phase).toBe('needs_device_setup')
    expect(res.needsOnboarding).toBe(true)
    expect(res.needsLogin).toBe(false)
  })

  it('requires login when neither daemon nor authStore is logged in', () => {
    const res = resolveOnboardingState({
      isLocalMode: true,
      loading: false,
      authAuthenticated: false,
      localNodeId: '',
      hasConfirmedLocalDevice: false,
      localDeviceOnline: false,
      experience: {
        state: 'NEEDS_LOGIN',
        primary_action: 'login',
        wizard: { logged_in: false, node_configured: false },
        node: { state: 'UNCONFIGURED' }
      }
    })
    expect(res.phase).toBe('needs_login')
    expect(res.needsOnboarding).toBe(true)
    expect(res.needsLogin).toBe(true)
  })

  it('surfaces service_unavailable when local daemon is unreachable', () => {
    const res = resolveOnboardingState({
      isLocalMode: true,
      loading: false,
      daemonError: new LocalApiError({
        success: false,
        message: 'offline',
        reason_code: 'LOCAL_UNREACHABLE'
      }),
      authAuthenticated: false,
      localNodeId: '',
      hasConfirmedLocalDevice: false,
      localDeviceOnline: false
    })
    expect(res.phase).toBe('service_unavailable')
    expect(res.daemonUnavailable).toBe(true)
    expect(res.needsOnboarding).toBe(false)
  })

  it('does not treat configured-only state as online until node is RUNNING', () => {
    const offline = resolveOnboardingState({
      isLocalMode: true,
      loading: false,
      authAuthenticated: true,
      localNodeId: '1001',
      hasConfirmedLocalDevice: true,
      localDeviceOnline: false,
      experience: {
        state: 'READY_OFFLINE',
        primary_action: 'start',
        wizard: { logged_in: true, node_configured: true },
        node: { state: 'STOPPED' }
      }
    })
    expect(offline.phase).toBe('node_configured_offline')
    expect(offline.needsOnboarding).toBe(false)

    const online = resolveOnboardingState({
      isLocalMode: true,
      loading: false,
      authAuthenticated: true,
      localNodeId: '1001',
      hasConfirmedLocalDevice: true,
      localDeviceOnline: true,
      experience: {
        state: 'READY',
        primary_action: '',
        wizard: { logged_in: true, node_configured: true },
        node: { state: 'RUNNING' }
      }
    })
    expect(online.phase).toBe('online')
    expect(online.needsOnboarding).toBe(false)
  })

  it('shows onboarding on fresh install when node is INSTALLED with configured=false even if legacy daemon reports READY_OFFLINE', () => {
    const res = resolveOnboardingState({
      isLocalMode: true,
      loading: false,
      authAuthenticated: true,
      localNodeId: '',
      hasConfirmedLocalDevice: false,
      localDeviceOnline: false,
      experience: {
        state: 'READY_OFFLINE',
        primary_action: 'start',
        wizard: { logged_in: true, node_configured: false },
        node: { state: 'INSTALLED', configured: false }
      }
    })
    expect(res.phase).toBe('needs_device_setup')
    expect(res.needsOnboarding).toBe(true)
  })

  it('requires the running deployment target and rejects stale status', () => {
    const running = { state: 'RUNNING', node_id: '2' }
    expect(isNodeStatusOnline(running, '2')).toBe(true)
    expect(isNodeStatusOnline(running, '1')).toBe(false)
    expect(isNodeStatusOnline({ state: 'RUNNING' }, '2')).toBe(false)
    expect(isNodeStatusOnline({ ...running, active_node_id: '1' }, '2')).toBe(false)
    expect(isNodeStatusOnline({ ...running, online: false }, '2')).toBe(false)
    expect(isNodeStatusOnline({ node_id: 2, online: true }, '2')).toBe(true)
    expect(isNodeStatusOnline({ ...running, state: 'STOPPED', online: true }, '2')).toBe(false)
    expect(isNodeStatusOnline(null, '2')).toBe(false)
  })
})
