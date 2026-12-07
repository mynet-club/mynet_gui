<template>
  <q-dialog
    :model-value="modelValue"
    @update:model-value="(v) => $emit('update:modelValue', v)"
  >
    <div class="app-confirm-modal">
      <div class="app-confirm-modal__head">
        <h2 class="app-confirm-modal__title">{{ title }}</h2>
        <button
          type="button"
          class="ui-btn ui-btn--ghost app-confirm-modal__close"
          aria-label="关闭"
          @click="$emit('update:modelValue', false)"
        >
          <q-icon name="close" size="18px" />
        </button>
      </div>
      <div class="app-confirm-modal__body">
        <slot>{{ message }}</slot>
      </div>
      <div class="app-confirm-modal__foot">
        <button
          type="button"
          class="ui-btn ui-btn--outline ui-btn--sm"
          :disabled="loading"
          @click="$emit('update:modelValue', false)"
        >
          {{ cancelText }}
        </button>
        <button
          type="button"
          class="ui-btn ui-btn--sm"
          :class="danger ? 'ui-btn--danger' : 'ui-btn--primary'"
          :disabled="loading"
          @click="$emit('confirm')"
        >
          <q-spinner v-if="loading" size="14px" color="white" />
          <span>{{ confirmText }}</span>
        </button>
      </div>
    </div>
  </q-dialog>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  modelValue: boolean
  title: string
  message?: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
  loading?: boolean
}>(), {
  message: '',
  confirmText: '确认',
  cancelText: '取消',
  danger: true,
  loading: false
})

defineEmits<{
  'update:modelValue': [value: boolean]
  confirm: []
}>()
</script>

<style lang="scss" scoped>
.app-confirm-modal {
  width: 420px;
  max-width: calc(100vw - 32px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  overflow: hidden;
}

.app-confirm-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.app-confirm-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.app-confirm-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.app-confirm-modal__body {
  padding: 16px 20px;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--ui-text-secondary);
}

.app-confirm-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
</style>
