<template>
  <section class="network-report" :aria-label="title">
    <header>
      <strong>{{ title }}</strong>
      <span v-if="status" role="status">{{ status }}</span>
    </header>
    <div v-if="running" aria-live="polite">
      {{ stages[data.stage] || '等待进度' }} · {{ data.elapsed_sec ?? 0 }} 秒
      <template v-if="data.total"> · {{ data.completed }} / {{ data.total }}</template>
      <q-linear-progress
        class="q-mt-sm"
        rounded
        :indeterminate="!data.total || data.stage === 'matrix'"
        :value="data.total ? data.completed / data.total : 0"
      />
    </div>
    <div v-if="data.reason || error" role="status">{{ error || data.reason }}</div>
    <div v-if="running || error" class="actions">
      <q-btn flat dense :label="paused || error ? '恢复查询' : '停止等待'" @click="toggle" />
      <q-btn
        v-if="running"
        flat
        dense
        color="negative"
        :disable="data.state === 'cancelling'"
        label="取消巡检"
        @click="cancel"
      />
      <small v-if="paused && running">任务仍在后台运行</small>
    </div>
    <template v-if="report?.summary && typeof report.summary === 'object'">
      <div class="counts">
        <div v-for="(label, key) in health" :key="key">
          <b>{{ report.summary[key] ?? '—' }}</b>{{ label }}
        </div>
      </div>
      <small>{{
        report.methodology?.scope === 'local_to_nodes'
          ? '仅测量本机到各设备，反向未测。'
          : '未列出的方向没有测量数据。'
      }}</small>
      <div v-if="data.task_id" class="actions">
        <q-btn
          v-for="(label, key) in sections"
          :key="key"
          flat
          dense
          size="sm"
          :color="section === key ? 'primary' : undefined"
          :label="label"
          @click="loadPage(key, 0)"
        />
      </div>
    </template>
    <template v-if="name === 'diagnose_connection' && data.source">
      <b>{{ data.source.node_name }} → {{ data.destination.node_name }}</b>
      <p>{{ data.summary }}</p>
      <div>正向 · {{ measure(data.forward) }}</div>
      <div>反向 · {{ measure(data.reverse) }}</div>
      <div v-for="a in data.anomalies" :key="a.code">{{ a.detail }}</div>
      <details
        v-if="
          data.source.node_id !== 'local' &&
          (typeof data.forward === 'string' || typeof data.reverse === 'string')
        "
      >
        <summary>测量两台设备之间的连接</summary>
        <small>仅使用已授权的 SSH 账号。只填来源时，反向保持未测。地址只用于本次检查。</small>
        <q-input
          dense
          outlined
          v-model.trim="fromAddress"
          :label="data.source.node_name + ' · 来源账号@主机'"
        />
        <q-input
          dense
          outlined
          v-model.trim="toAddress"
          :label="data.destination.node_name + ' · 反向账号@主机（可选）'"
        />
        <q-btn
          flat
          dense
          label="开始只读测量"
          :disable="!validAddress(fromAddress) || (!!toAddress && !validAddress(toAddress))"
          @click="measurePair"
        />
      </details>
      <q-btn
        v-if="data.source.node_id === 'local' && data.state === 'partial'"
        flat
        dense
        label="重试未完成检查"
        @click="call('diagnose_connection', { source_id: 'local', destination_id: data.destination.node_id })"
      />
      <q-btn
        flat
        dense
        label="换一台目标设备"
        @click="call('diagnose_connection', { source_id: data.source.node_id })"
      />
      <q-btn
        v-if="data.source.node_id === 'local'"
        flat
        dense
        label="查看基线"
        @click="call('get_network_history', { node_id: data.destination.node_id })"
      />
    </template>
    <template v-if="name === 'get_network_history'">
      <div v-if="data.policy">
        {{ data.policy.enabled ? '定期巡检已启用' : '定期巡检已暂停' }}
        <span v-if="data.policy.enabled"> · 下次 {{ date(data.next_run) }}</span>
      </div>
      <div v-if="data.comparison">
        <template v-if="typeof data.comparison === 'string'">{{ data.comparison }}</template>
        <template v-else
          >此前 {{ data.comparison.prior_samples }} 次平均 {{ data.comparison.baseline_ms }} ms， 本次变化
          {{ data.comparison.delta_ms }} ms，丢包变化
          {{ data.comparison.delta_loss_points }} 个百分点</template
        >
      </div>
      <details v-if="data.policy">
        <summary>巡检与留存设置</summary>
        <div class="policy">
          <q-input
            v-model.number="policy.interval_minutes"
            label="间隔（分钟）"
            type="number"
            min="15"
            max="10080"
            dense
          />
          <q-input
            v-model.number="policy.quiet_start"
            label="静默起始小时"
            type="number"
            min="0"
            max="23"
            dense
          />
          <q-input v-model.number="policy.quiet_end" label="结束小时" type="number" min="0" max="23" dense />
        </div>
        <small>以本机时间为准，起止相同表示不静默。最多保留 30 天或 200 条。</small>
        <div class="actions">
          <q-btn
            flat
            dense
            :label="data.policy.enabled ? '更新设置' : '启用巡检'"
            @click="call('manage_network_monitor', { ...policy, enabled: true })"
          />
          <q-btn
            v-if="data.policy.enabled"
            flat
            dense
            label="暂停"
            @click="call('manage_network_monitor', { enabled: false })"
          />
          <q-btn flat dense color="negative" label="清理历史" @click="call('clear_network_history', {})" />
        </div>
      </details>
    </template>
    <template v-if="name === 'get_network_topology'">
      <small>本机视角 · {{ date(data.observed_at) }}</small>
      <q-select v-model="source" emit-value map-options dense label="诊断来源" :options="sourceOptions" />
    </template>
    <div v-if="name === 'search_knowledge_base' && !rows.length">未找到相关经验</div>
    <div v-if="rows.length === 0 && page.items">
      {{ section === 'matrix' ? '缺少节点间测量，请选择已有授权的来源。' : '暂无记录' }}
    </div>
    <div v-if="section === 'matrix' && rows.length && wide" class="matrix">
      <table>
        <caption>
          行是来源，列是目标 · 平均延迟
        </caption>
        <thead>
          <tr>
            <th>设备</th>
            <th v-for="id in targets" :key="id">{{ id }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="from in sources" :key="from">
            <th>{{ from }}</th>
            <td v-for="to in targets" :key="to">{{ matrixValue(from, to) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <q-btn
      v-if="section === 'nodes' && normalCount"
      flat
      dense
      :label="expandHealthy ? '收起正常设备' : '显示正常设备（' + normalCount + '）'"
      @click="expandHealthy = !expandHealthy"
    />
    <div v-for="(row, i) in visibleRows" :key="i" class="observation">
      <template v-if="row.at">
        <b>{{ date(row.at) }} · {{ row.scheduled ? '定期' : '手动' }}</b>
        <div>{{ row.notice }}</div>
        <small v-if="row.sample">{{ measure(row.sample) }}</small>
        <small v-else>{{ formatCounts(row.summary) }}</small>
      </template>
      <template v-else-if="(row.from_id && row.to_id) || row.from_node">
        <b>{{ row.from_node }} → {{ row.to_node }}</b>
        <div>{{ measure(row) }}</div>
      </template>
      <template v-else-if="row.node_id || row.node_name">
        <div class="row items-center">
          <b class="col"
            >{{ row.node_name || row.node_id }} <small>· {{ row.node_id }}</small></b
          >
          <span>{{
            row.conflict
              ? '状态冲突'
              : health[row.status] || (row.online == null ? '' : row.online ? '在线' : '离线')
          }}</span>
        </div>
        <div v-if="row.detail">{{ row.detail }}</div>
        <div v-if="row.loss_pct !== undefined">{{ measure(row) }}</div>
        <small>{{
          [
            role[row.role || row.tunnel_role],
            row.network,
            row.last_seen,
            row.sources?.map((v: string) => (v === 'cloud' ? '云端' : '本机')).join(' / '),
          ]
            .filter(Boolean)
            .join(' · ')
        }}</small>
        <q-btn
          v-if="row.node_id && row.node_id !== source"
          flat
          dense
          size="sm"
          color="primary"
          label="检查连接"
          @click="
            call('diagnose_connection', {
              source_id: source,
              destination_id: row.node_id,
              task_id: data.task_id,
            })
          "
        />
      </template>
      <template v-else
        ><b>{{ row.title }}</b>
        <div>{{ row.snippet || row.summary || row.body }}</div></template
      >
    </div>
    <div v-if="page.offset || page.next_offset" class="actions">
      <q-btn
        flat
        dense
        :disable="!page.offset"
        label="上一页"
        @click="loadPage(section, Math.max(0, page.offset - 10))"
      />
      <small>{{ page.offset + 1 }}–{{ page.offset + rows.length }} / {{ page.count }}</small>
      <q-btn
        flat
        dense
        :disable="!page.next_offset"
        label="下一页"
        @click="loadPage(section, page.next_offset || 0)"
      />
    </div>
    <div v-if="data.operation_id && !data.dry_run">
      <div>{{ operationText(data) }}</div>
      <q-btn
        flat
        dense
        label="重新核验"
        @click="call('verify_operation', { operation_id: data.operation_id })"
      />
      <q-btn
        v-if="data.rollback_ready || data.state === 'applied'"
        flat
        dense
        color="negative"
        label="预览恢复"
        @click="call('rollback_operation', { operation_id: data.operation_id })"
      />
    </div>
  </section>
</template>

<script lang="ts">
const POLL_INTERVAL_MS = 4000
const lastPolledAtByTask = new Map<string, number>()
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { networkRead, operationText, type NetworkResult } from '../../services/ai/localToolBridge'
const props = defineProps<{ name: string; initial: NetworkResult; args: Record<string, unknown> }>()
const emit = defineEmits<{
  call: [name: string, args: Record<string, unknown>]
  updated: [data: NetworkResult]
}>()
function call(name: string, args: Record<string, unknown>) {
  emit('call', name, args)
}
const data = ref(props.initial)
const page = ref<NetworkResult>(props.initial)
const policy = ref({ ...props.initial.policy })
const error = ref('')
const paused = ref(false)
const source = ref('local')
const fromAddress = ref('')
const toAddress = ref('')
function validAddress(v: string) {
  return /^[A-Za-z_][A-Za-z0-9._-]{0,31}@[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(v)
}
function measurePair() {
  const from = data.value.source.node_id,
    to = data.value.destination.node_id
  const ssh_targets: Record<string, string> = { [from]: fromAddress.value }
  if (toAddress.value) ssh_targets[to] = toAddress.value
  call('network_health_audit', { node_ids: [from, to], include_peer_matrix: true, ssh_targets })
  fromAddress.value = ''
  toAddress.value = ''
}
const section = ref('')
const sections: Record<string, string> = {
  anomalies: '异常',
  nodes: '设备',
  local: '本机延迟',
  matrix: '互测矩阵',
  kb: '知识库',
}
const health: Record<string, string> = {
  healthy: '正常',
  degraded: '异常',
  offline: '离线',
  unreachable: '不可达',
}
const role: Record<string, string> = { p2p: '直连', relay: '中继', unknown: '路径未知', local: '本机' }
const titles: Record<string, string> = {
  get_network_topology: '网络拓扑',
  diagnose_connection: '连接诊断',
  get_network_history: '巡检历史',
  verify_operation: '变更核验',
  search_knowledge_base: '本地经验',
}
const states: Record<string, string> = {
  running: '进行中',
  cancelling: '取消中',
  cancelled: '已取消',
  completed: '已完成',
  partial: '部分完成',
  failed: '失败',
  interrupted: '已中断',
  verified: '验证通过',
  unknown: '结果未知',
  pending: '待核验',
  unhealthy: '服务异常',
  not_upgraded: '未升级',
  restored: '已恢复',
  measured: '已测量',
  applied: '已应用',
}
const stages: Record<string, string> = { discover: '获取设备', nodes: '检查设备', matrix: '节点间测量' }
const expandHealthy = ref(false)
const wide = ref(false)
const title = computed(() => titles[props.name] || '整网巡检')
const status = computed(() => states[data.value.state || ''])
const running = computed(() => ['running', 'cancelling'].includes(data.value.state || ''))
const report = computed(() => data.value.report ?? (data.value.task_id ? undefined : data.value))
const rows = computed(() => page.value.items || page.value.articles || [])
const normalCount = computed(() => rows.value.filter((r: NetworkResult) => r.status === 'healthy').length)
const visibleRows = computed(() =>
  section.value === 'nodes' && !expandHealthy.value
    ? rows.value.filter((r: NetworkResult) => r.status !== 'healthy')
    : rows.value,
)
const targets = computed(() =>
  Array.from(new Set<string>(rows.value.map((r: NetworkResult) => String(r.to_id || r.to_node)))),
)
const sources = computed(() =>
  Array.from(new Set<string>(rows.value.map((r: NetworkResult) => String(r.from_id || r.from_node)))),
)
function matrixValue(from: string, to: string) {
  const r = rows.value.find(
    (item: NetworkResult) =>
      String(item.from_id || item.from_node) === from && String(item.to_id || item.to_node) === to,
  )
  return r ? measure(r) : from === to ? '—' : '未测'
}
const sourceOptions = computed(() => [
  { label: '本机', value: 'local' },
  ...rows.value
    .filter((r: NetworkResult) => r.node_id)
    .map((r: NetworkResult) => ({ label: r.node_name + ' · ' + r.node_id, value: r.node_id })),
])
function date(raw: string) {
  return new Date(raw).toLocaleString('zh-CN', { hour12: false })
}
function measure(row: any) {
  if (typeof row === 'string') return row
  if (!row || row.measured === false || row.error || row.loss_pct === 'N/A') return row?.error || '未测'
  return (typeof row.avg_ms === 'number' ? row.avg_ms + ' ms' : '无回包') + ' · 丢包 ' + row.loss_pct + '%'
}
function formatCounts(row: Record<string, number>) {
  return Object.entries(health)
    .map(([k, v]) => v + ' ' + (row?.[k] ?? 0))
    .join(' · ')
}
let timer: ReturnType<typeof setTimeout> | undefined
let generation = 0
let pageSeq = 0
async function loadPage(key: string, offset: number) {
  const seq = ++pageSeq
  try {
    error.value = ''
    const result = data.value.task_id
      ? await networkRead('get_task_result', { task_id: data.value.task_id, section: key, offset, limit: 10 })
      : await networkRead(props.name, { ...props.args, offset, limit: 10 })
    if (seq !== pageSeq) return
    page.value = result
    section.value = key
  } catch {
    if (seq === pageSeq) error.value = '明细读取失败，请重新选择。'
  }
}
async function poll(cancel = false) {
  clearTimeout(timer)
  const seq = ++generation
  const taskId = data.value.task_id ? String(data.value.task_id) : ''
  if (taskId) lastPolledAtByTask.set(taskId, Date.now())
  try {
    const result = await networkRead(cancel ? 'cancel_task' : 'get_task_status', {
      task_id: data.value.task_id,
    })
    if (seq !== generation) return
    error.value = ''
    data.value = result
    emit('updated', result)
    if (!running.value && result.report)
      await loadPage(
        result.report.methodology?.scope === 'local_to_nodes+peer_to_peer'
          ? 'matrix'
          : result.report.anomalies_count
            ? 'anomalies'
            : 'nodes',
        0,
      )
  } catch {
    if (seq === generation) error.value = '连接中断，正在尝试恢复查询。'
  }
  if (seq === generation && running.value && !paused.value)
    timer = setTimeout(() => poll(), error.value ? 8000 : POLL_INTERVAL_MS)
}
function cancel() {
  paused.value = false
  poll(true)
}
function toggle() {
  if (!data.value.task_id) {
    loadPage(section.value, page.value.offset || 0)
    return
  }
  if (error.value || paused.value) {
    paused.value = false
    poll()
    return
  }
  paused.value = true
  generation++
  clearTimeout(timer)
}
const resize = () => {
  wide.value = window.innerWidth >= 700
}
onMounted(() => {
  resize()
  window.addEventListener('resize', resize)
  const taskId = data.value.task_id ? String(data.value.task_id) : ''
  if (!taskId) return
  if (!running.value && report.value) return
  const lastPolledAt = lastPolledAtByTask.get(taskId) || 0
  const elapsed = Date.now() - lastPolledAt
  if (running.value && lastPolledAt > 0 && elapsed < POLL_INTERVAL_MS) {
    timer = setTimeout(() => poll(), Math.max(250, POLL_INTERVAL_MS - elapsed))
    return
  }
  poll()
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
  generation++
  pageSeq++
  clearTimeout(timer)
})
</script>

<style scoped>
.network-report {
  --line: rgba(100, 116, 139, 0.26);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 12px;
  margin-top: 8px;
  background: var(--q-dark-page, #fff);
  background: light-dark(#fff, #182233);
  color: inherit;
  display: grid;
  gap: 10px;
  font-size: 13px;
  overflow-wrap: anywhere;
  grid-template-columns: minmax(0, 1fr);
}
.body--dark .network-report {
  background: #182233;
}
header,
.actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px;
}
header span {
  font-size: 12px;
  border: 1px solid var(--line);
  border-radius: 20px;
  padding: 2px 8px;
}
.counts,
.policy {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  text-align: center;
  gap: 6px;
}
.policy {
  grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
}
.counts div {
  background: rgba(100, 116, 139, 0.09);
  padding: 6px 0;
  border-radius: 8px;
  font-size: 12px;
}
.counts b {
  display: block;
  font-size: 20px;
  font-variant-numeric: tabular-nums;
}
.observation {
  border-top: 1px solid var(--line);
  padding-top: 8px;
}
small {
  font-size: 12px;
  opacity: 0.84;
}
summary {
  cursor: pointer;
}
.matrix {
  overflow: auto;
}
.matrix table {
  font-size: 12px;
  border-collapse: collapse;
}
.matrix th,
.matrix td {
  border: 1px solid var(--line);
  padding: 5px;
  white-space: nowrap;
}
p {
  margin: 0;
}
@media (max-width: 380px) {
  .counts {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
