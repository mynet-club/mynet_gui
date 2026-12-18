<template>
  <div class="compose q-pa-md">
    <!-- / 斜杠命令快捷提示面板 -->
    <div v-if="slashMenuOpen" class="slash-menu" role="listbox" aria-label="快捷命令">
      <div class="slash-menu__header">
        <span>快捷命令</span>
        <span class="slash-menu__hint">↑↓ 选择 · Enter 确认 · Esc 关闭</span>
      </div>
      <button
        v-for="(cmd, idx) in slashCommands"
        :key="cmd.command"
        type="button"
        class="slash-item"
        :class="{ 'slash-item--active': idx === slashSelectedIndex }"
        @mouseenter="emit('update:slashSelectedIndex', idx)"
        @mousedown.prevent="emit('select-slash', cmd)"
      >
        <q-icon :name="cmd.icon" size="16px" class="slash-item__icon" />
        <span class="slash-item__cmd">{{ cmd.command }}</span>
        <span class="slash-item__title">{{ cmd.title }}</span>
        <span class="slash-item__desc">{{ cmd.description }}</span>
      </button>
    </div>

    <q-input
      :model-value="modelValue"
      type="textarea"
      autogrow
      outlined
      dense
      :maxlength="2000"
      :placeholder="placeholder"
      :disable="inputDisabled"
      @update:model-value="v => emit('update:modelValue', String(v ?? ''))"
      @keydown="onKeydown"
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
        :disable="listDisabled"
        @click="emit('push-list')"
      />
      <span class="text-caption text-grey-7">{{ modelValue.length }} / 2000</span>
      <q-space />
      <q-btn v-if="streaming" outline color="negative" icon="stop" :label="stopLabel" @click="emit('stop')" />
      <q-btn v-else color="primary" unelevated icon="send" :label="sendLabel" :disable="!canSend" @click="emit('enter')" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { SlashCommandItem } from '../../services/ai/slashCommands'

const props = withDefaults(defineProps<{
  modelValue: string
  slashCommands: SlashCommandItem[]
  slashMenuOpen: boolean
  slashSelectedIndex: number
  placeholder: string
  inputDisabled: boolean
  listDisabled: boolean
  streaming: boolean
  canSend: boolean
  stopLabel?: string
  sendLabel?: string
}>(), {
  stopLabel: '停止',
  sendLabel: '发送',
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'update:slashSelectedIndex': [value: number]
  'dismiss-slash': []
  'select-slash': [cmd: SlashCommandItem]
  'push-list': []
  stop: []
  enter: []
}>()

function onKeydown(event: KeyboardEvent): void {
  // 中英文输入法（IME）选词/组词期间按下回车或方向键时严禁误触发送或菜单切换
  if (event.isComposing || event.keyCode === 229) return

  if (props.slashMenuOpen) {
    const len = props.slashCommands.length
    if (len > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        emit('update:slashSelectedIndex', (props.slashSelectedIndex + 1) % len)
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        emit('update:slashSelectedIndex', (props.slashSelectedIndex - 1 + len) % len)
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        emit('dismiss-slash')
        return
      }
      if (event.key === 'Tab') {
        const picked = props.slashCommands[props.slashSelectedIndex]
        if (picked) {
          event.preventDefault()
          emit('update:modelValue', picked.command)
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
    emit('enter')
  }
}
</script>

<style scoped>
.body--dark .compose { background: #172033; }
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
