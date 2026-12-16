<template>
  <q-dialog v-model="open" position="right" full-height transition-show="slide-left" transition-hide="slide-right">
    <q-card class="ai-card column no-wrap">
      <q-toolbar class="ai-toolbar">
        <q-icon name="smart_toy" size="22px" class="q-mr-sm" />
        <div class="column ai-title-col">
          <div class="text-subtitle1 ellipsis">本机 AI 助手</div>
          <div class="text-caption subtitle-text ellipsis">
            {{ activeModelBadge }}
          </div>
        </div>
        <q-btn
          flat
          round
          dense
          icon="tune"
          aria-label="智能助手配置"
          @click="configDialogOpen = true"
        >
          <q-tooltip>智能助手配置</q-tooltip>
        </q-btn>
        <q-btn
          flat
          round
          dense
          icon="menu_book"
          aria-label="同步本地知识库"
          :loading="kbSyncing"
          @click="onSyncKb(true)"
        >
          <q-tooltip>
            {{ kbStatus.synced ? `本地知识库已同步（${kbStatus.docCount} 篇 / ${kbStatus.chunkCount} 块），点击重新同步` : '同步本地知识库' }}
          </q-tooltip>
        </q-btn>
        <q-btn flat round dense icon="restart_alt" aria-label="清空对话" :disable="streaming" @click="reset">
          <q-tooltip>清空对话</q-tooltip>
        </q-btn>
        <q-btn flat round dense icon="close" aria-label="关闭" @click="open = false" />
      </q-toolbar>

      <q-separator />

      <q-banner v-if="!isConfigured" dense class="bg-warning text-dark">
        <div class="row items-center justify-between no-wrap q-gutter-sm">
          <span>尚未配置智能助手模型，点击右侧配置 API Key 后即可开始对话。</span>
          <q-btn
            unelevated
            dense
            no-caps
            size="sm"
            color="dark"
            text-color="white"
            label="去配置"
            @click="configDialogOpen = true"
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

      <div class="row items-center q-px-sm q-py-xs q-gutter-xs">
        <q-btn v-for="entry in shortcuts" :key="entry.name" dense flat size="sm" color="primary"
          :label="entry.label" :disable="streaming || executingProposal" @click="quickNetwork(entry.name, {})" />
        <q-btn v-if="capabilities.has('get_network_history')" flat dense size="sm" label="历史与定期巡检"
          :disable="streaming || executingProposal" @click="quickNetwork('get_network_history', {})" />
        <q-btn v-if="capabilities.has('remote_upgrade')" dense flat size="sm" color="primary" label="远端升级"
          :disable="streaming || executingProposal" @click="quickNetwork('remote_upgrade', {})" />
        <small v-if="capabilityNote">{{ capabilityNote }}</small>
      </div>
      <q-scroll-area ref="scrollRef" class="col q-pa-md" @scroll="onMessagesScroll">
        <div v-if="messages.length === 0" class="empty">
          <div class="text-subtitle2 q-mb-sm">本机智能排障与配置助手</div>
          <div class="text-caption text-grey-7 q-mb-md">
            支持按需调用本机检查、对端一致性、脱敏日志与云端拓扑工具；所有写操作均以结构化确认卡片呈现，经你点击确认后才会执行。
          </div>
          <div class="q-gutter-sm">
            <q-chip
              v-for="question in quickQuestions"
              :key="question"
              clickable
              outline
              color="primary"
              :disable="streaming || sendCooldown || !isConfigured"
              @click="askQuick(question)"
            >{{ question }}</q-chip>
          </div>
        </div>

        <div
          v-for="(message, index) in messages"
          :key="index"
          class="message"
          :class="[message.role, { 'message--notice': message.isSystemNotice }]"
        >
          <div v-if="message.isSystemNotice" class="form-submitted-notice">
            <q-icon name="check_circle" size="14px" color="primary" class="q-mr-xs" />
            <span>{{ message.displayContent ?? message.content }}</span>
          </div>
          <div v-else class="bubble" :class="message.role">
            <!-- 可折叠工具调用轨迹胶囊 -->
            <div v-if="message.role === 'assistant' && message.toolTraces && message.toolTraces.length > 0" class="tool-traces q-mb-xs">
              <button
                type="button"
                class="tool-capsule"
                :aria-expanded="isTracesExpanded(index)"
                @click="toggleTraces(index)"
              >
                <q-spinner v-if="hasRunningTrace(message.toolTraces)" size="12px" class="q-mr-xs" />
                <q-icon
                  v-else
                  :name="hasErrorTrace(message.toolTraces) ? 'error_outline' : 'check_circle'"
                  size="14px"
                  class="q-mr-xs"
                  :class="hasErrorTrace(message.toolTraces) ? 'text-negative' : 'text-positive'"
                />
                <span class="tool-capsule__text">{{ traceSummaryText(message.toolTraces) }}</span>
                <q-icon
                  :name="isTracesExpanded(index) ? 'expand_less' : 'expand_more'"
                  size="15px"
                  class="q-ml-xs"
                />
              </button>
              <div v-if="isTracesExpanded(index)" class="tool-trace-list q-mt-xs">
                <div v-for="trace in message.toolTraces" :key="trace.id" class="tool-trace-row text-caption">
                  <q-spinner v-if="trace.state === 'running'" size="11px" class="q-mr-xs" />
                  <q-icon
                    v-else
                    :name="trace.state === 'error' ? 'error_outline' : 'check_circle'"
                    size="13px"
                    class="q-mr-xs"
                    :class="trace.state === 'error' ? 'text-negative' : 'text-positive'"
                  />
                  <span>{{ trace.label }}</span>
                </div>
              </div>
            </div>

            <div v-if="message.role === 'assistant' && message.pending && !message.content" class="typing">
              <q-spinner-dots size="18px" />
              <span class="q-ml-sm text-caption">思考中…</span>
            </div>
            <div
              v-else-if="message.role === 'assistant'"
              class="content md-body"
              @click="onMarkdownClick"
              v-html="renderAssistantHtml(message)"
            />
            <div v-else class="content">{{ message.displayContent ?? message.content }}</div>

            <NetworkReportCard v-if="message.network" :name="message.network.name"
              :initial="message.network.data" :args="message.network.args" @call="quickNetwork"
              @updated="value => updateTask(message, value)" />
            <q-card v-if="message.report" flat bordered class="q-pa-sm q-mt-sm" role="status">
              <div class="text-weight-medium">{{ message.report.title }}</div>
              <div>{{ message.report.text }}</div>
              <q-btn v-if="message.report.retry" flat dense color="primary" label="重试检查"
                :disable="streaming || executingProposal" @click="message.report.retry()" />
            </q-card>

            <!-- 结构化 HITL 动作确认卡片（云端与本机共享组件） -->
            <div v-if="!message.pending && message.role === 'assistant' && message.proposals && message.proposals.length > 0" class="proposal-list q-mt-sm">
              <ActionProposalCardView
                v-for="card in message.proposals"
                :key="card.id"
                :card="card"
                local-only
                :busy="streaming || executingProposal"
                @cancel="card.status = 'cancelled'"
                @edit-target="quickNetwork('remote_upgrade', {})"
                @execute="onExecuteProposal"
              />
            </div>

            <template v-for="card in message.proposals" :key="card.id + '-verify'">
              <q-btn v-if="card.payload.operation_id && ['queued','unknown','done'].includes(card.status)"
                flat dense color="primary" label="核验操作" :disable="streaming || executingProposal"
                @click="quickNetwork('verify_operation',{ operation_id: card.payload.operation_id })" />
            </template>
            <q-btn v-if="message.remaining && !hasDecision(message)" flat dense color="primary"
              label="继续处理剩余步骤" :disable="streaming || executingProposal"
              @click="resumeIntent(message)" />
            <!-- 交互式参数补充表单卡片（needs_input=true） -->
            <div v-if="!message.pending && message.role === 'assistant' && message.inputForms && message.inputForms.length > 0" class="input-forms-list q-mt-sm">
              <InteractiveQuestionsCard
                v-for="(iform, fIdx) in message.inputForms"
                :key="`${iform.toolName}-${fIdx}`"
                :form="iform"
                local-form
                :busy="streaming || executingProposal"
                @cancel="message.inputForms = []"
                @submit="value => onSubmitInputForm(value, message)"
              />
            </div>

            <!-- 兼容旧 [[action:<id>]] 文本标记 -->
            <div v-if="message.role === 'assistant'" class="action-row">
              <q-btn
                v-for="id in messageActionIds(message)"
                :key="id"
                dense
                unelevated
                color="primary"
                icon="build"
                :label="`执行：${actionTitle(id)}`"
                class="q-mr-sm q-mt-sm"
                @click="openRepairById(id)"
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
                    :disable="btn.kind === 'prompt' && (streaming || sendCooldown || !isConfigured)"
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
                :disable="btn.kind === 'prompt' && (streaming || sendCooldown || !isConfigured)"
                @click="onSuggestionClick(btn)"
              />
            </div>

            <!-- 用户提示词底部：一键复制 -->
            <div
              v-if="message.role === 'user' && !message.isSystemNotice && (message.displayContent ?? message.content).trim() !== ''"
              class="msg-footer msg-footer--user"
            >
              <q-btn
                flat
                dense
                no-caps
                size="xs"
                class="copy-user-btn"
                :icon="copiedMessageIndex === index ? 'check' : 'content_copy'"
                :label="copiedMessageIndex === index ? '已复制' : '复制'"
                @click="copyFullMessage(message, index)"
              />
            </div>

            <!-- 助手消息底部：复制全文 -->
            <div
              v-if="message.role === 'assistant' && !message.pending && stripActionMarkers(message.content).trim() !== ''"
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
      </q-scroll-area>
      <q-btn v-if="!isNearBottom" flat dense size="sm" icon="arrow_downward" label="回到最新消息" @click="scrollToBottom(true)" />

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
          :placeholder="executingProposal ? '正在执行当前操作，请等待完成后再继续对话…' : '输入 / 查看快捷命令（如 /list），或直接描述排障需求…'"
          :disable="!isConfigured || executingProposal"
          @keydown="onInputKeydown"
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
            :disable="streaming || executingProposal"
            @click="pushCommonActionsMessage"
          />
          <span class="text-caption text-grey-7">{{ draft.length }} / 2000</span>
          <q-space />
          <q-btn v-if="streaming" outline color="negative" icon="stop" label="停止" @click="stop" />
          <q-btn v-else color="primary" unelevated icon="send" label="发送" :disable="!canSend" @click="onInputEnter" />
        </div>
      </div>
    </q-card>
  </q-dialog>

  <!-- 旧 [[action:id]] 本机修复动作确认卡片 -->
  <q-dialog v-model="repairOpen">
    <q-card style="min-width: 420px; max-width: 92vw">
      <q-card-section class="text-subtitle1">{{ repairTarget?.title }}</q-card-section>
      <q-card-section class="q-pt-none">
        <div class="text-caption text-grey-7 q-mb-sm">{{ repairTarget?.description }}</div>
        <div class="mono text-caption command-preview q-mb-sm">mynet {{ repairTarget?.argv.join(' ') }}</div>
        <div class="text-body2 q-mb-sm">影响：{{ repairTarget?.impact }}</div>
        <q-checkbox
          v-if="repairTarget?.mutating"
          v-model="repairAcknowledged"
          dense
          label="我已了解影响，并确认现在执行"
        />
        <div v-if="repairResult" class="q-mt-sm">
          <div class="text-caption text-grey-7">执行结果</div>
          <pre class="raw mono compact">{{ repairResult }}</pre>
        </div>
        <div v-if="repairError" class="text-negative text-caption q-mt-sm">{{ repairError }}</div>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn flat label="取消" v-close-popup :disable="repairRunning" />
        <q-btn
          unelevated
          :color="repairTarget?.mutating ? 'warning' : 'primary'"
          :label="repairRunning ? '执行中…' : '确认执行'"
          :loading="repairRunning"
          :disable="repairTarget?.mutating ? !repairAcknowledged : false"
          @click="confirmRepair"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>

  <!-- 独立 BYO 模型配置弹窗 -->
  <ByokConfigDialog v-model="configDialogOpen" @saved="syncByokState" />
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import {
  extractInternalAppPath,
  isLiteRoutePath,
  resolveAssistantRoute,
  userRequestedLiteMode,
  userRequestedProMode,
  type AssistantUiMode,
} from '../../services/ai/liteNavigation'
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
  type ByokMessage, type ByokToolDefinition,
} from '../../services/ai/byokChat'
import ByokConfigDialog from './ByokConfigDialog.vue'
import { buildLocalDiagnosticSnapshot } from '../../services/ai/localContext'
import { extractActionIds, stripActionMarkers } from '../../services/ai/actionMarkers'
import {
  copyTextToClipboard,
  createThrottledRunner,
  handleMarkdownCodeCopy,
  renderAiMarkdown,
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
  buildPlannedStepsForProposal,
  LOCAL_AI_TOOL_LABELS,
  discoverByoTools, previewByoTool, confirmByoChange, toolFailed,
  type ToolExecutionResult, type NetworkResult, networkRead, operationText,
  executeActionProposal,
  type ActionProposalCard,
  type InteractiveInputForm,
} from '../../services/ai/localToolBridge'
import { getCachedKbStatus, syncPublicKb, type PublicKbSyncStatus } from '../../services/ai/publicKbSync'
import NetworkReportCard from './NetworkReportCard.vue'
import ActionProposalCardView from './ActionProposalCard.vue'
import InteractiveQuestionsCard from './InteractiveQuestionsCard.vue'
import { localApi, localGatewayApi, listCloudNodes, LocalApiError } from '../../services/local/localApi'
import {
  REPAIR_ACTIONS,
  actionCatalogForPrompt,
  getRepairAction,
  runRepairAction,
  type RepairAction,
} from '../../services/local/repairActions'

interface ToolTraceItem {
  id: string
  label: string
  state: 'running' | 'done' | 'error'
}

interface UiMessage {
  role: 'user' | 'assistant'
  content: string
  displayContent?: string
  isSystemNotice?: boolean
  pending?: boolean
  toolTraces?: ToolTraceItem[]
  proposals?: ActionProposalCard[]
  inputForms?: InteractiveInputForm[]
  actionGroups?: ActionButtonGroup[]
  network?: { name: string; data: NetworkResult; args: Record<string,unknown> }
  remaining?: string
  report?: { title: string; text: string; retry?: () => void }
  suggestions?: SuggestedActionButton[]
}

const SEND_THROTTLE_MS = 500
const NEAR_BOTTOM_PX = 80

const props = defineProps<{
  modelValue: boolean
  uiMode?: AssistantUiMode
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const $q = useQuasar()
const route = useRoute()
const router = useRouter()

const currentUiMode = computed<AssistantUiMode>(() => {
  if (props.uiMode) return props.uiMode
  return isLiteRoutePath(route.path) ? 'lite' : 'pro'
})

const allowProNavigation = ref(false)

watch(
  () => route.path,
  (newPath) => {
    // 每次手动回到极致版时，重新锁回 lite 导航模式；手动离开则自然进入 pro 模式
    if (isLiteRoutePath(newPath)) {
      allowProNavigation.value = false
    } else {
      allowProNavigation.value = true
    }
  },
)

function navigateAssistantRoute(rawRoute: string): void {
  const decision = resolveAssistantRoute(rawRoute, currentUiMode.value, allowProNavigation.value)
  if (decision.blockedByLite) {
    $q.notify({
      type: 'info',
      message: `当前为极致版（Lite），已保持在 /lite；如需前往 ${decision.original}，请说「切到专业模式」或点击右上角切换。`,
      timeout: 3200,
    })
    if (!isLiteRoutePath(route.path)) {
      open.value = false
      router.push('/lite').catch(() => undefined)
    }
    return
  }
  open.value = false
  router.push(decision.target).catch(() => undefined)
}

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const configDialogOpen = ref(false)
const form = reactive<ByokConfig>({ ...loadByokConfig() })
const usage = ref(loadByokTokenUsage())

const currentPreset = computed(() => getProviderPreset(form.provider))
const isConfigured = computed(() => isByokConfigured(form))

const activeModelBadge = computed(() => {
  if (!isConfigured.value) return '未配置智能助手 · 点击右上角配置'
  const tokenText = usage.value.totalTokens > 0 ? ` · ${formatTokenCount(usage.value.totalTokens)} Tokens` : ''
  return `${currentPreset.value.label} · ${form.model}${tokenText}`
})

function syncByokState(): void {
  Object.assign(form, loadByokConfig())
  usage.value = loadByokTokenUsage()
}

const messages = ref<UiMessage[]>(loadByokHistory())
const draft = ref('')
const streaming = ref(false)
const executingProposal = ref(false)
const sendCooldown = ref(false)
const error = ref('')
const scrollRef = ref<any>(null)
const isNearBottom = ref(true)
let previousScroll = 0
const localSnapshot = ref('')
const kbStatus = ref<PublicKbSyncStatus>(getCachedKbStatus())
const kbSyncing = ref(false)
const expandedTraceIndices = ref<Record<number, boolean>>({})
const copiedMessageIndex = ref<number | null>(null)

let controller: AbortController | null = null
let lastSendAt = 0
let cooldownTimer: ReturnType<typeof setTimeout> | null = null
let copyResetTimer: ReturnType<typeof setTimeout> | null = null

async function onSyncKb(force = false): Promise<void> {
  kbSyncing.value = true
  try {
    const res = await syncPublicKb({ force })
    kbStatus.value = res
    if (force) {
      $q.notify({
        type: res.error ? 'warning' : 'positive',
        message: res.error ? res.error : `知识库已同步（${res.docCount} 篇 / ${res.chunkCount} 块）`,
        timeout: 2000,
      })
    }
  } finally {
    kbSyncing.value = false
  }
}

const knownActionIds = REPAIR_ACTIONS.map((a) => a.id)
const quickQuestions = [
  '新手上手：检查我的进度，一步步带我完成注册、建节点和分享加速',
  '帮我深度检查本机健康状态、对端一致性和最近日志',
  '列出我云端所有节点，看看哪些节点开启了按需触达',
  '怎么添加好友节点并把我的域名加速分享给好友？',
]

const slashMenuDismissed = ref(false)
const slashSelectedIndex = ref(0)
const matchedSlashCommands = computed(() => matchSlashCommands(draft.value, 'local'))
const slashMenuOpen = computed(
  () => !streaming.value && !slashMenuDismissed.value && matchedSlashCommands.value.length > 0,
)

watch(draft, () => {
  slashMenuDismissed.value = false
  slashSelectedIndex.value = 0
})

const canSend = computed(
  () => isConfigured.value && !streaming.value && !executingProposal.value && !sendCooldown.value && draft.value.trim() !== '',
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

function isTracesExpanded(index: number): boolean {
  return Boolean(expandedTraceIndices.value[index])
}

function toggleTraces(index: number): void {
  expandedTraceIndices.value = {
    ...expandedTraceIndices.value,
    [index]: !expandedTraceIndices.value[index],
  }
}

function hasRunningTrace(traces: ToolTraceItem[]): boolean {
  return traces.some((t) => t.state === 'running')
}

function hasErrorTrace(traces: ToolTraceItem[]): boolean {
  return traces.some((t) => t.state === 'error')
}

function traceSummaryText(traces: ToolTraceItem[]): string {
  const running = traces.filter((t) => t.state === 'running')
  const latest = traces[traces.length - 1]
  if (running.length > 0) {
    const active = running[running.length - 1]
    return `执行中 · ${active?.label ?? ''} (${traces.length - running.length}/${traces.length})`
  }
  return `已调用 ${traces.length} 个工具 · ${latest?.label ?? ''}`
}

function onMarkdownClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null
  if (anchor) {
    const href = anchor.getAttribute('href') || ''
    const internalPath = extractInternalAppPath(href)
    if (internalPath && currentUiMode.value === 'lite' && !allowProNavigation.value && !isLiteRoutePath(internalPath)) {
      event.preventDefault()
      event.stopPropagation()
      navigateAssistantRoute(internalPath)
      return
    }
  }
  handleMarkdownCodeCopy(event).catch(() => undefined)
}

async function copyFullMessage(message: UiMessage, index: number): Promise<void> {
  const raw = message.role === 'user'
    ? (message.displayContent ?? message.content)
    : stripActionMarkers(message.content)
  const plain = raw.trim()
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

function persistHistory(): void {
  saveByokHistory(
    messages.value
      .filter((m) => !m.pending && m.content.trim() !== '')
      .map((m) => ({ role: m.role, content: m.displayContent ?? m.content })),
  )
}

function renderAssistantHtml(message: UiMessage): string {
  return renderAiMarkdown(stripActionMarkers(message.content))
}

function messageActionIds(message: UiMessage): string[] {
  return message.role === 'assistant' && !message.pending && !message.proposals?.length && !message.inputForms?.length ? extractActionIds(message.content, knownActionIds) : []
}

function actionTitle(id: string): string {
  return getRepairAction(id)?.title ?? id
}

function onMessagesScroll(info: {
  verticalPosition: number
  verticalSize: number
  verticalContainerSize: number
}): void {
  const distanceToBottom = info.verticalSize - info.verticalPosition - info.verticalContainerSize
  // A taller response alone is not a user scroll.
  if (distanceToBottom <= NEAR_BOTTOM_PX) isNearBottom.value = true
  else if (info.verticalPosition < previousScroll) isNearBottom.value = false
  previousScroll = info.verticalPosition
}

function scrollToBottom(force = false): void {
  if (!force && !isNearBottom.value) return
  if (force) isNearBottom.value = true
  nextTick(() => {
    if (!isNearBottom.value) return
    const target = scrollRef.value?.getScrollTarget?.()
    if (target) target.scrollTop = target.scrollHeight
  })
}

async function refreshLocalSnapshot(): Promise<void> {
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
  } catch {
    localSnapshot.value = buildLocalDiagnosticSnapshot({
      actionCatalog: actionCatalogForPrompt(),
    })
  }
}

function reset(): void {
  controller?.abort()
  controller = null
  messages.value = []
  expandedTraceIndices.value = {}
  copiedMessageIndex.value = null
  clearByokHistory()
  error.value = ''
  streaming.value = false
  isNearBottom.value = true
}

function askQuick(question: string, displayContent?: string, isSystemNotice = false): void {
  if (streaming.value || executingProposal.value || sendCooldown.value || !isConfigured.value) return
  draft.value = question
  send(displayContent, isSystemNotice).catch(() => undefined)
}

function pushCommonActionsMessage(): void {
  if (streaming.value) return
  draft.value = ''
  slashMenuDismissed.value = true
  messages.value.push({
    role: 'assistant',
    content: '以下是常见快捷操作，点击任意按钮即可直接执行或跳转对应页面：',
    actionGroups: buildCommonActionGroups('local', currentUiMode.value),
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
    navigateAssistantRoute(cmd.action.route)
    return
  }
  if (cmd.action.type === 'prompt') {
    askQuick(cmd.action.prompt)
  }
}

const capabilities = ref(new Set<string>())
let activeSchemas = new Map<string, Record<string, any>>()
function rememberTools(tools: readonly ByokToolDefinition[]) {
  capabilities.value = new Set(tools.map(t => t.function.name))
  activeSchemas = new Map(tools.map(t => [t.function.name, t.function.parameters]))
}
const capabilityNote = ref('')
const shortcuts = computed(() => [
  { name: 'run_local_check', label: '检查本机' },
  { name: 'get_network_topology', label: '检查两台设备' },
  { name: 'network_health_audit', label: '巡检整网' },
].filter(item => capabilities.value.has(item.name)))
const activeTasksKey = 'mynet.byo.active-audits.v1'
const taskIDs = new Set<string>()
const lastPath = ref<{ source_id: string; destination_id: string }>()
let refreshTimer: ReturnType<typeof setInterval> | undefined
let discovery: AbortController | undefined
const verifyTimers = new Set<ReturnType<typeof setTimeout>>()

function hasDecision(message: UiMessage) {
  return !!message.inputForms?.length || message.proposals?.some(card => ['pending', 'running'].includes(card.status))
}
function retireDecisions() {
  for (const m of messages.value) {
    if (m.inputForms?.length) m.inputForms = []
    for (const c of m.proposals || []) if (c.status === 'pending') c.status = 'cancelled'
  }
}
function resumeIntent(message: UiMessage) {
  if (!message.remaining || streaming.value || executingProposal.value) return
  askQuick('请重新评估尚未处理的步骤：' + message.remaining + '。不要重放之前的操作。')
  delete message.remaining
}
function updateTask(message: UiMessage, data: NetworkResult) {
  if (!data.task_id && data.state !== 'interrupted') return
  const id = data.task_id || message.network?.data.task_id
  if (!id) return
  if (data.state === 'running' || data.state === 'cancelling') taskIDs.add(id)
  else taskIDs.delete(id)
  try { sessionStorage.setItem(activeTasksKey, JSON.stringify([...taskIDs])) } catch { /* storage disabled */ }
  if (message.network) message.network.data = data
}
function recoverTasks() {
  try {
    for (const id of JSON.parse(sessionStorage.getItem(activeTasksKey) || '[]')) {
      if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id) || messages.value.some(m => m.network?.data.task_id === id)) continue
      taskIDs.add(id)
      messages.value.push({ role: 'assistant', content: '正在恢复巡检进度。', network: {
        name: 'network_health_audit', args: {}, data: { task_id: id, state: 'running' },
      } })
    }
  } catch { /* no persisted task */ }
}
async function refreshCapabilities() {
  discovery?.abort()
  const current = new AbortController()
  discovery = current
  const result = await discoverByoTools(current.signal)
  if (current.signal.aborted) return
  rememberTools(result.tools)
  capabilityNote.value = !result.connected ? '本机工具服务不可达，使用兼容功能' :
    !capabilities.value.has('get_task_status') ? '当前 Agent 尚不支持后台巡检' : ''
  if (capabilities.value.has('get_task_status')) recoverTasks()
  if (capabilities.value.has('get_network_history')) {
    const history = await networkRead('get_network_history', { limit: 10 })
    const notice = history.items?.find(row => row.notice)
    if (notice && !current.signal.aborted) {
      const key = 'mynet.byo.notice.v1'
      if (localStorage.getItem(key) !== notice.at) {
        $q.notify({ type: 'warning', message: String(notice.notice) })
        localStorage.setItem(key, notice.at)
      }
    }
  }
}
function quickNetwork(name: string, args: Record<string, unknown>) {
  if (streaming.value || executingProposal.value) return
  if (name === 'network_health_audit') args = { ...args, include_offline: true }
  if (name === 'diagnose_connection' && !args.task_id) args.task_id = [...messages.value].reverse().find(m => m.network?.data.task_id)?.network?.data.task_id
  if (name === 'get_network_history' || name === 'get_network_topology') args = { ...args, limit: 10 }
  continueTool(name, JSON.stringify(args))
}
function toolArgs(name: string, raw: string, question = '') {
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
function attachNetwork(reply: UiMessage, name: string, raw: string, result: ToolExecutionResult) {
  const data = result.detail
  if (!data || result.inputForm || result.proposal || toolFailed(result)) return false
  if (data.task_id || ['get_network_topology', 'diagnose_connection', 'get_network_history', 'verify_operation', 'search_knowledge_base'].includes(name)) {
    const args = name === 'get_network_history' ? JSON.parse(raw) : {}
    reply.network = { name, data, args }
    if (data.task_id) updateTask(reply,data)
    if (name === 'diagnose_connection' && data.source && data.destination) {
      lastPath.value = { source_id: data.source.node_id, destination_id: data.destination.node_id }
    }
    return true
  }
  return false
}

function onSubmitInputForm(payload: { form: InteractiveInputForm; answers: Record<string, string> }, owner: UiMessage): void {
  if (streaming.value || executingProposal.value) return
  const merged: Record<string, unknown> = { ...payload.form.knownArgs }
  for (const [k, v] of Object.entries(payload.answers)) {
    const spec = payload.form.schema?.properties?.[k]
    if (spec?.type === 'boolean' || k === 'enable_gateway') {
      merged[k] = v === 'true'
    } else if (spec?.type === 'integer' || ['port','api_port','timeout_sec','ping_count','max_nodes'].includes(k)) {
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
  continueTool(payload.form.toolName, JSON.stringify(merged), remaining)
}

function showReport(reply: UiMessage, name: string, raw: string, result: ToolExecutionResult) {
  if (attachNetwork(reply,name,raw,result)) return
  if (!['network_health_audit', 'remote_check_health'].includes(name) || result.inputForm) return
  let data
  try { data = JSON.parse(result.content) } catch { data = null }
  const retry = () => { continueTool(name, raw) }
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

function finishInteraction(reply: UiMessage, result: ToolExecutionResult) {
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

async function continueTool(name: string, raw: string, remaining?: string) {
  if (streaming.value || executingProposal.value) return
  isNearBottom.value = true
  const turn = new AbortController()
  controller = turn
  streaming.value = true
  retireDecisions()
  const reply = reactive<UiMessage>({ role: 'assistant', content: '', pending: true })
  if (remaining) reply.remaining = remaining
  messages.value.push(reply)
  scrollToBottom(true)
  try {
    raw = toolArgs(name, raw)
    const result = await previewByoTool(name, raw)
    turn.signal.throwIfAborted()
    showReport(reply, name, raw, result)
    finishInteraction(reply, result)
    if (toolFailed(result)) reply.content = String(result.detail?.error || result.content)
    reply.content ||= reply.network ? (result.detail?.task_id ? '后台巡检' : LOCAL_AI_TOOL_LABELS[name] || '检查结果') :
      reply.report ? '检查结果' : String(result.detail?.message || result.detail?.error || result.content)
  } catch (e) {
    reply.content = turn.signal.aborted ? '已停止等待。' : (e as Error).message
  } finally {
    reply.pending = false
    if (controller === turn) {
      controller = null
      streaming.value = false
      persistHistory()
      scrollToBottom(false)
    }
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

function onInputKeydown(event: KeyboardEvent): void {
  // 中英文输入法（IME）选词/组词期间按下回车或方向键时严禁误触发送或菜单切换
  if (event.isComposing || event.keyCode === 229) return

  if (slashMenuOpen.value) {
    const len = matchedSlashCommands.value.length
    if (len > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        slashSelectedIndex.value = (slashSelectedIndex.value + 1) % len
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        slashSelectedIndex.value = (slashSelectedIndex.value - 1 + len) % len
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        slashMenuDismissed.value = true
        return
      }
      if (event.key === 'Tab') {
        const picked = matchedSlashCommands.value[slashSelectedIndex.value]
        if (picked) {
          event.preventDefault()
          draft.value = picked.command
          return
        }
      }
    }
  }

  if (
    event.key === 'Enter' &&
    !event.shiftKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.metaKey
  ) {
    event.preventDefault()
    onInputEnter()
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
  const exact = resolveExactSlashCommand(draft.value, 'local')
  if (exact) {
    executeSlashCommand(exact)
    return
  }
  send().catch(() => undefined)
}

async function send(displayContent?: string, isSystemNotice = false): Promise<void> {
  const question = draft.value.trim()
  if (!canSend.value || question === '') return
  if (Date.now() - lastSendAt < SEND_THROTTLE_MS) return

  startSendCooldown()
  error.value = ''
  controller?.abort()
  // Never offer deployment as a substitute for an in-place upgrade.
  const upgradeIntent = /升级|upgrade|更新到最新|update.+latest/i.test(question)
  const remoteIntent = /远端|远程|remote|(?:\d{1,3}\.){3}\d{1,3}/i.test(question)
  retireDecisions()
  const turn = new AbortController()
  controller = turn
  streaming.value = true

  if (!localSnapshot.value) {
    await refreshLocalSnapshot()
    if (turn.signal.aborted) return
  }

  if (userRequestedProMode(question)) {
    allowProNavigation.value = true
  } else if (userRequestedLiteMode(question)) {
    allowProNavigation.value = false
  }

  messages.value.push({
    role: 'user',
    content: question,
    ...(displayContent ? { displayContent } : {}),
    ...(isSystemNotice ? { isSystemNotice: true } : {}),
  })
  draft.value = ''

  const reply = reactive<UiMessage>({
    role: 'assistant',
    content: '',
    pending: true,
    toolTraces: [],
    proposals: [],
    inputForms: [],
  })
  messages.value.push(reply)
  streaming.value = true
  isNearBottom.value = true
  scrollToBottom(true)

  const promptUiMode: AssistantUiMode =
    currentUiMode.value === 'lite' && allowProNavigation.value ? 'pro' : currentUiMode.value
  const conversation: ByokMessage[] = [
    { role: 'system', content: buildLocalSystemPrompt(localSnapshot.value, promptUiMode) +
      '\n升级必须原位保留原身份，禁止以重新部署、认领代替升级。远端升级须使用远端原位升级工具。缺失 SSH 账号时请调用工具补参，不猜测账号。确认前只生成预览。' +
      (lastPath.value ? '\n上次诊断方向（仅供追问）：' + JSON.stringify(lastPath.value) : '') },
    ...messages.value
      .filter((m) => !m.pending && m.content.trim() !== '')
      .map((m): ByokMessage => {
        const data = m.network?.data
        const summary = data?.report?.summary ?? data?.summary
        const report = summary ? '\n检查摘要 ' + JSON.stringify(summary).slice(0, 500) : ''
        const statuses = m.proposals?.map(c => c.title + ' · ' + c.status).join('，') || ''
        return { role: m.role, content: m.content + report + (statuses ? '\n' + statuses : '') }
      }),
  ]

  let streamedText = ''
  const flushRender = createThrottledRunner(() => {
    if (turn.signal.aborted || !reply.pending) return
    reply.content = streamedText
    scrollToBottom(false)
  }, 60)

  const MAX_TOOL_ROUNDS = 6
  let useTools = true
  let endedWithToolCalls = false
  const seenToolCalls = new Set<string>()

  try {
    const { tools: available, connected } = await discoverByoTools(turn.signal)
    turn.signal.throwIfAborted()
    rememberTools(available)
    if (upgradeIntent && remoteIntent && !capabilities.value.has('remote_upgrade') &&
        !/(检查|查询|计划|方案|如何|怎么|是否|check|plan|how|[?？])/i.test(question)) {
      reply.content = '当前服务不能执行保留原私钥的远端原位升级。未执行本机升级、安装或重新认领。'
      reply.pending = false
      return
    }
    const tools = available.filter(({ function: { name } }) => {
      if (!upgradeIntent) return true
      if (remoteIntent) return ['remote_upgrade', 'get_remote_install_plan', 'verify_operation', 'get_network_topology', 'remote_check_health'].includes(name)
      if (name === 'remote_deploy_node' || name === 'remote_deploy_openwrt') return false
      return true
    })
    if (!connected) error.value = '无法获取本机工具列表，仅提供兼容功能。'
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      endedWithToolCalls = false
      let result: { text: string; toolCalls: import('../../services/ai/byokChat').ByokToolCall[] }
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
        // 部分轻量/自定义模型不支持 tools 参数时，自动降级为纯对话重试一次
        if (useTools && round === 0 && toolErr?.name !== 'AbortError' && /tool|function/i.test(String(toolErr?.message ?? ''))) {
          useTools = false
          error.value = '当前模型不支持工具，已切换为纯对话。'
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

        const trace: ToolTraceItem = reactive({
          id: `${tc.id}_${round}`,
          label: LOCAL_AI_TOOL_LABELS[tc.function.name] ?? tc.function.name,
          state: 'running',
        })
        reply.toolTraces!.push(trace)
        scrollToBottom(false)

        try {
          const { name } = tc.function
          const raw = toolArgs(name, tc.function.arguments, question)
          if (!tools.some(t => t.function.name === name)) throw new Error('当前版本不支持此工具')
          const execRes = await previewByoTool(name, raw)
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
        scrollToBottom(false)
      }
    }

    // 达到工具调用轮次上限时，强制追加一轮不带 tools 的收尾总结请求，避免空回复误报配额问题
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
      error.value = '模型未返回任何内容，请检查模型名称与 Key 配额。'
    } else {
      reply.suggestions = buildFollowUpSuggestions({
        scope: 'local',
        uiMode: currentUiMode.value,
        toolNames: (reply.toolTraces ?? []).map((tr) => tr.label),
        answerText: reply.content,
        userPrompt: question,
      })
    }
  } catch (cause: any) {
    flushRender.flush()
    reply.pending = false
    if (!turn.signal.aborted && cause?.name !== 'AbortError') {
      error.value = cause?.message || '调用模型接口失败'
    }
  } finally {
    flushRender.cancel()
    if (controller === turn) {
      streaming.value = false
      controller = null
      persistHistory()
      scrollToBottom(false)
    }
  }
}

function stop(): void {
  controller?.abort()
  const reply = messages.value.at(-1)
  if (reply?.pending) {
    reply.pending = false
    reply.content ||= '已停止等待。'
    for (const trace of reply.toolTraces ?? []) {
      if (trace.state === 'running') trace.state = 'error'
    }
  }
  controller = null
  streaming.value = false
}

function scheduleVerification(card: ActionProposalCard, attempt = 0) {
  const id = card.payload.operation_id
  if (!id) return
  if (attempt >= 12) {
    card.status = 'unknown'
    card.resultText = '尚未核实升级结果，稍后可手动核验。'
    return
  }
  const timer = setTimeout(async () => {
    verifyTimers.delete(timer)
    if (!messages.value.some(m => m.proposals?.includes(card))) return
    try {
      const result = await networkRead('verify_operation', { operation_id: id })
      card.resultText = operationText(result)
      if (result.state === 'auto_restored' || result.state === 'recovery_failed') {
        card.status = 'error'
        card.errorText = String(result.message || card.resultText)
        return
      }
      if ((result.state === 'verified' || result.state === 'restored') &&
          result.healthy === true && result.identity_preserved === true) {
        card.status = 'done'
        return
      }
    } catch (e) {
      card.status = 'unknown'
      card.resultText = (e as Error).message
      return
    }
    scheduleVerification(card,attempt+1)
  }, 8000)
  verifyTimers.add(timer)
}

async function onExecuteProposal(card: ActionProposalCard, confirmed: boolean): Promise<void> {
  if (executingProposal.value || streaming.value || card.status !== 'pending') return
  executingProposal.value = true
  card.status = 'running'
  card.errorText = ''
  card.resultText = ''
  const planned = buildPlannedStepsForProposal(card)
  if (planned.length > 0) {
    card.steps = planned
  }
  try {
    const output = card.kind === 'byo_local_change'
      ? await confirmByoChange(card, confirmed)
      : { status: 'done' as const, text: await executeActionProposal(card, confirmed) }
    card.status = output.status
    if (card.steps && card.steps.length > 0) {
      for (const s of card.steps) {
        if (s.status !== 'error') s.status = 'done'
      }
    }
    card.resultText = output.text
    if (output.status === 'queued' || output.status === 'unknown') scheduleVerification(card)
    if (card.status === 'done') {
      await refreshLocalSnapshot()
      if (['manage_network_monitor', 'clear_network_history'].includes(String(card.payload.name))) {
        for (const msg of messages.value) if (msg.network?.name === 'get_network_history') delete msg.network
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
    executingProposal.value = false
    scrollToBottom(false)
  }
}

// ── 旧 [[action:id]] 本机修复动作确认卡片 ──
const repairOpen = ref(false)
const repairRunning = ref(false)
const repairAcknowledged = ref(false)
const repairTarget = ref<RepairAction | null>(null)
const repairResult = ref('')
const repairError = ref('')

function openRepairById(id: string): void {
  const action = getRepairAction(id)
  if (!action) return
  repairTarget.value = action
  repairAcknowledged.value = false
  repairResult.value = ''
  repairError.value = ''
  repairOpen.value = true
}

async function confirmRepair(): Promise<void> {
  const action = repairTarget.value
  if (!action) return
  repairRunning.value = true
  repairError.value = ''
  repairResult.value = ''
  try {
    const result = await runRepairAction(action.id, {
      confirmed: action.mutating ? repairAcknowledged.value : true,
    })
    repairResult.value = ((result.stdout || '') + (result.stderr ? `\n${result.stderr}` : '')).trim() || '执行完成'
    await refreshLocalSnapshot()
  } catch (e) {
    repairError.value = e instanceof LocalApiError
      ? (e.stdout || e.stderr || e.message)
      : (e as Error).message
  } finally {
    repairRunning.value = false
  }
}

watch(() => props.modelValue, (visible) => {
  clearInterval(refreshTimer)
  discovery?.abort()
  if (visible) {
    refreshCapabilities().catch(() => undefined)
    refreshTimer = setInterval(() => { refreshCapabilities().catch(() => undefined) }, 60000)
    syncByokState()
    refreshLocalSnapshot().catch(() => undefined)
    onSyncKb(false).catch(() => undefined)
    isNearBottom.value = true
    scrollToBottom(true)
  }
})

onMounted(() => {
  if (props.modelValue) {
    refreshCapabilities().catch(() => undefined)
    refreshTimer = setInterval(() => { refreshCapabilities().catch(() => undefined) }, 60000)
  }
  window.addEventListener(BYOK_UPDATED_EVENT, syncByokState)
})

onBeforeUnmount(() => {
  controller?.abort()
  discovery?.abort()
  clearInterval(refreshTimer)
  for (const timer of verifyTimers) clearTimeout(timer)
  if (cooldownTimer) clearTimeout(cooldownTimer)
  if (copyResetTimer) clearTimeout(copyResetTimer)
  window.removeEventListener(BYOK_UPDATED_EVENT, syncByokState)
})
</script>

<style scoped>
.ai-card { width: 540px; max-width: 92vw; height: 100vh; overflow: hidden; }
.ai-toolbar { background: var(--q-primary); color: #fff; min-width: 0; }
.ai-title-col { min-width: 0; flex: 1; overflow:hidden; }
.ai-title-col > div { max-width:100%; }
.subtitle-text { color: rgba(255, 255, 255, 0.85); }
.ai-card :deep(.q-scrollarea__content) { width: 100% !important; max-width: 100% !important; box-sizing: border-box; }
.settings-panel { background: rgba(15, 23, 42, 0.03); }
.body--dark .settings-panel { background: rgba(255, 255, 255, 0.04); }
.empty { padding: 24px 8px; text-align: center; }
.message { display: flex; width: 100%; min-width: 0; margin-bottom: 12px; }
.message.user { justify-content: flex-end; }
.message.assistant { justify-content: flex-start; }
.message--notice { justify-content: center !important; margin-bottom: 10px; }
.form-submitted-notice {
  display: inline-flex;
  align-items: center;
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(36, 90, 199, 0.08);
  border: 1px solid rgba(36, 90, 199, 0.18);
  color: #475569;
  font-size: 12px;
  line-height: 1.4;
}
.body--dark .form-submitted-notice {
  background: rgba(59, 130, 246, 0.14);
  border-color: rgba(96, 165, 250, 0.28);
  color: #cbd5e1;
}
.bubble { max-width: 96%; min-width: 0; padding: 10px 12px; border-radius: 12px; word-break: break-word; overflow-wrap: anywhere; box-sizing: border-box; overflow: hidden; }
.bubble.user { max-width: 88%; background: var(--q-primary); color: #fff; border-bottom-right-radius: 4px; white-space: pre-wrap; }
.bubble.assistant { width: 100%; max-width: 100%; background: #f1f5f9; color: #0f172a; border-bottom-left-radius: 4px; }
.body--dark .bubble.assistant { background: #1e293b; color: #e2e8f0; }

.tool-traces { margin-bottom: 6px; }
.tool-capsule {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.45);
  background: rgba(255, 255, 255, 0.65);
  color: #475569;
  font-size: 12px;
  cursor: pointer;
  transition: background 0.15s ease;
}
.tool-capsule:hover { background: rgba(255, 255, 255, 0.95); }
.body--dark .tool-capsule {
  background: rgba(15, 23, 42, 0.55);
  border-color: rgba(148, 163, 184, 0.3);
  color: #cbd5e1;
}
.body--dark .tool-capsule:hover { background: rgba(15, 23, 42, 0.85); }
.tool-capsule__text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tool-trace-list {
  padding: 6px 8px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.04);
  border: 1px dashed rgba(148, 163, 184, 0.4);
  color: #475569;
}
.body--dark .tool-trace-list { background: rgba(15, 23, 42, 0.45); color: #cbd5e1; }
.tool-trace-row { display: flex; align-items: center; gap: 2px; padding: 1px 0; }

.msg-footer { display: flex; justify-content: flex-end; margin-top: 6px; padding-top: 4px; border-top: 1px solid rgba(148, 163, 184, 0.2); }
.msg-footer--user { border-top-color: rgba(255, 255, 255, 0.22); margin-top: 4px; padding-top: 2px; }
.copy-user-btn { color: rgba(255, 255, 255, 0.85) !important; font-size: 11px; min-height: 20px; }
.copy-user-btn:hover { color: #fff !important; }
.copy-full-btn { opacity: 0.78; font-size: 11.5px; }
.copy-full-btn:hover { opacity: 1; }

.md-body { line-height: 1.62; font-size: 13.5px; }
.md-body :deep(p) { margin: 0 0 8px; }
.md-body :deep(p:last-child) { margin-bottom: 0; }
.md-body :deep(h1), .md-body :deep(h2), .md-body :deep(h3), .md-body :deep(h4) { margin: 10px 0 6px; font-weight: 600; line-height: 1.35; }
.md-body :deep(h1) { font-size: 16px; }
.md-body :deep(h2) { font-size: 15px; }
.md-body :deep(h3) { font-size: 14px; }
.md-body :deep(ul), .md-body :deep(ol) { margin: 4px 0 8px; padding-left: 20px; }
.md-body :deep(li) { margin: 3px 0; }
.md-body :deep(code) { padding: 1px 5px; border-radius: 4px; background: rgba(15, 23, 42, 0.09); color: #0f172a; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.body--dark .md-body :deep(code) { background: rgba(255, 255, 255, 0.14); color: #f8fafc; }

.md-body :deep(.md-code-block) { margin: 8px 0; border-radius: 8px; overflow: hidden; background: #0f172a; border: 1px solid rgba(148, 163, 184, 0.28); }
.md-body :deep(.md-code-header) { display: flex; align-items: center; justify-content: space-between; padding: 4px 10px; background: #1e293b; color: #94a3b8; font-size: 11.5px; }
.md-body :deep(.md-code-lang) { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; text-transform: lowercase; }
.md-body :deep(.copy-code-btn) { border: 1px solid rgba(148, 163, 184, 0.35); background: transparent; color: #e2e8f0; border-radius: 4px; padding: 1px 8px; font-size: 11px; cursor: pointer; transition: all 0.15s ease; }
.md-body :deep(.copy-code-btn:hover) { background: rgba(255, 255, 255, 0.12); }
.md-body :deep(.copy-code-btn[data-copy-state='copied']) { border-color: #22c55e; color: #86efac; }
.md-body :deep(.md-code-block pre) { margin: 0; padding: 10px 12px; background: transparent; color: #e2e8f0; overflow-x: auto; font-size: 12.2px; line-height: 1.5; }
.md-body :deep(.md-code-block pre code) { padding: 0; background: transparent; color: inherit; }

.md-body :deep(blockquote) { margin: 8px 0; padding: 6px 10px; border-left: 3px solid var(--q-primary); border-radius: 0 6px 6px 0; background: rgba(37, 99, 235, 0.06); color: #334155; }
.body--dark .md-body :deep(blockquote) { background: rgba(59, 130, 246, 0.14); color: #cbd5e1; }

.md-body :deep(.md-table-wrap) { width: 100%; overflow-x: auto; margin: 8px 0; border-radius: 6px; border: 1px solid rgba(148, 163, 184, 0.35); }
.md-body :deep(table) { width: 100%; border-collapse: collapse; margin: 0; font-size: 12.5px; min-width: 260px; }
.md-body :deep(th), .md-body :deep(td) { border-bottom: 1px solid rgba(148, 163, 184, 0.3); border-right: 1px solid rgba(148, 163, 184, 0.22); padding: 6px 9px; text-align: left; }
.md-body :deep(th:last-child), .md-body :deep(td:last-child) { border-right: none; }
.md-body :deep(th) { background: rgba(15, 23, 42, 0.06); font-weight: 600; }
.md-body :deep(tbody tr:nth-child(even)) { background: rgba(15, 23, 42, 0.025); }
.body--dark .md-body :deep(th) { background: rgba(255, 255, 255, 0.08); }
.body--dark .md-body :deep(tbody tr:nth-child(even)) { background: rgba(255, 255, 255, 0.03); }

.md-body :deep(a) { color: var(--q-primary); text-decoration: underline; word-break: break-all; }
.body--dark .md-body :deep(a) { color: #93c5fd; }

.action-groups { display: flex; flex-direction: column; gap: 8px; }
.action-group__title { font-weight: 600; color: #475569; margin-bottom: 4px; }
.body--dark .action-group__title { color: #94a3b8; }
.action-group__btns { display: flex; flex-wrap: wrap; gap: 6px; }
.follow-up-actions { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 6px; border-top: 1px dashed rgba(148, 163, 184, 0.35); }
.follow-up-btn { font-size: 11.5px; }

.typing { display: flex; align-items: center; }
.body--dark .compose { background:#172033; }
.body--dark .ai-card :deep(.text-primary) { color:#93c5fd !important; }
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
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.command-preview { padding: 6px 10px; border-radius: 6px; background: #f1f5f9; color: #0f172a; }
.body--dark .command-preview { background: #1e293b; color: #e2e8f0; }
.raw { margin: 4px 0 0; padding: 8px; border-radius: 6px; background: #0f172a; color: #e2e8f0; overflow-x: auto; font-size: 12px; max-height: 220px; }
</style>
