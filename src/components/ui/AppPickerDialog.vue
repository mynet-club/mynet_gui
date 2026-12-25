<template>
  <q-dialog
    :model-value="modelValue"
    @update:model-value="onDialogToggle"
  >
    <div class="app-picker-modal">
      <div class="app-picker-modal__head">
        <div>
          <h2 class="app-picker-modal__title">{{ title }}</h2>
          <div v-if="subtitle" class="app-picker-modal__sub">{{ subtitle }}</div>
        </div>
        <button
          type="button"
          class="ui-btn ui-btn--ghost app-picker-modal__close"
          aria-label="关闭"
          @click="close"
        >
          <q-icon name="close" size="18px" />
        </button>
      </div>

      <div class="app-picker-modal__body">
        <input
          v-if="searchable"
          v-model="query"
          type="text"
          class="app-picker-search"
          :placeholder="searchPlaceholder"
        />

        <div v-if="multiple" class="app-picker-selected">
          <span class="app-picker-selected__label">{{ selectedLabel }}</span>
          <template v-if="selectedItems.length > 0">
            <span
              v-for="(item, idx) in selectedItems"
              :key="item.value"
              class="app-order-chip"
            >
              <span class="app-order-tag" :class="{ 'is-backup': idx > 0 }">
                {{ idx === 0 ? primaryBadge : `${backupPrefix}${idx}` }}
              </span>
              <span>{{ item.label }}</span>
              <button
                type="button"
                class="app-order-chip__rm"
                aria-label="移除"
                @click.stop="toggleValue(item.value)"
              >
                ×
              </button>
            </span>
          </template>
          <span v-else class="app-picker-selected__empty">{{ emptySelectedText }}</span>
        </div>

        <div class="app-picker-list">
          <div
            v-for="opt in filteredOptions"
            :key="opt.value"
            class="app-picker-option"
            :class="{ 'is-selected': isSelected(opt.value), 'is-disabled': opt.disabled }"
            @click="!opt.disabled && toggleValue(opt.value)"
          >
            <div class="app-picker-option__main">
              <div class="app-picker-option__name">
                {{ opt.label }}
                <span v-if="opt.tag" class="app-picker-option__tag">· {{ opt.tag }}</span>
              </div>
              <div v-if="opt.meta" class="app-picker-option__meta ui-mono">{{ opt.meta }}</div>
            </div>
            <div class="app-picker-option__right">
              <span v-if="opt.badge" class="ui-pill" :class="`ui-pill--${opt.badgeTone || 'muted'}`">
                {{ opt.badge }}
              </span>
              <template v-if="isSelected(opt.value)">
                <span
                  v-if="multiple"
                  class="app-order-tag"
                  :class="{ 'is-backup': indexOfValue(opt.value) > 0 }"
                >
                  {{ indexOfValue(opt.value) === 0 ? primaryBadge : `${backupPrefix}${indexOfValue(opt.value)}` }}
                </span>
                <q-icon v-else name="check" size="18px" class="app-picker-check" />
              </template>
              <span v-else-if="!opt.disabled" class="app-picker-hint">选择</span>
            </div>
          </div>

          <div v-if="filteredOptions.length === 0" class="app-picker-empty">
            {{ emptyText }}
          </div>
        </div>
      </div>

      <div class="app-picker-modal__foot">
        <button
          v-if="multiple"
          type="button"
          class="ui-btn ui-btn--ghost ui-btn--sm"
          :disabled="draftValues.length === 0 || loading"
          @click="draftValues = []"
        >
          清空选择
        </button>
        <span v-else />

        <div class="app-picker-modal__actions">
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="loading"
            @click="close"
          >
            取消
          </button>
          <button
            type="button"
            class="ui-btn ui-btn--primary ui-btn--sm"
            :disabled="loading"
            @click="confirm"
          >
            <q-spinner v-if="loading" size="14px" color="white" />
            <span>{{ confirmText }}<template v-if="multiple">（{{ draftValues.length }}）</template></span>
          </button>
        </div>
      </div>
    </div>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

export interface PickerOption {
  value: string
  label: string
  meta?: string
  tag?: string
  badge?: string
  badgeTone?: 'ok' | 'warn' | 'err' | 'muted' | 'brand'
  disabled?: boolean
}

const props = withDefaults(defineProps<{
  modelValue: boolean
  title: string
  subtitle?: string
  options: PickerOption[]
  selected: string[]
  multiple?: boolean
  searchable?: boolean
  searchPlaceholder?: string
  selectedLabel?: string
  emptySelectedText?: string
  emptyText?: string
  primaryBadge?: string
  backupPrefix?: string
  confirmText?: string
  loading?: boolean
}>(), {
  subtitle: '',
  multiple: true,
  searchable: true,
  searchPlaceholder: '输入名称或 IP 快速筛选…',
  selectedLabel: '已选顺序：',
  emptySelectedText: '未选择（点击下方选项添加）',
  emptyText: '没有匹配的选项',
  primaryBadge: '主',
  backupPrefix: '备',
  confirmText: '应用',
  loading: false
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  confirm: [values: string[]]
}>()

const query = ref('')
const draftValues = ref<string[]>([])

watch(() => props.modelValue, (open) => {
  if (open) {
    query.value = ''
    draftValues.value = [...props.selected]
  }
})

const optionMap = computed(() => {
  const m = new Map<string, PickerOption>()
  for (const o of props.options) m.set(o.value, o)
  return m
})

const selectedItems = computed<PickerOption[]>(() =>
  draftValues.value.map((v) => optionMap.value.get(v) || { value: v, label: v })
)

const filteredOptions = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return props.options
  return props.options.filter((o) =>
    `${o.label} ${o.meta || ''} ${o.tag || ''} ${o.value}`.toLowerCase().includes(q)
  )
})

function indexOfValue(val: string): number {
  return draftValues.value.indexOf(val)
}

function isSelected(val: string): boolean {
  return indexOfValue(val) !== -1
}

function toggleValue(val: string) {
  if (!props.multiple) {
    draftValues.value = [val]
    return
  }
  const idx = draftValues.value.indexOf(val)
  if (idx >= 0) draftValues.value.splice(idx, 1)
  else draftValues.value.push(val)
}

function onDialogToggle(v: boolean) {
  emit('update:modelValue', v)
}

function close() {
  emit('update:modelValue', false)
}

function confirm() {
  emit('confirm', [...draftValues.value])
}
</script>

<style lang="scss" scoped>
.app-picker-modal {
  width: 540px;
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 64px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.app-picker-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.app-picker-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.app-picker-modal__sub {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.app-picker-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.app-picker-modal__body {
  padding: 16px 20px;
  overflow-y: auto;
  flex: 1;
}

.app-picker-search {
  width: 100%;
  height: 36px;
  padding: 0 12px;
  border-radius: 9px;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-bg-surface);
  color: var(--ui-text-primary);
  font-size: 13px;
  outline: none;
  margin-bottom: 12px;

  &:focus {
    border-color: var(--ui-accent);
  }
}

.app-picker-selected {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
  font-size: 12px;
}

.app-picker-selected__label {
  color: var(--ui-text-muted);
  font-weight: 600;
}

.app-picker-selected__empty {
  color: var(--ui-text-muted);
}

.app-order-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-radius: 7px;
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border-strong);
  font-size: 12px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.app-order-chip__rm {
  border: none;
  background: transparent;
  color: var(--ui-text-muted);
  cursor: pointer;
  padding: 0 2px;
  font-size: 14px;
  line-height: 1;

  &:hover {
    color: var(--ui-err);
  }
}

.app-order-tag {
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 700;
  background: var(--ui-accent);
  color: #ffffff;

  &.is-backup {
    background: var(--ui-bg-subtle);
    color: var(--ui-text-secondary);
  }
}

.app-picker-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.app-picker-option {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--ui-border);
  background: var(--ui-bg-surface);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  cursor: pointer;
  transition: border-color 0.12s ease, background-color 0.12s ease;

  &:hover:not(.is-disabled) {
    border-color: var(--ui-accent);
    background: var(--ui-bg-hover);
  }

  &.is-selected {
    border-color: var(--ui-accent);
    background: var(--ui-accent-soft);
  }

  &.is-disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.app-picker-option__main {
  min-width: 0;
}

.app-picker-option__name {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.app-picker-option__tag {
  font-weight: 400;
  font-size: 12px;
  color: var(--ui-text-muted);
}

.app-picker-option__meta {
  font-size: 12px;
  color: var(--ui-text-muted);
  margin-top: 2px;
}

.app-picker-option__right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.app-picker-check {
  color: var(--ui-accent);
}

.app-picker-hint {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.app-picker-empty {
  padding: 24px 12px;
  text-align: center;
  font-size: 13px;
  color: var(--ui-text-muted);
}

.app-picker-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: var(--ui-bg-canvas);
}

.app-picker-modal__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
