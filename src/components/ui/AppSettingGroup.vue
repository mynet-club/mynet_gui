<template>
  <section class="ui-card app-setting-group">
    <div v-if="title || $slots.headerAction" class="app-setting-group__head">
      <div>
        <div class="app-setting-group__title">{{ title }}</div>
        <div v-if="description" class="app-setting-group__desc">{{ description }}</div>
      </div>
      <div v-if="$slots.headerAction" class="app-setting-group__action">
        <slot name="headerAction" />
      </div>
    </div>
    <div class="app-setting-group__body">
      <slot />
    </div>
  </section>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  title?: string
  description?: string
}>(), {
  title: '',
  description: ''
})
</script>

<style lang="scss" scoped>
.app-setting-group__head {
  padding: 14px 20px;
  border-bottom: 1px solid var(--ui-border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.app-setting-group__title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.app-setting-group__desc {
  font-size: 12px;
  color: var(--ui-text-muted);
  margin-top: 2px;
}

.app-setting-group__action {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
</style>
