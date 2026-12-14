<template>
  <q-dialog v-model="open" position="right" full-height transition-show="slide-left" transition-hide="slide-right">
    <q-card class="ai-card column no-wrap">
      <q-toolbar class="ai-toolbar">
        <q-icon name="smart_toy" size="22px" class="q-mr-sm" />
        <div class="column">
          <div class="text-subtitle1">{{ title }}</div>
          <div class="text-caption text-grey-7">{{ subtitle }}</div>
        </div>
        <q-space />
        <q-btn flat round dense icon="restart_alt" :aria-label="t('ai.clear')" :disable="streaming" @click="reset">
          <q-tooltip>{{ t('ai.clear') }}</q-tooltip>
        </q-btn>
        <q-btn flat round dense icon="close" :aria-label="t('common.close')" @click="open = false" />
      </q-toolbar>

      <q-separator />

      <q-banner v-if="!loggedIn" dense class="bg-warning text-dark">
        <div class="row items-center justify-between no-wrap q-gutter-sm">
          <span>{{ t('ai.needLogin') }}</span>
          <q-btn
            unelevated
            dense
            no-caps
            size="sm"
            color="dark"
            text-color="white"
            label="智能助手配置"
            @click="byokConfigOpen = true"
          />
        </div>
      </q-banner>
      <q-banner v-else-if="error" dense class="bg-negative text-white">
        <div class="row items-start no-wrap">
          <q-icon name="error_outline" class="q-mr-sm q-mt-xs" />
          <div class="col">{{ error }}</div>
          <q-btn flat dense icon="close" @click="error = ''" />
        </div>
      </q-banner>
      <q-banner v-else-if="fallbackNotice" dense class="bg-info text-white">{{ t('ai.fallbackNotice') }}</q-banner>

      <q-scroll-area ref="scrollRef" class="col q-pa-md" @scroll="onMessagesScroll">
        <div v-if="messages.length === 0" class="empty">
          <div class="text-subtitle2 q-mb-sm">{{ t('ai.emptyTitle') }}</div>
          <div class="text-caption text-grey-7 q-mb-md">{{ t('ai.emptyHint') }}</div>
          <div class="q-gutter-sm">
            <q-chip
              v-for="question in quickQuestions"
              :key="question"
              clickable
              outline
              color="primary"
              :disable="streaming || sendCooldown || !loggedIn"
              @click="askQuick(question)"
            >{{ question }}</q-chip>
          </div>
        </div>

        <div v-for="(message, index) in messages" :key="index" class="message" :class="message.role">
          <div class="bubble" :class="message.role">
            <div v-if="message.role === 'assistant' && message.pending && !message.content" class="typing">
              <q-spinner-dots size="18px" />
              <span class="q-ml-sm text-caption">{{ t('ai.thinking') }}</span>
            </div>
            <div
              v-else-if="message.role === 'assistant'"
              class="content markdown-body"
              @click="onMarkdownClick"
              v-html="renderMd(displayContent(message))"
            />
            <div v-else class="content">{{ displayContent(message) }}</div>
            <div v-if="message.role === 'assistant' && message.proposals && message.proposals.length > 0" class="proposal-list q-mt-sm">
              <ActionProposalCardView
                v-for="card in message.proposals"
                :key="card.id"
                :card="card"
                @execute="onExecuteProposal"
              />
            </div>
            <div v-if="actionMarkers && message.role === 'assistant'" class="action-row">
              <q-btn
                v-for="id in messageActionIds(message)"
                :key="id"
                dense
                unelevated
                color="primary"
                icon="build"
                :label="t('ai.runAction', { title: actionTitle(id) })"
                class="q-mr-sm q-mt-sm"
                @click="emit('action-request', id)"
              />
            </div>
            <!-- /list 常见操作按钮分组卡片 -->
            <div v-if="message.role === 'assistant' && message.actionGroups && message.actionGroups.length > 0" class="action-groups q-mt-sm">
              <div v-for="group in message.actionGroups" :key="group.title" class="action-group">
                <div class="action-group__title text-caption">{{ group.title }}</div>
                <div class="action-group__btns">
                  <q-btn
                    v-for="btn in group.items"
                    :key="btn.id"
                    outline
                    dense
                    no-caps
                    size="sm"
                    :color="btn.kind === 'route' ? 'secondary' : 'primary'"
                    :icon="btn.icon"
                    :label="btn.label"
                    :disable="btn.kind === 'prompt' && (streaming || sendCooldown || !loggedIn)"
                    @click="onSuggestionClick(btn)"
                  />
                </div>
              </div>
            </div>
            <!-- 回答结束后的推荐下一步操作按钮 -->
            <div
              v-if="message.role === 'assistant' && !message.pending && message.suggestions && message.suggestions.length > 0"
              class="follow-up-actions q-mt-sm"
            >
              <q-btn
                v-for="btn in message.suggestions"
                :key="btn.id"
                outline
                dense
                no-caps
                size="xs"
                class="follow-up-btn"
                :color="btn.kind === 'route' ? 'secondary' : 'primary'"
                :icon="btn.icon"
                :label="btn.label"
                :disable="btn.kind === 'prompt' && (streaming || sendCooldown || !loggedIn)"
                @click="onSuggestionClick(btn)"
              />
            </div>
            <div
              v-if="message.role === 'assistant' && !message.pending && displayContent(message).trim() !== ''"
              class="msg-footer"
            >
              <q-btn
                flat
                dense
                no-caps
                size="xs"
                class="copy-full-btn"
                :icon="copiedMessageIndex === index ? 'check' : 'content_copy'"
                :color="copiedMessageIndex === index ? 'positive' : 'grey-7'"
                :label="copiedMessageIndex === index ? '已复制' : '复制全文'"
                @click="copyFullMessage(message, index)"
              />
            </div>
          </div>
        </div>

        <!-- 可折叠工具调用轨迹胶囊 -->
        <div v-if="toolTraces.length > 0" class="tools">
          <button
            type="button"
            class="tool-capsule"
            :aria-expanded="tracesExpanded"
            @click="tracesExpanded = !tracesExpanded"
          >
            <q-spinner v-if="hasRunningTool" size="12px" class="q-mr-xs" />
            <q-icon
              v-else
              :name="hasErrorTool ? 'error_outline' : 'check_circle'"
              size="14px"
              class="q-mr-xs"
              :class="hasErrorTool ? 'text-negative' : 'text-positive'"
            />
            <span class="tool-capsule__text">{{ toolSummaryText }}</span>
            <q-icon
              :name="tracesExpanded ? 'expand_less' : 'expand_more'"
              size="15px"
              class="q-ml-xs"
            />
          </button>
          <div v-if="tracesExpanded" class="tool-trace-list q-mt-xs">
            <div v-for="(trace, index) in toolTraces" :key="index" class="tool-row text-caption">
              <q-spinner v-if="trace.state === 'running'" size="11px" class="q-mr-xs" />
              <q-icon
                v-else
                :name="trace.state === 'error' ? 'error_outline' : 'check_circle'"
                size="13px"
                class="q-mr-xs"
                :class="trace.state === 'error' ? 'text-negative' : 'text-positive'"
              />
              <span>{{ toolLabel(trace) }}</span>
            </div>
          </div>
        </div>

        <div v-if="sources.length > 0" class="sources q-mt-sm">
          <div class="text-caption text-grey-7 q-mb-xs">{{ t('ai.sources') }}</div>
          <div v-for="(source, index) in sources" :key="index" class="source-item text-caption">
            <q-icon name="article" size="14px" class="q-mr-xs" />
            <span>{{ sourceLabel(source) }}</span>
          </div>
        </div>
      </q-scroll-area>

      <q-separator />

      <div class="compose q-pa-md">
        <!-- / 斜杠命令快捷提示面板 -->
        <div v-if="slashMenuOpen" class="slash-menu" role="listbox" aria-label="快捷命令">
          <div class="slash-menu__header">
            <span>快捷命令</span>
            <span class="slash-menu__hint">↑↓ 选择 · Enter 确认 · Esc 关闭</span>
          </div>
          <button
            v-for="(cmd, idx) in matchedSlashCommands"
            :key="cmd.command"
            type="button"
            class="slash-item"
            :class="{ 'slash-item--active': idx === slashSelectedIndex }"
            @mouseenter="slashSelectedIndex = idx"
            @mousedown.prevent="executeSlashCommand(cmd)"
          >
            <q-icon :name="cmd.icon" size="16px" class="slash-item__icon" />
            <span class="slash-item__cmd">{{ cmd.command }}</span>
            <span class="slash-item__title">{{ cmd.title }}</span>
            <span class="slash-item__desc">{{ cmd.description }}</span>
          </button>
        </div>

        <q-input
          v-model="draft"
          type="textarea"
          autogrow
          outlined
          dense
          :maxlength="2000"
          placeholder="输入 / 查看快捷命令（如 /list），或直接提问…"
          :disable="!loggedIn"
          @keydown="onInputKeydown"
          @keydown.enter.exact.prevent="onInputEnter"
        />
        <div class="row items-center q-mt-sm">
          <q-btn
            flat
            dense
            no-caps
            size="xs"
            color="primary"
            icon="apps"
            label="/list 常见操作"
            class="q-mr-sm"
            :disable="streaming"
            @click="pushCommonActionsMessage"
          />
          <span class="text-caption text-grey-7">{{ draft.length }} / 2000</span>
          <q-space />
          <q-btn v-if="streaming" outline color="negative" icon="stop" :label="t('ai.stop')" @click="stop" />
          <q-btn v-else color="primary" unelevated icon="send" :label="t('ai.send')" :disable="!canSend" @click="onInputEnter" />
        </div>
      </div>
    </q-card>
  </q-dialog>

  <ByokConfigDialog v-model="byokConfigOpen" />
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import ByokConfigDialog from './ByokConfigDialog.vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '../../stores/auth'
import { askUserAi, resolveTenantSlug, streamUserAiChat, shouldFallback, type ChatMessage, type ChatToolTrace } from '../../services/ai/userAiChat'
import { tokenManager } from '../../utils/tokenManager'
import { extractActionIds, stripActionMarkers } from '../../services/ai/actionMarkers'
import {
  copyTextToClipboard,
  createThrottledRunner,
  handleMarkdownCodeCopy,
  renderAssistantMarkdown,
} from '../../services/ai/markdown'
import {
  buildCommonActionGroups,
  buildFollowUpSuggestions,
  matchSlashCommands,
  resolveExactSlashCommand,
  type ActionButtonGroup,
  type SlashCommandItem,
  type SuggestedActionButton,
} from '../../services/ai/slashCommands'
import {
  executeActionProposal,
  extractProposalFromToolResult,
  type ActionProposalCard,
} from '../../services/ai/actionProposals'
import ActionProposalCardView from './ActionProposalCard.vue'

interface UiMessage extends ChatMessage {
  pending?: boolean
  proposals?: ActionProposalCard[]
  actionGroups?: ActionButtonGroup[]
  suggestions?: SuggestedActionButton[]
}

const SEND_THROTTLE_MS = 500
const NEAR_BOTTOM_PX = 80

const props = withDefaults(defineProps<{
  modelValue: boolean
  /** 本地排障模式：把脱敏摘要作为首轮上下文（只在发送时拼接，不显示在气泡里） */
  contextSnapshot?: string
  titleOverride?: string
  subtitleOverride?: string
  /** 可执行动作目录（本地模式）：回答里的 [[action:id]] 会渲染成按钮 */
  actions?: Array<{ id: string; title: string }>
  /** 是否解析动作标记（云端助手不开） */
  actionMarkers?: boolean
}>(), {
  contextSnapshot: '',
  titleOverride: '',
  subtitleOverride: '',
  actions: () => [],
  actionMarkers: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  'action-request': [id: string]
}>()

const $q = useQuasar()
const router = useRouter()
const knownActionIds = computed(() => props.actions.map((action) => action.id))

const renderMd = (text: string): string => renderAssistantMarkdown(text)

function displayContent(message: UiMessage): string {
  return props.actionMarkers && message.role === 'assistant'
    ? stripActionMarkers(message.content)
    : message.content
}

function messageActionIds(message: UiMessage): string[] {
  return props.actionMarkers && message.role === 'assistant'
    ? extractActionIds(message.content, knownActionIds.value)
    : []
}

function actionTitle(id: string): string {
  return props.actions.find((action) => action.id === id)?.title ?? id
}

const { t } = useI18n()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const title = computed(() => props.titleOverride || t('ai.title'))
const subtitle = computed(() => props.subtitleOverride || t('ai.subtitle'))

const authStore = useAuthStore()
const loggedIn = computed(() => authStore.isAuthenticated || Boolean(tokenManager.getAccessToken()))
const byokConfigOpen = ref(false)

const messages = ref<UiMessage[]>([])
const draft = ref('')
const streaming = ref(false)
const sendCooldown = ref(false)
const error = ref('')
const fallbackNotice = ref(false)
const conversationId = ref<number | null>(null)
const toolTraces = ref<ChatToolTrace[]>([])
const tracesExpanded = ref(false)
const sources = ref<Array<Record<string, unknown>>>([])
const scrollRef = ref<any>(null)
const isNearBottom = ref(true)
const copiedMessageIndex = ref<number | null>(null)

let controller: AbortController | null = null
let lastSendAt = 0
let cooldownTimer: ReturnType<typeof setTimeout> | null = null
let copyResetTimer: ReturnType<typeof setTimeout> | null = null

const quickQuestions = computed(() => [
  t('ai.quick.nodes'),
  t('ai.quick.utc'),
  t('ai.quick.troubleshoot'),
])

const slashMenuDismissed = ref(false)
const slashSelectedIndex = ref(0)
const matchedSlashCommands = computed(() => matchSlashCommands(draft.value, 'cloud'))
const slashMenuOpen = computed(
  () => loggedIn.value && !streaming.value && !slashMenuDismissed.value && matchedSlashCommands.value.length > 0,
)

watch(draft, () => {
  slashMenuDismissed.value = false
  slashSelectedIndex.value = 0
})

const canSend = computed(
  () => loggedIn.value && !streaming.value && !sendCooldown.value && draft.value.trim() !== '',
)

function startSendCooldown(): void {
  lastSendAt = Date.now()
  sendCooldown.value = true
  if (cooldownTimer) clearTimeout(cooldownTimer)
  cooldownTimer = setTimeout(() => {
    sendCooldown.value = false
    cooldownTimer = null
  }, SEND_THROTTLE_MS)
}

function onMessagesScroll(info: {
  verticalPosition: number
  verticalSize: number
  verticalContainerSize: number
}): void {
  const distanceToBottom = info.verticalSize - info.verticalPosition - info.verticalContainerSize
  isNearBottom.value = distanceToBottom <= NEAR_BOTTOM_PX
}

function scrollToBottom(force = false): void {
  if (!force && !isNearBottom.value) return
  nextTick(() => {
    const target = scrollRef.value
    if (target && typeof target.setScrollPercentage === 'function') {
      target.setScrollPercentage('vertical', 1, 0)
    }
  })
}

function onMarkdownClick(event: MouseEvent): void {
  handleMarkdownCodeCopy(event).catch(() => undefined)
}

async function copyFullMessage(message: UiMessage, index: number): Promise<void> {
  const plain = displayContent(message).trim()
  if (!plain) return
  const ok = await copyTextToClipboard(plain)
  if (!ok) {
    $q.notify({ type: 'warning', message: '复制失败，请手动选中复制', timeout: 1800 })
    return
  }
  copiedMessageIndex.value = index
  if (copyResetTimer) clearTimeout(copyResetTimer)
  copyResetTimer = setTimeout(() => {
    copiedMessageIndex.value = null
    copyResetTimer = null
  }, 1800)
}

function reset(): void {
  controller?.abort()
  controller = null
  messages.value = []
  toolTraces.value = []
  tracesExpanded.value = false
  sources.value = []
  conversationId.value = null
  copiedMessageIndex.value = null
  error.value = ''
  fallbackNotice.value = false
  streaming.value = false
  isNearBottom.value = true
}

function askQuick(question: string): void {
  if (streaming.value || sendCooldown.value || !loggedIn.value) return
  draft.value = question
  send().catch(() => undefined)
}

function pushCommonActionsMessage(): void {
  if (streaming.value) return
  draft.value = ''
  slashMenuDismissed.value = true
  messages.value.push({
    role: 'assistant',
    content: '以下是常见快捷操作，点击任意按钮即可直接执行或跳转对应页面：',
    actionGroups: buildCommonActionGroups('cloud'),
  })
  isNearBottom.value = true
  scrollToBottom(true)
}

function executeSlashCommand(cmd: SlashCommandItem): void {
  slashMenuDismissed.value = true
  if (cmd.action.type === 'list') {
    pushCommonActionsMessage()
    return
  }
  if (cmd.action.type === 'clear') {
    draft.value = ''
    reset()
    return
  }
  if (cmd.action.type === 'route') {
    draft.value = ''
    open.value = false
    router.push(cmd.action.route).catch(() => undefined)
    return
  }
  if (cmd.action.type === 'prompt') {
    askQuick(cmd.action.prompt)
  }
}

function onSuggestionClick(btn: SuggestedActionButton): void {
  if (btn.kind === 'route' && btn.route) {
    open.value = false
    router.push(btn.route).catch(() => undefined)
    return
  }
  if (btn.kind === 'command' && btn.command) {
    const cmd = resolveExactSlashCommand(btn.command, 'cloud')
    if (cmd) executeSlashCommand(cmd)
    return
  }
  if (btn.kind === 'prompt' && btn.prompt) {
    askQuick(btn.prompt)
  }
}

function onInputKeydown(event: KeyboardEvent): void {
  if (!slashMenuOpen.value) return
  const len = matchedSlashCommands.value.length
  if (len === 0) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    slashSelectedIndex.value = (slashSelectedIndex.value + 1) % len
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    slashSelectedIndex.value = (slashSelectedIndex.value - 1 + len) % len
  } else if (event.key === 'Escape') {
    event.preventDefault()
    slashMenuDismissed.value = true
  } else if (event.key === 'Tab') {
    const picked = matchedSlashCommands.value[slashSelectedIndex.value]
    if (picked) {
      event.preventDefault()
      draft.value = picked.command
    }
  }
}

function onInputEnter(): void {
  if (slashMenuOpen.value) {
    const picked = matchedSlashCommands.value[slashSelectedIndex.value] ?? matchedSlashCommands.value[0]
    if (picked) {
      executeSlashCommand(picked)
      return
    }
  }
  const exact = resolveExactSlashCommand(draft.value, 'cloud')
  if (exact) {
    executeSlashCommand(exact)
    return
  }
  send().catch(() => undefined)
}

const TOOL_LABELS: Record<string, string> = {
  'mynet_user_nodes_list': '查询你的节点',
  'mynet_user_node_detail': '查询节点详情',
  'mynet_user_connections_list': '查询你的连接',
  'mynet_user_services_list': '查询你的服务',
  'mynet_user_utc_status': '查询 UTC 状态',
  'mynet_user_personal_relays_list': '查询个人 UTC 加密中转',
  'mynet_user_ip_pools_list': '查询 IP 资源池',
  'mynet_user_friends_list': '查询好友与可发现节点',
  'mynet_user_tenants_list': '查询所属网络区',
  'mynet_user_pending_approvals': '查询待审批请求',
  'mynet_user_propose_action': '生成操作确认卡片',
  'mynet_user_kb_search': '查阅使用手册',
  knowledge_search: '查阅资料',
}

function toolDisplayName(name: string): string {
  return TOOL_LABELS[name] ?? name
}

function toolLabel(trace: ChatToolTrace): string {
  const name = toolDisplayName(trace.name)
  if (trace.state === 'running') return t('ai.toolRunning', { name })
  if (trace.state === 'error') return t('ai.toolError', { name })
  return t('ai.toolDone', { name })
}

const hasRunningTool = computed(() => toolTraces.value.some((item) => item.state === 'running'))
const hasErrorTool = computed(() => toolTraces.value.some((item) => item.state === 'error'))
const toolSummaryText = computed(() => {
  const list = toolTraces.value
  const running = list.filter((item) => item.state === 'running')
  if (running.length > 0) {
    const active = running[running.length - 1]
    return `执行中 · ${toolDisplayName(active?.name ?? '')} (${list.length - running.length}/${list.length})`
  }
  const latest = list[list.length - 1]
  return `已调用 ${list.length} 个工具 · ${toolDisplayName(latest?.name ?? '')}`
})

function sourceLabel(source: Record<string, unknown>): string {
  const titleVal = source.title ?? source.name ?? source.document_name ?? source.id
  const heading = source.heading ?? source.section
  const base = typeof titleVal === 'string' ? titleVal : t('ai.sources')
  return typeof heading === 'string' && heading !== '' ? `${base} · ${heading}` : base
}

async function send(): Promise<void> {
  const question = draft.value.trim()
  if (!canSend.value || question === '') return
  if (Date.now() - lastSendAt < SEND_THROTTLE_MS) return

  startSendCooldown()
  error.value = ''
  fallbackNotice.value = false
  sources.value = []
  toolTraces.value = []
  tracesExpanded.value = false
  controller?.abort()
  controller = new AbortController()

  messages.value.push({ role: 'user', content: question })
  draft.value = ''

  const reply = reactive<UiMessage>({ role: 'assistant', content: '', pending: true, proposals: [] })
  messages.value.push(reply)
  streaming.value = true
  isNearBottom.value = true
  scrollToBottom(true)

  // 本地排障模式：把脱敏摘要拼进**本轮**提问（首轮），气泡里仍显示原问题
  const contextPrefix = props.contextSnapshot && messages.value.length <= 2
    ? `${props.contextSnapshot}\n\n---\n问题：`
    : ''

  const outgoing: ChatMessage[] = messages.value
    .filter((message) => !message.pending)
    .map((message) => ({ role: message.role, content: message.content }))

  if (contextPrefix !== '') {
    const last = outgoing[outgoing.length - 1]
    if (last) last.content = `${contextPrefix}${last.content}`
  }

  let streamedText = ''
  const flushRender = createThrottledRunner(() => {
    reply.content = streamedText
    scrollToBottom(false)
  }, 60)

  try {
    const result = await streamUserAiChat({
      messages: outgoing,
      conversationId: conversationId.value,
      signal: controller.signal,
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
          const id = event.id
          const name = event.toolName ?? id ?? 'tool'
          const existing = toolTraces.value.find((trace) => id !== undefined && trace.id === id)
          if (existing) existing.state = 'running'
          else toolTraces.value.push({ ...(id !== undefined ? { id } : {}), name, state: 'running' })
          scrollToBottom(false)
        } else if (event.type === 'tool-result') {
          const trace = toolTraces.value.find((item) => item.id !== undefined && item.id === event.id)
          if (trace) {
            const failed = Boolean(
              event.result && typeof event.result === 'object'
              && (event.result as Record<string, unknown>).error,
            )
            trace.state = failed ? 'error' : 'done'
          }
          const proposal = extractProposalFromToolResult(event.result)
          if (proposal && !reply.proposals?.some((p) => p.id === proposal.id)) {
            reply.proposals = [...(reply.proposals ?? []), proposal]
          }
          scrollToBottom(false)
        }
      },
    })

    flushRender.flush()
    conversationId.value = result.conversationId
    // 流式增量已在 onEvent 里写入；这里兜底（服务端只在结束时才知道的完整文本）
    if (reply.content === '') reply.content = result.text
    reply.pending = false
    if (result.tools.length > 0) toolTraces.value = result.tools
    if (result.error) {
      error.value = result.error
    } else if (result.text.trim() === '') {
      error.value = t('ai.errorGeneric')
    } else {
      reply.suggestions = buildFollowUpSuggestions({
        scope: 'cloud',
        toolNames: toolTraces.value.map((tr) => tr.name),
        answerText: reply.content,
        userPrompt: question,
      })
    }
  } catch (cause: any) {
    flushRender.flush()
    const status = Number(cause?.status ?? 0)
    const isNetworkError = status === 0 && cause?.name !== 'AbortError'
    if (isNetworkError || (status !== 0 && shouldFallback(status))) {
      // Node 未部署/未开通/网络不可达：退到同步 ask（需要 tenant_slug 定位租户）
      try {
        const slug = await resolveTenantSlug()
        if (!slug) throw new Error(t('ai.errorGeneric'))
        fallbackNotice.value = true
        const fallbackQuestion = contextPrefix !== '' ? `${contextPrefix}${question}` : question
        const result = await askUserAi(fallbackQuestion, slug)
        reply.content = result.answer
        reply.pending = false
        sources.value = result.sources
        if (!result.answer) {
          error.value = t('ai.errorGeneric')
        } else {
          reply.suggestions = buildFollowUpSuggestions({
            scope: 'cloud',
            answerText: reply.content,
            userPrompt: question,
          })
        }
      } catch (fallbackError: any) {
        reply.pending = false
        error.value = fallbackError?.message || t('ai.errorGeneric')
      }
    } else if (cause?.name === 'AbortError') {
      reply.pending = false
    } else {
      reply.pending = false
      error.value = cause?.message || t('ai.errorGeneric')
    }
  } finally {
    flushRender.cancel()
    streaming.value = false
    controller = null
    scrollToBottom(false)
  }
}

async function onExecuteProposal(card: ActionProposalCard, confirmed: boolean): Promise<void> {
  card.status = 'running'
  card.errorText = ''
  card.resultText = ''
  try {
    card.resultText = await executeActionProposal(card, confirmed)
    card.status = 'done'
  } catch (e) {
    card.status = 'error'
    card.errorText = (e as Error).message || '执行失败'
  }
}

function stop(): void {
  controller?.abort()
  controller = null
  streaming.value = false
}

watch(() => props.modelValue, (value) => {
  if (value) {
    isNearBottom.value = true
    scrollToBottom(true)
  }
})

onBeforeUnmount(() => {
  if (cooldownTimer) clearTimeout(cooldownTimer)
  if (copyResetTimer) clearTimeout(copyResetTimer)
})
</script>

<style scoped>
.ai-card { width: 540px; max-width: 92vw; height: 100vh; overflow: hidden; }
.ai-toolbar { background: var(--q-primary); color: #fff; min-width: 0; }
.ai-toolbar .text-caption { color: rgba(255, 255, 255, 0.75); }
.ai-card :deep(.q-scrollarea__content) { width: 100% !important; max-width: 100% !important; box-sizing: border-box; }
.empty { padding: 24px 8px; text-align: center; }
.message { display: flex; width: 100%; min-width: 0; margin-bottom: 12px; }
.message.user { justify-content: flex-end; }
.message.assistant { justify-content: flex-start; }
.bubble { max-width: 96%; min-width: 0; padding: 10px 12px; border-radius: 12px; word-break: break-word; overflow-wrap: anywhere; box-sizing: border-box; overflow: hidden; }
.bubble.user { max-width: 88%; background: var(--q-primary); color: #fff; border-bottom-right-radius: 4px; white-space: pre-wrap; }
.bubble.assistant { width: 100%; max-width: 100%; background: #f1f5f9; color: #0f172a; border-bottom-left-radius: 4px; }
.body--dark .bubble.assistant { background: #1e293b; color: #e2e8f0; }
.typing { display: flex; align-items: center; }

.msg-footer { display: flex; justify-content: flex-end; margin-top: 6px; padding-top: 4px; border-top: 1px solid rgba(148, 163, 184, 0.2); }
.copy-full-btn { opacity: 0.78; font-size: 11.5px; }
.copy-full-btn:hover { opacity: 1; }

.markdown-body { line-height: 1.62; font-size: 13.5px; }
.markdown-body :deep(p) { margin: 0 0 8px; }
.markdown-body :deep(p:last-child) { margin-bottom: 0; }
.markdown-body :deep(strong) { font-weight: 600; }
.markdown-body :deep(h1), .markdown-body :deep(h2), .markdown-body :deep(h3), .markdown-body :deep(h4) { margin: 10px 0 6px; font-weight: 600; line-height: 1.35; }
.markdown-body :deep(h1) { font-size: 16px; }
.markdown-body :deep(h2) { font-size: 15px; }
.markdown-body :deep(h3) { font-size: 14px; }
.markdown-body :deep(ul), .markdown-body :deep(ol) { margin: 6px 0 8px; padding-left: 20px; }
.markdown-body :deep(li) { margin: 3px 0; }
.markdown-body :deep(code) { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; background: rgba(15, 23, 42, 0.09); color: #0f172a; padding: 1px 5px; border-radius: 4px; }
.body--dark .markdown-body :deep(code) { background: rgba(255, 255, 255, 0.14); color: #f8fafc; }

.markdown-body :deep(.md-code-block) { margin: 8px 0; border-radius: 8px; overflow: hidden; background: #0f172a; border: 1px solid rgba(148, 163, 184, 0.28); }
.markdown-body :deep(.md-code-header) { display: flex; align-items: center; justify-content: space-between; padding: 4px 10px; background: #1e293b; color: #94a3b8; font-size: 11.5px; }
.markdown-body :deep(.md-code-lang) { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; text-transform: lowercase; }
.markdown-body :deep(.copy-code-btn) { border: 1px solid rgba(148, 163, 184, 0.35); background: transparent; color: #e2e8f0; border-radius: 4px; padding: 1px 8px; font-size: 11px; cursor: pointer; transition: all 0.15s ease; }
.markdown-body :deep(.copy-code-btn:hover) { background: rgba(255, 255, 255, 0.12); }
.markdown-body :deep(.copy-code-btn[data-copy-state='copied']) { border-color: #22c55e; color: #86efac; }
.markdown-body :deep(.md-code-block pre) { margin: 0; padding: 10px 12px; background: transparent; color: #e2e8f0; overflow-x: auto; font-size: 12.2px; line-height: 1.5; }
.markdown-body :deep(.md-code-block pre code) { background: transparent; padding: 0; color: inherit; }

.markdown-body :deep(blockquote) { margin: 8px 0; padding: 6px 10px; border-left: 3px solid var(--q-primary); border-radius: 0 6px 6px 0; background: rgba(37, 99, 235, 0.06); color: #334155; }
.body--dark .markdown-body :deep(blockquote) { background: rgba(59, 130, 246, 0.14); color: #cbd5e1; }

.markdown-body :deep(.md-table-wrap) { width: 100%; overflow-x: auto; margin: 8px 0; border-radius: 6px; border: 1px solid rgba(148, 163, 184, 0.35); }
.markdown-body :deep(table) { border-collapse: collapse; margin: 0; width: 100%; font-size: 12.5px; min-width: 260px; }
.markdown-body :deep(th), .markdown-body :deep(td) { border-bottom: 1px solid rgba(148, 163, 184, 0.3); border-right: 1px solid rgba(148, 163, 184, 0.22); padding: 6px 9px; text-align: left; }
.markdown-body :deep(th:last-child), .markdown-body :deep(td:last-child) { border-right: none; }
.markdown-body :deep(th) { background: rgba(15, 23, 42, 0.06); font-weight: 600; }
.markdown-body :deep(tbody tr:nth-child(even)) { background: rgba(15, 23, 42, 0.025); }
.body--dark .markdown-body :deep(th) { background: rgba(255, 255, 255, 0.08); }
.body--dark .markdown-body :deep(tbody tr:nth-child(even)) { background: rgba(255, 255, 255, 0.03); }

.markdown-body :deep(a) { color: var(--q-primary); text-decoration: underline; word-break: break-all; }
.body--dark .markdown-body :deep(a) { color: #93c5fd; }

.tools { margin: 4px 0 8px; }
.tool-capsule {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.45);
  background: rgba(241, 245, 249, 0.9);
  color: #475569;
  font-size: 12px;
  cursor: pointer;
  transition: background 0.15s ease;
}
.tool-capsule:hover { background: #e2e8f0; }
.body--dark .tool-capsule {
  background: rgba(30, 41, 59, 0.85);
  border-color: rgba(148, 163, 184, 0.3);
  color: #cbd5e1;
}
.body--dark .tool-capsule:hover { background: #1e293b; }
.tool-capsule__text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tool-trace-list {
  padding: 6px 8px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.04);
  border: 1px dashed rgba(148, 163, 184, 0.4);
  color: #475569;
}
.body--dark .tool-trace-list { background: rgba(15, 23, 42, 0.45); color: #cbd5e1; }
.tool-row { display: flex; align-items: center; padding: 1px 0; }

.action-groups { display: flex; flex-direction: column; gap: 8px; }
.action-group__title { font-weight: 600; color: #475569; margin-bottom: 4px; }
.body--dark .action-group__title { color: #94a3b8; }
.action-group__btns { display: flex; flex-wrap: wrap; gap: 6px; }
.follow-up-actions { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 6px; border-top: 1px dashed rgba(148, 163, 184, 0.35); }
.follow-up-btn { font-size: 11.5px; }

.sources { border-top: 1px dashed #cbd5e1; padding-top: 8px; }
.source-item { display: flex; align-items: center; color: #475569; }
.compose { position: relative; background: var(--q-card-background, #fff); }
.slash-menu {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: calc(100% - 8px);
  z-index: 20;
  max-height: 260px;
  overflow-y: auto;
  border-radius: 10px;
  background: #ffffff;
  border: 1px solid rgba(148, 163, 184, 0.45);
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
  padding: 6px;
}
.body--dark .slash-menu {
  background: #1e293b;
  border-color: rgba(148, 163, 184, 0.3);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
}
.slash-menu__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 8px 6px;
  font-size: 11px;
  color: #64748b;
}
.slash-menu__hint { font-size: 10.5px; opacity: 0.85; }
.slash-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  font-size: 12.5px;
}
.slash-item--active, .slash-item:hover { background: rgba(37, 99, 235, 0.1); }
.body--dark .slash-item--active, .body--dark .slash-item:hover { background: rgba(59, 130, 246, 0.2); }
.slash-item__icon { color: var(--q-primary); flex-shrink: 0; }
.slash-item__cmd { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 600; color: var(--q-primary); flex-shrink: 0; }
.slash-item__title { font-weight: 500; flex-shrink: 0; }
.slash-item__desc { color: #64748b; font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.body--dark .slash-item__desc { color: #94a3b8; }
</style>
