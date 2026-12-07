<template>
  <header class="app-page-header">
    <div class="app-page-header__left">
      <div class="app-page-header__title-row">
        <h1 class="app-page-header__title">{{ title }}</h1>
        <slot name="badge">
          <span v-if="badge" class="ui-pill" :class="`ui-pill--${badgeTone}`">
            <span v-if="badgeDot" class="ui-dot" :class="`ui-dot--${badgeTone}`" />
            {{ badge }}
          </span>
        </slot>
      </div>
      <p v-if="subtitle" class="app-page-header__subtitle">{{ subtitle }}</p>
    </div>

    <div v-if="$slots.actions" class="app-page-header__actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  title: string
  subtitle?: string
  badge?: string
  badgeTone?: 'ok' | 'warn' | 'err' | 'muted' | 'brand'
  badgeDot?: boolean
}>(), {
  subtitle: '',
  badge: '',
  badgeTone: 'muted',
  badgeDot: false
})
</script>

<style lang="scss" scoped>
.app-page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}

.app-page-header__left {
  min-width: 0;
}

.app-page-header__title-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.app-page-header__title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: var(--ui-text-primary);
}

.app-page-header__subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--ui-text-muted);
}

.app-page-header__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
</style>
