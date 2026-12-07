<template>
  <q-dialog
    :model-value="modelValue"
    position="right"
    full-height
    square
    @update:model-value="(v) => $emit('update:modelValue', v)"
  >
    <div class="app-side-drawer" role="complementary" :style="{ width: `${width}px` }" @click.stop>
      <div class="app-side-drawer__head">
        <div class="app-side-drawer__titles">
          <h2 class="app-side-drawer__title">{{ title }}</h2>
          <div v-if="subtitle" class="app-side-drawer__sub">{{ subtitle }}</div>
        </div>
        <button
          type="button"
          class="ui-btn ui-btn--ghost app-side-drawer__close"
          aria-label="关闭"
          @click="$emit('update:modelValue', false)"
        >
          <q-icon name="close" size="18px" />
        </button>
      </div>

      <div class="app-side-drawer__body">
        <slot />
      </div>

      <div v-if="$slots.footer" class="app-side-drawer__foot">
        <slot name="footer" />
      </div>
    </div>
  </q-dialog>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  modelValue: boolean
  title: string
  subtitle?: string
  width?: number
}>(), {
  subtitle: '',
  width: 460
})

defineEmits<{
  'update:modelValue': [value: boolean]
}>()
</script>

<style lang="scss" scoped>
.app-side-drawer {
  pointer-events: auto;
  max-width: 92vw;
  height: 100%;
  background: var(--ui-bg-surface);
  border-left: 1px solid var(--ui-border);
  box-shadow: -12px 0 36px rgba(15, 23, 42, 0.16);
  display: flex;
  flex-direction: column;
}

.app-side-drawer__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
}

.app-side-drawer__titles {
  min-width: 0;
}

.app-side-drawer__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.app-side-drawer__sub {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.app-side-drawer__close {
  width: 30px;
  height: 30px;
  padding: 0;
  flex-shrink: 0;
}

.app-side-drawer__body {
  padding: 18px 20px;
  overflow-y: auto;
  flex: 1;
}

.app-side-drawer__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
}
</style>
