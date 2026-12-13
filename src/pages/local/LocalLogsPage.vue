<template>
  <div class="ui-page-shell local-logs">
    <AppPageHeader
      title="运行日志"
      subtitle="查看本机守护进程实时事件环与落盘日志文件"
      :badge="tab === 'events' ? `${filteredEvents.length} 条事件` : `${files.length} 个文件`"
      badge-tone="muted"
    >
      <template #actions>
        <button
          v-if="tab === 'events'"
          type="button"
          class="ui-btn ui-btn--danger-ghost ui-btn--sm"
          :disabled="clearing || events.length === 0"
          @click="showClearConfirm = true"
        >
          清空事件
        </button>
        <button
          type="button"
          class="ui-btn ui-btn--outline ui-btn--sm"
          :disabled="loading"
          @click="loadLogs"
        >
          <q-spinner v-if="loading" size="13px" />
          <q-icon v-else name="refresh" size="15px" />
          <span>刷新</span>
        </button>
      </template>
    </AppPageHeader>

    <section class="ui-card local-logs__card">
      <div class="ui-table-toolbar">
        <div class="ui-segmented" role="tablist">
          <button
            type="button"
            role="tab"
            :class="{ 'is-active': tab === 'events' }"
            @click="tab = 'events'"
          >
            服务事件
          </button>
          <button
            v-for="f in files"
            :key="f.name"
            type="button"
            role="tab"
            :class="{ 'is-active': tab === 'file:' + f.name }"
            @click="tab = 'file:' + f.name"
          >
            {{ f.name }}
          </button>
        </div>

        <div v-if="tab === 'events'" class="local-logs__filters">
          <input
            v-model="keyword"
            type="text"
            class="local-logs__search"
            placeholder="筛选组件、消息或详情…"
          />
          <div class="ui-segmented" aria-label="日志行数">
            <button
              v-for="preset in linePresets"
              :key="preset"
              type="button"
              :class="{ 'is-active': lines === preset }"
              @click="lines = preset"
            >
              {{ preset }}行
            </button>
          </div>
        </div>
      </div>

      <template v-if="tab === 'events'">
        <div v-if="filteredEvents.length > 0" class="local-logs__table-wrap">
          <table class="ui-table">
            <thead>
              <tr>
                <th style="width: 96px">时间</th>
                <th style="width: 82px">级别</th>
                <th style="width: 116px">组件</th>
                <th>消息</th>
                <th style="width: 30%">详情</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in filteredEvents" :key="row.id">
                <td class="ui-mono local-logs__muted">{{ row.time || '—' }}</td>
                <td>
                  <span class="ui-pill" :class="levelToneClass(row.level)">
                    {{ row.level || 'INFO' }}
                  </span>
                </td>
                <td class="ui-mono local-logs__comp">{{ row.comp || '—' }}</td>
                <td class="local-logs__msg">{{ row.msg || '—' }}</td>
                <td class="ui-mono local-logs__attrs">{{ row.attrs || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-else class="local-logs__empty">
          <q-icon name="article" size="28px" class="local-logs__empty-icon" />
          <div class="local-logs__empty-title">
            {{ keyword.trim() ? '没有匹配的服务事件' : '暂无服务事件' }}
          </div>
          <div class="local-logs__empty-sub">
            {{ keyword.trim() ? '尝试清空筛选词或增加加载行数' : '本机守护进程产生新事件后会实时显示在这里' }}
          </div>
        </div>

        <div class="local-logs__foot">
          <span class="local-logs__muted">
            当前显示 {{ filteredEvents.length }} / 最近 {{ lines }} 行
          </span>
          <button
            v-if="moreAvailable"
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="loading"
            @click="loadMore"
          >
            加载更多
          </button>
          <span v-else class="local-logs__muted">已到末尾</span>
        </div>
      </template>

      <template v-else>
        <pre class="local-logs__raw ui-mono">{{ activeFile?.text || '（空文件）' }}</pre>
      </template>
    </section>

    <AppConfirmDialog
      v-model="showClearConfirm"
      title="清空服务事件日志？"
      message="仅清空本机内存事件环，磁盘上的日志文件会保留。"
      confirm-text="确认清空"
      :danger="true"
      :loading="clearing"
      @confirm="confirmClear"
    />
  </div>
</template>

<script setup lang="ts">
import { notifyError } from 'src/composables/useNotify'
import { feedback } from 'src/utils/feedback'
import { computed, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { localGatewayApi } from '../../services/local/localApi'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppConfirmDialog from '../../components/ui/AppConfirmDialog.vue'

interface LogEvent {
  time?: string
  level?: string
  comp?: string
  msg?: string
  attrs?: string
}

const $q = useQuasar()
const tab = ref('events')
const lines = ref(80)
const linePresets = [80, 200, 400]
const keyword = ref('')
const loading = ref(false)
const clearing = ref(false)
const showClearConfirm = ref(false)
const events = ref<LogEvent[]>([])
const files = ref<{ name: string; text: string }[]>([])

const moreAvailable = computed(() => events.value.length > 0 && events.value.length >= lines.value && lines.value < 400)

const eventRows = computed(() =>
  events.value.map((e, i) => ({
    id: i,
    time: e.time || '',
    level: e.level || '',
    comp: e.comp || '',
    msg: e.msg || '',
    attrs: e.attrs || ''
  }))
)

const filteredEvents = computed(() => {
  const q = keyword.value.trim().toLowerCase()
  if (!q) return eventRows.value
  return eventRows.value.filter((r) =>
    `${r.time} ${r.level} ${r.comp} ${r.msg} ${r.attrs}`.toLowerCase().includes(q)
  )
})

const activeFile = computed(() => {
  if (!tab.value.startsWith('file:')) return null
  const name = tab.value.slice(5)
  return files.value.find((f) => f.name === name) || null
})

function levelToneClass(level: string): string {
  const lv = (level || '').toUpperCase()
  if (lv.includes('ERR') || lv.includes('FATAL')) return 'ui-pill--err'
  if (lv.includes('WARN')) return 'ui-pill--warn'
  if (lv.includes('INFO')) return 'ui-pill--brand'
  return 'ui-pill--muted'
}

async function loadLogs() {
  loading.value = true
  try {
    const raw = await localGatewayApi.getLogs(lines.value) as unknown as {
      events?: LogEvent[]
      files?: { name: string; text: string }[]
    }
    events.value = raw.events || []
    files.value = raw.files || []
    if (tab.value.startsWith('file:') && !files.value.some((f) => 'file:' + f.name === tab.value)) {
      tab.value = 'events'
    }
  } catch {
    events.value = []
    files.value = []
  } finally {
    loading.value = false
  }
}

async function confirmClear() {
  clearing.value = true
  try {
    await localGatewayApi.runCommand(['logs', 'clear'], 15000)
    showClearConfirm.value = false
    $q.notify({ type: 'positive', message: '服务事件日志已清空', timeout: 2000 })
    await loadLogs()
  } catch {
    notifyError(feedback('logs'))
  } finally {
    clearing.value = false
  }
}

function loadMore() {
  lines.value = Math.min(lines.value + 100, 400)
}

watch(lines, () => {
  loadLogs().catch(() => undefined)
})

onMounted(() => {
  loadLogs()
})
</script>

<style lang="scss" scoped>
.local-logs__card {
  overflow: hidden;
}

.local-logs__filters {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.local-logs__search {
  width: 220px;
  height: 32px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-bg-surface);
  color: var(--ui-text-primary);
  font-size: 12.5px;
  outline: none;

  &:focus {
    border-color: var(--ui-accent);
  }
}

.local-logs__table-wrap {
  overflow-x: auto;
}

.local-logs__muted {
  color: var(--ui-text-muted);
  font-size: 12px;
}

.local-logs__comp {
  color: var(--ui-text-secondary);
  font-size: 12px;
}

.local-logs__msg {
  color: var(--ui-text-primary);
  word-break: break-word;
}

.local-logs__attrs {
  color: var(--ui-text-muted);
  font-size: 12px;
  word-break: break-all;
}

.local-logs__empty {
  padding: 40px 20px;
  text-align: center;
}

.local-logs__empty-icon {
  color: var(--ui-text-muted);
  margin-bottom: 8px;
}

.local-logs__empty-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.local-logs__empty-sub {
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.local-logs__foot {
  padding: 11px 20px;
  border-top: 1px solid var(--ui-border-subtle);
  background: var(--ui-bg-canvas);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.local-logs__raw {
  margin: 0;
  padding: 16px 20px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--ui-text-primary);
  background: var(--ui-bg-surface);
  overflow: auto;
  max-height: 62vh;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
