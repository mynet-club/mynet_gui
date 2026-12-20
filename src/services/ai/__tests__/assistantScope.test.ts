import { afterEach, expect, it, vi } from 'vitest'
import { allowsTool, scopeKey, scopedArgs } from '../assistantScope'
import { loadByokHistory, saveByokHistory, clearByokHistory } from '../byokChat'

afterEach(() => { vi.unstubAllGlobals() })

it('isolates persisted history by tenant, user, local node and target ID', () => {
  const data = new Map()
  vi.stubGlobal('localStorage', { getItem: data.get.bind(data), setItem: data.set.bind(data), removeItem: data.delete.bind(data) })
  const key = scopeKey(1, 2, 'mac', 'node:42')
  saveByokHistory([{ role: 'user', content: '设备 42' }], key)
  for (const other of [scopeKey(2, 2, 'mac', 'node:42'), scopeKey(1, 3, 'mac', 'node:42'),
    scopeKey(1, 2, 'pc', 'node:42'), scopeKey(1, 2, 'mac', 'node:43'), scopeKey(1, 2, 'mac', 'help')]) {
    expect(loadByokHistory(other)).toEqual([])
    clearByokHistory(other)
  }
  expect(loadByokHistory(key)[0]?.content).toBe('设备 42')
})

it('pins a remote check to the selected node and keeps diagnostic tools read only', () => {
  expect(JSON.parse(scopedArgs('node:42', 'remote_check_health', '{"target":"old-host","node_id":"43"}')))
    .toEqual({ node_id: '42', mode: 'api' })
  for (const scope of ['network','node:42','help'] as const) {
    expect(() => scopedArgs(scope, 'run_upgrade', '{}')).toThrow()
  }
  expect(allowsTool('local', 'remote_upgrade')).toBe(false)
  expect(allowsTool('network', 'diagnose_connection')).toBe(true)
  expect(allowsTool('help', 'diagnose_connection')).toBe(false)
})
