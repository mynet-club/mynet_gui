<template>
  <div
    class="mode-switcher"
    :class="{ 'mode-switcher--block': block }"
    role="tablist"
    aria-label="空间切换"
  >
    <button
      type="button"
      role="tab"
      :aria-selected="!isCloud"
      class="mode-pill mode-pill--local"
      :class="{ 'is-active': !isCloud }"
      @click="goLocal"
    >
      <q-icon name="computer" size="15px" />
      <span>本机设备</span>
    </button>
    <button
      type="button"
      role="tab"
      :aria-selected="isCloud"
      class="mode-pill mode-pill--cloud"
      :class="{ 'is-active': isCloud }"
      @click="goCloud"
    >
      <q-icon name="cloud" size="15px" />
      <span>云端空间</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useExperienceStore } from '../../stores/experience'

withDefaults(defineProps<{
  block?: boolean
}>(), {
  block: false
})

const route = useRoute()
const router = useRouter()
const experienceStore = useExperienceStore()

const isCloud = computed(() => {
  const p = route.path || ''
  return p === '/cloud' || p.startsWith('/cloud/') || p === '/app' || p.startsWith('/app/')
})

function goLocal() {
  if (!isCloud.value) return
  const target = experienceStore.isGateway ? '/local/overview' : '/local/home'
  router.push(target).catch(() => undefined)
}

function goCloud() {
  if (isCloud.value) return
  router.push('/cloud/dashboard').catch(() => undefined)
}
</script>

<style lang="scss" scoped>
.mode-switcher {
  display: inline-flex;
  align-items: center;
  padding: 3px;
  border-radius: 10px;
  background: var(--ui-seg-track, #e6ecf3);
  border: 1px solid var(--ui-border, #e2e8f0);
  gap: 3px;
  flex-shrink: 0;

  &--block {
    display: grid;
    grid-template-columns: 1fr 1fr;
    width: 100%;
  }
}

.mode-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--ui-text-secondary, #475569);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;

  &:hover:not(.is-active) {
    color: var(--ui-text-primary, #0f172a);
    background: rgba(255, 255, 255, 0.55);
  }

  &.mode-pill--local.is-active {
    background: var(--ui-bg-surface, #ffffff);
    border-color: var(--ui-brand-local-border, #99dfd3);
    color: var(--ui-brand-local, #0f766e);
    font-weight: 600;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.1);
  }

  &.mode-pill--cloud.is-active {
    background: var(--ui-bg-surface, #ffffff);
    border-color: var(--ui-brand-cloud-border, #93c5fd);
    color: var(--ui-brand-cloud, #2563eb);
    font-weight: 600;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.1);
  }
}

.body--dark {
  .mode-pill {
    &:hover:not(.is-active) {
      color: #f8fafc;
      background: rgba(255, 255, 255, 0.06);
    }

    &.mode-pill--local.is-active,
    &.mode-pill--cloud.is-active {
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    }
  }
}
</style>
