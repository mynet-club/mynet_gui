import { expect, it } from 'vitest'
import { editSources, sourcePayload, newGroup } from './sourceAcl'

it('round trips ordered alternatives and keeps large node IDs as strings', () => {
  const draft = editSources({ enabled: true, lan: ['br-lan'], rules: [
    { action: 'proxy', groups: [{ addresses: ['192.168.0.0/24'], macs: ['02:ff:11:22:33:44'] }, { nodes: ['9007199254741001'] }] },
    { action: 'deny', all: true }
  ] })
  const payload = sourcePayload(draft)
  expect(payload.rules[0]?.groups?.[1]?.nodes).toEqual(['9007199254741001'])
  expect(editSources(payload)).toEqual(draft)
  draft.rules.reverse()
  expect(() => sourcePayload(draft)).toThrow(/最后/)
})

it('does not widen empty groups or accept a malformed address', () => {
  const d = editSources()
  d.enabled = true
  d.lan = 'br-lan'
  const g = newGroup()
  d.rules.push({ action: 'direct', all: false, groups: [g] })
  for (const s of ['', '192.0.2.1/24', '0.0.0.0/0', '1.2.3.999', '1.2.3.4/33', '1.2.3.4;']) {
    g.addresses = s
    expect(() => sourcePayload(d)).toThrow()
  }
  g.addresses = '192.0.2.1，192.0.2.3'
  expect(sourcePayload(d).rules[0]?.groups?.[0]?.addresses).toHaveLength(2)
  g.macs = '02:00:00:00:00:01'
  g.nodes = '23'
  expect(() => sourcePayload(d)).toThrow(/分组/)
})

it('disables without dropping rules and reuses existing targets', () => {
  const d = editSources({ enabled: true, lan: ['lan0'], rules: [{ action: 'blacklist', all: true }] })
  d.enabled = false
  expect(sourcePayload(d)).toEqual({ enabled: false, lan: ['lan0'], rules: [{ action: 'blacklist', all: true }] })
})
