<template>
  <div class="ui-page-shell local-network">
    <AppPageHeader
      title="节点路由"
      subtitle="查看本机已连接的节点、下挂 LAN 子网、拓扑视图与系统内核路由表"
    >
      <template #actions>
        <button
          type="button"
          class="ui-btn ui-btn--outline ui-btn--sm"
          title="前往云端节点详情页，关闭「默认全网互通」后可只勾选要写入 route.conf 的对端"
          @click="goSelectPeers"
        >
          <q-icon name="tune" size="15px" />
          <span>选择连接对端</span>
        </button>
        <button
          type="button"
          class="ui-btn ui-btn--outline ui-btn--sm"
          :disabled="loading"
          @click="loadAll"
        >
          <q-spinner v-if="loading" size="13px" />
          <q-icon v-else name="refresh" size="15px" />
          <span>刷新</span>
        </button>
      </template>
    </AppPageHeader>

    <AppNoticeBanner
      v-if="err && !status.state"
      tone="err"
      :message="err.message || '加载网络状态失败'"
    >
      <template #actions>
        <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="loadAll">重试</button>
      </template>
    </AppNoticeBanner>

    <!-- 4 张纯数字 KPI 概览卡 -->
    <div class="local-network__kpis">
      <div class="ui-card local-network__kpi">
        <div class="local-network__kpi-label">连接端节点</div>
        <div class="local-network__kpi-val ui-mono">{{ reachableEndpointCount }} / {{ tree.endpoints.length }}</div>
        <div class="local-network__kpi-sub">
          <span class="ui-dot" :class="unreachableEndpointCount ? 'ui-dot--warn' : 'ui-dot--ok'" />
          <span>{{ unreachableEndpointCount ? `${unreachableEndpointCount} 个不可达` : '全部可达' }}</span>
        </div>
      </div>

      <div class="ui-card local-network__kpi">
        <div class="local-network__kpi-label">下挂 LAN 子网</div>
        <div class="local-network__kpi-val ui-mono">{{ tree.totalSubnets }}</div>
        <div class="local-network__kpi-sub">挂载在端节点后的内网段</div>
      </div>

      <div class="ui-card local-network__kpi">
        <div class="local-network__kpi-label">Index 索引节点</div>
        <div class="local-network__kpi-val ui-mono">{{ indexNodes.length }}</div>
        <div class="local-network__kpi-sub ui-mono">
          {{ indexNodes[0] ? `${indexNodes[0].addr}${indexNodes[0].port ? ':' + indexNodes[0].port : ''}` : '默认协调' }}
        </div>
      </div>

      <div class="ui-card local-network__kpi">
        <div class="local-network__kpi-label">系统路由</div>
        <div class="local-network__kpi-val ui-mono">{{ sysRoutes.length }}</div>
        <div class="local-network__kpi-sub">
          其中 MyNet 隧道 {{ mynetSysRoutesCount }} 条
          <template v-if="missing.length"> · 缺失 {{ missing.length }}</template>
        </div>
      </div>
    </div>

    <!-- 单层平铺白卡：视图分段切换 + 数据表/树/拓扑 -->
    <section class="ui-card local-network__card">
      <div class="ui-table-toolbar">
        <div class="ui-segmented" role="tablist">
          <button type="button" role="tab" :class="{ 'is-active': tab === 'peers' }" @click="tab = 'peers'">
            对端节点 ({{ tree.endpoints.length }})
          </button>
          <button type="button" role="tab" :class="{ 'is-active': tab === 'tree' }" @click="tab = 'tree'">
            节点与子网树 ({{ tree.totalSubnets }})
          </button>
          <button type="button" role="tab" :class="{ 'is-active': tab === 'topo' }" @click="tab = 'topo'">
            拓扑图
          </button>
          <button type="button" role="tab" :class="{ 'is-active': tab === 'sysRoutes' }" @click="tab = 'sysRoutes'">
            系统路由 ({{ sysRoutes.length }})
          </button>
        </div>

        <div v-if="tab === 'sysRoutes'" class="local-network__route-tools">
          <div class="ui-segmented">
            <button type="button" :class="{ 'is-active': sysRouteScope === 'all' }" @click="sysRouteScope = 'all'">
              全部 ({{ sysRoutes.length }})
            </button>
            <button type="button" :class="{ 'is-active': sysRouteScope === 'mynet' }" @click="sysRouteScope = 'mynet'">
              仅 MyNet ({{ mynetSysRoutesCount }})
            </button>
          </div>
          <input
            v-model="sysRouteKeyword"
            type="text"
            class="local-network__search"
            placeholder="搜索目标 / 网关 / 网卡…"
          />
          <button type="button" class="ui-btn ui-btn--ghost ui-btn--sm" @click="showRawRoutes = !showRawRoutes">
            {{ showRawRoutes ? '隐藏原文' : '查看原文' }}
          </button>
          <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" @click="openAddRouteDialog">
            <q-icon name="add" size="15px" />
            <span>添加系统路由</span>
          </button>
        </div>
      </div>

      <!-- Tab 1: 对端节点 -->
      <div v-if="tab === 'peers'" class="local-network__table-wrap">
        <table v-if="endpointTableRows.length > 0" class="ui-table">
          <thead>
            <tr>
              <th>端节点</th>
              <th>虚拟 IP</th>
              <th>链路</th>
              <th>时延</th>
              <th>可达状态</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in endpointTableRows" :key="row.key">
              <td>
                <div class="local-network__name-cell">
                  <span class="local-network__name">{{ row.name }}</span>
                  <span v-if="row.subnetCount > 0" class="ui-pill ui-pill--brand">+{{ row.subnetCount }} 子网</span>
                </div>
              </td>
              <td class="ui-mono">{{ row.overlay }}</td>
              <td>
                <span class="ui-pill" :class="linkPillClass(row.link)">{{ linkLabel(row.link) }}</span>
              </td>
              <td class="ui-mono">{{ row.latency }}</td>
              <td>
                <span class="ui-pill" :class="row.routed ? 'ui-pill--ok' : 'ui-pill--err'">
                  <span class="ui-dot" :class="row.routed ? 'ui-dot--ok' : 'ui-dot--err'" />
                  {{ row.routed ? '可达' : '不可达' }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
        <div v-else class="local-network__empty">暂无对端节点</div>
      </div>

      <!-- Tab 2: 节点与子网树 -->
      <div v-else-if="tab === 'tree'" class="local-network__tree-wrap">
        <div v-if="tree.endpoints.length === 0 && tree.orphanSubnets.length === 0" class="local-network__empty">
          暂无已连接的对端节点或子网路由
        </div>

        <div v-else class="local-network__tree-list">
          <div v-for="ep in tree.endpoints" :key="ep.nodeId || ep.overlay" class="local-network__tree-group">
            <div class="local-network__tree-parent" @click="toggleNode(ep.nodeId || ep.overlay)">
              <div class="local-network__tree-left">
                <q-icon
                  v-if="ep.lanSubnets.length > 0"
                  :name="isExpanded(ep.nodeId || ep.overlay) ? 'expand_more' : 'chevron_right'"
                  size="18px"
                  class="local-network__muted"
                />
                <q-icon v-else name="dns" size="16px" class="local-network__muted" />
                <span class="local-network__name">{{ ep.name }}</span>
                <span class="ui-mono local-network__muted">{{ ep.overlay }}</span>
                <span class="ui-pill" :class="linkPillClass(ep.link)">{{ linkLabel(ep.link) }}</span>
                <span v-if="ep.latencyMs" class="ui-mono local-network__muted">{{ ep.latencyMs }} ms</span>
              </div>
              <div class="local-network__tree-right">
                <span v-if="ep.lanSubnets.length > 0" class="local-network__muted">
                  {{ ep.lanSubnets.length }} 个下挂网段
                </span>
                <span class="ui-pill" :class="ep.routed ? 'ui-pill--ok' : 'ui-pill--err'">
                  {{ ep.routed ? '可达' : '不可达' }}
                </span>
              </div>
            </div>

            <div v-if="ep.lanSubnets.length > 0 && isExpanded(ep.nodeId || ep.overlay)" class="local-network__tree-children">
              <div v-for="sub in ep.lanSubnets" :key="sub.cidr" class="local-network__tree-child">
                <svg class="local-network__elbow" width="22" height="26" viewBox="0 0 22 26" aria-hidden="true">
                  <path
                    d="M 4 0 L 4 11 Q 4 17 10 17 L 20 17"
                    fill="none"
                    stroke="#94a3b8"
                    stroke-width="1.5"
                    stroke-linecap="round"
                  />
                </svg>
                <div class="local-network__tree-sub">
                  <div class="local-network__tree-left">
                    <q-icon name="lan" size="15px" class="local-network__accent" />
                    <span class="ui-mono local-network__name">{{ sub.cidr }}</span>
                    <span class="local-network__muted">经 {{ ep.overlay }} · {{ sub.iface }}</span>
                  </div>
                  <span class="ui-pill" :class="sub.ok ? 'ui-pill--ok' : 'ui-pill--warn'">
                    {{ sub.ok ? '已路由' : '路由缺失' }}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div v-if="tree.orphanSubnets.length > 0" class="local-network__tree-group">
            <div class="local-network__tree-parent">
              <div class="local-network__tree-left">
                <q-icon name="hub" size="16px" class="local-network__muted" />
                <span class="local-network__name">其他网段路由</span>
              </div>
            </div>
            <div class="local-network__tree-children">
              <div v-for="sub in tree.orphanSubnets" :key="sub.cidr" class="local-network__tree-child">
                <svg class="local-network__elbow" width="22" height="26" viewBox="0 0 22 26" aria-hidden="true">
                  <path
                    d="M 4 0 L 4 11 Q 4 17 10 17 L 20 17"
                    fill="none"
                    stroke="#94a3b8"
                    stroke-width="1.5"
                    stroke-linecap="round"
                  />
                </svg>
                <div class="local-network__tree-sub">
                  <div class="local-network__tree-left">
                    <q-icon name="lan" size="15px" class="local-network__muted" />
                    <span class="ui-mono local-network__name">{{ sub.cidr }}</span>
                    <span class="local-network__muted">{{ sub.iface }}</span>
                  </div>
                  <span class="ui-pill" :class="sub.ok ? 'ui-pill--ok' : 'ui-pill--warn'">
                    {{ sub.ok ? '已路由' : '路由缺失' }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Tab 3: 拓扑图 -->
      <div v-else-if="tab === 'topo'" class="local-network__topo-wrap">
        <MynetTopology
          :endpoints="tree.endpoints"
          :index-nodes="indexNodes"
          :self-name="tree.selfNode?.name"
          :self-ip="status.overlay_ip"
          :tun-iface="status.tun_iface"
        />
      </div>

      <!-- Tab 4: 系统路由 -->
      <div v-else class="local-network__table-wrap">
        <table v-if="filteredSysRoutes.length > 0" class="ui-table">
          <thead>
            <tr>
              <th>目标网段 / 主机</th>
              <th>网关 / 下一跳</th>
              <th>接口</th>
              <th>标志</th>
              <th class="col-actions">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in filteredSysRoutes" :key="row.id">
              <td class="ui-mono">{{ row.destination }}</td>
              <td class="ui-mono">{{ row.gateway }}</td>
              <td>
                <span v-if="row.isMyNet" class="ui-pill ui-pill--brand ui-mono">{{ row.iface }}</span>
                <span v-else class="ui-mono local-network__muted">{{ row.iface }}</span>
              </td>
              <td class="ui-mono local-network__muted">{{ row.flags || '—' }}</td>
              <td class="col-actions">
                <button
                  v-if="row.deletable"
                  type="button"
                  class="ui-btn ui-btn--danger-ghost ui-btn--sm"
                  :disabled="deletingRouteId === row.id"
                  @click="askDeleteRoute(row)"
                >
                  <q-spinner v-if="deletingRouteId === row.id" size="13px" />
                  <span>删除</span>
                </button>
                <span v-else class="local-network__muted" :title="row.protectReason || '受保护的系统路由'">
                  受保护
                </span>
              </td>
            </tr>
          </tbody>
        </table>
        <div v-else class="local-network__empty">未解析到匹配的系统路由</div>

        <div v-if="showRawRoutes" class="local-network__raw-wrap">
          <pre class="local-network__raw ui-mono">{{ status.system_routes_text || '（本机未返回系统路由表）' }}</pre>
        </div>
      </div>
    </section>

    <!-- 添加系统路由：统一 500px Modal -->
    <q-dialog v-model="addDialogOpen">
      <div class="route-modal">
        <div class="route-modal__head">
          <div>
            <h2 class="route-modal__title">添加系统路由</h2>
            <div class="route-modal__sub">通过本机 mynet route add 写入内核路由表（仅对当前运行态生效）</div>
          </div>
          <button
            type="button"
            class="ui-btn ui-btn--ghost route-modal__close"
            aria-label="关闭"
            @click="addDialogOpen = false"
          >
            <q-icon name="close" size="18px" />
          </button>
        </div>

        <div class="route-modal__body">
          <div class="route-modal__field">
            <label class="route-modal__label">目标网段或主机 IP（CIDR）</label>
            <input
              v-model="addForm.dest"
              type="text"
              class="route-modal__input ui-mono"
              placeholder="例如：192.168.50.0/24 或 10.10.1.5/32"
            />
          </div>

          <div class="route-modal__field">
            <label class="route-modal__label">路由出口方式</label>
            <div class="ui-segmented">
              <button type="button" :class="{ 'is-active': addForm.mode === 'dev' }" @click="addForm.mode = 'dev'">
                指定网卡接口
              </button>
              <button type="button" :class="{ 'is-active': addForm.mode === 'via' }" @click="addForm.mode = 'via'">
                指定网关 IP
              </button>
            </div>
          </div>

          <div v-if="addForm.mode === 'dev'" class="route-modal__field">
            <label class="route-modal__label">出接口网卡名</label>
            <input
              v-model="addForm.dev"
              type="text"
              class="route-modal__input ui-mono"
              :placeholder="status.tun_iface || '例如：utun4 / gnb_tun'"
            />
          </div>
          <div v-else class="route-modal__field">
            <label class="route-modal__label">下一跳网关 IP</label>
            <input
              v-model="addForm.via"
              type="text"
              class="route-modal__input ui-mono"
              placeholder="例如：10.182.236.182 或 192.168.0.1"
            />
          </div>

          <div v-if="addRouteErr" class="route-modal__err">{{ addRouteErr }}</div>
        </div>

        <div class="route-modal__foot">
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="addingRoute"
            @click="addDialogOpen = false"
          >
            取消
          </button>
          <button
            type="button"
            class="ui-btn ui-btn--primary ui-btn--sm"
            :disabled="addingRoute"
            @click="submitAddRoute"
          >
            <q-spinner v-if="addingRoute" size="13px" color="white" />
            <span>确认添加</span>
          </button>
        </div>
      </div>
    </q-dialog>

    <AppConfirmDialog
      v-model="showDeleteRouteConfirm"
      title="删除系统路由？"
      :message="pendingDeleteRoute ? `确认删除目标 ${pendingDeleteRoute.destination}（接口 ${pendingDeleteRoute.iface}，网关 ${pendingDeleteRoute.gateway}）的系统路由？` : ''"
      confirm-text="确认删除"
      :danger="true"
      :loading="Boolean(deletingRouteId)"
      @confirm="confirmDeleteRoute"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { mergePersistedNames, loadPersistedNames, type NodeNameSource } from '../../utils/nodeDisplay'
import { buildEndpointTree, parseSystemRoutes, type SystemRouteEntry } from '../../utils/networkRoutes'
import { localGatewayApi, LocalApiError } from '../../services/local/localApi'
import type { LocalNodeStatus } from '../../types/local'
import MynetTopology from '../../components/mynet/MynetTopology.vue'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppNoticeBanner from '../../components/ui/AppNoticeBanner.vue'
import AppConfirmDialog from '../../components/ui/AppConfirmDialog.vue'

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
const showDeleteRouteConfirm = ref(false)
const pendingDeleteRoute = ref<SystemRouteEntry | null>(null)

const addDialogOpen = ref(false)
const addingRoute = ref(false)
const addRouteErr = ref('')
const addForm = reactive({
  dest: '',
  mode: 'dev' as 'dev' | 'via',
  dev: '',
  via: '',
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

function linkPillClass(link: string): string {
  const l = String(link || '').toLowerCase()
  if (l === 'direct' || l === 'local') return 'ui-pill--ok'
  if (l === 'relay') return 'ui-pill--warn'
  if (l === 'offline') return 'ui-pill--err'
  return 'ui-pill--muted'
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

function askDeleteRoute(row: SystemRouteEntry): void {
  pendingDeleteRoute.value = row
  showDeleteRouteConfirm.value = true
}

async function confirmDeleteRoute(): Promise<void> {
  const row = pendingDeleteRoute.value
  if (!row) return
  deletingRouteId.value = row.id
  try {
    const argv = ['route', 'del', '--dest', row.destination]
    if (row.iface && row.iface !== '—') argv.push('--dev', row.iface)
    await localGatewayApi.runCommand(argv, 15000)
    showDeleteRouteConfirm.value = false
    pendingDeleteRoute.value = null
    $q.notify({ type: 'positive', message: `已删除系统路由 ${row.destination}`, timeout: 2200 })
    await loadAll()
  } catch (e) {
    const msg = e instanceof LocalApiError ? (e.stderr || e.message) : String(e)
    $q.notify({ type: 'negative', message: `删除失败：${msg}`, timeout: 3500 })
  } finally {
    deletingRouteId.value = ''
  }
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
  void loadAll()
})
</script>

<style lang="scss" scoped>
.local-network__kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 16px;
}

.local-network__kpi {
  margin-bottom: 0;
  padding: 14px 16px;
}

.local-network__kpi-label {
  font-size: 12px;
  color: var(--ui-text-muted);
  font-weight: 600;
}

.local-network__kpi-val {
  margin-top: 6px;
  font-size: 20px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.local-network__kpi-sub {
  margin-top: 4px;
  font-size: 12px;
  color: var(--ui-text-muted);
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.local-network__card {
  overflow: hidden;
}

.local-network__route-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.local-network__search {
  width: 190px;
  height: 30px;
  padding: 0 10px;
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

.local-network__table-wrap {
  overflow-x: auto;
}

.local-network__name-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}

.local-network__name {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.local-network__muted {
  color: var(--ui-text-muted);
  font-size: 12px;
}

.local-network__accent {
  color: var(--ui-accent);
}

.local-network__empty {
  padding: 36px 20px;
  text-align: center;
  font-size: 13px;
  color: var(--ui-text-muted);
}

.local-network__tree-wrap {
  padding: 16px 20px;
}

.local-network__tree-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.local-network__tree-parent {
  padding: 10px 14px;
  border-radius: 9px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  cursor: pointer;
  transition: border-color 0.12s ease;

  &:hover {
    border-color: var(--ui-accent-border);
  }
}

.local-network__tree-left,
.local-network__tree-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.local-network__tree-children {
  padding-left: 16px;
  margin-top: 6px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.local-network__tree-child {
  display: flex;
  align-items: center;
}

.local-network__elbow {
  flex-shrink: 0;
  margin-right: 4px;
}

.local-network__tree-sub {
  flex: 1;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid var(--ui-border-subtle);
  background: var(--ui-bg-surface);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.local-network__topo-wrap {
  padding: 16px 20px;
}

.local-network__raw-wrap {
  padding: 14px 20px;
  border-top: 1px solid var(--ui-border-subtle);
}

.local-network__raw {
  margin: 0;
  padding: 12px 14px;
  border-radius: 8px;
  background: #0f172a;
  color: #e2e8f0;
  overflow-x: auto;
  font-size: 12px;
  max-height: 360px;
}

.route-modal {
  width: 480px;
  max-width: calc(100vw - 32px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  overflow: hidden;
}

.route-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.route-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.route-modal__sub {
  margin-top: 3px;
  font-size: 12px;
  color: var(--ui-text-muted);
}

.route-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.route-modal__body {
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.route-modal__label {
  display: block;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-secondary);
  margin-bottom: 6px;
}

.route-modal__input {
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

.route-modal__err {
  font-size: 12.5px;
  color: var(--ui-err-text);
}

.route-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 820px) {
  .local-network__kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
