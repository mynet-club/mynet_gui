<template>
  <div class="local-network">
    <div class="row items-center justify-between q-mb-md">
      <div class="text-h5">网络与拓扑</div>
      <div class="row items-center q-gutter-xs">
        <q-btn
          outline
          dense
          color="primary"
          icon="tune"
          label="选择连接对端"
          @click="goSelectPeers"
        >
          <q-tooltip>前往云端节点详情页，关闭「默认全网互通」后可只勾选要写入 route.conf 的对端</q-tooltip>
        </q-btn>
        <q-btn flat dense icon="refresh" label="刷新" :loading="loading" @click="loadAll" />
      </div>
    </div>

    <MynetAsyncState :state="uiState" :error="err" @retry="loadAll">
      <div class="row q-col-gutter-md q-mb-md">
        <div class="col-6 col-md-3">
          <MynetMetricCard
            label="连接端节点"
            :value="`${reachableEndpointCount} / ${tree.endpoints.length}`"
            :sub="unreachableEndpointCount ? `${unreachableEndpointCount} 个不可达` : '全部可达'"
            :tone="unreachableEndpointCount ? 'warn' : 'ok'"
          />
        </div>
        <div class="col-6 col-md-3">
          <MynetMetricCard
            label="下挂 LAN 子网"
            :value="String(tree.totalSubnets)"
            sub="挂载在端节点后的内网段"
          />
        </div>
        <div class="col-6 col-md-3">
          <MynetMetricCard
            label="Index 索引节点"
            :value="String(indexNodes.length)"
            :sub="indexNodes[0] ? `${indexNodes[0].addr}${indexNodes[0].port ? ':' + indexNodes[0].port : ''}` : '默认协调'"
          />
        </div>
        <div class="col-6 col-md-3">
          <MynetMetricCard
            label="系统路由"
            :value="String(sysRoutes.length)"
            :sub="`其中 MyNet 隧道 ${mynetSysRoutesCount} 条`"
            :tone="missing.length ? 'warn' : 'default'"
          />
        </div>
      </div>

      <MynetConfigCard title="端节点、子网与路由" class="q-mb-md">
        <q-tabs v-model="tab" dense align="left" class="text-grey-7" active-color="primary" indicator-color="primary">
          <q-tab name="peers" :label="`对端节点 (${tree.endpoints.length})`" />
          <q-tab name="tree" :label="`节点与子网树 (${tree.totalSubnets})`" />
          <q-tab name="topo" label="拓扑图" />
          <q-tab name="sysRoutes" :label="`系统路由 (${sysRoutes.length})`" />
        </q-tabs>
        <q-separator />

        <q-tab-panels v-model="tab" animated>
          <!-- Tab 1: 独立端节点列表（仅端节点，不混入网段） -->
          <q-tab-panel name="peers" class="panel-pad">
            <q-table
              flat
              dense
              row-key="key"
              :rows="endpointTableRows"
              :columns="endpointCols"
              :pagination="{ rowsPerPage: 50 }"
              :rows-per-page-options="[15, 30, 50]"
              no-data-label="暂无对端节点"
            >
              <template #body-cell-name="props">
                <q-td :props="props">
                  <div class="row items-center no-wrap q-gutter-xs">
                    <span class="text-weight-medium">{{ props.row.name }}</span>
                    <q-badge v-if="props.row.subnetCount > 0" outline color="primary" :label="`+${props.row.subnetCount} 子网`" />
                  </div>
                </q-td>
              </template>
              <template #body-cell-overlay="props">
                <q-td :props="props" class="mono">{{ props.row.overlay }}</q-td>
              </template>
              <template #body-cell-link="props">
                <q-td :props="props">
                  <q-badge :color="linkColor(props.row.link)" :label="linkLabel(props.row.link)" />
                </q-td>
              </template>
              <template #body-cell-reach="props">
                <q-td :props="props">
                  <q-badge :color="props.row.routed ? 'positive' : 'negative'" :label="props.row.routed ? '可达' : '不可达'" />
                </q-td>
              </template>
            </q-table>
          </q-tab-panel>

          <!-- Tab 2: 树形层级视图（端节点 → 下挂 LAN IP / 子网，圆角 └─ 连接线） -->
          <q-tab-panel name="tree" class="panel-pad">
            <div v-if="tree.endpoints.length === 0 && tree.orphanSubnets.length === 0" class="text-grey-7 q-pa-md">
              暂无已连接的对端节点或子网路由
            </div>

            <div v-else class="tree-list">
              <div v-for="ep in tree.endpoints" :key="ep.nodeId || ep.overlay" class="tree-group q-mb-sm">
                <div class="tree-parent row items-center no-wrap q-pa-sm rounded-borders" @click="toggleNode(ep.nodeId || ep.overlay)">
                  <q-icon
                    v-if="ep.lanSubnets.length > 0"
                    :name="isExpanded(ep.nodeId || ep.overlay) ? 'expand_more' : 'chevron_right'"
                    size="18px"
                    class="text-grey-6 q-mr-xs"
                  />
                  <q-icon v-else name="dns" size="16px" class="text-grey-5 q-mr-sm" />
                  <span class="text-weight-medium tree-parent-title">{{ ep.name }}</span>
                  <span class="mono text-caption text-grey-7 q-ml-sm">{{ ep.overlay }}</span>
                  <q-badge class="q-ml-sm" :color="linkColor(ep.link)" :label="linkLabel(ep.link)" />
                  <span v-if="ep.latencyMs" class="text-caption text-grey-7 q-ml-xs">{{ ep.latencyMs }} ms</span>
                  <q-space />
                  <span v-if="ep.lanSubnets.length > 0" class="text-caption text-grey-6 q-mr-sm">
                    {{ ep.lanSubnets.length }} 个下挂网段
                  </span>
                  <q-badge :color="ep.routed ? 'positive' : 'negative'" :label="ep.routed ? '可达' : '不可达'" />
                </div>

                <!-- 圆角 └─ 树形子节点（LAN 子网） -->
                <div v-if="ep.lanSubnets.length > 0 && isExpanded(ep.nodeId || ep.overlay)" class="tree-children">
                  <div v-for="sub in ep.lanSubnets" :key="sub.cidr" class="tree-child row items-center no-wrap">
                    <svg class="tree-elbow" width="22" height="26" viewBox="0 0 22 26" aria-hidden="true">
                      <path
                        d="M 4 0 L 4 11 Q 4 17 10 17 L 20 17"
                        fill="none"
                        stroke="#94a3b8"
                        stroke-width="1.5"
                        stroke-linecap="round"
                      />
                    </svg>
                    <div class="tree-child-pill row items-center no-wrap col">
                      <q-icon name="lan" size="15px" class="text-primary q-mr-xs" />
                      <span class="mono text-body2 text-weight-medium">{{ sub.cidr }}</span>
                      <span class="text-caption text-grey-7 q-ml-sm">经 {{ ep.overlay }} · {{ sub.iface }}</span>
                      <q-space />
                      <q-badge :color="sub.ok ? 'positive' : 'warning'" :label="sub.ok ? '已路由' : '路由缺失'" />
                    </div>
                  </div>
                </div>
              </div>

              <!-- 兜底：未匹配到端节点的独立子网 -->
              <div v-if="tree.orphanSubnets.length > 0" class="tree-group q-mt-md">
                <div class="tree-parent row items-center no-wrap q-pa-sm rounded-borders">
                  <q-icon name="hub" size="16px" class="text-grey-6 q-mr-sm" />
                  <span class="text-weight-medium text-grey-8">其他网段路由</span>
                </div>
                <div class="tree-children">
                  <div v-for="sub in tree.orphanSubnets" :key="sub.cidr" class="tree-child row items-center no-wrap">
                    <svg class="tree-elbow" width="22" height="26" viewBox="0 0 22 26" aria-hidden="true">
                      <path
                        d="M 4 0 L 4 11 Q 4 17 10 17 L 20 17"
                        fill="none"
                        stroke="#94a3b8"
                        stroke-width="1.5"
                        stroke-linecap="round"
                      />
                    </svg>
                    <div class="tree-child-pill row items-center no-wrap col">
                      <q-icon name="lan" size="15px" class="text-grey-7 q-mr-xs" />
                      <span class="mono text-body2">{{ sub.cidr }}</span>
                      <span class="text-caption text-grey-7 q-ml-sm">{{ sub.iface }}</span>
                      <q-space />
                      <q-badge :color="sub.ok ? 'positive' : 'warning'" :label="sub.ok ? '已路由' : '路由缺失'" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </q-tab-panel>

          <!-- Tab 3: 重画后的拓扑图（体现 Index 节点） -->
          <q-tab-panel name="topo" class="panel-pad">
            <MynetTopology
              :endpoints="tree.endpoints"
              :index-nodes="indexNodes"
              :self-name="tree.selfNode?.name"
              :self-ip="status.overlay_ip"
              :tun-iface="status.tun_iface"
            />
          </q-tab-panel>

          <!-- Tab 4: 逐条系统路由列表 + 删除/添加系统路由 -->
          <q-tab-panel name="sysRoutes" class="panel-pad">
            <div class="row items-center justify-between q-mb-sm q-gutter-sm">
              <div class="row items-center q-gutter-sm">
                <q-btn-toggle
                  v-model="sysRouteScope"
                  dense
                  unelevated
                  toggle-color="primary"
                  color="grey-3"
                  text-color="grey-8"
                  :options="[
                    { label: `全部 (${sysRoutes.length})`, value: 'all' },
                    { label: `仅 MyNet (${mynetSysRoutesCount})`, value: 'mynet' },
                  ]"
                />
                <q-input
                  v-model="sysRouteKeyword"
                  dense
                  outlined
                  clearable
                  placeholder="搜索目标/网关/网卡"
                  style="width: 210px"
                />
              </div>
              <div class="row items-center q-gutter-xs">
                <q-btn flat dense size="sm" :label="showRawRoutes ? '隐藏原文' : '查看原文'" @click="showRawRoutes = !showRawRoutes" />
                <q-btn unelevated dense color="primary" icon="add" label="添加系统路由" @click="openAddRouteDialog" />
              </div>
            </div>

            <q-table
              flat
              dense
              row-key="id"
              :rows="filteredSysRoutes"
              :columns="sysRouteCols"
              :pagination="{ rowsPerPage: 25 }"
              :rows-per-page-options="[15, 25, 50, 100]"
              no-data-label="未解析到匹配的系统路由"
            >
              <template #body-cell-destination="props">
                <q-td :props="props" class="mono">{{ props.row.destination }}</q-td>
              </template>
              <template #body-cell-gateway="props">
                <q-td :props="props" class="mono">{{ props.row.gateway }}</q-td>
              </template>
              <template #body-cell-iface="props">
                <q-td :props="props">
                  <q-badge v-if="props.row.isMyNet" color="positive" :label="props.row.iface" />
                  <span v-else class="mono text-grey-8">{{ props.row.iface }}</span>
                </q-td>
              </template>
              <template #body-cell-actions="props">
                <q-td :props="props" class="text-right">
                  <q-btn
                    v-if="props.row.deletable"
                    flat
                    dense
                    size="sm"
                    color="negative"
                    icon="delete_outline"
                    label="删除"
                    :loading="deletingRouteId === props.row.id"
                    @click="confirmDeleteRoute(props.row)"
                  />
                  <q-icon v-else name="lock" size="16px" color="grey-5">
                    <q-tooltip>{{ props.row.protectReason || '受保护的系统路由' }}</q-tooltip>
                  </q-icon>
                </q-td>
              </template>
            </q-table>

            <pre v-if="showRawRoutes" class="raw mono q-mt-md">{{ status.system_routes_text || '（本机未返回系统路由表）' }}</pre>
          </q-tab-panel>
        </q-tab-panels>
      </MynetConfigCard>
    </MynetAsyncState>

    <!-- 添加系统路由弹窗 -->
    <q-dialog v-model="addDialogOpen">
      <q-card style="min-width: 420px; max-width: 92vw">
        <q-card-section class="text-subtitle1">添加系统路由</q-card-section>
        <q-card-section class="q-pt-none q-gutter-sm">
          <q-input
            v-model="addForm.dest"
            outlined
            dense
            label="目标网段或主机 IP（CIDR）"
            placeholder="例如：192.168.50.0/24 或 10.10.1.5/32"
          />
          <q-btn-toggle
            v-model="addForm.mode"
            spread
            dense
            unelevated
            toggle-color="primary"
            color="grey-3"
            text-color="grey-8"
            :options="[
              { label: '指定网卡接口', value: 'dev' },
              { label: '指定网关 IP', value: 'via' },
            ]"
          />
          <q-input
            v-if="addForm.mode === 'dev'"
            v-model="addForm.dev"
            outlined
            dense
            label="出接口网卡名"
            :placeholder="status.tun_iface || '例如：utun4 / gnb_tun'"
          />
          <q-input
            v-else
            v-model="addForm.via"
            outlined
            dense
            label="下一跳网关 IP"
            placeholder="例如：10.182.236.182 或 192.168.0.1"
          />
          <div class="text-caption text-grey-7">
            通过本机 <code>mynet route add</code> 写入内核路由表（仅对当前运行态生效，重启系统后失效）。
          </div>
          <div v-if="addRouteErr" class="text-negative text-caption">{{ addRouteErr }}</div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="取消" v-close-popup :disable="addingRoute" />
          <q-btn unelevated color="primary" label="确认添加" :loading="addingRoute" @click="submitAddRoute" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { mergePersistedNames, loadPersistedNames, type NodeNameSource } from '../../utils/nodeDisplay'
import { buildEndpointTree, parseSystemRoutes, type SystemRouteEntry } from '../../utils/networkRoutes'
import { localGatewayApi, LocalApiError } from '../../services/local/localApi'
import type { LocalNodeStatus, UiState } from '../../types/local'
import MynetAsyncState from '../../components/mynet/MynetAsyncState.vue'
import MynetMetricCard from '../../components/mynet/MynetMetricCard.vue'
import MynetConfigCard from '../../components/mynet/MynetConfigCard.vue'
import MynetTopology from '../../components/mynet/MynetTopology.vue'

const $q = useQuasar()
const router = useRouter()
const tab = ref<'peers' | 'tree' | 'topo' | 'sysRoutes'>('peers')
const status = ref<LocalNodeStatus>({})
const nodeNames = ref<NodeNameSource>({})
const err = ref<LocalApiError | null>(null)
const loading = ref(false)

const collapsedNodes = reactive<Record<string, boolean>>({})
const sysRouteScope = ref<'all' | 'mynet'>('all')
const sysRouteKeyword = ref('')
const showRawRoutes = ref(false)
const deletingRouteId = ref('')

const addDialogOpen = ref(false)
const addingRoute = ref(false)
const addRouteErr = ref('')
const addForm = reactive({
  dest: '',
  mode: 'dev' as 'dev' | 'via',
  dev: '',
  via: '',
})

const uiState = computed<UiState>(() => {
  if (loading.value && !status.value.state) return 'loading'
  if (err.value && !status.value.state) return 'error'
  return 'ready'
})

const missing = computed(() => status.value.missing_routes || [])
const indexNodes = computed(() => status.value.index_nodes || [])
const tree = computed(() => buildEndpointTree(status.value, nodeNames.value))

const reachableEndpointCount = computed(() => tree.value.endpoints.filter((e) => e.routed).length)
const unreachableEndpointCount = computed(() => tree.value.endpoints.filter((e) => !e.routed).length)

const endpointTableRows = computed(() =>
  tree.value.endpoints.map((ep) => ({
    key: ep.nodeId || ep.overlay,
    name: ep.name,
    overlay: ep.overlay,
    link: ep.link,
    latency: ep.latencyMs != null ? `${ep.latencyMs} ms` : '—',
    subnetCount: ep.lanSubnets.length,
    routed: ep.routed,
  })),
)

const endpointCols = [
  { name: 'name', label: '端节点', field: 'name', align: 'left' as const },
  { name: 'overlay', label: '虚拟 IP', field: 'overlay', align: 'left' as const },
  { name: 'link', label: '链路', field: 'link', align: 'left' as const },
  { name: 'latency', label: '时延', field: 'latency', align: 'right' as const },
  { name: 'reach', label: '可达', field: 'routed', align: 'left' as const },
]

const sysRoutes = computed(() => parseSystemRoutes(status.value.system_routes_text, status.value.tun_iface))
const mynetSysRoutesCount = computed(() => sysRoutes.value.filter((r) => r.isMyNet).length)

const filteredSysRoutes = computed(() => {
  const kw = sysRouteKeyword.value.trim().toLowerCase()
  return sysRoutes.value.filter((r) => {
    if (sysRouteScope.value === 'mynet' && !r.isMyNet) return false
    if (!kw) return true
    return (
      r.destination.toLowerCase().includes(kw)
      || r.gateway.toLowerCase().includes(kw)
      || r.iface.toLowerCase().includes(kw)
      || r.flags.toLowerCase().includes(kw)
    )
  })
})

const sysRouteCols = [
  { name: 'destination', label: '目标网段/主机', field: 'destination', align: 'left' as const },
  { name: 'gateway', label: '网关 / 下一跳', field: 'gateway', align: 'left' as const },
  { name: 'iface', label: '接口', field: 'iface', align: 'left' as const },
  { name: 'flags', label: '标志', field: 'flags', align: 'left' as const },
  { name: 'actions', label: '操作', field: 'actions', align: 'right' as const },
]

function isExpanded(key: string): boolean {
  return !collapsedNodes[key]
}

function toggleNode(key: string): void {
  collapsedNodes[key] = !collapsedNodes[key]
}

function goSelectPeers(): void {
  const id = status.value.node_id
  router.push(id ? `/cloud/nodes/${encodeURIComponent(id)}` : '/cloud/nodes')
}

function linkLabel(link: string): string {
  const l = String(link || '').toLowerCase()
  if (l === 'direct' || l === 'local') return '直连'
  if (l === 'relay') return '中继'
  if (l === 'offline') return '离线'
  return '未知'
}

function linkColor(link: string): string {
  const l = String(link || '').toLowerCase()
  if (l === 'direct' || l === 'local') return 'positive'
  if (l === 'relay') return 'warning'
  if (l === 'offline') return 'negative'
  return 'grey-6'
}

function openAddRouteDialog(): void {
  addForm.dest = ''
  addForm.mode = status.value.tun_iface ? 'dev' : 'via'
  addForm.dev = status.value.tun_iface || ''
  addForm.via = ''
  addRouteErr.value = ''
  addDialogOpen.value = true
}

async function submitAddRoute(): Promise<void> {
  const dest = addForm.dest.trim()
  if (!dest) {
    addRouteErr.value = '请填写目标网段或 IP'
    return
  }
  const argv = ['route', 'add', '--dest', dest]
  if (addForm.mode === 'dev') {
    const dev = addForm.dev.trim()
    if (!dev) {
      addRouteErr.value = '请填写网卡接口名'
      return
    }
    argv.push('--dev', dev)
  } else {
    const via = addForm.via.trim()
    if (!via) {
      addRouteErr.value = '请填写下一跳网关 IP'
      return
    }
    argv.push('--via', via)
  }

  addingRoute.value = true
  addRouteErr.value = ''
  try {
    await localGatewayApi.runCommand(argv, 15000)
    addDialogOpen.value = false
    $q.notify({ type: 'positive', message: `已添加系统路由 ${dest}`, timeout: 2200 })
    await loadAll()
  } catch (e) {
    addRouteErr.value = e instanceof LocalApiError ? (e.stderr || e.message) : String(e)
  } finally {
    addingRoute.value = false
  }
}

function confirmDeleteRoute(row: SystemRouteEntry): void {
  $q.dialog({
    title: '删除系统路由',
    message: `确认删除目标 ${row.destination}（接口 ${row.iface}，网关 ${row.gateway}）的系统路由？`,
    cancel: { flat: true, label: '取消' },
    ok: { unelevated: true, color: 'negative', label: '确认删除' },
  }).onOk(async () => {
    deletingRouteId.value = row.id
    try {
      const argv = ['route', 'del', '--dest', row.destination]
      if (row.iface && row.iface !== '—') argv.push('--dev', row.iface)
      await localGatewayApi.runCommand(argv, 15000)
      $q.notify({ type: 'positive', message: `已删除系统路由 ${row.destination}`, timeout: 2200 })
      await loadAll()
    } catch (e) {
      const msg = e instanceof LocalApiError ? (e.stderr || e.message) : String(e)
      $q.notify({ type: 'negative', message: `删除失败：${msg}`, timeout: 3500 })
    } finally {
      deletingRouteId.value = ''
    }
  })
}

async function loadAll(): Promise<void> {
  loading.value = true
  err.value = null
  try {
    status.value = await localGatewayApi.getNodeStatus()
    await loadNodeNames()
  } catch (e) {
    err.value = e instanceof LocalApiError ? e : new LocalApiError({ success: false, message: String(e) })
  } finally {
    loading.value = false
  }
}

async function loadNodeNames(): Promise<void> {
  try {
    const { localApi } = await import('../../services/local/localApi')
    const ids = (status.value.peers || []).map((p) => p.node_id).filter((x): x is string => !!x)
    const res = await localApi.getNodeNames(ids)
    nodeNames.value = mergePersistedNames(res.names || {})
  } catch {
    nodeNames.value = loadPersistedNames()
  }
}

onMounted(() => {
  loadAll()
})
</script>

<style scoped>
.panel-pad {
  padding: 12px 4px;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.tree-parent {
  cursor: pointer;
  background: rgba(148, 163, 184, 0.08);
  transition: background 0.15s ease;
}
.tree-parent:hover {
  background: rgba(148, 163, 184, 0.15);
}
.tree-parent-title {
  font-size: 14px;
}
.tree-children {
  padding-left: 16px;
  margin-top: 4px;
}
.tree-child {
  margin-bottom: 4px;
}
.tree-elbow {
  flex-shrink: 0;
  margin-right: 4px;
}
.tree-child-pill {
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(148, 163, 184, 0.12);
}
.body--dark .tree-child-pill {
  background: rgba(255, 255, 255, 0.06);
}
.raw {
  padding: 10px;
  border-radius: 8px;
  background: #0f172a;
  color: #e2e8f0;
  overflow-x: auto;
  font-size: 12px;
  max-height: 360px;
}
</style>
