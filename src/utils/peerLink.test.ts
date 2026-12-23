import { expect, it } from 'vitest'
import { peerLink, snapshotLink } from './peerLink'

it('requires recent link evidence independently of control status', () => {
  const now = Date.now()
  const row = { online: true, conn_type: 'relay', seen_at: new Date(now).toISOString() }
  expect(snapshotLink(row, now)).toBe('中继')
  expect(snapshotLink(row, now + 75001)).toBe('未连接')
  expect(snapshotLink({ ...row, online: false }, now)).toBe('未连接')
  expect(snapshotLink({ ...row, conn_type: 'InDirect' }, now)).toBe('未连接')
  expect(peerLink('dual_stack')).toBe('直连')
  expect(peerLink('unknown')).toBe('未知')
  expect(snapshotLink(null, now)).toBe('未知')
})
