<template>
  <q-scroll-area ref="scrollRef" class="col q-pa-md" @scroll="onScroll">
    <div v-if="messages.length === 0" class="empty">
      <div class="text-subtitle2 q-mb-sm">{{ emptyTitle }}</div>
      <div class="text-caption text-grey-7 q-mb-md">{{ emptyHint }}</div>
      <div class="q-gutter-sm">
        <q-chip
          v-for="question in quickQuestions"
          :key="question"
          clickable
          outline
          color="primary"
          :disable="streaming || sendCooldown || !canSendQuick"
          @click="emit('ask-quick', question)"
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
        <!-- 可折叠工具调用轨迹胶囊（极致默认折叠，专家默认展开） -->
        <div
          v-if="message.role === 'assistant' && message.toolTraces && message.toolTraces.length > 0"
          class="tool-traces q-mb-xs"
        >
          <button
            type="button"
            class="tool-capsule"
            :aria-expanded="isTracesExpanded(index)"
            @click="emit('toggle-traces', index)"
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
          <span class="q-ml-sm text-caption">{{ thinkingLabel }}</span>
        </div>
        <div
          v-else-if="message.role === 'assistant'"
          class="content md-body"
          @click="emit('markdown-click', $event)"
          v-html="renderAssistantHtml(message)"
        />
        <div v-else class="content">{{ resolveUserText(message) }}</div>

        <!-- 业务扩展区（如 NetworkReportCard / report） -->
        <slot name="message-before-proposals" :message="message" :index="index" />

        <!-- 结构化 HITL 动作确认卡片（云端与本机共享组件） -->
        <div
          v-if="!message.pending && message.role === 'assistant' && message.proposals && message.proposals.length > 0"
          class="proposal-list q-mt-sm"
        >
          <ActionProposalCardView
            v-for="card in message.proposals"
            :key="card.id"
            :card="card"
            :local-only="localOnlyProposals"
            :busy="busy"
            @cancel="emit('cancel-proposal', card)"
            @edit-target="emit('edit-proposal-target', card)"
            @execute="(c, confirmed) => emit('execute-proposal', c, confirmed)"
          />
        </div>

        <!-- 提案后的扩展区（如核验按钮、剩余步骤、InteractiveQuestionsCard） -->
        <slot name="message-after-proposals" :message="message" :index="index" />

        <!-- 兼容旧 [[action:<id>]] 文本标记 -->
        <div v-if="message.role === 'assistant' && resolveActionIds(message).length > 0" class="action-row">
          <q-btn
            v-for="id in resolveActionIds(message)"
            :key="id"
            dense
            unelevated
            color="primary"
            icon="build"
            :label="resolveRunActionLabel(id)"
            class="q-mr-sm q-mt-sm"
            @click="emit('action-click', id)"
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
                :disable="btn.kind === 'prompt' && (streaming || sendCooldown || !canSendQuick)"
                @click="emit('suggestion-click', btn)"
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
            :disable="btn.kind === 'prompt' && (streaming || sendCooldown || !canSendQuick)"
            @click="emit('suggestion-click', btn)"
          />
        </div>

        <!-- 用户提示词底部：一键复制 -->
        <div
          v-if="showUserCopy && message.role === 'user' && !message.isSystemNotice && resolveUserText(message).trim() !== ''"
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
            @click="emit('copy-message', message, index)"
          />
        </div>

        <!-- 助手消息底部：复制全文 -->
        <div
          v-if="message.role === 'assistant' && !message.pending && resolveCanCopyAssistant(message)"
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
            @click="emit('copy-message', message, index)"
          />
        </div>
      </div>
    </div>

    <slot name="after-messages" />
  </q-scroll-area>
  <q-btn
    v-if="showBackToBottom && !isNearBottom"
    flat
    dense
    size="sm"
    icon="arrow_downward"
    label="回到最新消息"
    @click="emit('scroll-to-bottom')"
  />
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue'
import ActionProposalCardView from './ActionProposalCard.vue'
import type { ActionProposalCard } from '../../services/ai/actionProposals'
import type { SuggestedActionButton } from '../../services/ai/slashCommands'
import type {
  AssistantToolTraceItem,
  AssistantUiMessage,
} from '../../services/ai/assistantSessionController'

const props = withDefaults(defineProps<{
  messages: AssistantUiMessage[]
  streaming: boolean
  busy?: boolean
  sendCooldown?: boolean
  canSendQuick?: boolean
  emptyTitle: string
  emptyHint: string
  quickQuestions: string[]
  thinkingLabel?: string
  copiedMessageIndex: number | null
  isNearBottom: boolean
  showBackToBottom?: boolean
  showUserCopy?: boolean
  localOnlyProposals?: boolean
  isTracesExpanded: (index: number) => boolean
  renderAssistantHtml: (message: AssistantUiMessage) => string
  displayUserContent?: (message: AssistantUiMessage) => string
  canCopyAssistant?: (message: AssistantUiMessage) => boolean
  messageActionIds?: (message: AssistantUiMessage) => string[]
  runActionLabel?: (id: string) => string
}>(), {
  busy: false,
  sendCooldown: false,
  canSendQuick: true,
  thinkingLabel: '思考中…',
  showBackToBottom: true,
  showUserCopy: true,
  localOnlyProposals: false,
})

const emit = defineEmits<{
  scroll: [info: { verticalPosition: number; verticalSize: number; verticalContainerSize: number }]
  'scroll-to-bottom': []
  'ask-quick': [question: string]
  'toggle-traces': [index: number]
  'markdown-click': [event: MouseEvent]
  'execute-proposal': [card: ActionProposalCard, confirmed: boolean]
  'cancel-proposal': [card: ActionProposalCard]
  'edit-proposal-target': [card: ActionProposalCard]
  'action-click': [id: string]
  'suggestion-click': [btn: SuggestedActionButton]
  'copy-message': [message: AssistantUiMessage, index: number]
}>()

const scrollRef = ref<any>(null)

function onScroll(info: {
  verticalPosition: number
  verticalSize: number
  verticalContainerSize: number
}): void {
  emit('scroll', info)
}

function hasRunningTrace(traces: AssistantToolTraceItem[]): boolean {
  return traces.some((t) => t.state === 'running')
}

function hasErrorTrace(traces: AssistantToolTraceItem[]): boolean {
  return traces.some((t) => t.state === 'error')
}

function traceSummaryText(traces: AssistantToolTraceItem[]): string {
  const running = traces.filter((t) => t.state === 'running')
  const latest = traces[traces.length - 1]
  if (running.length > 0) {
    const active = running[running.length - 1]
    return `执行中 · ${active?.label ?? ''} (${traces.length - running.length}/${traces.length})`
  }
  return `已调用 ${traces.length} 个工具 · ${latest?.label ?? ''}`
}

function resolveUserText(message: AssistantUiMessage): string {
  if (props.displayUserContent) return props.displayUserContent(message)
  return message.displayContent ?? message.content
}

function resolveCanCopyAssistant(message: AssistantUiMessage): boolean {
  if (props.canCopyAssistant) return props.canCopyAssistant(message)
  return message.content.trim() !== ''
}

function resolveActionIds(message: AssistantUiMessage): string[] {
  return props.messageActionIds ? props.messageActionIds(message) : []
}

function resolveRunActionLabel(id: string): string {
  return props.runActionLabel ? props.runActionLabel(id) : `执行：${id}`
}

function scrollToBottom(): void {
  nextTick(() => {
    const comp = scrollRef.value
    const target = comp?.getScrollTarget?.()
    if (target) {
      target.scrollTop = target.scrollHeight
    } else if (comp && typeof comp.setScrollPercentage === 'function') {
      comp.setScrollPercentage('vertical', 1, 0)
    }
  })
}

defineExpose({ scrollToBottom })
</script>

<style scoped>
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
.md-body :deep(strong) { font-weight: 600; }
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
</style>
