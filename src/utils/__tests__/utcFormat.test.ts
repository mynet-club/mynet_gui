import { describe, expect, it } from 'vitest'
import {
  accelerationState,
  cohortPercent,
  faultTone,
  formatBytes,
  formatEndpoint,
  formatHubEdgeEndpoint,
  findApprovedPair,
  formatUptime,
  relayDeliveryIsWired,
  relayInventoryState,
  sideLabel,
  usagePercent,
  utcModeLabel,
  utcPairReasonLabel,
  utcPairStateMeta
} from '../utcFormat'

describe('utcFormat', () => {
  it('formats byte values with binary units', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1024)).toBe('1.00 KiB')
    expect(formatBytes(1024 * 1024 * 3.5)).toBe('3.50 MiB')
    expect(formatBytes(1024 * 1024 * 1024 * 12)).toBe('12.0 GiB')
  })

  it('never reports more than 100% usage', () => {
    expect(usagePercent(50, 100)).toBe(50)
    expect(usagePercent(500, 100)).toBe(100)
    expect(usagePercent(50, 0)).toBe(0)
  })

  it('maps sides and fault states', () => {
    expect(sideLabel(0)).toBe('A')
    expect(sideLabel(1)).toBe('B')
    expect(sideLabel(null)).toBe('—')
    expect(faultTone('open')).toBe('negative')
    expect(faultTone('retrying')).toBe('warning')
    expect(faultTone('closed')).toBe('info')
  })

  it('never reports desired ON with UNKNOWN observed as applied', () => {
    expect(accelerationState(true, 'UNKNOWN')).toBe('pending')
    expect(accelerationState(true, null)).toBe('pending')
    expect(accelerationState(true, 'APPLIED')).toBe('applied')
    expect(accelerationState(false, 'APPLIED')).toBe('disabled')
    expect(accelerationState(false, 'UNKNOWN')).toBe('disabled')
    expect(accelerationState(undefined, undefined)).toBe('disabled')
  })

  it('never treats a configured-but-unapproved relay as schedulable', () => {
    expect(relayInventoryState('pending', 'active', false, ['NOT_APPROVED'])).toBe('pending')
    expect(relayInventoryState('approved', 'active', true, [])).toBe('eligible')
    expect(relayInventoryState('approved', 'draining', false, ['DRAINING'])).toBe('draining')
    expect(relayInventoryState('revoked', 'revoked', false, ['REVOKED'])).toBe('revoked')
    expect(relayInventoryState('approved', 'active', false, ['EXPIRED'])).toBe('expired')
    // 撤销优先于过期/pending，终态不能被显示成“等待批准”
    expect(relayInventoryState('revoked', 'active', false, ['EXPIRED'])).toBe('revoked')
  })

  it('treats not_wired delivery as config-only', () => {
    expect(relayDeliveryIsWired('not_wired')).toBe(false)
    expect(relayDeliveryIsWired(null)).toBe(false)
    expect(relayDeliveryIsWired('wired')).toBe(true)
  })

  it('formats IPv4/IPv6 endpoints without ambiguity', () => {
    expect(formatEndpoint('203.0.113.10', 4433)).toBe('203.0.113.10:4433')
    expect(formatEndpoint('2001:db8::1', 4433)).toBe('[2001:db8::1]:4433')
    expect(formatEndpoint(null, 4433)).toBe('—')
  })

  it('reports an empty cohort as 0%, not 100%', () => {
    expect(cohortPercent(0, 4096)).toBe(0)
    expect(cohortPercent(2048, 4096)).toBe(50)
    expect(cohortPercent(5000, 4096)).toBe(100)
    expect(cohortPercent(10, 0)).toBe(0)
  })
})

describe('formatHubEdgeEndpoint', () => {
  it('avoids duplicating port when endpoint already carries :port', () => {
    expect(formatHubEdgeEndpoint('222.131.68.131:19447', 19447)).toBe('222.131.68.131:19447')
    expect(formatHubEdgeEndpoint('222.131.68.131:19447', undefined)).toBe('222.131.68.131:19447')
    expect(formatHubEdgeEndpoint('222.131.68.131', 19447)).toBe('222.131.68.131:19447')
    expect(formatHubEdgeEndpoint(null, 19447)).toBe('—')
  })
})

describe('formatUptime', () => {
  it('formats seconds into compact readable units', () => {
    expect(formatUptime(20)).toBe('20s')
    expect(formatUptime(125)).toBe('2m 5s')
    expect(formatUptime(5327)).toBe('1h 28m')
    expect(formatUptime(90000)).toBe('1d 1h')
    expect(formatUptime(null)).toBe('—')
  })
})

describe('utcPairStateMeta', () => {
  it('never labels a direct/fallback pair as tcp', () => {
    expect(utcPairStateMeta('fallback').label).toBe('原生 UDP')
    expect(utcPairStateMeta('fallback').tone).toBe('grey')
    expect(utcPairStateMeta('pending').label).toBe('等待云端确认')
    expect(utcPairStateMeta('tcp').label).toBe('TCP 已连通')
    expect(utcPairStateMeta('tcp').tone).toBe('positive')
    expect(utcPairStateMeta('rejected').tone).toBe('negative')
    expect(utcPairStateMeta('unknown-state').label).toBe('未知')
  })
})

describe('utcPairReasonLabel', () => {
  it('maps known machine reason codes to readable Chinese labels', () => {
    expect(utcPairReasonLabel('lease_expired')).toContain('租约已过期')
    expect(utcPairReasonLabel('bridge_down')).toContain('TCP 桥未连通')
    expect(utcPairReasonLabel('waiting_projection')).toBe('等待通道配置生效')
    expect(utcPairReasonLabel('waiting_cloud')).toBe('等待云端下发配对')
    expect(utcPairReasonLabel('revoke_pending')).toBe('等待云端撤销生效')
    expect(utcPairReasonLabel('not_ready')).toBe('通道未就绪')
    expect(utcPairReasonLabel('')).toBe('')
    expect(utcPairReasonLabel(null)).toBe('')
  })

  it('passes through custom cloud rejection messages unchanged', () => {
    expect(utcPairReasonLabel('quota_exceeded: 仅允许 2 个配对')).toBe('quota_exceeded: 仅允许 2 个配对')
  })
})

describe('findApprovedPair', () => {
  const items = [
    { id: 1, pair_id: 9001, transport_id: '111', state: 'approved', revision: 2 },
    { id: 2, pair_id: 9001, transport_id: '222', state: 'approved', revision: 3 },
    { id: 3, pair_id: 9002, transport_id: '111', state: 'revoked', revision: 4 },
    { id: 4, pair_id: 9002, transport_id: '333', state: 'approved', revision: 4 }
  ]

  it('finds the approved pair regardless of argument order', () => {
    expect(findApprovedPair(items, '111', '222')).toEqual({ id: 2, pair_id: 9001, revision: 3 })
    expect(findApprovedPair(items, '222', '111')).toEqual({ id: 2, pair_id: 9001, revision: 3 })
  })

  it('never returns a revoked pair or a half pair', () => {
    expect(findApprovedPair(items, '111', '333')).toBeNull()
    expect(findApprovedPair(items, '111', '444')).toBeNull()
  })
})

describe('utcModeLabel', () => {
  it('maps gnb projection modes to readable labels', () => {
    expect(utcModeLabel(0)).toBe('原生 UDP')
    expect(utcModeLabel(1)).toContain('A-S')
    expect(utcModeLabel(2)).toContain('A-D')
    expect(utcModeLabel(undefined)).toBe('未知模式')
  })
})
