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
        <q-btn
          v-for="entry in shortcuts"
          :key="entry.name"
          dense
          flat
          size="sm"
          color="primary"
          :label="entry.label"
          :disable="streaming || executingProposal"
          @click="quickNetwork(entry.name, {})"
        />
        <q-btn
          v-if="capabilities.has('get_network_history')"
          flat
          dense
          size="sm"
          label="历史与定期巡检"
          :disable="streaming || executingProposal"
          @click="quickNetwork('get_network_history', {})"
        />
        <q-btn
          v-if="capabilities.has('remote_upgrade')"
          dense
          flat
          size="sm"
          color="primary"
          label="远端升级"
          :disable="streaming || executingProposal"
          @click="quickNetwork('remote_upgrade', {})"
        />
        <small v-if="capabilityNote">{{ capabilityNote }}</small>
      </div>

      <AssistantMessageList
        ref="messageListRef"
        :messages="messages"
        :streaming="streaming"
        :busy="streaming || executingProposal"
        :send-cooldown="sendCooldown"
        :can-send-quick="isConfigured"
        empty-title="本机智能排障与配置助手"
        empty-hint="支持按需调用本机检查、对端一致性、脱敏日志与云端拓扑工具；所有写操作均以结构化确认卡片呈现，经你点击确认后才会执行。"
        :quick-questions="quickQuestions"
        :copied-message-index="copiedMessageIndex"
        :is-near-bottom="isNearBottom"
        show-user-copy
        local-only-proposals
        :is-traces-expanded="isTracesExpanded"
        :render-assistant-html="renderAssistantHtml"
        :can-copy-assistant="canCopyAssistant"
        :message-action-ids="messageActionIds"
        :run-action-label="id => `执行：${actionTitle(id)}`"
        @scroll="onMessagesScroll"
        @scroll-to-bottom="scrollToBottom(true)"
        @ask-quick="q => askQuick(q)"
        @toggle-traces="toggleTraces"
        @markdown-click="onMarkdownClick"
        @cancel-proposal="card => { card.status = 'cancelled' }"
        @edit-proposal-target="quickNetwork('remote_upgrade', {})"
        @execute-proposal="onExecuteProposal"
        @action-click="openRepairById"
        @suggestion-click="onSuggestionClick"
        @copy-message="copyFullMessage"
      >
        <template #message-before-proposals="{ message }">
          <NetworkReportCard
            v-if="message.network"
            :name="message.network.name"
            :initial="message.network.data"
            :args="message.network.args"
            @call="quickNetwork"
            @updated="value => updateTask(message, value)"
          />
          <q-card v-if="message.report" flat bordered class="q-pa-sm q-mt-sm" role="status">
            <div class="text-weight-medium">{{ message.report.title }}</div>
            <div>{{ message.report.text }}</div>
            <q-btn
              v-if="message.report.retry"
              flat
              dense
              color="primary"
              label="重试检查"
              :disable="streaming || executingProposal"
              @click="message.report.retry()"
            />
          </q-card>
        </template>

        <template #message-after-proposals="{ message }">
          <template v-for="card in message.proposals" :key="card.id + '-verify'">
            <q-btn
              v-if="card.payload.operation_id && ['queued', 'unknown', 'done'].includes(card.status)"
              flat
              dense
              color="primary"
              label="核验操作"
              :disable="streaming || executingProposal"
              @click="quickNetwork('verify_operation', { operation_id: card.payload.operation_id })"
            />
          </template>
          <q-btn
            v-if="message.remaining && !hasDecision(message)"
            flat
            dense
            color="primary"
            label="继续处理剩余步骤"
            :disable="streaming || executingProposal"
            @click="resumeIntent(message)"
          />
          <!-- 交互式参数补充表单卡片（needs_input=true） -->
          <div
            v-if="!message.pending && message.role === 'assistant' && message.inputForms && message.inputForms.length > 0"
            class="input-forms-list q-mt-sm"
          >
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
        </template>
      </AssistantMessageList>

      <q-separator />

      <AssistantComposer
        v-model="draft"
        v-model:slash-selected-index="slashSelectedIndex"
        :slash-commands="matchedSlashCommands"
        :slash-menu-open="slashMenuOpen"
        :placeholder="executingProposal ? '正在执行当前操作，请等待完成后再继续对话…' : '输入 / 查看快捷命令（如 /list），或直接描述排障需求…'"
        :input-disabled="!isConfigured || executingProposal"
        :list-disabled="streaming || executingProposal"
        :streaming="streaming"
        :can-send="canSend"
        @dismiss-slash="slashMenuDismissed = true"
        @select-slash="executeSlashCommand"
        @push-list="pushCommonActionsMessage"
        @stop="stop"
        @enter="onInputEnter"
      />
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
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { isLiteRoutePath, type AssistantUiMode } from '../../services/ai/liteNavigation'
import { extractActionIds, stripActionMarkers } from '../../services/ai/actionMarkers'
import {
  copyTextToClipboard,
  handleMarkdownCodeCopy,
  renderAiMarkdown,
} from '../../services/ai/markdown'
import {
  matchSlashCommands,
  resolveExactSlashCommand,
} from '../../services/ai/slashCommands'
import {
  useByokAssistantController,
  type AssistantUiMessage,
} from '../../services/ai/assistantSessionController'
import ByokConfigDialog from './ByokConfigDialog.vue'
import AssistantMessageList from './AssistantMessageList.vue'
import AssistantComposer from './AssistantComposer.vue'
import NetworkReportCard from './NetworkReportCard.vue'
import InteractiveQuestionsCard from './InteractiveQuestionsCard.vue'
import { LocalApiError } from '../../services/local/localApi'
import {
  REPAIR_ACTIONS,
  getRepairAction,
  runRepairAction,
  type RepairAction,
} from '../../services/local/repairActions'

const NEAR_BOTTOM_PX = 80

const props = defineProps<{
  modelValue: boolean
  uiMode?: AssistantUiMode
  sessionKey?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const $q = useQuasar()
const route = useRoute()
const router = useRouter()

const session = useByokAssistantController(props.sessionKey || 'byo')

const {
  messages,
  draft,
  streaming,
  executingProposal,
  sendCooldown,
  error,
  isNearBottom,
  copiedMessageIndex,
  slashMenuDismissed,
  slashSelectedIndex,
  allowProNavigation,
  activeModelBadge,
  isConfigured,
  localSnapshot,
  kbStatus,
  kbSyncing,
  capabilities,
  capabilityNote,
  shortcuts,
  canSend,
  syncByokState,
  onSyncKb,
  refreshLocalSnapshot,
  reset,
  askQuick,
  pushCommonActionsMessage,
  executeSlashCommand,
  onSuggestionClick,
  quickNetwork,
  onSubmitInputForm,
  resumeIntent,
  updateTask,
  hasDecision,
  send,
  stop,
  onExecuteProposal,
} = session

defineExpose({ localSnapshot })

const currentUiMode = computed<AssistantUiMode>(() => {
  if (props.uiMode) return props.uiMode
  return isLiteRoutePath(route.path) ? 'lite' : 'pro'
})

watch(
  () => route.path,
  (newPath) => {
    if (isLiteRoutePath(newPath)) {
      allowProNavigation.value = false
    } else {
      allowProNavigation.value = true
    }
  },
)

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => {
    session.open.value = value
    emit('update:modelValue', value)
  },
})

watch(
  () => session.open.value,
  (value) => {
    if (value !== props.modelValue) {
      emit('update:modelValue', value)
    }
  },
)

const configDialogOpen = ref(false)
const messageListRef = ref<{ scrollToBottom: () => void } | null>(null)
let previousScroll = 0

function scrollToBottom(force = false): void {
  if (!force && !isNearBottom.value) return
  if (force) isNearBottom.value = true
  messageListRef.value?.scrollToBottom()
}

function onMessagesScroll(info: {
  verticalPosition: number
  verticalSize: number
  verticalContainerSize: number
}): void {
  const distanceToBottom = info.verticalSize - info.verticalPosition - info.verticalContainerSize
  if (distanceToBottom <= NEAR_BOTTOM_PX) isNearBottom.value = true
  else if (info.verticalPosition < previousScroll) isNearBottom.value = false
  previousScroll = info.verticalPosition
}

function isTracesExpanded(index: number): boolean {
  return session.isTracesExpanded(index, currentUiMode.value)
}

function toggleTraces(index: number): void {
  session.toggleTraces(index, currentUiMode.value)
}

const knownActionIds = REPAIR_ACTIONS.map((a) => a.id)
const quickQuestions = [
  '新手上手：检查我的进度，一步步带我完成注册、建节点和分享加速',
  '帮我深度检查本机健康状态、对端一致性和最近日志',
  '列出我云端所有节点，看看哪些节点开启了按需触达',
  '怎么添加好友节点并把我的域名加速分享给好友？',
]

const matchedSlashCommands = computed(() => matchSlashCommands(draft.value, 'local'))
const slashMenuOpen = computed(
  () => !streaming.value && !slashMenuDismissed.value && matchedSlashCommands.value.length > 0,
)

watch(draft, () => {
  slashMenuDismissed.value = false
  slashSelectedIndex.value = 0
})

function onMarkdownClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null
  if (anchor) {
    const href = anchor.getAttribute('href') || ''
    if (session.handleMarkdownLinkClick(href)) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
  }
  handleMarkdownCodeCopy(event).catch(() => undefined)
}

async function copyFullMessage(message: AssistantUiMessage, index: number): Promise<void> {
  const raw =
    message.role === 'user'
      ? (message.displayContent ?? message.content)
      : stripActionMarkers(message.content)
  const plain = raw.trim()
  if (!plain) return
  const ok = await copyTextToClipboard(plain)
  if (!ok) {
    $q.notify?.({ type: 'warning', message: '复制失败，请手动选中复制', timeout: 1800 })
    return
  }
  session.setCopiedMessageIndex(index)
}

function renderAssistantHtml(message: AssistantUiMessage): string {
  return renderAiMarkdown(stripActionMarkers(message.content))
}

function canCopyAssistant(message: AssistantUiMessage): boolean {
  return stripActionMarkers(message.content).trim() !== ''
}

function messageActionIds(message: AssistantUiMessage): string[] {
  return message.role === 'assistant' && !message.pending && !message.proposals?.length && !message.inputForms?.length
    ? extractActionIds(message.content, knownActionIds)
    : []
}

function actionTitle(id: string): string {
  return getRepairAction(id)?.title ?? id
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
    await refreshLocalSnapshot(true)
  } catch (e) {
    repairError.value = e instanceof LocalApiError
      ? (e.stdout || e.stderr || e.message)
      : (e as Error).message
  } finally {
    repairRunning.value = false
  }
}

const unbindView = session.bindView({
  getUiMode: () => currentUiMode.value,
  getRoutePath: () => route.path,
  pushRoute: (target) => {
    router.push?.(target)?.catch?.(() => undefined)
  },
  notify: (payload) => {
    $q.notify?.(payload)
  },
  onScrollToBottom: (force) => scrollToBottom(force),
})

watch(
  () => props.modelValue,
  (visible) => {
    session.open.value = visible
    session.onDrawerVisibilityChange(visible)
  },
)

onMounted(() => {
  session.open.value = props.modelValue
  if (props.modelValue) {
    session.onDrawerVisibilityChange(true)
  }
})

onBeforeUnmount(() => {
  // Detach only this view; keep session messages, incomplete steps, and in-flight tasks alive across layout switches.
  unbindView()
})
</script>

<style scoped>
.ai-card { width: 540px; max-width: 92vw; height: 100vh; overflow: hidden; }
.ai-toolbar { background: var(--q-primary); color: #fff; min-width: 0; }
.ai-title-col { min-width: 0; flex: 1; overflow: hidden; }
.ai-title-col > div { max-width: 100%; }
.subtitle-text { color: rgba(255, 255, 255, 0.85); }
.ai-card :deep(.q-scrollarea__content) { width: 100% !important; max-width: 100% !important; box-sizing: border-box; }
.body--dark .ai-card :deep(.text-primary) { color: #93c5fd !important; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.command-preview { padding: 6px 10px; border-radius: 6px; background: #f1f5f9; color: #0f172a; }
.body--dark .command-preview { background: #1e293b; color: #e2e8f0; }
.raw { margin: 4px 0 0; padding: 8px; border-radius: 6px; background: #0f172a; color: #e2e8f0; overflow-x: auto; font-size: 12px; max-height: 220px; }
</style>
