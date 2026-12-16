import { describe, it, expect, vi, afterEach } from 'vitest'
import { api } from '../../api'
import { tokenManager } from '../../../utils/tokenManager'
import { localApi, localGatewayApi, localHttp } from '../../local/localApi'
import {
  LOCAL_BYO_TOOLS,
  dispatchLocalAiTool,
  executeActionProposal,
  resetCloudToolCacheForTest,
  type ActionProposalCard,
} from '../localToolBridge'

afterEach(() => {
  vi.restoreAllMocks()
  resetCloudToolCacheForTest()
})

describe('localToolBridge', () => {
  it.each(['remote_deploy_node', 'remote_deploy_openwrt'])(
    'keeps the preview and confirmed channel aligned for %s',
    async (name) => {
      const post = vi.spyOn(localHttp, 'post')
      for (const [resolved, requested, expected] of [
        ['stable', 'beta', 'stable'], ['beta', undefined, 'beta'],
        [undefined, 'dev', 'dev'], [undefined, undefined, undefined],
      ] as const) {
        const text = JSON.stringify({ dry_run: true, preflight_ok: true, channel: resolved })
        post.mockResolvedValueOnce({ data: { jsonrpc: '2.0', result: { content: [{ type: 'text', text }] } } })
        const { proposal } = await dispatchLocalAiTool(name, JSON.stringify({ channel: requested }))
        expect(proposal?.paramsPreview).toContainEqual({ label: '安装渠道', value: expected || '由本机服务决定' })
        expect(proposal?.payload.channel).toBe(expected)
      }
    },
  )

  it.each(['remote_deploy_node', 'remote_deploy_openwrt', 'remote_set_gateway_dns'])(
    'uses the confirmation card contract for %s only after a successful preflight',
    async (name) => {
      const post = vi.spyOn(localHttp, 'post')
      for (const preflight_ok of [false, true]) {
        const text = JSON.stringify({ dry_run: true, preflight_ok, target: 'demo.invalid' })
        post.mockResolvedValueOnce({ data: { jsonrpc: '2.0', result: { content: [{ type: 'text', text }] } } })
        const { proposal } = await dispatchLocalAiTool(name, '{}')
        if (preflight_ok) {
          expect(proposal).toMatchObject({ kind: name, riskLevel: 'danger', status: 'pending', mutating: true })
          expect(proposal?.paramsPreview).toContainEqual(expect.objectContaining({ value: 'demo.invalid' }))
        } else {
          expect(proposal).toBeUndefined()
        }
      }
      expect(post).toHaveBeenCalledTimes(2)
    },
  )

  it('delegates remote_check_health to /mcp as read-only and surfaces interactive inputForm when needs_input=true', async () => {
    const post = vi.spyOn(localHttp, 'post')
    const okPayload = JSON.stringify({
      overall_status: 'healthy',
      channel_used: 'api',
      api_reachable: true,
      ssh_reachable: false,
    })
    post.mockResolvedValueOnce({ data: { jsonrpc: '2.0', result: { content: [{ type: 'text', text: okPayload }] } } })
    const res1 = await dispatchLocalAiTool('remote_check_health', JSON.stringify({ node_name: 'office-gw' }))
    expect(res1.proposal).toBeUndefined()
    expect(res1.inputForm).toBeUndefined()
    expect(res1.content).toContain('"overall_status":"healthy"')

    const formPayload = JSON.stringify({
      needs_input: true,
      message: '请提供目标',
      questions: [{ key: 'target', label: 'SSH 地址', type: 'text' }],
    })
    post.mockResolvedValueOnce({ data: { jsonrpc: '2.0', result: { content: [{ type: 'text', text: formPayload }] } } })
    const res2 = await dispatchLocalAiTool('remote_check_health', '{}')
    expect(res2.proposal).toBeUndefined()
    expect(res2.inputForm?.toolName).toBe('remote_check_health')
    expect(res2.inputForm?.questions).toHaveLength(1)
  })

  it('delegates network_health_audit read-only without confirmation card and falls back cleanly on 404', async () => {
    const post = vi.spyOn(localHttp, 'post')
    const auditPayload = JSON.stringify({
      audited_count: 2,
      summary: { healthy: 1, degraded: 1, offline: 0, unreachable: 0 },
      nodes: [
        { node_id: 'n1', node_name: 'gw-a', status: 'healthy', tunnel_role: 'p2p', api_reachable: true, api_latency_ms: 8 },
        { node_id: 'n2', node_name: 'gw-b', status: 'degraded', tunnel_role: 'relay', api_reachable: false, api_latency_ms: 'N/A' },
      ],
      latency_matrix: {
        local_to_nodes: [
          { node_id: 'n1', loss_pct: 0, avg_ms: 12.3 },
          { node_id: 'n2', loss_pct: 33.3, avg_ms: 165.0 },
        ],
      },
      anomalies: [{ node_id: 'n2', code: 'relay_mode', kb_chunk_ids: ['tc-step-c-adjacency'] }],
    })
    post.mockResolvedValueOnce({ data: { jsonrpc: '2.0', result: { content: [{ type: 'text', text: auditPayload }] } } })
    const okRes = await dispatchLocalAiTool('network_health_audit', '{}')
    expect(okRes.proposal).toBeUndefined()
    expect(okRes.inputForm).toBeUndefined()
    expect(okRes.content).toContain('"audited_count":2')
    expect(okRes.content).toContain('"tc-step-c-adjacency"')

    post.mockRejectedValueOnce({ response: { status: 404 } })
    const fallbackRes = await dispatchLocalAiTool('network_health_audit', '{}')
    expect(fallbackRes.proposal).toBeUndefined()
    expect(JSON.parse(fallbackRes.content).error).toContain('network_health_audit')
  })

  it('delegates diagnose_network_tuning read-only and converts apply_network_tuning / contribute_kb_case dry-run to HITL cards', async () => {
    const post = vi.spyOn(localHttp, 'post')
    const diagPayload = JSON.stringify({
      overall_status: 'warning',
      findings: [{ code: 'bbr_disabled', recommended_action: 'enable_bbr' }],
      matched_kb_articles: [{ id: 'tcp-gro-pmtu-bbr' }],
    })
    post.mockResolvedValueOnce({ data: { jsonrpc: '2.0', result: { content: [{ type: 'text', text: diagPayload }] } } })
    const diagRes = await dispatchLocalAiTool('diagnose_network_tuning', JSON.stringify({ target: 'root@192.168.100.2' }))
    expect(diagRes.proposal).toBeUndefined()
    expect(diagRes.content).toContain('"bbr_disabled"')

    const tunePreview = JSON.stringify({
      dry_run: true,
      preflight_ok: true,
      action: 'enable_bbr',
      title: '启用 TCP BBR 拥塞控制与 fq 队列',
      scope: 'remote',
      target: 'root@192.168.100.2',
      backup_plan: '备份 sysctl 配置',
      rollback_hint: 'sysctl -w net.ipv4.tcp_congestion_control=cubic',
      kb_ref: 'tcp-tunnel-experience.md §3',
    })
    post.mockResolvedValueOnce({ data: { jsonrpc: '2.0', result: { content: [{ type: 'text', text: tunePreview }] } } })
    const tuneRes = await dispatchLocalAiTool('apply_network_tuning', JSON.stringify({ action: 'enable_bbr', target: 'root@192.168.100.2' }))
    expect(tuneRes.proposal).toMatchObject({ kind: 'apply_network_tuning', riskLevel: 'danger', mutating: true, status: 'pending' })

    const tuneDone = JSON.stringify({ success: true, title: '启用 TCP BBR', verify_detail: 'tcp_congestion_control=bbr', backup_path: '/var/lib/mynet/tuning-backups/1' })
    post.mockResolvedValueOnce({ data: { jsonrpc: '2.0', result: { content: [{ type: 'text', text: tuneDone }] } } })
    const tuneMsg = await executeActionProposal(tuneRes.proposal!, true)
    expect(tuneMsg).toContain('tcp_congestion_control=bbr')

    const kbPreview = JSON.stringify({
      dry_run: true,
      preflight_ok: true,
      title: 'OpenWrt 关闭 GRO 解决单向慢速',
      tags: ['gro', 'openwrt'],
      redaction_notes: ['已自动匿名化 IPv4 地址'],
      save_path_preview: '/tmp/kb_contributions/2026-12-15-gro.md',
    })
    post.mockResolvedValueOnce({ data: { jsonrpc: '2.0', result: { content: [{ type: 'text', text: kbPreview }] } } })
    const kbRes = await dispatchLocalAiTool('contribute_kb_case', JSON.stringify({
      title: 'OpenWrt 关闭 GRO 解决单向慢速',
      symptom: '单向极慢',
      root_cause: 'GRO 校验和损坏',
      solution: '关闭 GRO',
    }))
    expect(kbRes.proposal).toMatchObject({ kind: 'contribute_kb_case', riskLevel: 'normal', mutating: true, status: 'pending' })

    const kbSaved = JSON.stringify({ success: true, title: 'OpenWrt 关闭 GRO 解决单向慢速', markdown_path: '/tmp/kb_contributions/2026-12-15-gro.md' })
    post.mockResolvedValueOnce({ data: { jsonrpc: '2.0', result: { content: [{ type: 'text', text: kbSaved }] } } })
    const kbMsg = await executeActionProposal(kbRes.proposal!, true)
    expect(kbMsg).toContain('已脱敏沉淀到本机知识库')
  })

  it('exposes localapi + offline KB + slim read-only cloud summary tools without cloud write tools', () => {
    const names = LOCAL_BYO_TOOLS.map((t) => t.function.name)
    expect(names).toContain('get_onboarding_status')
    expect(names).toContain('get_local_status')
    expect(names).toContain('run_local_check')
    expect(names).toContain('remote_check_health')
    expect(names).toContain('network_health_audit')
    expect(names).toContain('run_local_parity')
    expect(names).toContain('get_local_logs')
    expect(names).toContain('get_local_utc_relay_status')
    expect(names).toContain('get_local_remote_monitor_policy')
    expect(names).toContain('get_local_acceleration_status')
    expect(names).toContain('search_mynet_kb')
    expect(names).toContain('get_cloud_nodes_summary')
    expect(names).toContain('get_cloud_node_detail')
    expect(names).toContain('get_cloud_connections_summary')
    expect(names).toContain('get_cloud_utc_summary')
    expect(names).toContain('set_local_acceleration')
    expect(names).toContain('set_local_utc_relay')
    expect(names).toContain('run_local_repair')
    expect(names).toContain('get_upgrade_status')
    expect(names).toContain('check_upgrade')
    expect(names).toContain('set_upgrade_config')
    expect(names).toContain('run_upgrade')
    expect(names).toContain('propose_local_remote_monitor_policy')

    // 严禁云端写工具、删除/私钥类工具
    for (const name of names) {
      expect(name).not.toMatch(/(propose_cloud|auto_mesh|mesh_peers|claim_token|delete|destroy|private_key|secret)/i)
    }
  })

  it('get_onboarding_status returns register_or_login without cloud calls when logged out', async () => {
    vi.spyOn(tokenManager, 'getAccessToken').mockReturnValue(null)
    vi.spyOn(localGatewayApi, 'getStatus').mockResolvedValue({} as never)
    vi.spyOn(localGatewayApi, 'getNodeStatus').mockResolvedValue({ node_id: '', process_up: false } as never)
    const getSpy = vi.spyOn(api, 'get')

    const res = await dispatchLocalAiTool('get_onboarding_status', '{}')
    const parsed = JSON.parse(res.content)
    expect(parsed.logged_in).toBe(false)
    expect(parsed.next_suggested_step).toBe('register_or_login')
    expect(getSpy).not.toHaveBeenCalled()
  })

  it('cloud read-only tools skip network when logged out and cache responses within TTL', async () => {
    vi.spyOn(tokenManager, 'getAccessToken').mockReturnValue(null)
    const getSpy = vi.spyOn(api, 'get')
    const unauth = await dispatchLocalAiTool('get_cloud_connections_summary', '{}')
    expect(JSON.parse(unauth.content).error).toContain('未登录')
    expect(getSpy).not.toHaveBeenCalled()

    vi.spyOn(tokenManager, 'getAccessToken').mockReturnValue('fake-jwt')
    getSpy.mockImplementation(((url: string) => {
      if (url === '/route/data') {
        return Promise.resolve({ data: { data: { routes: [{ id: 9, source_node_id: 1, target_node_id: 2, status: 'active' }] } } })
      }
      return Promise.resolve({ data: { data: { incoming: [] } } })
    }) as never)

    const first = await dispatchLocalAiTool('get_cloud_connections_summary', '{}')
    const second = await dispatchLocalAiTool('get_cloud_connections_summary', '{}')
    expect(JSON.parse(first.content).routes[0].id).toBe(9)
    expect(JSON.parse(second.content).routes[0].id).toBe(9)
    expect(getSpy).toHaveBeenCalledTimes(2) // 首次 2 个并行请求，第二次全部命中 15s 缓存
  })

  it('set_local_acceleration directly disables DNS acceleration via localapi with ValidateDNSSplit', async () => {
    vi.spyOn(localApi, 'getAcceleration').mockResolvedValue({
      enabled: true,
      dns_enabled: true,
      dns_sources: ['1.1.1.1'],
    } as never)
    const putSpy = vi.spyOn(localApi, 'putAcceleration').mockResolvedValue({} as never)
    const applySpy = vi.spyOn(localApi, 'applyAcceleration').mockResolvedValue({} as never)

    const res = await dispatchLocalAiTool(
      'set_local_acceleration',
      JSON.stringify({ enabled: false }),
    )
    const parsed = JSON.parse(res.content)
    expect(parsed.success).toBe(true)
    expect(parsed.enabled).toBe(false)
    expect(parsed.dns_enabled).toBe(false)
    expect(putSpy).toHaveBeenCalledWith(expect.objectContaining({ enabled: false, dns_enabled: false }))
    expect(applySpy).toHaveBeenCalledTimes(1)
  })

  it('run_local_repair executes whitelisted local repair action directly and rejects unknown ids', async () => {
    const cmdSpy = vi.spyOn(localGatewayApi, 'runCommand').mockResolvedValue({
      stdout: 'routes refreshed',
      stderr: '',
    } as never)

    const okRes = await dispatchLocalAiTool(
      'run_local_repair',
      JSON.stringify({ action_id: 'refresh-routes' }),
    )
    const okParsed = JSON.parse(okRes.content)
    expect(okParsed.success).toBe(true)
    expect(okParsed.output).toContain('routes refreshed')
    expect(cmdSpy).toHaveBeenCalledWith(['refresh-routes'], expect.any(Number))

    const badRes = await dispatchLocalAiTool(
      'run_local_repair',
      JSON.stringify({ action_id: 'rm -rf /' }),
    )
    expect(JSON.parse(badRes.content).error).toContain('未知修复动作')
  })

  it('get_local_utc_relay_status strips sensitive spki_sha256 before returning to model', async () => {
    vi.spyOn(localHttp, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          enabled: true,
          running: true,
          listen_port: 19447,
          spki_sha256: 'sensitive-spki-fingerprint',
        },
      },
    } as never)

    const res = await dispatchLocalAiTool('get_local_utc_relay_status', '{}')
    expect(res.content).toContain('"running":true')
    expect(res.content).not.toContain('sensitive-spki-fingerprint')
    expect(res.content).not.toContain('spki_sha256')
  })

  it('preserves component on MCP fallback and rejects malformed scopes before dispatch', async () => {
    const post = vi.spyOn(localHttp, 'post').mockRejectedValueOnce({ response: { status: 404 } })
      .mockResolvedValue({ data: { data: { last_result: 'up_to_date' } } } as never)
    await dispatchLocalAiTool('check_upgrade', JSON.stringify({ component: 'desktop' }))
    await dispatchLocalAiTool('run_upgrade', JSON.stringify({ confirm: true, component: 1 }))
    expect(post).not.toHaveBeenCalled()
    await dispatchLocalAiTool('check_upgrade', JSON.stringify({ component: 'utc' }))
    expect(post).toHaveBeenLastCalledWith('/upgrade/check?component=utc', {})
  })

  it('does not repeat an upgrade after losing its MCP receipt', async () => {
    const post = vi.spyOn(localHttp, 'post').mockRejectedValue(new Error('timeout'))
    const result = await dispatchLocalAiTool('run_upgrade', JSON.stringify({ confirm: true, component: 'agent' }))
    expect(post).toHaveBeenCalledTimes(1)
    expect(JSON.parse(result.content).next_tool).toBe('get_upgrade_status')
  })

  it('run_upgrade requires confirm=true before calling localapi upgrade runner', async () => {
    const postSpy = vi.spyOn(localHttp, 'post')
      .mockRejectedValueOnce({ response: { status: 404 } })
      .mockResolvedValue({ data: { success: true, data: { last_result: 'agent_queued' } } } as never)

    const denied = await dispatchLocalAiTool('run_upgrade', JSON.stringify({ channel: 'beta' }))
    expect(JSON.parse(denied.content).error).toContain('confirm=true')
    expect(postSpy).not.toHaveBeenCalled()

    const ok = await dispatchLocalAiTool('run_upgrade', JSON.stringify({ confirm: true, channel: 'beta', component: 'mynet' }))
    expect(JSON.parse(ok.content)).toMatchObject({ success: true, queued: true, completed: false, next_tool: 'get_upgrade_status' })
    expect(postSpy).toHaveBeenCalledWith('/upgrade/run', { channel: 'beta', component: 'mynet' }, { timeout: 900000 })
  })

  it('propose_local_remote_monitor_policy returns a danger HITL card and never auto-executes', async () => {
    const putSpy = vi.spyOn(localHttp, 'put')
    const res = await dispatchLocalAiTool(
      'propose_local_remote_monitor_policy',
      JSON.stringify({ enabled: false, reason: '收紧本机安全策略' }),
    )
    expect(putSpy).not.toHaveBeenCalled()
    expect(res.proposal?.kind).toBe('local_remote_monitor_policy')
    expect(res.proposal?.riskLevel).toBe('danger')
    expect(res.proposal?.mutating).toBe(true)
    await expect(executeActionProposal(res.proposal!, false)).rejects.toThrow('确认')
  })

  it('executeActionProposal enforces hardened proxy exit payload and blocks public/open mode (cloud card)', async () => {
    const putSpy = vi.spyOn(api, 'put').mockResolvedValue({ data: { success: true } } as never)

    const openProposal: ActionProposalCard = {
      id: 'p1',
      kind: 'update_proxy_exit',
      riskLevel: 'danger',
      title: 'open',
      summary: 'open',
      impact: 'open',
      paramsPreview: [],
      payload: { node_id: '101', mode: 'open', friend_ids: [] },
      mutating: true,
      status: 'pending',
    }
    await expect(executeActionProposal(openProposal, true)).rejects.toThrow('禁止公开')
    expect(putSpy).not.toHaveBeenCalled()

    const selfProposal: ActionProposalCard = {
      ...openProposal,
      id: 'p2',
      payload: { node_id: '101', mode: 'self_only', friend_ids: [], risk_acknowledged: true, risk_ack_version: '2026-12-05' },
    }
    const msg = await executeActionProposal(selfProposal, true)
    expect(msg).toContain('self_only')
    expect(putSpy).toHaveBeenCalledWith('/nodes/101/proxy-exit', {
      mode: 'self_only',
      friend_ids: [],
      risk_acknowledged: true,
      risk_ack_version: '2026-12-05',
    })
  })

  it('delegates sunken local tools to mynetd POST /mcp first and falls back when /mcp is unavailable', async () => {
    const postSpy = vi.spyOn(localHttp, 'post').mockResolvedValueOnce({
      data: {
        jsonrpc: '2.0',
        id: 'byo-1',
        result: {
          content: [{ type: 'text', text: JSON.stringify({ via: 'mynetd-mcp', running: true }) }],
        },
      },
    } as never)
    const getSpy = vi.spyOn(localHttp, 'get')

    const res = await dispatchLocalAiTool('get_local_acceleration_status', '{}')
    expect(postSpy).toHaveBeenCalledWith(
      '/mcp',
      expect.objectContaining({
        jsonrpc: '2.0',
        method: 'tools/call',
        params: { name: 'get_local_acceleration_status', arguments: {} },
      }),
      expect.objectContaining({ baseURL: '' }),
    )
    expect(JSON.parse(res.content)).toEqual({ via: 'mynetd-mcp', running: true })
    expect(getSpy).not.toHaveBeenCalled()

    postSpy.mockRejectedValueOnce(new Error('404 Not Found'))
    getSpy.mockResolvedValueOnce({ data: { success: true, data: { fallback: true } } } as never)

    const fallbackRes = await dispatchLocalAiTool('get_local_acceleration_status', '{}')
    expect(JSON.parse(fallbackRes.content)).toEqual({ fallback: true })
    expect(getSpy).toHaveBeenCalledWith('/api/v1/acceleration/status')
  })
})
