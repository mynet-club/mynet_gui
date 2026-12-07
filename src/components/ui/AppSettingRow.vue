<template>
  <div class="app-setting-row">
    <div class="app-setting-row__meta">
      <div class="app-setting-row__label">{{ label }}</div>
      <div v-if="hint" class="app-setting-row__hint">{{ hint }}</div>
    </div>

    <div class="app-setting-row__value">
      <slot />
    </div>

    <div class="app-setting-row__action">
      <slot name="action" />
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  label: string
  hint?: string
}>(), {
  hint: ''
})
</script>

<style lang="scss" scoped>
.app-setting-row {
  padding: 15px 20px;
  display: grid;
  grid-template-columns: minmax(170px, 220px) minmax(0, 1fr) auto;
  align-items: center;
  gap: 16px;
  border-bottom: 1px solid var(--ui-border-subtle);
  transition: background-color 0.12s ease;

  &:last-child {
    border-bottom: none;
  }

  &:hover {
    background: var(--ui-bg-hover);
  }
}

.app-setting-row__label {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.app-setting-row__hint {
  font-size: 12px;
  color: var(--ui-text-muted);
  margin-top: 2px;
  line-height: 1.4;
}

.app-setting-row__value {
  min-width: 0;
}

.app-setting-row__action {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
</style>
