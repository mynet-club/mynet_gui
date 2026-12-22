<template>
  <q-card flat bordered class="history-panel q-ma-sm q-pa-sm">
    <div class="row items-center justify-between q-mb-xs">
      <div class="text-caption text-weight-medium">最近助手操作记录</div>
      <div class="row items-center q-gutter-xs">
        <q-btn flat dense round size="xs" icon="refresh" aria-label="刷新记录" :loading="loading" @click="load" />
        <q-btn flat dense round size="xs" icon="close" aria-label="关闭记录" @click="emit('close')" />
      </div>
    </div>

    <div v-if="loading && items.length === 0" class="text-caption text-grey-6 q-py-xs">
      正在加载操作记录…
    </div>
    <div v-else-if="items.length === 0" class="text-caption text-grey-6 q-py-xs">
      暂无本机操作记录。
    </div>
    <div v-else class="history-list column q-gutter-xs">
      <div v-for="entry in items" :key="entry.id" class="history-row q-pa-xs">
        <div class="row items-center justify-between no-wrap q-gutter-xs">
          <div class="text-caption text-weight-medium ellipsis">{{ entry.title || entry.action }}</div>
          <q-badge :color="statusColor(entry.status)" :label="statusLabel(entry.status)" />
        </div>
        <div class="text-caption text-grey-7 ellipsis">{{ entry.summary }}</div>
        <div class="row items-center justify-between q-mt-xs">
          <span class="text-caption text-grey-6">{{ formatTime(entry.created_at) }}</span>
          <q-btn
            v-if="entry.reversible && entry.rollback_action"
            flat
            dense
            no-caps
            size="xs"
            color="primary"
            label="回滚预览"
            :disable="busy"
            @click="emit('rollback-preview', entry)"
          />
        </div>
      </div>
    </div>
  </q-card>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { listTrustedOperationHistory, type AssistantHistoryEntry } from '../../services/ai/trustedExecution'

const props = defineProps<{
  scope: string
  busy?: boolean
}>()

const emit = defineEmits<{
  close: []
  'rollback-preview': [entry: AssistantHistoryEntry]
}>()

const items = ref<AssistantHistoryEntry[]>([])
const loading = ref(false)

function statusColor(status: string): string {
  const s = (status || '').toLowerCase()
  if (s === 'done' || s === 'executed' || s === 'succeeded' || s === 'verified') return 'positive'
  if (s === 'failed' || s === 'error') return 'negative'
  if (s === 'queued' || s === 'running') return 'info'
  return 'grey-7'
}

function statusLabel(status: string): string {
  const s = (status || '').toLowerCase()
  if (s === 'done' || s === 'executed' || s === 'succeeded' || s === 'verified') return '已完成'
  if (s === 'failed' || s === 'error') return '失败'
  if (s === 'queued' || s === 'running') return '执行中'
  if (s === 'cancelled') return '已取消'
  return status || '未知'
}

function formatTime(iso: string): string {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return iso
  }
}

async function load(): Promise<void> {
  loading.value = true
  try {
    items.value = await listTrustedOperationHistory(20, props.scope)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  load().catch(() => undefined)
})
</script>

<style scoped>
.history-panel {
  max-height: 240px;
  overflow-y: auto;
}
.history-row {
  border-radius: 6px;
  background: rgba(148, 163, 184, 0.08);
}
</style>
