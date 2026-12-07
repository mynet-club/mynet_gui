<template>
  <q-dialog v-model="isOpen" persistent>
    <div class="pool-modal">
      <div class="pool-modal__head">
        <div>
          <h2 class="pool-modal__title">{{ $t('ippools.createPool') }}</h2>
          <div class="pool-modal__sub">在当前网络区内自动分配新的虚拟 IP 地址段</div>
        </div>
        <button
          type="button"
          class="ui-btn ui-btn--ghost pool-modal__close"
          aria-label="关闭"
          @click="isOpen = false"
        >
          <q-icon name="close" size="18px" />
        </button>
      </div>

      <div class="pool-modal__body">
        <AppNoticeBanner
          v-if="remainingPools === 0"
          tone="err"
          :message="$t('ippools.quotaExhausted')"
        />
        <AppNoticeBanner
          v-else
          tone="info"
          :message="$t('ippools.quotaInfo', { current: currentPoolsCount, max: statistics?.user_quota || MAX_POOLS_PER_ZONE })"
        />

        <!-- 创建数量 -->
        <div class="pool-modal__field">
          <div class="pool-modal__label">{{ $t('ippools.createCount') }}</div>
          <div class="pool-modal__hint">每个资源包独立管理一段 IP 地址，可按用途分别创建</div>
          <div v-if="poolsCountOptions.length > 0" class="ui-segmented">
            <button
              v-for="opt in poolsCountOptions"
              :key="opt.value"
              type="button"
              :class="{ 'is-active': form.poolsCount === opt.value }"
              :disabled="remainingPools === 0"
              @click="form.poolsCount = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <!-- 连续性选择（直接内联说明，不再弹窗套弹窗） -->
        <div v-if="currentPoolsCount > 0" class="pool-modal__field">
          <div class="pool-modal__label">{{ $t('ippools.continuous') }}</div>
          <div class="pool-modal__hint">连续分配会让相邻 IP 池紧邻排布（如 10.0.0.0/24 与 10.0.1.0/24），便于路由规划</div>
          <div class="ui-segmented">
            <button
              v-for="opt in continuousOptions"
              :key="String(opt.value)"
              type="button"
              :class="{ 'is-active': form.continuous === opt.value }"
              @click="form.continuous = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <!-- 目标池选择 -->
        <div v-if="shouldShowTargetPool" class="pool-modal__field">
          <label class="pool-modal__label">{{ $t('ippools.selectTargetPool') }}</label>
          <select v-model="form.targetPoolSequence" class="pool-modal__select">
            <option value="">请选择目标 IP 池</option>
            <option v-for="opt in targetPoolOptions" :key="opt.value" :value="opt.value">
              {{ opt.label }}
            </option>
          </select>
          <div class="pool-modal__hint q-mt-xs">{{ targetPoolHint }}</div>
        </div>

        <div v-if="form.continuous && currentPoolsCount === 1" class="pool-modal__note">
          {{ $t('ippools.autoSelectSinglePool', { poolName: targetPoolOptions[0]?.label || 'IP池' }) }}
        </div>
      </div>

      <div class="pool-modal__foot">
        <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="isOpen = false">
          {{ $t('common.cancel') }}
        </button>
        <button
          type="button"
          class="ui-btn ui-btn--primary ui-btn--sm"
          :disabled="!canCreate || createLoading"
          @click="handleCreate"
        >
          <q-spinner v-if="createLoading" size="13px" color="white" />
          <span>{{ $t('ippools.createPool') }}</span>
        </button>
      </div>
    </div>
  </q-dialog>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import debug from 'src/utils/debug'
import { useI18n } from 'vue-i18n'
import { useIPPools } from '../../composables/useIPPools'
import type { IPPool } from '../../types/ippool'
import AppNoticeBanner from '../ui/AppNoticeBanner.vue'

interface Props {
  modelValue: boolean
  existingPools: IPPool[]
}

const props = withDefaults(defineProps<Props>(), {
  modelValue: false,
  existingPools: () => []
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  'created': [pools: IPPool[]]
}>()

const MAX_POOLS_PER_ZONE = 3

const { t } = useI18n()
const { createLoading, autoAllocatePool, statistics, fetchStatistics } = useIPPools()

const isOpen = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
})

const form = ref({
  poolsCount: 1,
  continuous: false,
  targetPoolSequence: ''
})

const currentPoolsCount = computed(() => {
  const statsCount = statistics.value?.total_pools || 0
  return statsCount || props.existingPools.length
})

const remainingPools = computed(() => {
  const userQuota = statistics.value?.user_quota || MAX_POOLS_PER_ZONE
  return Math.max(0, userQuota - currentPoolsCount.value)
})

const poolsCountOptions = computed(() => {
  const options = []
  for (let i = 1; i <= remainingPools.value && i <= 3; i++) {
    options.push({
      label: `${i} ${t('ippools.poolsUnit')}`,
      value: i
    })
  }
  return options
})

const continuousOptions = computed(() => [
  { label: t('ippools.discontinuous'), value: false },
  { label: t('ippools.continuous'), value: true }
])

const shouldShowTargetPool = computed(() => form.value.continuous && props.existingPools.length > 1)

const targetPoolOptions = computed(() => {
  const sortedPools = [...props.existingPools].sort(
    (a, b) => (a.sequence_number ?? 0) - (b.sequence_number ?? 0)
  )

  return sortedPools.map((pool, index) => {
    const poolName = pool.name || `IP池 ${pool.sequence_number || pool.id}`
    const ipRange = `${pool.ip_range.start} - ${pool.ip_range.end}`

    let continuityInfo = ''
    if (sortedPools.length > 1) {
      if (index > 0) {
        const prevPool = sortedPools[index - 1]
        if (prevPool && (pool.sequence_number ?? 0) === (prevPool.sequence_number ?? 0) + 1) {
          continuityInfo += '↑连续'
        }
      }
      if (index < sortedPools.length - 1) {
        const nextPool = sortedPools[index + 1]
        if (nextPool && (nextPool.sequence_number ?? 0) === (pool.sequence_number ?? 0) + 1) {
          continuityInfo += continuityInfo ? ' ↓连续' : '↓连续'
        }
      }
      if (continuityInfo) continuityInfo = ` [${continuityInfo}]`
    }

    return {
      label: `${poolName} (${ipRange})${continuityInfo}`,
      value: (pool.sequence_number || pool.id).toString()
    }
  })
})

const canCreate = computed(() => !!(
  remainingPools.value > 0 &&
  form.value.poolsCount > 0 &&
  form.value.poolsCount <= remainingPools.value &&
  (!shouldShowTargetPool.value || form.value.targetPoolSequence)
))

const getActualTargetPoolSequence = computed(() => {
  if (!form.value.continuous) return null
  if (props.existingPools.length === 1) {
    const pool = props.existingPools[0]
    return (pool?.sequence_number || pool?.id)?.toString() || null
  }
  return form.value.targetPoolSequence || null
})

const targetPoolHint = computed(() => {
  if (props.existingPools.length <= 1) return t('ippools.selectTargetPoolHint')
  const sortedPools = [...props.existingPools].sort(
    (a, b) => (a.sequence_number ?? 0) - (b.sequence_number ?? 0)
  )
  let hasContinuousRegion = false
  for (let i = 1; i < sortedPools.length; i++) {
    const prevPool = sortedPools[i - 1]
    const currentPool = sortedPools[i]
    if (prevPool && currentPool && (currentPool.sequence_number ?? 0) === (prevPool.sequence_number ?? 0) + 1) {
      hasContinuousRegion = true
      break
    }
  }
  return hasContinuousRegion ? t('ippools.selectTargetPoolAdvancedHint') : t('ippools.selectTargetPoolHint')
})

const handleCreate = async () => {
  try {
    const targetSequence = getActualTargetPoolSequence.value
    const createdPools = await autoAllocatePool(
      form.value.poolsCount,
      form.value.continuous,
      targetSequence ? parseInt(targetSequence) : undefined,
      'server_cluster',
      `批量创建${form.value.poolsCount}个IP池`
    )
    emit('created', createdPools)
    isOpen.value = false
    resetForm()
  } catch (error) {
    debug.error('创建IP池失败:', error)
  }
}

const resetForm = () => {
  form.value = {
    poolsCount: 1,
    continuous: false,
    targetPoolSequence: ''
  }
}

watch(() => form.value.continuous, (continuous) => {
  if (!continuous) form.value.targetPoolSequence = ''
})

watch(() => props.existingPools.length, (newLength) => {
  if (newLength === 0 && form.value.continuous) {
    form.value.continuous = false
    form.value.targetPoolSequence = ''
  }
})

watch(isOpen, async (open) => {
  if (open) {
    resetForm()
    try {
      await fetchStatistics()
    } catch {
      // ignore
    }
    if (remainingPools.value === 1) {
      form.value.poolsCount = 1
    }
  }
})
</script>

<style lang="scss" scoped>
.pool-modal {
  width: 500px;
  max-width: calc(100vw - 32px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  overflow: hidden;
}

.pool-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.pool-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.pool-modal__sub {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.pool-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.pool-modal__body {
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.pool-modal__label {
  display: block;
  font-size: 13px;
  font-weight: 600;
  color: var(--ui-text-primary);
  margin-bottom: 4px;
}

.pool-modal__hint {
  font-size: 12px;
  color: var(--ui-text-muted);
  margin-bottom: 8px;
  line-height: 1.45;
}

.pool-modal__select {
  width: 100%;
  height: 36px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-bg-surface);
  color: var(--ui-text-primary);
  font-size: 13px;
  outline: none;

  &:focus {
    border-color: var(--ui-accent);
  }
}

.pool-modal__note {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--ui-accent-soft);
  color: var(--ui-accent);
  font-size: 12.5px;
}

.pool-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
