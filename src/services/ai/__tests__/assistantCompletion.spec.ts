import { localApi, localGatewayApi, localHttp } from '../../local/localApi'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  confirmAndExecuteTrustedOperation,
  interpretExecutionResult,
  listTrustedOperationHistory,
  mapToolToTrustedAction,
  previewTrustedOperation,
  sanitizeSensitiveOutput,
} from '../trustedExecution'
import {
  detectCrossDeviceWriteIntent,
  isTargetOffline,
  scopeKey,
} from '../assistantScope'
import {
  acknowledgeOfficialNotice,
  isOfficialNoticeAcknowledged,
  loadSavedServiceMode,
  resolveDefaultServiceMode,
  saveServiceMode,
} from '../assistantMode'
import {
  continueDomains,
  parseBatchDomains,
  parseQuickAction,
  runQuickAction,
} from '../quickActions'

// Keep the HTTP fixtures at the transport boundary so Axios serialization is exercised.
const originalAdapter = localHttp.defaults.adapter
beforeEach(() => {
  localHttp.defaults.adapter = async config => {
    const response = await globalThis.fetch(localHttp.getUri(config), {
      method: config.method ?? 'get',
      body: config.data,
    })
    return { config, data: await response.text(), status: response.status, statusText: response.statusText, headers: {} }
  }
})
afterEach(() => {
  if (originalAdapter === undefined) delete localHttp.defaults.adapter
  else localHttp.defaults.adapter = originalAdapter
})

describe('AS05 trustedExecution', () => {
  const originalFetch = globalThis.fetch
  const store = new Map<string, string>()

  beforeEach(() => {
    store.clear()
    vi.stubGlobal('window', {} as unknown as Window & typeof globalThis)
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
      removeItem: (k: string) => { store.delete(k) },
      clear: () => { store.clear() },
    })
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('never treats preview_only as success', () => {
    const out = interpretExecutionResult({ ok: true, preview_only: true, operation_id: 'op-1' })
    expect(out.status).toBe('preview_only')
    expect(out.text).toContain('预览')
  })

  it('strips confirmation_nonce and tokens recursively', () => {
    const cleaned = sanitizeSensitiveOutput({
      ok: true,
      confirmation_nonce: 'secret-nonce',
      nested: { assistant_token: 'tok-123', summary: 'safe' },
    })
    expect('confirmation_nonce' in cleaned).toBe(false)
    expect('assistant_token' in (cleaned.nested as Record<string, unknown>)).toBe(false)
    expect((cleaned.nested as Record<string, unknown>).summary).toBe('safe')
  })

  it('rejects untrusted confirmation attempts', async () => {
    await expect(
      confirmAndExecuteTrustedOperation({
        operationId: 'op-1',
        action: 'local.accel.toggle',
        title: '关闭 DNS 加速',
        summary: '关闭加速',
        trustedUserEvent: false,
      }),
    ).rejects.toThrow('明确点击确认')
  })

  it('routes Desktop Tauri confirmations through native host command', async () => {
    const invokeMock = vi.fn().mockResolvedValue({
      ok: true,
      state: 'executed',
      message: '已关闭 DNS 加速',
      confirmation_nonce: 'must-not-leak',
    })
    ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = { invoke: invokeMock }

    const out = await confirmAndExecuteTrustedOperation({
      operationId: 'op-tauri-1',
      binding: { actor_id: 'local-user', session_id: 'local-session', target_device_id: 'dev1', normalized_params_digest: 'digest', pre_state_version: 'state' },
      action: 'local.accel.toggle',
      title: '关闭 DNS 加速',
      summary: '关闭加速',
      trustedUserEvent: true,
    })

    expect(invokeMock).toHaveBeenCalledWith(
      'confirm_and_execute_assistant_operation',
      expect.objectContaining({
        input: expect.objectContaining({ operation_id: 'op-tauri-1', target_device_id: 'dev1', normalized_params_digest: 'digest', pre_state_version: 'state' }),
      }),
    )
    expect(out.status).toBe('done')
    expect(out.detail && 'confirmation_nonce' in out.detail).toBe(false)
  })

  it('leaves WebUI previews unexecuted without requesting a browser grant', async () => {
    globalThis.fetch = vi.fn()
    const out = await confirmAndExecuteTrustedOperation({
      operationId: 'op1', action: 'local.accel.toggle', title: '切换', summary: '本机', trustedUserEvent: true,
    })
    expect(out.status).toBe('preview_only')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('uses the daemon preview envelope and separates operation histories', async () => {
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/history?')) return Response.json({ success: true, items: [{
        operation_id: 'op', state: 'succeeded', action_id: 'local.accel.toggle', recoverable: true,
        rollback_action_id: 'local.accel.toggle', rollback_args: { enabled: true },
      }] })
      expect(JSON.parse(String(init?.body))).toMatchObject({
        name: 'local.accel.toggle', arguments: { enabled: false }, session_id: expect.any(String),
      })
      return Response.json({ success: true, preview: {
        operation_id: 'op', target_identity: 'node', normalized_params_digest: 'digest',
        pre_state_version: 'before', preview_only: true,
      } })
    })
    globalThis.fetch = fetcher as typeof fetch
    const preview = await previewTrustedOperation('local.accel.toggle', { enabled: false }, { scope: 'first' })
    expect(preview.binding?.target_device_id).toBe('node')
    const history = await listTrustedOperationHistory(20, 'first')
    expect(history[0]).toMatchObject({ id: 'op', status: 'succeeded', reversible: true, rollback_params: { enabled: true } })
    await listTrustedOperationHistory(20, 'second')
    expect(fetcher.mock.calls[1]?.[0]).toContain('session_id=' + preview.binding?.session_id)
    expect(fetcher.mock.calls[2]?.[0]).not.toContain('session_id=' + preview.binding?.session_id)
  })

  it('maps legacy MCP tools to canonical trusted actions', () => {
    expect(mapToolToTrustedAction('toggle_exit_accel')).toBe('local.accel.toggle')
    expect(mapToolToTrustedAction('manage_exit_domains')).toBe('local.accel.domains.manage')
    expect(mapToolToTrustedAction('local.upgrade.run')).toBe('local.upgrade.run')
  })
})

describe('AS08 assistantScope isolation & guards', () => {
  it('isolates scope keys across tenant, user, local node, target, and service mode', () => {
    const a = scopeKey('t1', 'u1', 'n1', 'local', 'byo')
    const b = scopeKey('t1', 'u1', 'n1', 'local', 'official')
    const c = scopeKey('t1', 'u1', 'n1', 'node:n2', 'byo')
    expect(a).not.toBe(b)
    expect(a).not.toBe(c)
  })

  it('detects offline remote target and blocks auto-queued writes', () => {
    const nodes = [
      { node_id: '1001', node_name: 'Office-Router', status: 'offline' },
      { node_id: '1002', node_name: 'Office-Router', status: 'online' },
    ]
    expect(isTargetOffline('node:1001', nodes)).toBe(true)
    expect(isTargetOffline('node:1002', nodes)).toBe(false)
    expect(isTargetOffline('local', nodes)).toBe(false)
  })

  it('detects cross-device write intent from local scope and suggests target switch', () => {
    const nodes = [{ node_id: '2009', node_name: 'HK-Gateway', status: 'online' }]
    const detected = detectCrossDeviceWriteIntent('帮我升级 HK-Gateway 的组件', 'local', nodes, '1000')
    expect(detected?.target).toBe('node:2009')
  })
})

describe('AS10/AS11/AS12 quickActions & batch DNS domains', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('parses, normalizes, deduplicates, and separates invalid domains', () => {
    const res = parseBatchDomains('添加域名 https://GitHub.com/foo, api.openai.com\nGITHUB.COM; bad_domain! example.org')
    expect(res.valid).toEqual(['github.com', 'api.openai.com', 'example.org'])
    expect(res.invalid).toContain('bad_domain!')
  })

  it('recognizes DNS toggle, batch domain, GNB upgrade, and local status intents without any LLM', () => {
    expect(continueDomains('a.com,b.com', '删除域名')).toBe('删除域名 a.com,b.com')
    expect(continueDomains('添加域名 a.com', '删除域名')).toBe('添加域名 a.com')
    expect(continueDomains('检查本机', '删除域名')).toBe('检查本机')
    expect(parseQuickAction('关闭 DNS 加速')).toEqual({ kind: 'dns_toggle', enable: false })
    expect(parseQuickAction('检查 GNB 更新')).toEqual({ kind: 'upgrade_check', component: 'gnb' })
    expect(parseQuickAction('检查本机')).toEqual({ kind: 'local_status' })
    const batch = parseQuickAction('批量删除加速域名 a.com, b.com')
    expect(batch.kind).toBe('dns_domains_batch')
    expect(batch.domainOp).toBe('remove')
    expect(batch.domains).toEqual(['a.com', 'b.com'])
  })

  it('builds a single confirmation proposal for batch domain additions via trusted preview', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          preview: {
            operation_id: 'op-dom-1',
            added_domains: ['a.com', 'b.com'],
            ignored_domains: ['c.com'],
            target_device_name: 'MacBook',
          },
        }),
        { status: 200 },
      ),
    ) as typeof fetch

    const res = await runQuickAction('添加域名 a.com, b.com, c.com', 'local')
    expect(res.proposal).toBeDefined()
    expect(res.proposal?.riskLevel).toBe('normal')
    expect(res.proposal?.payload.trusted_operation_id).toBe('op-dom-1')
    expect(res.proposal?.paramsPreview.some((r) => r.value.includes('a.com'))).toBe(true)
  })

  it('reports up-to-date GNB cleanly without false alert', async () => {
    const get = vi.spyOn(localHttp, 'get').mockResolvedValue({ data: { success: true, data: {
      plan_id: 'a'.repeat(64), generation: 'gen1234', channel: 'beta', requested_package: 'gnb',
      strategy: 'none', availability: 'current', health: 'healthy', expires_at: '2035-01-01T00:00:00Z',
    } } })
    const res = await runQuickAction('检查 GNB 更新', 'local')
    expect(res.proposal).toBeUndefined()
    expect(res.text).toContain('最新版本')
    expect(get).toHaveBeenCalledWith('/upgrade/plan', expect.objectContaining({ params: { package: 'gnb' } }))
  })

  it('previewTrustedOperation surfaces backend errors clearly', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ ok: false, error: '无效参数' }), { status: 400 }),
    ) as typeof fetch

    await expect(previewTrustedOperation('local.accel.toggle', {})).rejects.toThrow('无效参数')
  })
})

describe('AS14 assistantMode persistence & privacy notice', () => {
  const store = new Map<string, string>()

  beforeEach(() => {
    store.clear()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
      removeItem: (k: string) => { store.delete(k) },
      clear: () => { store.clear() },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('defaults to quick when offline/unconfigured, official when logged in, and persists selection', () => {
    expect(resolveDefaultServiceMode({ loggedIn: false, byokConfigured: false })).toBe('quick')
    expect(resolveDefaultServiceMode({ loggedIn: true, byokConfigured: false })).toBe('official')
    saveServiceMode('byo')
    expect(loadSavedServiceMode()).toBe('byo')
    expect(isOfficialNoticeAcknowledged()).toBe(false)
    acknowledgeOfficialNotice()
    expect(isOfficialNoticeAcknowledged()).toBe(true)
  })
})

describe('local quick commands without model credentials', () => {
  afterEach(() => { vi.restoreAllMocks() })
  it('reads the daemon fields for tunnel, active peers, DNS and UTC', async () => {
    vi.spyOn(localGatewayApi, 'getNodeStatus').mockResolvedValue({ overlay_ip: '10.0.0.5', tun_up: true, process_up: true, routes_ok: true,
      peers: [{ node_name: 'A', link: 'direct' }, { node_name: 'B', link: 'relay' }, { node_name: 'old', link: 'unknown' }] })
    vi.spyOn(localApi, 'getAcceleration').mockResolvedValue({ enabled: true, dns_enabled: true, dns_sources: [], custom_domains: ['test.example'] })
    vi.spyOn(localApi, 'getUtcStatus').mockResolvedValue({ enabled: true, configured: true, running: false, edge_candidates: [], peers: [] })
    expect((await runQuickAction('查看当前 IP')).text).toContain('10.0.0.5')
    const online = (await runQuickAction('在线设备')).text
    expect(online).toContain('直连')
    expect(online).toContain('中继')
    expect(online).not.toContain('old')
    expect((await runQuickAction('查看 DNS 加速域名')).text).toContain('test.example')
    expect((await runQuickAction('查看 UTC 状态')).text).toContain('未运行')
  })
  it('reads installed GNB and share state without returning private paths', async () => {
    vi.spyOn(localHttp, 'get').mockResolvedValueOnce({ data: { success: true, data: { component_states: { gnb: { current_version: 'v1.6.9' } } } } })
      .mockResolvedValueOnce({ data: { success: true, data: { running: true, path: '/private' } } })
    expect((await runQuickAction('查看 GNB 版本')).text).toContain('v1.6.9')
    expect((await runQuickAction('查看共享状态')).text).toBe('文件共享 · 运行中')
  })
  it.each([['重启组网服务', 'local.repair.restart_gnb'], ['重新应用配置', 'local.repair.apply_config']])('only previews %s', async (prompt, name) => {
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ success: true, preview: { operation_id: 'op' } }))
    expect((await runQuickAction(prompt, 'node:123')).proposal).toBeUndefined()
    expect(request).not.toHaveBeenCalled()
    const result = await runQuickAction(prompt)
    expect(result.proposal?.status).toBe('pending')
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0]?.[0]).toContain('/operations/preview')
    expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body)).name).toBe(name)
  })
})
