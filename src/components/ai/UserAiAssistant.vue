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

      <slot name="header-extra" />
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

      <AssistantMessageList
        ref="messageListRef"
        :messages="messages"
        :streaming="streaming"
        :send-cooldown="sendCooldown"
        :can-send-quick="loggedIn"
        :empty-title="t('ai.emptyTitle')"
        :empty-hint="t('ai.emptyHint')"
        :quick-questions="quickQuestions"
        :thinking-label="t('ai.thinking')"
        :copied-message-index="copiedMessageIndex"
        :is-near-bottom="isNearBottom"
        :show-back-to-bottom="false"
        :show-user-copy="false"
        :is-traces-expanded="isTracesExpanded"
        :render-assistant-html="renderAssistantHtml"
        :display-user-content="displayContent"
        :can-copy-assistant="message => displayContent(message).trim() !== ''"
        :message-action-ids="messageActionIds"
        :run-action-label="id => t('ai.runAction', { title: actionTitle(id) })"
        @scroll="onMessagesScroll"
        @scroll-to-bottom="scrollToBottom(true)"
        @ask-quick="askQuick"
        @toggle-traces="toggleTraces"
        @markdown-click="onMarkdownClick"
        @execute-proposal="onExecuteProposal"
        @cancel-proposal="card => { if (card.status === 'pending') card.status = 'cancelled' }"
        @action-click="id => emit('action-request', id)"
        @suggestion-click="onSuggestionClick"
        @copy-message="copyFullMessage"
      >
        <template #after-messages>
          <div v-if="sources.length > 0" class="sources q-mt-sm">
            <div class="text-caption text-grey-7 q-mb-xs">{{ t('ai.sources') }}</div>
            <div v-for="(source, index) in sources" :key="index" class="source-item text-caption">
              <q-icon name="article" size="14px" class="q-mr-xs" />
              <span>{{ sourceLabel(source) }}</span>
            </div>
          </div>
        </template>
      </AssistantMessageList>

      <q-separator />

      <AssistantComposer
        v-model="draft"
        v-model:slash-selected-index="slashSelectedIndex"
        :slash-commands="matchedSlashCommands"
        :slash-menu-open="slashMenuOpen"
        placeholder="输入 / 查看快捷命令（如 /list），或直接提问…"
        :input-disabled="!loggedIn"
        :list-disabled="streaming"
        :streaming="streaming"
        :can-send="canSend"
        :stop-label="t('ai.stop')"
        :send-label="t('ai.send')"
        @dismiss-slash="slashMenuDismissed = true"
        @select-slash="cmd => executeSlashCommand(cmd)"
        @push-list="pushCommonActionsMessage"
        @stop="stop"
        @enter="onInputEnter"
      />
    </q-card>
  </q-dialog>

  <ByokConfigDialog v-model="byokConfigOpen" />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '../../stores/auth'
import { tokenManager } from '../../utils/tokenManager'
import { isLiteRoutePath, type AssistantUiMode } from '../../services/ai/liteNavigation'
import { extractActionIds, stripActionMarkers } from '../../services/ai/actionMarkers'
import {
  copyTextToClipboard,
  handleMarkdownCodeCopy,
  renderAssistantMarkdown,
} from '../../services/ai/markdown'
import {
  matchSlashCommands,
  resolveExactSlashCommand,
  type SlashCommandItem,
  type SuggestedActionButton,
} from '../../services/ai/slashCommands'
import {
  releaseCloudAssistant,
  useCloudAssistantController,
  type AssistantUiMessage,
} from '../../services/ai/assistantSessionController'
import ByokConfigDialog from './ByokConfigDialog.vue'
import AssistantMessageList from './AssistantMessageList.vue'
import AssistantComposer from './AssistantComposer.vue'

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
  target?: import('../../services/ai/assistantScope').AssistantTarget
  uiMode?: AssistantUiMode | undefined
  sessionKey?: string | undefined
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
const route = useRoute()
const router = useRouter()
const { t } = useI18n()

const resolvedSessionKey = props.sessionKey || (props.actionMarkers ? 'cloud-local-diag' : 'cloud')
const session = useCloudAssistantController(resolvedSessionKey, props.target)

const {
  messages,
  draft,
  streaming,
  sendCooldown,
  error,
  fallbackNotice,
  sources,
  isNearBottom,
  copiedMessageIndex,
  slashMenuDismissed,
  slashSelectedIndex,
  reset,
  stop,
  pushCommonActionsMessage,
  onExecuteProposal,
} = session

const currentUiMode = computed<AssistantUiMode>(() => {
  if (props.uiMode) return props.uiMode
  return isLiteRoutePath(route.path) ? 'lite' : 'pro'
})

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

const title = computed(() => props.titleOverride || t('ai.title'))
const subtitle = computed(() => props.subtitleOverride || t('ai.subtitle'))

const authStore = useAuthStore()
const loggedIn = computed(() => authStore.isAuthenticated || Boolean(tokenManager.getAccessToken()))
const byokConfigOpen = ref(false)
const messageListRef = ref<{ scrollToBottom: () => void } | null>(null)

const knownActionIds = computed(() => props.actions.map((action) => action.id))
const quickQuestions = computed(() => [
  t('ai.quick.nodes'),
  t('ai.quick.utc'),
  t('ai.quick.troubleshoot'),
])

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

function buildSendOptions() {
  return {
    loggedIn: loggedIn.value,
    contextSnapshot: props.contextSnapshot,
    errorGenericText: t('ai.errorGeneric'),
  }
}

function displayContent(message: AssistantUiMessage): string {
  return props.actionMarkers && message.role === 'assistant'
    ? stripActionMarkers(message.content)
    : message.content
}

function renderAssistantHtml(message: AssistantUiMessage): string {
  return renderAssistantMarkdown(displayContent(message))
}

function messageActionIds(message: AssistantUiMessage): string[] {
  return props.actionMarkers && message.role === 'assistant'
    ? extractActionIds(message.content, knownActionIds.value)
    : []
}

function actionTitle(id: string): string {
  return props.actions.find((action) => action.id === id)?.title ?? id
}

function isTracesExpanded(index: number): boolean {
  return session.isTracesExpanded(index, currentUiMode.value)
}

function toggleTraces(index: number): void {
  session.toggleTraces(index, currentUiMode.value)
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
  if (force) isNearBottom.value = true
  messageListRef.value?.scrollToBottom()
}

function onMarkdownClick(event: MouseEvent): void {
  handleMarkdownCodeCopy(event).catch(() => undefined)
}

async function copyFullMessage(message: AssistantUiMessage, index: number): Promise<void> {
  const plain = displayContent(message).trim()
  if (!plain) return
  const ok = await copyTextToClipboard(plain)
  if (!ok) {
    $q.notify?.({ type: 'warning', message: '复制失败，请手动选中复制', timeout: 1800 })
    return
  }
  session.setCopiedMessageIndex(index)
}

function askQuick(question: string): void {
  session.askQuick(question, buildSendOptions())
}

function executeSlashCommand(cmd: SlashCommandItem): void {
  session.executeSlashCommand(cmd, buildSendOptions())
}

function onSuggestionClick(btn: SuggestedActionButton): void {
  session.onSuggestionClick(btn, buildSendOptions())
}

function send(): Promise<void> {
  return session.send(buildSendOptions())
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

function sourceLabel(source: Record<string, unknown>): string {
  const titleVal = source.title ?? source.name ?? source.document_name ?? source.id
  const heading = source.heading ?? source.section
  const base = typeof titleVal === 'string' ? titleVal : t('ai.sources')
  return typeof heading === 'string' && heading !== '' ? `${base} · ${heading}` : base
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
  (value) => {
    session.open.value = value
    if (value) {
      isNearBottom.value = true
      scrollToBottom(true)
    }
  },
)

onMounted(() => {
  session.open.value = props.modelValue
})

onBeforeUnmount(() => {
  unbindView()
  releaseCloudAssistant(resolvedSessionKey, session)
})
</script>

<style scoped>
.ai-card { width: 540px; max-width: 92vw; height: 100vh; overflow: hidden; }
.ai-toolbar { background: var(--q-primary); color: #fff; min-width: 0; }
.ai-toolbar .text-caption { color: rgba(255, 255, 255, 0.75); }
.ai-card :deep(.q-scrollarea__content) { width: 100% !important; max-width: 100% !important; box-sizing: border-box; }
.sources { border-top: 1px dashed #cbd5e1; padding-top: 8px; }
.source-item { display: flex; align-items: center; color: #475569; }
</style>
