import { describe, it, expect, vi, beforeEach } from 'vitest'
import { api } from '../../api'
import {
  isDesktopOs,
  isLinuxOrOpenWrtOs,
  personalProxyExitService,
  personalRelayService,
  PROXY_EXIT_RISK_VERSION
} from '../personalRelayService'

vi.mock('../../api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn()
  }
}))

describe('personalRelayService & personalProxyExitService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('classifies Linux/OpenWrt vs desktop platforms accurately', () => {
    expect(isLinuxOrOpenWrtOs('OpenWrt 24.10')).toBe(true)
    expect(isLinuxOrOpenWrtOs('Ubuntu 24.04 Linux')).toBe(true)
    expect(isLinuxOrOpenWrtOs('macOS 15.2')).toBe(false)
    expect(isLinuxOrOpenWrtOs('Windows 11')).toBe(false)
    expect(isDesktopOs('macOS 15.2')).toBe(true)
    expect(isDesktopOs('OpenWrt 24.10')).toBe(false)
  })

  it('probes and enrolls a personal UTC relay via /utc/personal-relays', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          passed: true,
          endpoint: '[240e:3b4:1111:2200::1]:19447',
          probe_token: 'tok-123',
          ipv6: { ok: true, tcp_ms: 10, tls_ms: 25, pin_match: true, resolved_ip: '240e:3b4:1111:2200::1', observed_spki: 'a'.repeat(64), error: null },
          ipv4: null,
          observed_ipv6_prefix56: '240e:3b4:1111:2200::/56',
          observed_ipv4: null,
          expires_at: '2026-12-05T10:00:00Z'
        }
      }
    })

    const probe = await personalRelayService.probe({
      node_id: 9001,
      ipv6_endpoint: '[240e:3b4:1111:2200::1]:19447',
      spki_sha256: 'a'.repeat(64)
    })
    expect(probe.passed).toBe(true)
    expect(probe.probe_token).toBe('tok-123')
    expect(api.post).toHaveBeenCalledWith('/utc/personal-relays/probe', expect.objectContaining({ node_id: 9001 }))

    vi.mocked(api.post).mockResolvedValueOnce({
      data: {
        success: true,
        data: { edge_id: 10001, visibility: 'public', bandwidth_mbps: 15, max_pairs: 8 }
      }
    })
    const enrolled = await personalRelayService.enroll({
      node_id: 9001,
      probe_token: 'tok-123',
      visibility: 'public',
      bandwidth_mbps: 15,
      max_pairs: 8
    })
    expect(enrolled.edge_id).toBe(10001)
  })

  it('sends risk acknowledgment when configuring personal Proxy exit', async () => {
    vi.mocked(api.put).mockResolvedValueOnce({
      data: {
        success: true,
        data: { scope_mode: 'friends', billing_mode: 'free', risk_acknowledged: true }
      }
    })

    const res = await personalProxyExitService.update(2001, {
      mode: 'friends',
      friend_ids: [502],
      risk_acknowledged: true,
      risk_ack_version: PROXY_EXIT_RISK_VERSION
    })
    expect(res.scope_mode).toBe('friends')
    expect(res.risk_acknowledged).toBe(true)
    expect(api.put).toHaveBeenCalledWith('/nodes/2001/proxy-exit', {
      mode: 'friends',
      friend_ids: [502],
      risk_acknowledged: true,
      risk_ack_version: PROXY_EXIT_RISK_VERSION
    })
  })
})
