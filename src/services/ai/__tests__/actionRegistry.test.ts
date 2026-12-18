import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api'
import { localApi, localGatewayApi, localHttp } from '../../local/localApi'
import { REPAIR_ACTIONS } from '../../local/repairActions'
import {
  ACTION_REGISTRY,
  ACTION_SCHEMA_VERSION,
  getActionDefinition,
  projectMcpToolsFromRegistry,
  resolveLegacyToolAction,
  resolveProposalKindAction,
  validateActionDefinition,
  validateAssistantSession,
  validateInteractionStep,
  validateOperation,
} from '../actionRegistry'
import {
  confirmByoChange,
  discoverByoTools,
  dispatchLocalAiTool,
  networkRead,
  previewByoTool,
} from '../localToolBridge'
import {
  VALID_PROPOSAL_KINDS,
  executeActionProposal,
  extractProposalFromToolResult,
  type ActionProposalCard,
} from '../actionProposals'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AS03 four-object schema validators', () => {
  it('validates all 90 canonical ActionDefinitions in ACTION_REGISTRY', () => {
    expect(ACTION_REGISTRY.schema_version).toBe(ACTION_SCHEMA_VERSION)
    expect(ACTION_REGISTRY.actions.length).toBe(90)
    for (const act of ACTION_REGISTRY.actions) {
      const res = validateActionDefinition(act)
      expect(res.valid, `${act.action_id}: ${res.errors.join('; ')}`).toBe(true)
    }
  })

  it('accepts valid AssistantSession and rejects unknown schema_version or missing fields', () => {
    const valid = {
      schema_version: '1.0.0',
      actor_id: 'local:macbook-pro-01',
      tenant_id: 'local',
      network_id: 'local',
      scope: 'local',
      device_id: 'local',
      session_id: 'sess_001',
      provider: 'basic',
      upstream_conversation_id: null,
      context_revision: 1,
      draft: null,
      task_refs: [],
    }
    expect(validateAssistantSession(valid).valid).toBe(true)
    expect(validateAssistantSession({ ...valid, schema_version: '9.9.9' }).valid).toBe(false)
    const { device_id: _omit, ...missingDevice } = valid
    expect(validateAssistantSession(missingDevice).valid).toBe(false)
  })

  it('rejects invalid ActionDefinition (unknown schema, write without confirm, read with confirm, bad condition_order)', () => {
    const base = getActionDefinition('local.accel.toggle')!
    expect(validateActionDefinition({ ...base, schema_version: '2.0.0' }).valid).toBe(false)
    expect(validateActionDefinition({ ...base, confirmation_policy: 'none' }).valid).toBe(false)
    const readBase = getActionDefinition('local.accel.status')!
    expect(validateActionDefinition({ ...readBase, confirmation_policy: 'inline' }).valid).toBe(false)
    expect(validateActionDefinition({ ...base, action_id: 'InvalidID' }).valid).toBe(false)
    expect(validateActionDefinition({ ...base, condition_order: ['nonexistent_field'] }).valid).toBe(false)
  })

  it('enforces single-field InteractionStep and rejects multi-field arrays or unknown kind', () => {
    const valid = {
      schema_version: '1.0.0',
      step_id: 'step_01',
      revision: 1,
      kind: 'question',
      field: 'target',
      purpose_zh: '确认目标设备',
      consequence_zh: '仅对该设备预检',
      options: [],
      constraints: { required: true },
      selected_summary: null,
      allowed_next: ['submit', 'cancel'],
    }
    expect(validateInteractionStep(valid).valid).toBe(true)
    expect(validateInteractionStep({ ...valid, field: ['target', 'port'] }).valid).toBe(false)
    expect(validateInteractionStep({ ...valid, field: null }).valid).toBe(false)
    expect(validateInteractionStep({ ...valid, kind: 'batch_form' }).valid).toBe(false)
    expect(validateInteractionStep({ ...valid, schema_version: '2.0.0' }).valid).toBe(false)
  })

  it('enforces Operation nonce, parent_operation_id, digest, and state invariants', () => {
    const valid = {
      schema_version: '1.0.0',
      operation_id: 'op_001',
      revision: 2,
      actor_id: 'local:macbook-pro-01',
      session_id: 'sess_001',
      target_identity: { binding: 'local_device', device_id: 'local' },
      action_id: 'local.accel.toggle',
      normalized_params_digest: 'a'.repeat(64),
      pre_state_version: 'rev_1',
      plan_id: null,
      confirmation_nonce: 'nonce_1234567890abcdef',
      expires_at: '2026-12-18T12:10:00Z',
      idempotency_key: 'idem_001',
      state: 'succeeded',
      task_ref: null,
      redacted_evidence: {},
      recovery_spec: {
        mode: 'compensating_action',
        parent_operation_id: null,
        rollback_action_id: 'local.accel.toggle',
        rollback_hint_zh: null,
      },
    }
    expect(validateOperation(valid).valid).toBe(true)
    expect(validateOperation({ ...valid, schema_version: '2.0.0' }).valid).toBe(false)
    expect(validateOperation({ ...valid, state: 'running', confirmation_nonce: null }).valid).toBe(false)
    expect(
      validateOperation({
        ...valid,
        state: 'rolled_back',
        recovery_spec: { ...valid.recovery_spec, parent_operation_id: null },
      }).valid,
    ).toBe(false)
    expect(validateOperation({ ...valid, normalized_params_digest: 'short' }).valid).toBe(false)
    expect(validateOperation({ ...valid, state: 'done' }).valid).toBe(false)
  })
})

describe('AS03 registry projection and legacy tool mapping', () => {
  it('maps legacy MCP/GUI tools and canonical action_ids with hybrid branch separation', () => {
    expect(resolveLegacyToolAction('set_local_acceleration', { enabled: false })).toMatchObject({
      toolName: 'set_local_acceleration',
      isMutating: true,
      action: { action_id: 'local.accel.toggle', access: 'write' },
    })
    expect(resolveLegacyToolAction('local.accel.toggle', { enabled: false })).toMatchObject({
      toolName: 'set_local_acceleration',
      isMutating: true,
    })
    expect(resolveLegacyToolAction('mynet_manage_exit_domains', { action: 'list' })).toMatchObject({
      toolName: 'mynet_manage_exit_domains',
      isMutating: false,
      action: { action_id: 'local.accel.domains.list', access: 'read' },
    })
    expect(resolveLegacyToolAction('mynet_manage_exit_domains', { action: 'add', domain: 'example.com' })).toMatchObject({
      toolName: 'mynet_manage_exit_domains',
      isMutating: true,
      action: { action_id: 'local.accel.domains.manage', access: 'write' },
    })
    expect(resolveLegacyToolAction('mynet_manage_exit_domains', { action: 'drop' })).toBeNull()
    expect(resolveLegacyToolAction('manage_network_monitor', {})).toMatchObject({
      isMutating: false,
      action: { action_id: 'network.monitor.get', access: 'read' },
    })
    expect(resolveLegacyToolAction('manage_network_monitor', { enabled: true })).toMatchObject({
      isMutating: true,
      action: { action_id: 'network.monitor.configure', access: 'write' },
    })
    expect(resolveLegacyToolAction('local.repair.restart_gnb', {})).toMatchObject({
      toolName: 'run_local_repair',
      isMutating: true,
      args: { action_id: 'restart-gnb' },
    })
    expect(resolveLegacyToolAction('unknown_tool', {})).toBeNull()
    expect(resolveLegacyToolAction('local.unknown.op', {})).toBeNull()
  })

  it('aligns REPAIR_ACTIONS and VALID_PROPOSAL_KINDS with ACTION_REGISTRY', () => {
    for (const action of REPAIR_ACTIONS) {
      expect(action.actionId).toBeTruthy()
      const def = getActionDefinition(action.actionId!)
      expect(def).not.toBeNull()
      expect(def!.access === 'write').toBe(action.mutating)
    }
    for (const kind of VALID_PROPOSAL_KINDS) {
      const def = resolveProposalKindAction(kind)
      expect(def, `proposal kind ${kind} must resolve`).not.toBeNull()
      expect(def!.access === 'write' || def!.access === 'hybrid').toBe(true)
    }
  })

  it('projects MCP tools fail-closed on unknown tools or access mismatch', () => {
    const { tools, rejected } = projectMcpToolsFromRegistry([
      { name: 'set_local_acceleration', access: 'write' },
      { name: 'mynet_manage_exit_domains', access: 'hybrid' },
      { name: 'set_local_acceleration', access: 'read' },
      { name: 'evil_unregistered_tool', access: 'write' },
    ])
    expect(tools.map((t) => t.name)).toEqual(['set_local_acceleration', 'mynet_manage_exit_domains'])
    expect(rejected).toEqual([
      { name: 'set_local_acceleration', reason: 'access_mismatch:read!=write' },
      { name: 'evil_unregistered_tool', reason: 'unknown_action' },
    ])
  })
})

describe('AS03 real-path integration, unknown rejection, and preserved guards', () => {
  it('rejects unknown tools, unknown action_ids, and invalid hybrid branches with zero HTTP calls', async () => {
    const postSpy = vi.spyOn(localHttp, 'post')
    const getSpy = vi.spyOn(localHttp, 'get')
    const putSpy = vi.spyOn(localHttp, 'put')

    for (const [name, raw] of [
      ['evil_tool', '{}'],
      ['local.unknown.op', '{}'],
      ['mynet_manage_exit_domains', '{"action":"drop"}'],
    ] as const) {
      const res = await dispatchLocalAiTool(name, raw)
      expect(res.isError).toBe(true)
      expect(JSON.parse(res.content)).toMatchObject({ code: 'unknown_action' })
    }
    expect(postSpy).not.toHaveBeenCalled()
    expect(getSpy).not.toHaveBeenCalled()
    expect(putSpy).not.toHaveBeenCalled()

    await expect(previewByoTool('evil_tool', '{}')).rejects.toThrow('未知动作')
    await expect(previewByoTool('local.unknown.op', '{}')).rejects.toThrow('未知动作')
    await expect(networkRead('remote_upgrade', {})).rejects.toThrow('不支持的查询')
    await expect(networkRead('network.operation.rollback', {})).rejects.toThrow('不支持的查询')
    await expect(networkRead('unknown_read', {})).rejects.toThrow('不支持的查询')
  })

  it('dispatches canonical action_ids through real paths and preserves confirmation guards', async () => {
    vi.spyOn(localApi, 'getAcceleration').mockResolvedValue({
      enabled: true,
      dns_enabled: true,
      dns_sources: ['1.1.1.1'],
    } as never)
    const putSpy = vi.spyOn(localApi, 'putAcceleration').mockResolvedValue({} as never)
    const applySpy = vi.spyOn(localApi, 'applyAcceleration').mockResolvedValue({} as never)

    const preview = await previewByoTool('local.accel.toggle', '{"enabled":false,"confirm":true}')
    expect(preview.proposal?.kind).toBe('byo_local_change')
    expect(preview.proposal?.payload).toMatchObject({
      name: 'set_local_acceleration',
      action_id: 'local.accel.toggle',
      args: { enabled: false },
    })
    expect(putSpy).not.toHaveBeenCalled()

    await expect(confirmByoChange(preview.proposal!, false)).rejects.toThrow('未确认')
    const done = await confirmByoChange(preview.proposal!, true)
    expect(done.status).toBe('done')
    expect(putSpy).toHaveBeenCalledWith(expect.objectContaining({ enabled: false, dns_enabled: false }))
    expect(applySpy).toHaveBeenCalledTimes(1)

    // Canonical repair action_id executes via run_local_repair
    const cmdSpy = vi.spyOn(localGatewayApi, 'runCommand').mockResolvedValue({ stdout: 'ok', stderr: '' } as never)
    const repRes = await dispatchLocalAiTool('local.repair.refresh_routes', '{}')
    expect(JSON.parse(repRes.content).success).toBe(true)
    expect(cmdSpy).toHaveBeenCalledWith(['refresh-routes'], expect.any(Number))

    // Upgrade component enum now aligns with agent (accepts align/tray/tips_kb, rejects desktop)
    const postSpy = vi.spyOn(localHttp, 'post').mockRejectedValue({ response: { status: 404 } })
    await dispatchLocalAiTool('check_upgrade', '{"component":"align"}')
    expect(postSpy).toHaveBeenCalledWith('/upgrade/check?component=align', {})
    postSpy.mockClear()
    const badComp = await dispatchLocalAiTool('check_upgrade', '{"component":"desktop"}')
    expect(JSON.parse(badComp.content).error).toBeTruthy()
    expect(postSpy).not.toHaveBeenCalled()
  })

  it('rejects unknown or mismatched proposal kinds/action_ids in actionProposals', async () => {
    const postSpy = vi.spyOn(api, 'post')
    expect(
      extractProposalFromToolResult({
        proposal: { id: 'p_bad', kind: 'unknown_cloud_action', title: 'bad', summary: '', impact: '', payload: {} },
      }),
    ).toBeNull()
    expect(
      extractProposalFromToolResult({
        proposal: {
          id: 'p_mismatch',
          kind: 'approve_route_request',
          action_id: 'cloud.node.delete',
          title: 'mismatch',
          summary: '',
          impact: '',
          payload: {},
        },
      }),
    ).toBeNull()

    const forged: ActionProposalCard = {
      id: 'p_forged',
      kind: 'unknown_cloud_action' as ActionProposalCard['kind'],
      title: 'forged',
      summary: '',
      impact: '',
      paramsPreview: [],
      payload: {},
      mutating: true,
      status: 'pending',
    }
    await expect(executeActionProposal(forged, true)).rejects.toThrow('未注册的提案动作')
    expect(postSpy).not.toHaveBeenCalled()
  })

  it('discoverByoTools filters out unknown tools and access-mismatched tools from /mcp', async () => {
    vi.spyOn(localHttp, 'post').mockResolvedValueOnce({
      data: {
        result: {
          tools: [
            { name: 'set_local_acceleration', access: 'write', inputSchema: { type: 'object', properties: { enabled: { type: 'boolean' } } } },
            { name: 'remote_upgrade', access: 'read', inputSchema: { type: 'object', properties: {} } },
            { name: 'rogue_tool', access: 'write', inputSchema: { type: 'object', properties: {} } },
          ],
        },
      },
    } as never)
    const { tools } = await discoverByoTools(new AbortController().signal)
    const names = tools.map((t) => t.function.name)
    expect(names).toContain('set_local_acceleration')
    expect(names).not.toContain('remote_upgrade')
    expect(names).not.toContain('rogue_tool')
  })
})

describe('AS03 registry dispatch boundaries', () => {
  it('rejects ambiguous monitor arguments', () => {
    for (const name of ['manage_network_monitor', 'network.monitor.configure']) {
      expect(resolveLegacyToolAction(name, { enabled: 'false' })).toBeNull()
    }
  })

  it('previews remote writes without forwarding model confirmation', async () => {
    const post = vi.spyOn(localHttp, 'post').mockResolvedValue({
      data: { jsonrpc: '2.0', result: { content: [{ type: 'text', text: '{"dry_run":true,"operation_id":"new-preview"}' }] } },
    } as never)
    for (const name of ['remote_upgrade', 'remote.upgrade.run']) {
      await previewByoTool(name, '{"confirm":true,"operation_id":"stale"}')
      const body = post.mock.calls.at(-1)?.[1] as { params: { name: string; arguments: Record<string, unknown> } }
      expect(body.params.name).toBe('remote_upgrade')
      expect(body.params.arguments.confirm).toBe(false)
      expect(body.params.arguments).not.toHaveProperty('operation_id')
    }
  })

  it('does not grant MCP-only cloud tools to the BYO bridge', async () => {
    const post = vi.spyOn(localHttp, 'post').mockRejectedValue(new Error('must not call'))
    for (const name of ['node_create', 'node_issue_claim_token']) {
      await expect(previewByoTool(name, '{"confirm":true}')).rejects.toThrow()
    }
    expect(post).not.toHaveBeenCalled()
  })

  it('rejects a card whose action id and legacy adapter disagree', async () => {
    const post = vi.spyOn(localHttp, 'post').mockRejectedValue(new Error('must not call'))
    const { proposal } = await previewByoTool('local.accel.toggle', '{"enabled":false}')
    proposal!.payload.action_id = 'local.upgrade.run'
    await expect(confirmByoChange(proposal!, true)).rejects.toThrow()
    expect(post).not.toHaveBeenCalled()
  })
})
