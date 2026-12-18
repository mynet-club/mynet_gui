import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const routerPushMock = vi.fn().mockResolvedValue(undefined)
const notifyMock = vi.fn()
let currentRoutePath = '/lite'

const discoverMock = vi.fn()
const previewMock = vi.fn()
const confirmMock = vi.fn()
const networkReadMock = vi.fn()
const streamByokMock = vi.fn()
const syncPublicKbMock = vi.fn()
const getNodeStatusMock = vi.fn()
const getStatusMock = vi.fn()
const getUtcStatusMock = vi.fn()
const listCloudNodesMock = vi.fn()
const streamUserAiChatMock = vi.fn()
const askUserAiMock = vi.fn()
const resolveTenantSlugMock = vi.fn()

vi.mock('vue', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSSRContext: () => ({}),
  onMounted: vi.fn(),
  onBeforeUnmount: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({
    get path() {
      return currentRoutePath
    },
  }),
  useRouter: () => ({ push: routerPushMock }),
}))

vi.mock('quasar', () => ({
  useQuasar: () => ({ notify: notifyMock }),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('../../../stores/auth', () => ({
  useAuthStore: () => ({ isAuthenticated: true }),
}))

vi.mock('../../../utils/tokenManager', () => ({
  tokenManager: { getAccessToken: () => 'test-cloud-token' },
}))

vi.mock('../byokChat', () => ({
  BYOK_UPDATED_EVENT: 'mynet-byok-updated',
  buildLocalSystemPrompt: (_snap: string, mode: string) => `system:${mode}`,
  clearByokHistory: vi.fn(),
  formatTokenCount: (n: number) => String(n),
  getProviderPreset: () => ({ label: 'MockProvider', defaultBaseUrl: 'https://mock.local', defaultModel: 'mock-1' }),
  isByokConfigured: () => true,
  loadByokConfig: () => ({ provider: 'custom', apiKey: 'test-key', baseUrl: 'https://mock.local', model: 'mock-1' }),
  loadByokHistory: () => [],
  loadByokTokenUsage: () => ({ promptTokens: 0, completionTokens: 0, totalTokens: 0 }),
  saveByokHistory: vi.fn(),
  streamByokChat: (...args: unknown[]) => streamByokMock(...args),
}))

vi.mock('../publicKbSync', () => ({
  getCachedKbStatus: () => ({ docCount: 0, chunkCount: 0, syncedAt: null }),
  syncPublicKb: (...args: unknown[]) => syncPublicKbMock(...args),
}))

vi.mock('../../local/localApi', () => ({
  localGatewayApi: {
    getNodeStatus: (...args: unknown[]) => getNodeStatusMock(...args),
    getStatus: (...args: unknown[]) => getStatusMock(...args),
  },
  localApi: {
    getUtcStatus: (...args: unknown[]) => getUtcStatusMock(...args),
  },
  listCloudNodes: (...args: unknown[]) => listCloudNodesMock(...args),
}))

vi.mock('../localToolBridge', () => ({
  LOCAL_AI_TOOL_LABELS: {
    network_health_audit: '整网巡检',
    remote_upgrade: '远端原位升级',
    run_local_check: '本机诊断',
  },
  buildPlannedStepsForProposal: () => [],
  confirmByoChange: (...args: unknown[]) => confirmMock(...args),
  discoverByoTools: (...args: unknown[]) => discoverMock(...args),
  executeActionProposal: vi.fn(),
  networkRead: (...args: unknown[]) => networkReadMock(...args),
  operationText: (r: { state?: string }) => String(r.state || 'ok'),
  previewByoTool: (...args: unknown[]) => previewMock(...args),
  toolFailed: (r: { content: string }) => r.content.includes('"error"'),
}))

vi.mock('../userAiChat', () => ({
  askUserAi: (...args: unknown[]) => askUserAiMock(...args),
  resolveTenantSlug: (...args: unknown[]) => resolveTenantSlugMock(...args),
  shouldFallback: () => false,
  streamUserAiChat: (...args: unknown[]) => streamUserAiChatMock(...args),
}))

import {
  releaseCloudAssistant,
  resetAssistantSessionControllers,
  useAssistantDrawer,
  useByokAssistantController,
  useCloudAssistantController,
} from '../assistantSessionController'
import InteractiveQuestionsCard from '../../../components/ai/InteractiveQuestionsCard.vue'
import LocalByokAiAssistant from '../../../components/ai/LocalByokAiAssistant.vue'
import UserAiAssistant from '../../../components/ai/UserAiAssistant.vue'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key)
    },
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
  }
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

describe('AS06 shared assistant session controller & lite/pro layout switch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetAssistantSessionControllers()
    currentRoutePath = '/lite'
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal('sessionStorage', createMemoryStorage())

    discoverMock.mockResolvedValue({
      connected: true,
      tools: [
        { type: 'function', function: { name: 'run_local_check', parameters: {} } },
        { type: 'function', function: { name: 'get_task_status', parameters: {} } },
        { type: 'function', function: { name: 'get_network_history', parameters: {} } },
        { type: 'function', function: { name: 'network_health_audit', parameters: {} } },
      ],
    })
    networkReadMock.mockResolvedValue({ items: [] })
    getNodeStatusMock.mockResolvedValue({ state: 'running' })
    getStatusMock.mockResolvedValue({ scope: 'local' })
    getUtcStatusMock.mockResolvedValue({ enabled: true, running: true })
    listCloudNodesMock.mockResolvedValue([])
    syncPublicKbMock.mockResolvedValue({ docCount: 2, chunkCount: 8, syncedAt: '2026-12-17T00:00:00Z' })
    streamByokMock.mockResolvedValue({ text: 'ok', toolCalls: [] })
    streamUserAiChatMock.mockResolvedValue({ text: 'cloud ok', conversationId: 99, tools: [] })
  })

  afterEach(() => {
    resetAssistantSessionControllers()
    vi.unstubAllGlobals()
  })

  it('preserves typed answers only for the same unfinished form on remount', () => {
    const form = { toolName: 'remote_upgrade', knownArgs: {}, questions: [{ field: 'target', default: 'default' }] }
    const mount = (input: typeof form) => (InteractiveQuestionsCard as any).setup(
      { form: input, localForm: true }, { expose: vi.fn(), emit: vi.fn() },
    )
    mount(form).values.target = 'device-a'
    expect(mount(form).values.target).toBe('device-a')
    expect(mount({ ...form }).values.target).toBe('default')
  })

  it('does not reopen a previous cloud conversation after leaving the signed-in layout', () => {
    const previous = useCloudAssistantController()
    previous.open.value = true
    previous.draft.value = 'private'
    releaseCloudAssistant('cloud', previous)
    const next = useCloudAssistantController()
    expect(next.open.value).toBe(false)
    expect(next.draft.value).toBe('')
  })

  it('preserves drawer open state, messages, draft, incomplete steps, and background task across lite <-> pro switch without duplicate requests', async () => {
    const byoDrawer = useAssistantDrawer('byo')
    byoDrawer.value = true

    const controller = useByokAssistantController('byo')
    const unbindLite = controller.bindView({
      getUiMode: () => 'lite',
      getRoutePath: () => '/lite',
      pushRoute: routerPushMock,
      notify: notifyMock,
    })

    // First open in ExtremeLayout (lite)
    controller.onDrawerVisibilityChange(true)
    await flushMicrotasks()

    expect(discoverMock).toHaveBeenCalledTimes(1)
    expect(networkReadMock).toHaveBeenCalledTimes(1)
    expect(getNodeStatusMock).toHaveBeenCalledTimes(1)
    expect(getStatusMock).toHaveBeenCalledTimes(1)
    expect(getUtcStatusMock).toHaveBeenCalledTimes(1)
    expect(listCloudNodesMock).toHaveBeenCalledTimes(1)
    expect(syncPublicKbMock).toHaveBeenCalledTimes(1)

    // Populate messages, draft, pending inputForm, pending proposal, remaining step, and background network task
    controller.draft.value = '继续检查 192.168.1.10'
    controller.messages.value.push(
      { role: 'user', content: '巡检整网并升级 192.168.1.10' },
      {
        role: 'assistant',
        content: '请补充 SSH 账号并确认后续步骤。',
        remaining: '升级 192.168.1.10',
        toolTraces: [{ id: 't1', label: '整网巡检', state: 'done' }],
        inputForms: [
          {
            toolName: 'remote_upgrade',
            message: '补充参数',
            questions: [{ field: 'target', prompt: '目标', required: true, input_type: 'text' }],
            knownArgs: {},
          },
        ],
        proposals: [
          {
            id: 'prop-1',
            kind: 'byo_local_change',
            title: '重启服务',
            summary: '重启 mynetd',
            impact: '服务将短暂中断',
            paramsPreview: [{ label: '目标', value: '本机' }],
            mutating: true,
            payload: { name: 'restart_service' },
            status: 'pending',
          },
        ],
        network: {
          name: 'network_health_audit',
          args: {},
          data: { task_id: '0123456789abcdef0123456789abcdef', state: 'running', elapsed_sec: 3 },
        },
      },
    )

    // Switch layout: unmount ExtremeLayout (lite), mount LocalLayout (pro)
    unbindLite()
    currentRoutePath = '/local/diagnostics'
    const unbindPro = controller.bindView({
      getUiMode: () => 'pro',
      getRoutePath: () => '/local/diagnostics',
      pushRoute: routerPushMock,
      notify: notifyMock,
    })
    controller.onDrawerVisibilityChange(true)
    await flushMicrotasks()

    // Same drawer open state & all session state preserved
    expect(useAssistantDrawer('byo').value).toBe(true)
    expect(controller.draft.value).toBe('继续检查 192.168.1.10')
    expect(controller.messages.value).toHaveLength(2)
    expect(controller.messages.value[1]?.remaining).toBe('升级 192.168.1.10')
    expect(controller.messages.value[1]?.inputForms).toHaveLength(1)
    expect(controller.messages.value[1]?.proposals?.[0]?.status).toBe('pending')
    expect(controller.messages.value[1]?.network?.data.task_id).toBe('0123456789abcdef0123456789abcdef')

    // Zero duplicate requests on layout switch
    expect(discoverMock).toHaveBeenCalledTimes(1)
    expect(networkReadMock).toHaveBeenCalledTimes(1)
    expect(getNodeStatusMock).toHaveBeenCalledTimes(1)
    expect(getStatusMock).toHaveBeenCalledTimes(1)
    expect(getUtcStatusMock).toHaveBeenCalledTimes(1)
    expect(listCloudNodesMock).toHaveBeenCalledTimes(1)
    expect(syncPublicKbMock).toHaveBeenCalledTimes(1)

    unbindPro()
  })

  it('keeps an in-flight streaming turn alive across lite -> pro unmount/mount without aborting', async () => {
    let resolveStream!: (value: { text: string; toolCalls: [] }) => void
    let capturedSignal: AbortSignal | undefined
    let capturedOnDelta: ((chunk: string) => void) | undefined

    streamByokMock.mockImplementationOnce(
      (opts: { signal?: AbortSignal; onDelta?: (chunk: string) => void }) => {
        capturedSignal = opts.signal
        capturedOnDelta = opts.onDelta
        return new Promise((resolve) => {
          resolveStream = resolve
        })
      },
    )

    const controller = useByokAssistantController('byo')
    controller.localSnapshot.value = 'cached snapshot'
    const unbindLite = controller.bindView({
      getUiMode: () => 'lite',
      getRoutePath: () => '/lite',
      pushRoute: routerPushMock,
      notify: notifyMock,
    })

    controller.draft.value = '帮我分析当前隧道延迟'
    const sendPromise = controller.send()
    await flushMicrotasks()

    expect(controller.streaming.value).toBe(true)
    expect(capturedSignal?.aborted).toBe(false)

    // Unmount lite layout and mount pro layout while request is in flight
    unbindLite()
    const unbindPro = controller.bindView({
      getUiMode: () => 'pro',
      getRoutePath: () => '/local/dashboard',
      pushRoute: routerPushMock,
      notify: notifyMock,
    })

    expect(capturedSignal?.aborted).toBe(false)
    expect(controller.streaming.value).toBe(true)

    capturedOnDelta?.('延迟正常，平均 12ms。')
    resolveStream({ text: '延迟正常，平均 12ms。', toolCalls: [] })
    await sendPromise

    expect(controller.streaming.value).toBe(false)
    expect(controller.messages.value.at(-1)?.content).toContain('延迟正常，平均 12ms。')
    expect(controller.messages.value.at(-1)?.pending).toBe(false)

    unbindPro()
  })

  it('differs only in navigation and detail expansion between lite and pro modes', () => {
    const controller = useByokAssistantController('byo')

    // 1. Detail expansion: collapsed by default in lite, expanded by default in pro
    expect(controller.isTracesExpanded(0, 'lite')).toBe(false)
    expect(controller.isTracesExpanded(0, 'pro')).toBe(true)

    // Manual toggle overrides default and persists across mode switches
    controller.toggleTraces(0, 'lite')
    expect(controller.isTracesExpanded(0, 'lite')).toBe(true)
    expect(controller.isTracesExpanded(0, 'pro')).toBe(true)

    // 2. Navigation: lite blocks pro-only routes and stays on /lite
    const unbindLite = controller.bindView({
      getUiMode: () => 'lite',
      getRoutePath: () => '/lite',
      pushRoute: routerPushMock,
      notify: notifyMock,
    })
    controller.open.value = true
    controller.navigateAssistantRoute('/local/settings')
    expect(routerPushMock).not.toHaveBeenCalled()
    expect(notifyMock).toHaveBeenCalledTimes(1)
    expect(controller.open.value).toBe(true)
    unbindLite()

    // In pro mode, same navigation succeeds and closes the drawer
    const unbindPro = controller.bindView({
      getUiMode: () => 'pro',
      getRoutePath: () => '/local/dashboard',
      pushRoute: routerPushMock,
      notify: notifyMock,
    })
    controller.navigateAssistantRoute('/local/settings')
    expect(routerPushMock).toHaveBeenCalledWith('/local/settings')
    expect(controller.open.value).toBe(false)
    unbindPro()
  })

  it('strictly isolates BYO and Cloud sessions, drawers, and component setups', async () => {
    const byoDrawer = useAssistantDrawer('byo')
    const cloudDrawer = useAssistantDrawer('cloud')
    byoDrawer.value = true
    expect(cloudDrawer.value).toBe(false)

    const byo = useByokAssistantController('byo')
    const cloud = useCloudAssistantController('cloud')

    byo.draft.value = 'BYO 本地敏感问题'
    byo.messages.value.push({ role: 'user', content: 'BYO 本地消息' })

    cloud.draft.value = '云端节点状态'
    await cloud.send({ loggedIn: true, errorGenericText: 'error' })

    // Verify zero cross-contamination between BYO and Cloud
    expect(byo.messages.value).toHaveLength(1)
    expect(byo.messages.value[0]?.content).toBe('BYO 本地消息')
    expect(byo.draft.value).toBe('BYO 本地敏感问题')

    expect(cloud.messages.value).toHaveLength(2)
    expect(cloud.messages.value[0]?.content).toBe('云端节点状态')
    expect(cloud.messages.value[1]?.content).toBe('cloud ok')
    expect(streamByokMock).not.toHaveBeenCalled()
    expect(streamUserAiChatMock).toHaveBeenCalledTimes(1)

    // Both SFCs bind to their respective isolated controllers
    const localVm = (LocalByokAiAssistant as any).setup(
      { modelValue: false, uiMode: 'lite' },
      { expose: vi.fn(), emit: vi.fn() },
    )
    const cloudVm = (UserAiAssistant as any).setup(
      { modelValue: false, uiMode: 'pro' },
      { expose: vi.fn(), emit: vi.fn() },
    )
    expect(localVm.messages.value).toHaveLength(1)
    expect(cloudVm.messages.value).toHaveLength(2)
    expect(localVm.isTracesExpanded(0)).toBe(false)
    expect(cloudVm.isTracesExpanded(0)).toBe(true)
  })
})
