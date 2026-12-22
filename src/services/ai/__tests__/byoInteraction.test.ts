import { afterEach, describe, expect, it, vi } from 'vitest'
import { localHttp } from '../../local/localApi'
import { discoverByoTools, previewByoTool, toolFailed } from '../localToolBridge'
import Assistant from '../../../components/ai/LocalByokAiAssistant.vue'
import { streamByokChat } from '../byokChat'
import { createCloudAssistantController, leaveByokSession, useByokAssistantController, resetAssistantSessionControllers } from '../assistantSessionController'

vi.mock('vue', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSSRContext: () => ({}),
  onMounted: vi.fn(),
  onBeforeUnmount: vi.fn(),
}))
vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/' }), useRouter: () => ({}) }))
vi.mock('quasar', async (importOriginal) => ({ ...(await importOriginal<object>()), useQuasar: () => ({}) }))
vi.mock('../byokChat', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isByokConfigured: () => true,
  streamByokChat: vi.fn(),
  loadByokHistory: () => [],
  saveByokHistory: vi.fn(),
}))

afterEach(() => {
  resetAssistantSessionControllers()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

function setupTurn() {
  // Exercise setup state without mounting Quasar or contacting a provider.
  const vm = (Assistant as any).setup({ modelValue: false }, { expose: vi.fn(), emit: vi.fn() })
  vm.localSnapshot.value = 'fixture'
  vm.draft.value = '检查网络'
  return vm
}

const list = {
  data: {
    result: {
      tools: [{ name: 'apply_network_tuning' }, { name: 'remote_check_health' }, { name: 'unknown' }],
    },
  },
}
const receipt = (body: object) => ({
  data: { jsonrpc: '2.0', result: { content: [{ text: JSON.stringify(body) }] } },
})
const preview = receipt({ dry_run: true, preflight_ok: true, action: 'test' })

describe('BYO tool handoff', () => {
  it('intersects agent tools with local definitions and preserves offline KB', async () => {
    vi.spyOn(localHttp, 'post').mockResolvedValueOnce(list)
    const { tools } = await discoverByoTools(new AbortController().signal)
    const names = tools.map((t) => t.function.name)
    expect(names).toContain('remote_check_health')
    expect(names).toContain('search_mynet_kb')
    expect(names).not.toContain('network_health_audit')
    expect(names).not.toContain('unknown')
  })

  it('never sends a model supplied confirmation and respects MCP errors', async () => {
    const post = vi.spyOn(localHttp, 'post').mockResolvedValueOnce(preview)
    expect((await previewByoTool('apply_network_tuning', '{"confirm":true}')).proposal).toBeDefined()
    expect(post.mock.calls[0]?.[1]).toMatchObject({ params: { arguments: { confirm: false } } })
    post.mockResolvedValueOnce({
      data: { jsonrpc: '2.0', result: { isError: true, content: [{ text: 'failed' }] } },
    })
    expect(toolFailed(await previewByoTool('remote_check_health', '{}'))).toBe(true)
  })

  it('does not install or upgrade locally for a remote upgrade request', async () => {
    const post = vi.spyOn(localHttp, 'post').mockResolvedValueOnce(list)
    const vm = setupTurn()
    vm.draft.value = '将192.168.0.2的mynet升级到最新，保存私钥'
    await vm.send()
    expect(vm.messages.value.at(-1).content).toContain('不能执行')
    expect(post).toHaveBeenCalledTimes(1)
    expect(post.mock.calls[0]?.[1]).toMatchObject({ method: 'tools/list' })
    await expect(previewByoTool('run_upgrade', '{"target":"192.168.0.2"}')).rejects.toThrow()
  })

  it.each(['apply_network_tuning', 'remote_check_health'])(
    'ends the turn on %s before further tools or narration',
    async (name) => {
      const post = vi
        .spyOn(localHttp, 'post')
        .mockResolvedValueOnce(list)
        .mockResolvedValueOnce(
          name === 'remote_check_health'
            ? receipt({ needs_input: true, questions: [{ field: 'target' }] })
            : preview,
        )
      vi.mocked(streamByokChat).mockImplementationOnce(async (opts) => {
        opts.onDelta?.('请')
        opts.onDelta?.('确认')
        return {
          text: '请确认',
          toolCalls: [name, 'remote_check_health'].map((n, i) => ({
            id: String(i),
            type: 'function' as const,
            function: { name: n, arguments: '{}' },
          })),
        }
      })
      const vm = setupTurn()
      await vm.send()
      const reply = vm.messages.value.at(-1)
      expect(reply.content).toContain('请确认')
      const frozen = reply.content
      vi.mocked(streamByokChat).mock.calls[0]![0].onDelta?.('迟到的文字')
      await new Promise(resolve => setTimeout(resolve, 100))
      expect(reply.content).toBe(frozen)
      expect(reply.proposals.length + reply.inputForms.length).toBe(1)
      expect(reply.pending || vm.streaming.value).toBe(false)
      expect(streamByokChat).toHaveBeenCalledTimes(1)
      expect(post).toHaveBeenCalledTimes(2)
    },
  )
})

describe('BYO turn isolation', () => {
  it('ignores a late confirmation after stop', async () => {
    const vm = setupTurn()
    vi.spyOn(localHttp, 'post')
      .mockResolvedValueOnce(list)
      .mockImplementationOnce(async () => {
        vm.stop()
        return preview as any
      })
    vi.mocked(streamByokChat).mockResolvedValueOnce({
      text: '',
      toolCalls: [{ id: 'a', type: 'function', function: { name: 'apply_network_tuning', arguments: '{}' } }],
    })
    await vm.send()
    expect(vm.messages.value.at(-1).proposals).toHaveLength(0)
    expect(vm.streaming.value).toBe(false)
  })

  it('does not execute a cancelled card or replay a queued local upgrade', async () => {
    const vm = setupTurn()
    const post = vi
      .spyOn(localHttp, 'post')
      .mockResolvedValueOnce(receipt({ queued: true, completed: false }))
    const cancelled = (await previewByoTool('run_upgrade', '{}')).proposal!
    cancelled.status = 'cancelled'
    await vm.onExecuteProposal(cancelled, true)
    const card = (await previewByoTool('run_upgrade', '{"confirm":true}')).proposal!
    expect(post).not.toHaveBeenCalled()
    await vm.onExecuteProposal(card, true) // 其他会话的卡
    vm.messages.value.push({ role: 'assistant', content: '', proposals: [card] })
    await vm.onExecuteProposal(card, false)
    expect(post).not.toHaveBeenCalled()
    const submit = vm.onExecuteProposal(card, true)
    await vm.onExecuteProposal(card, true)
    await submit
    await vm.onExecuteProposal(card, true)
    expect(card.status).toBe('queued')
    expect(post.mock.calls.filter((c) => c[0] === '/mcp')).toHaveLength(1)
  })
})

it('keeps long audit summaries parseable for the model', async () => {
  vi.spyOn(localHttp, 'post').mockResolvedValueOnce(
    receipt({
      nodes: '节点'.repeat(9000),
      summary: { offline: 2 },
      audited_count: 20,
    }),
  )
  const result = await previewByoTool('network_health_audit', '{}')
  expect(JSON.parse(result.content)).toMatchObject({
    details_truncated: true,
    summary: { offline: 2 },
    audited_count: 20,
  })
})

describe('BYO network workflows', () => {
  const modern = {
    data: {
      result: {
        tools: [
          'remote_upgrade',
          'run_upgrade',
          'remote_deploy_node',
          'network_health_audit',
          'get_task_status',
          'cancel_task',
          'diagnose_connection',
        ].map((name) => ({
          name,
          inputSchema: {
            type: 'object',
            properties: { target: { type: 'string' }, confirm: { type: 'boolean' } },
          },
        })),
      },
    },
  }

  it('pins a user-confirmed remote upgrade to the preview, no silent install or local upgrade', async () => {
    const vm = setupTurn()
    vm.draft.value = '将192.168.0.2的mynet升级到最新，保存私钥'
    const post = vi
      .spyOn(localHttp, 'post')
      .mockResolvedValueOnce(modern)
      .mockResolvedValueOnce(
        receipt({
          dry_run: true,
          operation_id: 'bound',
          target: 'root@192.168.0.2',
          version: '1',
          target_version: '2',
        }),
      )
      .mockResolvedValueOnce(receipt({ state: 'queued', operation_id: 'bound', completed: false }))
    vi.mocked(streamByokChat).mockImplementationOnce(async (opts) => {
      expect(opts.tools?.map((t) => t.function.name)).toEqual(['remote_upgrade'])
      expect(opts.tools?.[0]?.function.parameters.properties).not.toHaveProperty('confirm')
      return {
        text: '',
        toolCalls: [
          {
            id: '1',
            type: 'function',
            function: { name: 'remote_upgrade', arguments: '{"target":"root@192.168.0.2","confirm":true}' },
          },
        ],
      }
    })
    await vm.send()
    const reply = vm.messages.value.at(-1)
    expect(reply.content).toBe('请核对以下操作。')
    const card = reply.proposals[0]
    expect(post.mock.calls[1]?.[1]).toMatchObject({ params: { arguments: { confirm: false } } })
    expect(card.payload.args).toEqual({ operation_id: 'bound' })
    vi.useFakeTimers()
    try {
      await vm.onExecuteProposal(card, true)
      expect(card.status).toBe('queued')
      expect(post.mock.calls[2]?.[1]).toMatchObject({
        params: { arguments: { confirm: true, operation_id: 'bound' } },
      })
      post.mockResolvedValueOnce(receipt({ state: 'verified', identity_preserved: true, healthy: true }))
      await vi.advanceTimersByTimeAsync(8000)
      expect(card.status).toBe('done')
    } finally {
      vi.useRealTimers()
    }
  })

  it('starts a background audit and leaves the conversation available', async () => {
    const vm = setupTurn()
    const post = vi
      .spyOn(localHttp, 'post')
      .mockResolvedValueOnce(modern)
      .mockResolvedValueOnce(receipt({ task_id: 'test', state: 'running', completed: 0 }))
    vi.mocked(streamByokChat).mockResolvedValueOnce({
      text: '',
      toolCalls: [{ id: 'a', type: 'function', function: { name: 'network_health_audit', arguments: '{}' } }],
    })
    await vm.send()
    expect(post.mock.calls[1]?.[1]).toMatchObject({ params: { arguments: { background: true } } })
    expect(vm.streaming.value).toBe(false)
    expect(vm.messages.value.at(-1).network.data.task_id).toBe('test')
    expect(streamByokChat).toHaveBeenCalledTimes(1)
  })

  it('continues directly with the selected device and never sends the answer to the provider', async () => {
    const vm = setupTurn()
    const post = vi
      .spyOn(localHttp, 'post')
      .mockResolvedValueOnce(
        receipt({ source: { node_id: 'local' }, destination: { node_id: '2' }, state: 'measured' }),
      )
    const owner = { inputForms: [{}] }
    vm.onSubmitInputForm(
      {
        form: { toolName: 'diagnose_connection', knownArgs: { source_id: 'local' } },
        answers: { destination_id: '2' },
      },
      owner,
    )
    await vi.waitFor(() => expect(vm.streaming.value).toBe(false))
    expect(post.mock.calls[0]?.[1]).toMatchObject({
      params: { arguments: { destination_id: '2', source_id: 'local' } },
    })
    expect(streamByokChat).not.toHaveBeenCalled()
    expect(owner.inputForms).toEqual([])
  })

  it('shows the fallback notice when a provider refuses tools', async () => {
    const vm = setupTurn()
    vi.spyOn(localHttp, 'post').mockResolvedValueOnce(modern)
    vi.mocked(streamByokChat)
      .mockRejectedValueOnce(new Error('tools unsupported'))
      .mockResolvedValueOnce({ text: 'only text', toolCalls: [] })
    await vm.send()
    expect(vm.error.value).toContain('纯对话')
    expect(vm.messages.value.at(-1).content).toBe('only text')
  })
})

it('retires pending cards on device change and keeps the original draft', async () => {
  const a = useByokAssistantController('A', 'node:42')
  a.draft.value = '未发送'
  const card = (await previewByoTool('run_upgrade', '{}')).proposal!
  a.messages.value.push({ role: 'assistant', content: '', proposals: [card] })
  leaveByokSession('A')
  expect(card.status).toBe('cancelled')
  expect(useByokAssistantController('B', 'node:43').draft.value).toBe('')
  expect(useByokAssistantController('A', 'node:42').draft.value).toBe('未发送')
})

it('never reports preview-only MCP as successful execution', async () => {
  const vm = setupTurn()
  vi.spyOn(localHttp, 'post').mockResolvedValueOnce(receipt({ dry_run: true, preview_only: true, confirmation_required: true }))
  const card = (await previewByoTool('run_upgrade', '{}')).proposal!
  vm.messages.value.push({ role: 'assistant', content: '', proposals: [card] })
  await vm.onExecuteProposal(card, true)
  expect(card.status).toBe('error')
  expect(card.errorText).toContain('未执行')
})

it('does not dispatch a local cloud suggestion inside a remote session', async () => {
  const vm = createCloudAssistantController('other-device', 'node:42')
  const card = (await previewByoTool('run_upgrade', '{}')).proposal!
  card.kind = 'local_acceleration_toggle'
  card.payload = { enabled: true }
  vm.messages.value.push({ role: 'assistant', content: '', proposals: [card] })
  const post = vi.spyOn(localHttp, 'post')
  await vm.onExecuteProposal(card, true)
  expect(post).not.toHaveBeenCalled()
  expect(card.status).toBe('error')
  expect(card.errorText).toContain('仅提供操作建议')
  vm.destroy()
})
