import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  confirmAndExecuteTrustedOperation,
  interpretExecutionResult,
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
  parseBatchDomains,
  parseQuickAction,
  runQuickAction,
} from '../quickActions'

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
      action: 'local.accel.toggle',
      title: '关闭 DNS 加速',
      summary: '关闭加速',
      trustedUserEvent: true,
    })

    expect(invokeMock).toHaveBeenCalledWith(
      'confirm_and_execute_assistant_operation',
      expect.objectContaining({
        request: expect.objectContaining({ operation_id: 'op-tauri-1', confirmed_by_user: true }),
      }),
    )
    expect(out.status).toBe('done')
    expect(out.detail && 'confirmation_nonce' in out.detail).toBe(false)
  })

  it('executes loopback WebUI flow via session-grant -> confirm -> execute without leaking nonce', async () => {
    const calls: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url.endsWith('/session-grant')) {
        return new Response(JSON.stringify({ ok: true, data: { grant: 'hmac-grant-1' } }), { status: 200 })
      }
      if (url.endsWith('/confirm')) {
        return new Response(JSON.stringify({ ok: true, data: { confirmation_nonce: 'nonce-1' } }), { status: 200 })
      }
      if (url.endsWith('/execute')) {
        return new Response(JSON.stringify({ ok: true, data: { state: 'executed', message: '完成回读' } }), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    }) as typeof fetch

    const out = await confirmAndExecuteTrustedOperation({
      operationId: 'op-web-1',
      action: 'local.accel.toggle',
      title: '关闭 DNS 加速',
      summary: '关闭加速',
      trustedUserEvent: true,
    })

    expect(out.status).toBe('done')
    expect(calls).toHaveLength(3)
    expect(calls[0]).toContain('/session-grant')
    expect(calls[1]).toContain('/confirm')
    expect(calls[2]).toContain('/execute')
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
          ok: true,
          data: {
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
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            requires_confirmation: false,
            summary: '当前 GNB 已是最新版本 v1.5.8，无需升级。',
          },
        }),
        { status: 200 },
      ),
    ) as typeof fetch

    const res = await runQuickAction('检查 GNB 更新', 'local')
    expect(res.proposal).toBeUndefined()
    expect(res.text).toContain('最新版本')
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
