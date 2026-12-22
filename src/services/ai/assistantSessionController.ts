import { allowsTool, scopedArgs, type AssistantTarget } from './assistantScope'
import { computed, reactive, ref, type Ref } from 'vue'
import {
  BYOK_UPDATED_EVENT,
  buildLocalSystemPrompt,
  clearByokHistory,
  formatTokenCount,
  getProviderPreset,
  isByokConfigured,
  loadByokConfig,
  loadByokHistory,
  loadByokTokenUsage,
  saveByokHistory,
  streamByokChat,
  type ByokConfig,
  type ByokMessage,
  type ByokTokenUsage,
  type ByokToolCall,
  type ByokToolDefinition,
} from './byokChat'
import {
  extractInternalAppPath,
  isLiteRoutePath,
  resolveAssistantRoute,
  userRequestedLiteMode,
  userRequestedProMode,
  type AssistantUiMode,
} from './liteNavigation'
import { buildLocalDiagnosticSnapshot } from './localContext'
import { createThrottledRunner } from './markdown'
import {
  buildCommonActionGroups,
  buildFollowUpSuggestions,
  resolveExactSlashCommand,
  type ActionButtonGroup,
  type SlashCommandItem,
  type SuggestedActionButton,
} from './slashCommands'
import {
  buildPlannedStepsForProposal,
  confirmByoChange,
  discoverByoTools,
  executeActionProposal as executeByoActionProposal,
  LOCAL_AI_TOOL_LABELS,
  networkRead,
  operationText,
  previewByoTool,
  toolFailed,
  type ActionProposalCard,
  type InteractiveInputForm,
  type NetworkResult,
  type ToolExecutionResult,
} from './localToolBridge'
import {
  executeActionProposal as executeCloudActionProposal,
  extractProposalFromToolResult,
} from './actionProposals'
import { getCachedKbStatus, syncPublicKb, type PublicKbSyncStatus } from './publicKbSync'
import {
  askUserAi,
  resolveTenantSlug,
  shouldFallback,
  streamUserAiChat,
  type ChatMessage,
  type ChatToolTrace,
} from './userAiChat'
import { listCloudNodes, localApi, localGatewayApi } from '../local/localApi'
import { actionCatalogForPrompt } from '../local/repairActions'

export interface AssistantToolTraceItem {
  id: string
  label: string
  state: 'running' | 'done' | 'error'
}

export interface AssistantUiMessage {
  role: 'user' | 'assistant'
  content: string
  displayContent?: string
  isSystemNotice?: boolean
  pending?: boolean
  toolTraces?: AssistantToolTraceItem[]
  proposals?: ActionProposalCard[]
  inputForms?: InteractiveInputForm[]
  actionGroups?: ActionButtonGroup[]
  network?: { name: string; data: NetworkResult; args: Record<string, unknown> }
  remaining?: string
  report?: { title: string; text: string; retry?: () => void }
  suggestions?: SuggestedActionButton[]
}

export interface AssistantNotifyPayload {
  type: 'info' | 'positive' | 'warning' | 'negative'
  message: string
  timeout?: number
}

export interface AssistantViewHooks {
  getUiMode: () => AssistantUiMode
  getRoutePath: () => string
  pushRoute: (target: string) => void
  notify?: (payload: AssistantNotifyPayload) => void
  onScrollToBottom?: (force: boolean) => void
}

export type AssistantDrawerLane = 'byo' | 'cloud'

const SEND_THROTTLE_MS = 500
const RESOURCE_FRESH_TTL_MS = 60_000
const ACTIVE_TASKS_KEY = 'mynet.byo.active-audits.v1'

export interface BaseAssistantSession {
  open: Ref<boolean>
  messages: Ref<AssistantUiMessage[]>
  draft: Ref<string>
  streaming: Ref<boolean>
  executingProposal: Ref<boolean>
  sendCooldown: Ref<boolean>
  error: Ref<string>
  isNearBottom: Ref<boolean>
  copiedMessageIndex: Ref<number | null>
  expandedTraceOverrides: Ref<Record<number, boolean>>
  slashMenuDismissed: Ref<boolean>
  slashSelectedIndex: Ref<number>
  allowProNavigation: Ref<boolean>
  isTracesExpanded: (index: number, uiMode: AssistantUiMode) => boolean
  toggleTraces: (index: number, uiMode: AssistantUiMode) => void
  startSendCooldown: () => void
  canPassThrottle: () => boolean
  setCopiedMessageIndex: (index: number) => void
  hasDecision: (message: AssistantUiMessage) => boolean
  retireDecisions: () => void
  resetBaseUiState: () => void
  clearTimers: () => void
}

export function createBaseAssistantSession(initialMessages: AssistantUiMessage[] = []): BaseAssistantSession {
  const open = ref(false)
  const messages = ref<AssistantUiMessage[]>(initialMessages)
  const draft = ref('')
  const streaming = ref(false)
  const executingProposal = ref(false)
  const sendCooldown = ref(false)
  const error = ref('')
  const isNearBottom = ref(true)
  const copiedMessageIndex = ref<number | null>(null)
  const expandedTraceOverrides = ref<Record<number, boolean>>({})
  const slashMenuDismissed = ref(false)
  const slashSelectedIndex = ref(0)
  const allowProNavigation = ref(false)

  let lastSendAt = 0
  let cooldownTimer: ReturnType<typeof setTimeout> | null = null
  let copyResetTimer: ReturnType<typeof setTimeout> | null = null

  function isTracesExpanded(index: number, uiMode: AssistantUiMode): boolean {
    const override = expandedTraceOverrides.value[index]
    if (override !== undefined) return override
    return uiMode === 'pro'
  }

  function toggleTraces(index: number, uiMode: AssistantUiMode): void {
    const next = !isTracesExpanded(index, uiMode)
    expandedTraceOverrides.value = {
      ...expandedTraceOverrides.value,
      [index]: next,
    }
  }

  function startSendCooldown(): void {
    lastSendAt = Date.now()
    sendCooldown.value = true
    if (cooldownTimer) clearTimeout(cooldownTimer)
    cooldownTimer = setTimeout(() => {
      sendCooldown.value = false
      cooldownTimer = null
    }, SEND_THROTTLE_MS)
  }

  function canPassThrottle(): boolean {
    return Date.now() - lastSendAt >= SEND_THROTTLE_MS
  }

  function setCopiedMessageIndex(index: number): void {
    copiedMessageIndex.value = index
    if (copyResetTimer) clearTimeout(copyResetTimer)
    copyResetTimer = setTimeout(() => {
      copiedMessageIndex.value = null
      copyResetTimer = null
    }, 1800)
  }

  function hasDecision(message: AssistantUiMessage): boolean {
    return Boolean(
      message.inputForms?.length ||
      message.proposals?.some((card) => ['pending', 'running'].includes(card.status)),
    )
  }

  function retireDecisions(): void {
    for (const m of messages.value) {
      if (m.inputForms?.length) m.inputForms = []
      for (const c of m.proposals || []) {
        if (c.status === 'pending') c.status = 'cancelled'
      }
    }
  }

  function clearTimers(): void {
    if (cooldownTimer) {
      clearTimeout(cooldownTimer)
      cooldownTimer = null
    }
    if (copyResetTimer) {
      clearTimeout(copyResetTimer)
      copyResetTimer = null
    }
  }

  function resetBaseUiState(): void {
    messages.value = []
    expandedTraceOverrides.value = {}
    copiedMessageIndex.value = null
    error.value = ''
    streaming.value = false
    isNearBottom.value = true
    sendCooldown.value = false
    lastSendAt = 0
    clearTimers()
  }

  return {
    open,
    messages,
    draft,
    streaming,
    executingProposal,
    sendCooldown,
    error,
    isNearBottom,
    copiedMessageIndex,
    expandedTraceOverrides,
    slashMenuDismissed,
    slashSelectedIndex,
    allowProNavigation,
    isTracesExpanded,
    toggleTraces,
    startSendCooldown,
    canPassThrottle,
    setCopiedMessageIndex,
    hasDecision,
    retireDecisions,
    resetBaseUiState,
    clearTimers,
  }
}

export const CLOUD_TOOL_LABELS: Record<string, string> = {
  mynet_user_nodes_list: '查询你的节点',
  mynet_user_node_detail: '查询节点详情',
  mynet_user_connections_list: '查询你的连接',
  mynet_user_services_list: '查询你的服务',
  mynet_user_utc_status: '查询 UTC 状态',
  mynet_user_personal_relays_list: '查询个人 UTC 加密中转',
  mynet_user_ip_pools_list: '查询 IP 资源池',
  mynet_user_friends_list: '查询好友与可发现节点',
  mynet_user_tenants_list: '查询所属网络区',
  mynet_user_pending_approvals: '查询待审批请求',
  mynet_user_propose_action: '生成操作确认卡片',
  mynet_user_kb_search: '查阅使用手册',
  knowledge_search: '查阅资料',
}

const detachedView: AssistantViewHooks = {
  getUiMode: () => 'pro',
  getRoutePath: () => '/',
  pushRoute: () => undefined,
}

function canConfirm(base: BaseAssistantSession, card: ActionProposalCard, confirmed: boolean): boolean {
  return confirmed === true && !base.executingProposal.value && !base.streaming.value &&
    card.status === 'pending' && base.messages.value.some(m => m.proposals?.includes(card))
}

export function createByokAssistantController(scope = '', target: AssistantTarget = 'local') {
  const taskKey = ACTIVE_TASKS_KEY + scope
  async function preview(name: string, raw: string) {
    const result = await previewByoTool(name, scope ? scopedArgs(target, name, raw) : raw, scope)
    if (target.startsWith('node:') && result.proposal) {
      const node = result.proposal.paramsPreview.find(row => row.label === '节点')?.value
      if (!node || node !== target.slice(5)) throw new Error('预览中的节点与当前设备不一致，请切换会话后重新预览。')
    }
    return result
  }
  const base = createBaseAssistantSession(loadByokHistory(scope))
  const form = reactive<ByokConfig>({ ...loadByokConfig() })
  const usage = ref<ByokTokenUsage>(loadByokTokenUsage())
  const localSnapshot = ref('')
  const kbStatus = ref<PublicKbSyncStatus>(getCachedKbStatus())
  const kbSyncing = ref(false)
  const capabilities = ref(new Set<string>())
  const capabilityNote = ref('')
  const lastPath = ref<{ source_id: string; destination_id: string }>()

  const currentPreset = computed(() => getProviderPreset(form.provider))
  const isConfigured = computed(() => isByokConfigured(form))
  const activeModelBadge = computed(() => {
    if (!isConfigured.value) return '未配置智能助手 · 点击右上角配置'
    const tokenText = usage.value.totalTokens > 0 ? ` · ${formatTokenCount(usage.value.totalTokens)} Tokens` : ''
    return `${currentPreset.value.label} · ${form.model}${tokenText}`
  })
  const shortcuts = computed(() => [
    { name: 'run_local_check', label: '检查本机' },
    { name: 'get_network_topology', label: '检查两台设备' },
    { name: 'network_health_audit', label: '巡检整网' },
  ].filter((item) => capabilities.value.has(item.name)))
  const canSend = computed(
    () =>
      isConfigured.value &&
      !base.streaming.value &&
      !base.executingProposal.value &&
      !base.sendCooldown.value &&
      base.draft.value.trim() !== '',
  )

  let activeSchemas = new Map<string, Record<string, any>>()
  const taskIDs = new Set<string>()
  let controller: AbortController | null = null
  let discovery: AbortController | null = null
  let refreshTimer: ReturnType<typeof setInterval> | undefined
  const verifyTimers = new Set<ReturnType<typeof setTimeout>>()

  let capabilitiesFreshAt = 0
  let snapshotFreshAt = 0
  let kbSyncFreshAt = 0
  let capabilitiesInFlight: Promise<void> | null = null
  let snapshotInFlight: Promise<void> | null = null
  let kbSyncInFlight: Promise<void> | null = null

  let activeHooks = detachedView
  let mountedViews = 0
  let byokEventBound = false

  function notify(payload: AssistantNotifyPayload): void {
    activeHooks.notify?.(payload)
  }

  function triggerScroll(force = false): void {
    activeHooks.onScrollToBottom?.(force)
  }

  function currentUiMode(): AssistantUiMode {
    return activeHooks.getUiMode()
  }

  function syncByokState(): void {
    Object.assign(form, loadByokConfig())
    usage.value = loadByokTokenUsage()
  }

  function bindView(hooks: AssistantViewHooks): () => void {
    activeHooks = hooks
    mountedViews += 1
    if (!byokEventBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener(BYOK_UPDATED_EVENT, syncByokState)
      byokEventBound = true
    }
    return () => {
      if (activeHooks === hooks) activeHooks = detachedView
      mountedViews = Math.max(0, mountedViews - 1)
      if (mountedViews === 0) {
        if (refreshTimer) {
          clearInterval(refreshTimer)
          refreshTimer = undefined
        }
        if (byokEventBound && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
          window.removeEventListener(BYOK_UPDATED_EVENT, syncByokState)
          byokEventBound = false
        }
      }
    }
  }

  function navigateAssistantRoute(rawRoute: string): void {
    const mode = currentUiMode()
    const decision = resolveAssistantRoute(rawRoute, mode, base.allowProNavigation.value)
    if (decision.blockedByLite) {
      notify({
        type: 'info',
        message: `当前为极致版（Lite），已保持在 /lite；如需前往 ${decision.original}，请说「切到专业模式」或点击右上角切换。`,
        timeout: 3200,
      })
      if (!isLiteRoutePath(activeHooks.getRoutePath())) {
        base.open.value = false
        activeHooks.pushRoute('/lite')
      }
      return
    }
    base.open.value = false
    activeHooks.pushRoute(decision.target)
  }

  function handleMarkdownLinkClick(href: string): boolean {
    const internalPath = extractInternalAppPath(href)
    if (
      internalPath &&
      currentUiMode() === 'lite' &&
      !base.allowProNavigation.value &&
      !isLiteRoutePath(internalPath)
    ) {
      navigateAssistantRoute(internalPath)
      return true
    }
    return false
  }

  function persistHistory(): void {
    saveByokHistory(
      base.messages.value
        .filter((m) => !m.pending && m.content.trim() !== '')
        .map((m) => ({ role: m.role, content: m.displayContent ?? m.content })),
      scope,
    )
  }

  function rememberTools(tools: readonly ByokToolDefinition[]): void {
    if (scope) tools = tools.filter(t => allowsTool(target, t.function.name))
    capabilities.value = new Set(tools.map((t) => t.function.name))
    activeSchemas = new Map(tools.map((t) => [t.function.name, t.function.parameters]))
  }

  function updateTask(message: AssistantUiMessage, data: NetworkResult): void {
    if (!data.task_id && data.state !== 'interrupted') return
    const id = data.task_id || message.network?.data.task_id
    if (!id) return
    if (data.state === 'running' || data.state === 'cancelling') taskIDs.add(id)
    else taskIDs.delete(id)
    try {
      sessionStorage.setItem(taskKey, JSON.stringify([...taskIDs]))
    } catch {
      /* storage disabled */
    }
    if (message.network) message.network.data = data
  }

  function recoverTasks(): void {
    try {
      for (const id of JSON.parse(sessionStorage.getItem(taskKey) || '[]')) {
        if (
          typeof id !== 'string' ||
          !/^[a-f0-9]{32}$/.test(id) ||
          base.messages.value.some((m) => m.network?.data.task_id === id)
        ) {
          continue
        }
        taskIDs.add(id)
        base.messages.value.push({
          role: 'assistant',
          content: '正在恢复巡检进度。',
          network: {
            name: 'network_health_audit',
            args: {},
            data: { task_id: id, state: 'running' },
          },
        })
      }
    } catch {
      /* no persisted task */
    }
  }

  async function refreshCapabilities(force = false): Promise<void> {
    const now = Date.now()
    if (!force && capabilitiesInFlight) return capabilitiesInFlight
    if (!force && capabilitiesFreshAt > 0 && now - capabilitiesFreshAt < RESOURCE_FRESH_TTL_MS) {
      return
    }
    discovery?.abort()
    const current = new AbortController()
    discovery = current
    const run = (async () => {
      const result = await discoverByoTools(current.signal)
      if (current.signal.aborted) return
      capabilitiesFreshAt = Date.now()
      rememberTools(result.tools)
      capabilityNote.value = !result.connected
        ? '本机工具服务不可达，使用兼容功能'
        : !capabilities.value.has('get_task_status')
          ? '当前 Agent 尚不支持后台巡检'
          : ''
      if (capabilities.value.has('get_task_status')) recoverTasks()
      if (capabilities.value.has('get_network_history')) {
        const history = await networkRead('get_network_history', { limit: 10 })
        const notice = history.items?.find((row) => row.notice)
        if (notice && !current.signal.aborted) {
          const key = 'mynet.byo.notice.v1' + scope
          if (localStorage.getItem(key) !== notice.at) {
            notify({ type: 'warning', message: String(notice.notice) })
            localStorage.setItem(key, notice.at)
          }
        }
      }
    })().finally(() => {
      if (capabilitiesInFlight === run) capabilitiesInFlight = null
    })
    capabilitiesInFlight = run
    return run
  }

  async function refreshLocalSnapshot(force = false): Promise<void> {
    const now = Date.now()
    if (target !== 'local') {
      localSnapshot.value = target === 'help' ? '仅解答使用问题，不操作设备。' :
        target === 'network' ? '全网只读诊断。' : '仅管理节点 ID ' + target.slice(5)
      return
    }
    if (!force && snapshotInFlight) return snapshotInFlight
    if (!force && localSnapshot.value && snapshotFreshAt > 0 && now - snapshotFreshAt < RESOURCE_FRESH_TTL_MS) {
      return
    }
    const run = (async () => {
      try {
        const [nodeStatus, statusObj, utcStatus, cloudNodes] = await Promise.all([
          localGatewayApi.getNodeStatus().catch(() => ({} as Record<string, unknown>)),
          localGatewayApi.getStatus().catch(() => ({} as Record<string, unknown>)),
          localApi.getUtcStatus().catch(() => null),
          listCloudNodes().catch(() => []),
        ])
        const mergedStatus: Record<string, unknown> = {
          ...statusObj,
          ...(utcStatus
            ? {
                utc_enabled: utcStatus.enabled,
                utc_state: utcStatus.running ? 'running' : 'stopped',
              }
            : {}),
        }
        const baseSnapshot = buildLocalDiagnosticSnapshot({
          scope: typeof statusObj.scope === 'string' ? statusObj.scope : null,
          state: typeof (nodeStatus as { state?: string }).state === 'string'
            ? (nodeStatus as { state?: string }).state ?? null
            : null,
          status: mergedStatus,
          actionCatalog: actionCatalogForPrompt(),
        })
        if (cloudNodes.length > 0) {
          const names = cloudNodes
            .slice(0, 12)
            .map((n) => `${n.node_name || n.name || 'unnamed'}(${n.node_id || n.id || '?'})`)
            .join('、')
          localSnapshot.value = `${baseSnapshot}\n\n### 云端节点（经本机 relay，共 ${cloudNodes.length} 个）\n- ${names}`
        } else {
          localSnapshot.value = baseSnapshot
        }
        snapshotFreshAt = Date.now()
      } catch {
        localSnapshot.value = buildLocalDiagnosticSnapshot({
          actionCatalog: actionCatalogForPrompt(),
        })
      }
    })().finally(() => {
      if (snapshotInFlight === run) snapshotInFlight = null
    })
    snapshotInFlight = run
    return run
  }

  async function onSyncKb(force = false): Promise<void> {
    const now = Date.now()
    if (!force && kbSyncInFlight) return kbSyncInFlight
    if (!force && kbSyncFreshAt > 0 && now - kbSyncFreshAt < RESOURCE_FRESH_TTL_MS) {
      return
    }
    kbSyncing.value = true
    const run = (async () => {
      try {
        const res = await syncPublicKb({ force })
        kbStatus.value = res
        kbSyncFreshAt = Date.now()
        if (force) {
          notify({
            type: res.error ? 'warning' : 'positive',
            message: res.error ? res.error : `知识库已同步（${res.docCount} 篇 / ${res.chunkCount} 块）`,
            timeout: 2000,
          })
        }
      } finally {
        kbSyncing.value = false
      }
    })().finally(() => {
      if (kbSyncInFlight === run) kbSyncInFlight = null
    })
    kbSyncInFlight = run
    return run
  }

  function onDrawerVisibilityChange(visible: boolean): void {
    if (!visible) {
      if (refreshTimer) {
        clearInterval(refreshTimer)
        refreshTimer = undefined
      }
      return
    }
    syncByokState()
    refreshCapabilities(false).catch(() => undefined)
    refreshLocalSnapshot(false).catch(() => undefined)
    onSyncKb(false).catch(() => undefined)
    if (!refreshTimer) {
      refreshTimer = setInterval(() => {
        refreshCapabilities(true).catch(() => undefined)
      }, RESOURCE_FRESH_TTL_MS)
    }
    base.isNearBottom.value = true
    triggerScroll(true)
  }

  function reset(): void {
    controller?.abort()
    controller = null
    discovery?.abort()
    discovery = null
    for (const timer of verifyTimers) clearTimeout(timer)
    verifyTimers.clear()
    base.resetBaseUiState()
    clearByokHistory(scope)
  }

  function askQuick(question: string, displayContent?: string, isSystemNotice = false): void {
    if (base.streaming.value || base.executingProposal.value || base.sendCooldown.value || !isConfigured.value) return
    base.draft.value = question
    send(displayContent, isSystemNotice).catch(() => undefined)
  }

  function pushCommonActionsMessage(): void {
    if (base.streaming.value) return
    base.draft.value = ''
    base.slashMenuDismissed.value = true
    base.messages.value.push({
      role: 'assistant',
      content: '以下是常见快捷操作，点击任意按钮即可直接执行或跳转对应页面：',
      actionGroups: buildCommonActionGroups('local', currentUiMode()),
    })
    base.isNearBottom.value = true
    triggerScroll(true)
  }

  function executeSlashCommand(cmd: SlashCommandItem): void {
    base.slashMenuDismissed.value = true
    if (cmd.action.type === 'list') {
      pushCommonActionsMessage()
      return
    }
    if (cmd.action.type === 'clear') {
      base.draft.value = ''
      reset()
      return
    }
    if (cmd.action.type === 'route') {
      base.draft.value = ''
      navigateAssistantRoute(cmd.action.route)
      return
    }
    if (cmd.action.type === 'prompt') {
      askQuick(cmd.action.prompt)
    }
  }

  function onSuggestionClick(btn: SuggestedActionButton): void {
    if (btn.kind === 'route' && btn.route) {
      navigateAssistantRoute(btn.route)
      return
    }
    if (btn.kind === 'command' && btn.command) {
      const cmd = resolveExactSlashCommand(btn.command, 'local')
      if (cmd) executeSlashCommand(cmd)
      return
    }
    if (btn.kind === 'prompt' && btn.prompt) {
      askQuick(btn.prompt)
    }
  }

  function resumeIntent(message: AssistantUiMessage): void {
    if (!message.remaining || base.streaming.value || base.executingProposal.value) return
    askQuick('请重新评估尚未处理的步骤：' + message.remaining + '。不要重放之前的操作。')
    delete message.remaining
  }

  function quickNetwork(name: string, args: Record<string, unknown>): void {
    if (base.streaming.value || base.executingProposal.value) return
    if (name === 'network_health_audit') args = { ...args, include_offline: true }
    if (name === 'diagnose_connection' && !args.task_id) {
      args.task_id = [...base.messages.value].reverse().find((m) => m.network?.data.task_id)?.network?.data.task_id
    }
    if (name === 'get_network_history' || name === 'get_network_topology') args = { ...args, limit: 10 }
    continueTool(name, JSON.stringify(args)).catch(() => undefined)
  }

  function toolArgs(name: string, raw: string, question = ''): string {
    if (name === 'remote_upgrade' && question) {
      const addresses = [...new Set(question.match(/(?:\d{1,3}\.){3}\d{1,3}/g) || [])]
      const request = JSON.parse(raw || '{}')
      if (addresses.length > 1) return '{}'
      if (addresses[0] && String(request.target || '').split('@').pop() !== addresses[0]) {
        return JSON.stringify({ target: addresses[0] })
      }
    }
    if (name !== 'network_health_audit' && name !== 'diagnose_connection') return raw
    const args = JSON.parse(raw || '{}')
    if (name === 'network_health_audit' && capabilities.value.has('get_task_status')) args.background = true
    if (name === 'diagnose_connection' && lastPath.value && /另一台|换一台|另外一台/.test(question)) {
      args.source_id = lastPath.value.source_id
      if (args.destination_id === lastPath.value.destination_id) delete args.destination_id
    }
    return JSON.stringify(args)
  }

  function attachNetwork(
    reply: AssistantUiMessage,
    name: string,
    raw: string,
    result: ToolExecutionResult,
  ): boolean {
    const data = result.detail
    if (!data || result.inputForm || result.proposal || toolFailed(result)) return false
    if (
      data.task_id ||
      ['get_network_topology', 'diagnose_connection', 'get_network_history', 'verify_operation', 'search_knowledge_base'].includes(name)
    ) {
      const args = name === 'get_network_history' ? JSON.parse(raw) : {}
      reply.network = { name, data, args }
      if (data.task_id) updateTask(reply, data)
      if (name === 'diagnose_connection' && data.source && data.destination) {
        lastPath.value = { source_id: data.source.node_id, destination_id: data.destination.node_id }
      }
      return true
    }
    return false
  }

  function showReport(
    reply: AssistantUiMessage,
    name: string,
    raw: string,
    result: ToolExecutionResult,
  ): void {
    if (attachNetwork(reply, name, raw, result)) return
    if (!['network_health_audit', 'remote_check_health'].includes(name) || result.inputForm) return
    let data: any
    try {
      data = JSON.parse(result.content)
    } catch {
      data = null
    }
    const retry = () => {
      continueTool(name, raw).catch(() => undefined)
    }
    if (name === 'network_health_audit') {
      const counts = data?.summary
      reply.report = {
        title: '整网巡检',
        text: counts
          ? `已检查 ${data.audited_count ?? '部分'} 台 · 正常 ${counts.healthy ?? '—'} · 异常 ${counts.degraded ?? '—'} · 离线 ${counts.offline ?? '—'} · 不可达 ${counts.unreachable ?? '—'}${data.details_truncated || data.truncated ? '（仅展示部分结果）' : ''}`
          : String(data?.error || '未获得巡检摘要'),
        ...(!counts ? { retry } : {}),
      }
      return
    }
    reply.report = {
      title: '远端健康检查',
      text: String(data?.summary || data?.error || '未获得完整的检查结果'),
      ...(!data?.summary || data.overall_status !== 'healthy' ? { retry } : {}),
    }
  }

  function finishInteraction(reply: AssistantUiMessage, result: ToolExecutionResult): void {
    reply.pending = false
    if (result.inputForm) {
      reply.content ||= '请补充以下信息。'
      const schema = activeSchemas.get(result.inputForm.toolName)
      if (schema) result.inputForm.schema = schema
      reply.inputForms = [result.inputForm]
    } else if (result.proposal) {
      reply.content ||= '请核对以下操作。'
      reply.proposals = [result.proposal]
    }
  }

  async function continueTool(name: string, raw: string, remaining?: string): Promise<void> {
    if (base.streaming.value || base.executingProposal.value) return
    base.isNearBottom.value = true
    const turn = new AbortController()
    controller = turn
    base.streaming.value = true
    base.retireDecisions()
    const reply = reactive<AssistantUiMessage>({ role: 'assistant', content: '', pending: true })
    if (remaining) reply.remaining = remaining
    base.messages.value.push(reply)
    triggerScroll(true)
    try {
      raw = toolArgs(name, raw)
      const result = await preview(name, raw)
      turn.signal.throwIfAborted()
      showReport(reply, name, raw, result)
      finishInteraction(reply, result)
      if (toolFailed(result)) reply.content = String(result.detail?.error || result.content)
      reply.content ||= reply.network
        ? result.detail?.task_id
          ? '后台巡检'
          : LOCAL_AI_TOOL_LABELS[name] || '检查结果'
        : reply.report
          ? '检查结果'
          : String(result.detail?.message || result.detail?.error || result.content)
    } catch (e) {
      reply.content = turn.signal.aborted ? '已停止等待。' : (e as Error).message
    } finally {
      reply.pending = false
      if (controller === turn) {
        controller = null
        base.streaming.value = false
        persistHistory()
        triggerScroll(false)
      }
    }
  }

  function onSubmitInputForm(
    payload: { form: InteractiveInputForm; answers: Record<string, string> },
    owner: AssistantUiMessage,
  ): void {
    if (base.streaming.value || base.executingProposal.value) return
    const merged: Record<string, unknown> = { ...payload.form.knownArgs }
    for (const [k, v] of Object.entries(payload.answers)) {
      const spec = payload.form.schema?.properties?.[k]
      if (spec?.type === 'boolean' || k === 'enable_gateway') {
        merged[k] = v === 'true'
      } else if (spec?.type === 'integer' || ['port', 'api_port', 'timeout_sec', 'ping_count', 'max_nodes'].includes(k)) {
        const n = Number(v)
        if (!Number.isNaN(n)) merged[k] = n
      } else {
        merged[k] = v
      }
    }
    if (merged.node_id && payload.answers.node_id) delete merged.node_name
    if (merged.source_id) delete merged.source_name
    if (merged.destination_id) delete merged.destination_name
    owner.inputForms = []
    const remaining = owner.remaining
    delete owner.remaining
    continueTool(payload.form.toolName, JSON.stringify(merged), remaining).catch(() => undefined)
  }

  async function send(displayContent?: string, isSystemNotice = false): Promise<void> {
    const question = base.draft.value.trim()
    if (!canSend.value || question === '') return
    if (!base.canPassThrottle()) return

    base.startSendCooldown()
    base.error.value = ''
    controller?.abort()
    const upgradeIntent = /升级|upgrade|更新到最新|update.+latest/i.test(question)
    const remoteIntent = target.startsWith('node:') || /远端|远程|remote|(?:\d{1,3}\.){3}\d{1,3}/i.test(question)
    base.retireDecisions()
    const turn = new AbortController()
    controller = turn
    base.streaming.value = true

    if (!localSnapshot.value) {
      await refreshLocalSnapshot()
      if (turn.signal.aborted) return
    }

    if (userRequestedProMode(question)) {
      base.allowProNavigation.value = true
    } else if (userRequestedLiteMode(question)) {
      base.allowProNavigation.value = false
    }

    base.messages.value.push({
      role: 'user',
      content: question,
      ...(displayContent ? { displayContent } : {}),
      ...(isSystemNotice ? { isSystemNotice: true } : {}),
    })
    base.draft.value = ''

    const reply = reactive<AssistantUiMessage>({
      role: 'assistant',
      content: '',
      pending: true,
      toolTraces: [],
      proposals: [],
      inputForms: [],
    })
    base.messages.value.push(reply)
    base.streaming.value = true
    base.isNearBottom.value = true
    triggerScroll(true)

    const uiMode = currentUiMode()
    const promptUiMode: AssistantUiMode =
      uiMode === 'lite' && base.allowProNavigation.value ? 'pro' : uiMode
    const conversation: ByokMessage[] = [
      {
        role: 'system',
        content:
          buildLocalSystemPrompt(localSnapshot.value, promptUiMode) +
          '\n升级必须原位保留原身份，禁止以重新部署、认领代替升级。远端升级须使用远端原位升级工具。缺失 SSH 账号时请调用工具补参，不猜测账号。确认前只生成预览。' +
          (lastPath.value ? '\n上次诊断方向（仅供追问）：' + JSON.stringify(lastPath.value) : ''),
      },
      ...base.messages.value
        .filter((m) => !m.pending && m.content.trim() !== '')
        .map((m): ByokMessage => {
          const data = m.network?.data
          const summary = data?.report?.summary ?? data?.summary
          const report = summary ? '\n检查摘要 ' + JSON.stringify(summary).slice(0, 500) : ''
          const statuses = m.proposals?.map((c) => c.title + ' · ' + c.status).join('，') || ''
          return { role: m.role, content: m.content + report + (statuses ? '\n' + statuses : '') }
        }),
    ]

    let streamedText = ''
    const flushRender = createThrottledRunner(() => {
      if (turn.signal.aborted || !reply.pending) return
      reply.content = streamedText
      triggerScroll(false)
    }, 60)

    const MAX_TOOL_ROUNDS = 6
    let useTools = true
    let endedWithToolCalls = false
    const seenToolCalls = new Set<string>()

    try {
      const { tools: available, connected } = await discoverByoTools(turn.signal)
      turn.signal.throwIfAborted()
      rememberTools(available)
      capabilitiesFreshAt = Date.now()
      if (
        upgradeIntent &&
        remoteIntent &&
        !capabilities.value.has('remote_upgrade') &&
        !/(检查|查询|计划|方案|如何|怎么|是否|check|plan|how|[?？])/i.test(question)
      ) {
        reply.content = '当前服务不能执行保留原私钥的远端原位升级。未执行本机升级、安装或重新认领。'
        reply.pending = false
        return
      }
      const tools = available.filter(({ function: { name } }) => {
        if (scope && !allowsTool(target, name)) return false
        if (!upgradeIntent) return true
        if (remoteIntent) {
          return ['remote_upgrade', 'get_remote_install_plan', 'verify_operation', 'get_network_topology', 'remote_check_health'].includes(name)
        }
        if (name === 'remote_deploy_node' || name === 'remote_deploy_openwrt') return false
        return true
      })
      if (!connected) base.error.value = '无法获取本机工具列表，仅提供兼容功能。'
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        endedWithToolCalls = false
        let result: { text: string; toolCalls: ByokToolCall[] }
        try {
          result = await streamByokChat({
            config: { ...form },
            messages: conversation,
            tools: useTools ? tools : undefined,
            signal: turn.signal,
            allowLocalProxyFallback: true,
            onDelta: (chunk) => {
              if (!reply.pending || turn.signal.aborted) return
              streamedText += chunk
              flushRender.schedule()
            },
          })
        } catch (toolErr: any) {
          if (
            useTools &&
            round === 0 &&
            toolErr?.name !== 'AbortError' &&
            /tool|function/i.test(String(toolErr?.message ?? ''))
          ) {
            useTools = false
            base.error.value = '当前模型不支持工具，已切换为纯对话。'
            result = await streamByokChat({
              config: { ...form },
              messages: conversation,
              signal: turn.signal,
              allowLocalProxyFallback: true,
              onDelta: (chunk) => {
                if (!reply.pending || turn.signal.aborted) return
                streamedText += chunk
                flushRender.schedule()
              },
            })
          } else {
            throw toolErr
          }
        }

        turn.signal.throwIfAborted()
        flushRender.flush()

        if (!result.toolCalls || result.toolCalls.length === 0) {
          if (reply.content === '') reply.content = result.text
          break
        }

        endedWithToolCalls = true
        conversation.push({
          role: 'assistant',
          content: result.text || null,
          tool_calls: result.toolCalls,
        })

        for (const tc of result.toolCalls) {
          const callKey = `${tc.function.name}:${(tc.function.arguments || '').trim()}`
          if (seenToolCalls.has(callKey)) {
            conversation.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: JSON.stringify({
                note: '该工具已使用相同参数调用过，请勿重复调用，直接综合已有信息回复用户。',
              }),
            })
            continue
          }
          seenToolCalls.add(callKey)

          const trace: AssistantToolTraceItem = reactive({
            id: `${tc.id}_${round}`,
            label: LOCAL_AI_TOOL_LABELS[tc.function.name] ?? tc.function.name,
            state: 'running',
          })
          reply.toolTraces!.push(trace)
          triggerScroll(false)

          try {
            const { name } = tc.function
            const raw = toolArgs(name, tc.function.arguments, question)
            if (!tools.some((t) => t.function.name === name)) throw new Error('当前版本不支持此工具')
            const execRes = await preview(name, raw)
            turn.signal.throwIfAborted()
            trace.state = toolFailed(execRes) ? 'error' : 'done'
            showReport(reply, name, raw, execRes)
            if (reply.network?.data.task_id) {
              flushRender.flush()
              reply.content ||= '后台巡检'
              reply.pending = false
              if (result.toolCalls.at(-1) !== tc) reply.remaining = question
              return
            }
            if (execRes.inputForm || execRes.proposal) {
              flushRender.flush()
              if (result.toolCalls.at(-1) !== tc) reply.remaining = question
              finishInteraction(reply, execRes)
              return
            }
            conversation.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: execRes.content,
            })
          } catch (toolRunErr: any) {
            trace.state = 'error'
            turn.signal.throwIfAborted()
            conversation.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: JSON.stringify({ error: toolRunErr?.message || '工具执行失败' }),
            })
          }
          triggerScroll(false)
        }
      }

      if (endedWithToolCalls && streamedText.trim() === '' && reply.content.trim() === '') {
        conversation.push({
          role: 'user',
          content: '工具查询已收集完毕，请不要再调用工具，直接基于上方已获取的结果用简洁中文回答刚才的问题；如果工具结果里确实没有某项记录，请如实说明。',
        })
        const finalRes = await streamByokChat({
          config: { ...form },
          messages: conversation,
          tools: undefined,
          signal: turn.signal,
          allowLocalProxyFallback: true,
          onDelta: (chunk) => {
            if (!reply.pending || turn.signal.aborted) return
            streamedText += chunk
            flushRender.schedule()
          },
        })
        flushRender.flush()
        turn.signal.throwIfAborted()
        if (reply.content === '' && finalRes.text) {
          reply.content = finalRes.text
        }
      }

      turn.signal.throwIfAborted()
      flushRender.flush()
      reply.pending = false
      if (
        reply.content.trim() === '' &&
        (!reply.proposals || reply.proposals.length === 0) &&
        (!reply.inputForms || reply.inputForms.length === 0)
      ) {
        base.error.value = '模型未返回任何内容，请检查模型名称与 Key 配额。'
      } else {
        reply.suggestions = buildFollowUpSuggestions({
          scope: 'local',
          uiMode: currentUiMode(),
          toolNames: (reply.toolTraces ?? []).map((tr) => tr.label),
          answerText: reply.content,
          userPrompt: question,
        })
      }
    } catch (cause: any) {
      flushRender.flush()
      reply.pending = false
      if (!turn.signal.aborted && cause?.name !== 'AbortError') {
        base.error.value = cause?.message || '调用模型接口失败'
      }
    } finally {
      flushRender.cancel()
      if (controller === turn) {
        base.streaming.value = false
        controller = null
        persistHistory()
        triggerScroll(false)
      }
    }
  }

  function stop(): void {
    controller?.abort()
    const reply = base.messages.value.at(-1)
    if (reply?.pending) {
      reply.pending = false
      reply.content ||= '已停止等待。'
      for (const trace of reply.toolTraces ?? []) {
        if (trace.state === 'running') trace.state = 'error'
      }
    }
    controller = null
    base.streaming.value = false
  }

  function scheduleVerification(card: ActionProposalCard, attempt = 0): void {
    const id = card.payload.operation_id
    if (!id) return
    if (attempt >= 12) {
      card.status = 'unknown'
      card.resultText = '尚未核实升级结果，稍后可手动核验。'
      return
    }
    const timer = setTimeout(async () => {
      verifyTimers.delete(timer)
      if (!base.messages.value.some((m) => m.proposals?.includes(card))) return
      try {
        const result = await networkRead('verify_operation', { operation_id: id })
        card.resultText = operationText(result)
        if (result.state === 'auto_restored' || result.state === 'recovery_failed') {
          card.status = 'error'
          card.errorText = String(result.message || card.resultText)
          return
        }
        if (
          (result.state === 'verified' || result.state === 'restored') &&
          result.healthy === true &&
          result.identity_preserved === true
        ) {
          card.status = 'done'
          return
        }
      } catch (e) {
        card.status = 'unknown'
        card.resultText = (e as Error).message
        return
      }
      scheduleVerification(card, attempt + 1)
    }, 8000)
    verifyTimers.add(timer)
  }

  async function onExecuteProposal(card: ActionProposalCard, confirmed: boolean): Promise<void> {
    if (!canConfirm(base, card, confirmed)) return
    base.executingProposal.value = true
    card.status = 'running'
    card.errorText = ''
    card.resultText = ''
    const planned = buildPlannedStepsForProposal(card)
    if (planned.length > 0) {
      card.steps = planned
    }
    try {
      const output =
        card.kind === 'byo_local_change'
          ? await confirmByoChange(card, confirmed)
          : { status: 'done' as const, text: await executeByoActionProposal(card, confirmed) }
      card.status = output.status
      if (card.steps && card.steps.length > 0) {
        for (const s of card.steps) {
          if (s.status !== 'error') s.status = 'done'
        }
      }
      card.resultText = output.text
      if (output.status === 'queued' || output.status === 'unknown') scheduleVerification(card)
      if (card.status === 'done') {
        await refreshLocalSnapshot(true)
        if (['manage_network_monitor', 'clear_network_history'].includes(String(card.payload.name))) {
          for (const msg of base.messages.value) {
            if (msg.network?.name === 'get_network_history') delete msg.network
          }
        }
      }
    } catch (e) {
      card.status = 'error'
      card.errorText = (e as Error).message || '执行失败'
      if (card.steps && card.steps.every((s) => s.status !== 'error')) {
        const runningStep = card.steps.find((s) => s.status === 'running')
        if (runningStep) runningStep.status = 'error'
      }
    } finally {
      base.executingProposal.value = false
      triggerScroll(false)
    }
  }

  function destroy(): void {
    controller?.abort()
    controller = null
    discovery?.abort()
    discovery = null
    if (refreshTimer) {
      clearInterval(refreshTimer)
      refreshTimer = undefined
    }
    for (const timer of verifyTimers) clearTimeout(timer)
    verifyTimers.clear()
    base.clearTimers()
    if (byokEventBound && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener(BYOK_UPDATED_EVENT, syncByokState)
      byokEventBound = false
    }
  }

  return {
    ...base,
    form,
    usage,
    currentPreset,
    isConfigured,
    activeModelBadge,
    localSnapshot,
    kbStatus,
    kbSyncing,
    capabilities,
    capabilityNote,
    shortcuts,
    lastPath,
    canSend,
    bindView,
    syncByokState,
    navigateAssistantRoute,
    handleMarkdownLinkClick,
    onDrawerVisibilityChange,
    onSyncKb,
    refreshCapabilities,
    refreshLocalSnapshot,
    reset,
    askQuick,
    pushCommonActionsMessage,
    executeSlashCommand,
    onSuggestionClick,
    quickNetwork,
    continueTool,
    onSubmitInputForm,
    resumeIntent,
    updateTask,
    send,
    stop,
    onExecuteProposal,
    destroy,
  }
}

export type ByokAssistantController = ReturnType<typeof createByokAssistantController>

export interface CloudSendOptions {
  loggedIn: boolean
  contextSnapshot?: string
  errorGenericText: string
}

export function createCloudAssistantController(scope = 'cloud', target?: AssistantTarget) {
  let disposed = false
  const base = createBaseAssistantSession([])
  const fallbackNotice = ref(false)
  const conversationId = ref<number | null>(null)
  const sources = ref<Array<Record<string, unknown>>>([])

  let controller: AbortController | null = null
  let activeHooks = detachedView

  function bindView(hooks: AssistantViewHooks): () => void {
    activeHooks = hooks
    return () => {
      if (activeHooks === hooks) activeHooks = detachedView
    }
  }

  function triggerScroll(force = false): void {
    activeHooks.onScrollToBottom?.(force)
  }

  function navigateRoute(rawRoute: string): void {
    const mode = activeHooks.getUiMode()
    const decision = resolveAssistantRoute(rawRoute, mode, base.allowProNavigation.value)
    if (decision.blockedByLite) {
      activeHooks.notify?.({
        type: 'info',
        message: `当前为极致版（Lite），已保持在 /lite；如需前往 ${decision.original}，请切换专业控制台。`,
        timeout: 3200,
      })
      return
    }
    base.open.value = false
    activeHooks.pushRoute(decision.target)
  }

  function reset(): void {
    controller?.abort()
    controller = null
    base.resetBaseUiState()
    sources.value = []
    conversationId.value = null
    fallbackNotice.value = false
  }

  function stop(): void {
    controller?.abort()
    controller = null
    base.streaming.value = false
  }

  function pushCommonActionsMessage(): void {
    if (base.streaming.value) return
    base.draft.value = ''
    base.slashMenuDismissed.value = true
    base.messages.value.push({
      role: 'assistant',
      content: '以下是常见快捷操作，点击任意按钮即可直接执行或跳转对应页面：',
      actionGroups: buildCommonActionGroups('cloud'),
    })
    base.isNearBottom.value = true
    triggerScroll(true)
  }

  function executeSlashCommand(cmd: SlashCommandItem, sendOpts: CloudSendOptions): void {
    base.slashMenuDismissed.value = true
    if (cmd.action.type === 'list') {
      pushCommonActionsMessage()
      return
    }
    if (cmd.action.type === 'clear') {
      base.draft.value = ''
      reset()
      return
    }
    if (cmd.action.type === 'route') {
      base.draft.value = ''
      navigateRoute(cmd.action.route)
      return
    }
    if (cmd.action.type === 'prompt') {
      askQuick(cmd.action.prompt, sendOpts)
    }
  }

  function onSuggestionClick(btn: SuggestedActionButton, sendOpts: CloudSendOptions): void {
    if (btn.kind === 'route' && btn.route) {
      navigateRoute(btn.route)
      return
    }
    if (btn.kind === 'command' && btn.command) {
      const cmd = resolveExactSlashCommand(btn.command, 'cloud')
      if (cmd) executeSlashCommand(cmd, sendOpts)
      return
    }
    if (btn.kind === 'prompt' && btn.prompt) {
      askQuick(btn.prompt, sendOpts)
    }
  }

  function askQuick(question: string, sendOpts: CloudSendOptions): void {
    if (base.streaming.value || base.sendCooldown.value || !sendOpts.loggedIn) return
    base.draft.value = question
    send(sendOpts).catch(() => undefined)
  }

  function toUiTraces(raw: ChatToolTrace[]): AssistantToolTraceItem[] {
    return raw.map((trace, idx) => ({
      id: trace.id ?? `cloud_tool_${idx}`,
      label: CLOUD_TOOL_LABELS[trace.name] ?? trace.name,
      state: trace.state,
    }))
  }

  async function send(sendOpts: CloudSendOptions): Promise<void> {
    const question = base.draft.value.trim()
    if (!sendOpts.loggedIn || base.streaming.value || base.sendCooldown.value || question === '') return
    if (!base.canPassThrottle()) return

    base.startSendCooldown()
    base.error.value = ''
    fallbackNotice.value = false
    sources.value = []
    controller?.abort()
    const turn = new AbortController()
    controller = turn

    base.retireDecisions()
    base.messages.value.push({ role: 'user', content: question })
    base.draft.value = ''

    const reply = reactive<AssistantUiMessage>({
      role: 'assistant',
      content: '',
      pending: true,
      toolTraces: [],
      proposals: [],
    })
    base.messages.value.push(reply)
    base.streaming.value = true
    base.isNearBottom.value = true
    triggerScroll(true)

    const contextPrefix =
      sendOpts.contextSnapshot && base.messages.value.length <= 2
        ? `${sendOpts.contextSnapshot}\n\n---\n问题：`
        : ''

    const outgoing: ChatMessage[] = base.messages.value
      .filter((message) => !message.pending)
      .map((message) => ({ role: message.role, content: message.content }))

    if (contextPrefix !== '') {
      const last = outgoing[outgoing.length - 1]
      if (last) last.content = `${contextPrefix}${last.content}`
    }

    let streamedText = ''
    const rawToolNames: string[] = []
    const flushRender = createThrottledRunner(() => {
      if (turn.signal.aborted || !reply.pending) return
      reply.content = streamedText
      triggerScroll(false)
    }, 60)

    try {
      const result = await streamUserAiChat({
        messages: outgoing,
        conversationId: conversationId.value,
        signal: turn.signal,
        onEvent: (event) => {
          if (event.type === 'text') {
            streamedText += event.text
            flushRender.schedule()
          } else if (event.type === 'data') {
            for (const item of event.data) {
              const record = item as Record<string, unknown> | null
              if (record?.type === 'meta' && typeof record.conversation_id === 'number') {
                conversationId.value = record.conversation_id
              }
            }
          } else if (event.type === 'tool-call') {
            const id = event.id ?? `cloud_tool_${reply.toolTraces!.length}`
            const name = event.toolName ?? id
            rawToolNames.push(name)
            const existing = reply.toolTraces!.find((trace) => trace.id === id)
            if (existing) {
              existing.state = 'running'
            } else {
              reply.toolTraces!.push(
                reactive({
                  id,
                  label: CLOUD_TOOL_LABELS[name] ?? name,
                  state: 'running' as const,
                }),
              )
            }
            triggerScroll(false)
          } else if (event.type === 'tool-result') {
            const trace = reply.toolTraces!.find((item) => item.id === event.id)
            if (trace) {
              const failed = Boolean(
                event.result &&
                typeof event.result === 'object' &&
                (event.result as Record<string, unknown>).error,
              )
              trace.state = failed ? 'error' : 'done'
            }
            const proposal = extractProposalFromToolResult(event.result)
            if (proposal && !reply.proposals?.some((p) => p.id === proposal.id)) {
              reply.proposals = [...(reply.proposals ?? []), proposal]
            }
            triggerScroll(false)
          }
        },
      })

      flushRender.flush()
      conversationId.value = result.conversationId
      if (reply.content === '') reply.content = result.text
      reply.pending = false
      if (result.tools.length > 0) {
        reply.toolTraces = toUiTraces(result.tools)
      }
      if (result.error) {
        base.error.value = result.error
      } else if (result.text.trim() === '') {
        base.error.value = sendOpts.errorGenericText
      } else {
        reply.suggestions = buildFollowUpSuggestions({
          scope: 'cloud',
          toolNames: result.tools.length > 0 ? result.tools.map((tr) => tr.name) : rawToolNames,
          answerText: reply.content,
          userPrompt: question,
        })
      }
    } catch (cause: any) {
      flushRender.flush()
      const status = Number(cause?.status ?? 0)
      const isNetworkError = status === 0 && cause?.name !== 'AbortError'
      if (isNetworkError || (status !== 0 && shouldFallback(status))) {
        try {
          const slug = await resolveTenantSlug()
          if (!slug) throw new Error(sendOpts.errorGenericText)
          fallbackNotice.value = true
          const fallbackQuestion = contextPrefix !== '' ? `${contextPrefix}${question}` : question
          const result = await askUserAi(fallbackQuestion, slug)
          reply.content = result.answer
          reply.pending = false
          sources.value = result.sources
          if (!result.answer) {
            base.error.value = sendOpts.errorGenericText
          } else {
            reply.suggestions = buildFollowUpSuggestions({
              scope: 'cloud',
              answerText: reply.content,
              userPrompt: question,
            })
          }
        } catch (fallbackError: any) {
          reply.pending = false
          base.error.value = fallbackError?.message || sendOpts.errorGenericText
        }
      } else if (cause?.name === 'AbortError') {
        reply.pending = false
      } else {
        reply.pending = false
        base.error.value = cause?.message || sendOpts.errorGenericText
      }
    } finally {
      flushRender.cancel()
      if (controller === turn) {
        base.streaming.value = false
        controller = null
        triggerScroll(false)
      }
    }
  }

  async function onExecuteProposal(card: ActionProposalCard, confirmed: boolean): Promise<void> {
    if (!canConfirm(base, card, confirmed)) return
    base.executingProposal.value = true
    card.status = 'running'
    card.errorText = ''
    card.resultText = ''
    try {
      // Cloud tool output is a suggestion. Only the local daemon can prepare a device change.
      if (target && target !== 'local') {
        throw new Error('此会话仅提供操作建议。请在目标设备的管理页核对并执行。')
      }
      if (card.kind === 'local_acceleration_toggle' && target === 'local') {
        const enabled = card.payload.enabled
        if (typeof enabled !== 'boolean') throw new Error('请重新指定开关状态。')
        const result = await previewByoTool('set_local_acceleration', JSON.stringify({ enabled }), scope)
        if (disposed || !result.proposal?.payload.trusted_operation_id) throw new Error('未获取本机预览，未执行。')
        const output = await confirmByoChange(result.proposal, true)
        card.status = output.status
        card.resultText = output.text
        return
      }
      if (/^(local_|remote_|byo_)/.test(card.kind) || ['apply_network_tuning', 'contribute_kb_case'].includes(card.kind)) {
        throw new Error('本次仅提供操作建议。请在设备管理页生成预览后确认。')
      }
      card.resultText = await executeCloudActionProposal(card, confirmed)
      card.status = 'done'
    } catch (e) {
      card.status = 'error'
      card.errorText = (e as Error).message || '执行失败'
    } finally {
      base.executingProposal.value = false
    }
  }

  function destroy(): void {
    disposed = true
    base.retireDecisions()
    controller?.abort()
    controller = null
    base.clearTimers()
  }

  return {
    ...base,
    fallbackNotice,
    conversationId,
    sources,
    bindView,
    reset,
    stop,
    pushCommonActionsMessage,
    executeSlashCommand,
    onSuggestionClick,
    askQuick,
    send,
    onExecuteProposal,
    destroy,
  }
}

export type CloudAssistantController = ReturnType<typeof createCloudAssistantController>

// Strictly isolated registries: BYO and Cloud never share state or storage.
const byokControllers = new Map<string, ByokAssistantController>()
const cloudControllers = new Map<string, CloudAssistantController>()

export function useByokAssistantController(sessionKey = 'byo', target: AssistantTarget = 'local'): ByokAssistantController {
  let instance = byokControllers.get(sessionKey)
  if (!instance) {
    instance = createByokAssistantController(sessionKey === 'byo' ? '' : sessionKey, target)
    byokControllers.set(sessionKey, instance)
  }
  return instance
}

export function leaveByokSession(key: string) {
  const session = byokControllers.get(key)
  session?.stop()
  session?.retireDecisions()
  session?.onDrawerVisibilityChange(false)
}

export function useCloudAssistantController(sessionKey = 'cloud', target?: AssistantTarget): CloudAssistantController {
  let instance = cloudControllers.get(sessionKey)
  if (!instance) {
    instance = createCloudAssistantController(sessionKey, target)
    cloudControllers.set(sessionKey, instance)
  }
  return instance
}

// The cloud drawer belongs to its signed-in layout, not the next login.
export function releaseCloudAssistant(key: string, session: CloudAssistantController): void {
  if (cloudControllers.get(key) !== session) return
  session.destroy()
  cloudControllers.delete(key)
}

export function useAssistantDrawer(lane: AssistantDrawerLane = 'byo'): Ref<boolean> {
  if (lane === 'byo') {
    return useByokAssistantController('byo').open
  }
  return useCloudAssistantController('cloud').open
}

/** 测试用：清理所有持久化会话控制器，避免用例间串态。 */
export function resetAssistantSessionControllers(): void {
  for (const c of byokControllers.values()) c.destroy()
  for (const c of cloudControllers.values()) c.destroy()
  byokControllers.clear()
  cloudControllers.clear()
}
