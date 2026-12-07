<template>
  <div class="app-notice-banner" :class="`app-notice-banner--${tone}`" role="status">
    <div class="app-notice-banner__body">
      <div class="app-notice-banner__title">
        <slot>{{ message }}</slot>
      </div>
      <div v-if="detail" class="app-notice-banner__detail">{{ detail }}</div>
    </div>
    <div v-if="$slots.actions || dismissible" class="app-notice-banner__actions">
      <slot name="actions" />
      <button
        v-if="dismissible"
        type="button"
        class="ui-btn ui-btn--ghost ui-btn--sm"
        @click="$emit('dismiss')"
      >
        忽略
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  tone?: 'info' | 'warn' | 'err' | 'ok'
  message?: string
  detail?: string
  dismissible?: boolean
}>(), {
  tone: 'info',
  message: '',
  detail: '',
  dismissible: false
})

defineEmits<{
  dismiss: []
}>()
</script>

<style lang="scss" scoped>
.app-notice-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 11px 16px;
  border-radius: 10px;
  border: 1px solid var(--ui-border);
  border-left: 3px solid var(--ui-accent);
  background: var(--ui-bg-surface);
  margin-bottom: 16px;
  box-shadow: var(--ui-shadow-card);

  &--info {
    border-left-color: var(--ui-accent);
    background: var(--ui-accent-soft);
    border-color: var(--ui-accent-border);
  }

  &--warn {
    border-left-color: var(--ui-warn);
    background: var(--ui-warn-soft);
    border-color: rgba(217, 119, 6, 0.28);
  }

  &--err {
    border-left-color: var(--ui-err);
    background: var(--ui-err-soft);
    border-color: rgba(220, 38, 38, 0.28);
  }

  &--ok {
    border-left-color: var(--ui-ok);
    background: var(--ui-ok-soft);
  }
}

.app-notice-banner__body {
  min-width: 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--ui-text-primary);
}

.app-notice-banner__detail {
  font-size: 12px;
  color: var(--ui-text-secondary);
  margin-top: 2px;
}

.app-notice-banner__actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
</style>
