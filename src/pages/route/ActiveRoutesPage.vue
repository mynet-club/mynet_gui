<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell">
      <AppPageHeader
        :title="pageTitle"
        subtitle="实时查看单台设备的数据面对端链路（含自家自动直连与已生效好友连接）"
      >
        <template #actions>
          <router-link to="/cloud/nodes" class="ui-btn ui-btn--ghost ui-btn--sm">
            设备列表
          </router-link>
          <router-link to="/cloud/routes" class="ui-btn ui-btn--outline ui-btn--sm">
            连接与审批
          </router-link>
          <router-link to="/cloud/routes/create" class="ui-btn ui-btn--primary ui-btn--sm">
            <q-icon name="add" size="16px" />
            <span>发起好友连接</span>
          </router-link>
        </template>
      </AppPageHeader>

    <!-- 加载设备列表中 -->
    <div v-if="nodesLoading && myNodes.length === 0" class="state-card">
      <q-spinner-dots color="primary" size="2.2em" />
      <div class="state-card__desc q-mt-sm">正在加载当前网络区设备…</div>
    </div>

    <!-- 加载设备失败 -->
    <div v-else-if="nodesLoadError && myNodes.length === 0" class="state-card">
      <div class="state-card__icon">
        <q-icon name="error_outline" size="34px" color="negative" />
      </div>
      <div class="state-card__title">加载设备列表失败</div>
      <div class="state-card__desc">{{ nodesLoadError }}</div>
      <q-btn
        unelevated
        dense
        no-caps
        color="primary"
        icon="refresh"
        label="重试"
        class="q-mt-md q-px-md"
        @click="retryLoad"
      />
    </div>

    <!-- 当前网络区无设备 -->
    <div v-else-if="myNodes.length === 0" class="state-card">
      <div class="state-card__icon">
        <q-icon name="dns" size="34px" color="primary" />
      </div>
      <div class="state-card__title">当前网络区还没有设备</div>
      <div class="state-card__desc">创建并上线设备后，即可在此查看实时对端链路、拓扑星图与历史监控。</div>
      <q-btn
        unelevated
        dense
        no-caps
        color="primary"
        icon="add"
        label="去创建设备"
        to="/cloud/nodes/create"
        class="q-mt-md q-px-md"
      />
    </div>

    <!-- 直达监控工作区：顶部设备切换器 + 视图工具栏 + 实时对端视图 -->
    <template v-else>
      <div class="monitor-toolbar q-mb-md">
        <div class="monitor-toolbar__left">
          <q-select
            :model-value="activeNodeId"
            :options="nodeSelectOptions"
            emit-value
            map-options
            outlined
            dense
            class="device-switcher"
            label="当前查看设备"
            @update:model-value="handleDeviceSwitch"
          >
            <template #selected-item="scope">
              <div class="row items-center no-wrap q-gutter-xs">
                <span
                  class="status-dot"
                  :class="scope.opt.online ? 'dot--ok' : 'dot--muted'"
                />
                <span class="text-weight-medium ellipsis">{{ scope.opt.label }}</span>
                <span v-if="scope.opt.ip" class="text-caption text-grey-6 mono">
                  ({{ scope.opt.ip }})
                </span>
              </div>
            </template>

            <template #option="scope">
              <q-item v-bind="scope.itemProps">
                <q-item-section avatar style="min-width: 24px">
                  <span
                    class="status-dot"
                    :class="scope.opt.online ? 'dot--ok' : 'dot--muted'"
                  />
                </q-item-section>
                <q-item-section>
                  <q-item-label>{{ scope.opt.label }}</q-item-label>
                  <q-item-label caption class="mono">
                    {{ scope.opt.ip || `ID: ${scope.opt.value}` }} · {{ scope.opt.online ? '在线' : '离线' }}
                  </q-item-label>
                </q-item-section>
              </q-item>
            </template>
          </q-select>

          <span class="peer-stat-pill" :class="peerStats.active > 0 ? 'peer-stat-pill--ok' : ''">
            <q-icon name="wifi" size="14px" />
            <span>在线对端 {{ peerStats.active }} / {{ peerStats.total }}</span>
          </span>
        </div>

        <div class="monitor-toolbar__right">
          <q-btn-toggle
            v-model="displayMode"
            no-caps
            unelevated
            dense
            toggle-color="primary"
            color="grey-2"
            text-color="grey-8"
            class="mode-toggle"
            :options="[
              { label: '卡片', value: 'card', icon: 'grid_view' },
              { label: '列表', value: 'list', icon: 'list' },
              { label: '星图', value: 'topology', icon: 'hub' }
            ]"
            @update:model-value="handleViewModeChange"
          />

          <q-checkbox
            v-model="showAllPeers"
            label="显示离线对端"
            color="primary"
            dense
            @update:model-value="handleRefresh"
          />

          <q-btn
            flat
            dense
            no-caps
            icon="refresh"
            label="刷新"
            color="grey-7"
            :loading="routesLoading"
            @click="handleRefresh"
          />
        </div>
      </div>

      <!-- 简短提示条 -->
      <div v-if="selectedNode && !selectedNode.online" class="monitor-hint monitor-hint--warn q-mb-md">
        <q-icon name="wifi_off" size="16px" color="orange" />
        <span>
          当前设备（{{ selectedNode.name }}）处于离线状态，所有对端链路当前为未连接；设备上线后将自动恢复互通。
        </span>
      </div>
      <div v-else class="monitor-hint q-mb-md">
        <q-icon name="info_outline" size="16px" color="primary" />
        <span>
          点击任一对端卡片/行可在当前页弹窗查看虚拟 IP、互通模式与快捷 Ping 命令；如需与好友新建直连，请点击右上角「发起好友连接」。
        </span>
      </div>

      <!-- 监控接口降级提示（不阻断已配置对端展示） -->
      <q-banner
        v-if="routesLoadError && !routesLoading"
        rounded
        class="bg-orange-1 text-grey-9 q-mb-md"
      >
        <template #avatar><q-icon name="warning_amber" color="orange" /></template>
        实时监控接口暂不可用（{{ routesLoadError }}）
        <template v-if="nodeRoutesList.length > 0">
          ；当前已降级展示同网络区已配置的互联对端（待后端更新监控修复后自动显示实时延迟与流量）。
        </template>
        <template #action>
          <q-btn flat dense no-caps color="primary" label="重试" @click="handleRefresh" />
        </template>
      </q-banner>

      <!-- 视图 1：卡片视图 -->
      <NodeRouteCardView
        v-if="displayMode === 'card'"
        :connections="nodeRoutesList"
        :loading="routesLoading"
        @connection-click="handleConnectionClick"
      />

      <!-- 视图 2：表格列表视图 -->
      <RouteListView
        v-else-if="displayMode === 'list'"
        :node-id="activeNodeId"
        :connections="nodeRoutesList"
        :loading="routesLoading"
        @connection-click="handleConnectionClick"
      />

      <!-- 视图 3：星图拓扑视图 -->
      <NodeTopologyView
        v-else
        :node-id="activeNodeId"
        :connections="nodeRoutesList"
        :loading="routesLoading"
        :center-node-name="selectedNode?.name || ''"
        @connection-click="handleConnectionClick"
      />
    </template>

    <!-- 对端网络详情弹窗遮罩（页内直接查看，不跳转新页） -->
    <q-dialog v-model="peerDetailDialog.show">
      <q-card class="peer-detail-dialog">
        <q-card-section class="row items-center justify-between q-pb-sm">
          <div class="row items-center q-gutter-sm">
            <q-icon name="cable" color="primary" size="20px" />
            <div class="text-subtitle1 text-weight-bold">
              {{ selectedNode?.name || `设备 #${activeNodeId}` }} ↔
              {{ peerDetailDialog.peer?.node_name || `对端 #${peerDetailDialog.peer?.peer_id}` }}
            </div>
          </div>
          <q-btn icon="close" flat round dense v-close-popup />
        </q-card-section>

        <q-separator />

        <q-card-section v-if="peerDetailDialog.peer" class="q-gutter-md">
          <div class="dialog-endpoints">
            <div class="dialog-ep-box">
              <div class="dialog-ep-box__head">
                <span class="dialog-role">本端设备</span>
                <span class="dialog-pill" :class="selectedNode?.online ? 'dialog-pill--ok' : 'dialog-pill--muted'">
                  {{ selectedNode?.online ? '在线' : '离线' }}
                </span>
              </div>
              <div class="dialog-ep-box__name">{{ selectedNode?.name || `设备 #${activeNodeId}` }}</div>
              <div class="dialog-ep-box__ip mono">
                <span>{{ selectedNode?.ip || '未分配 IP' }}</span>
                <q-btn
                  v-if="selectedNode?.ip"
                  flat
                  dense
                  round
                  size="xs"
                  icon="content_copy"
                  color="grey-6"
                  @click="copyText(selectedNode.ip, '本端虚拟 IP 已复制')"
                />
              </div>
            </div>

            <div class="dialog-ep-box">
              <div class="dialog-ep-box__head">
                <span class="dialog-role">{{ peerDetailDialog.peer.user_name || '对端设备' }}</span>
                <span
                  class="dialog-pill"
                  :class="resolveDevicePresence(peerDetailDialog.peer as unknown as Record<string, unknown>).deviceStatus === 'online' ? 'dialog-pill--ok' : 'dialog-pill--muted'"
                >
                  {{ DEVICE_STATUS_META[resolveDevicePresence(peerDetailDialog.peer as unknown as Record<string, unknown>).deviceStatus].label }}
                </span>
              </div>
              <div class="dialog-ep-box__name">{{ peerDetailDialog.peer.node_name }}</div>
              <div class="dialog-ep-box__ip mono">
                <span>{{ peerDetailDialog.peer.virtual_ip || '未分配 IP' }}</span>
                <q-btn
                  v-if="peerDetailDialog.peer.virtual_ip"
                  flat
                  dense
                  round
                  size="xs"
                  icon="content_copy"
                  color="grey-6"
                  @click="copyText(peerDetailDialog.peer.virtual_ip, '对端虚拟 IP 已复制')"
                />
              </div>
            </div>
          </div>

          <div class="dialog-kv-list">
            <div class="dialog-kv">
              <span class="dialog-kv__label">链路状态</span>
              <span
                class="dialog-pill"
                :class="peerDetailDialog.peer.link_status === 1 ? 'dialog-pill--ok' : 'dialog-pill--muted'"
              >
                {{ getTopologyLinkStatusLabel(peerDetailDialog.peer) }}
              </span>
            </div>
            <div class="dialog-kv">
              <span class="dialog-kv__label">互通方式</span>
              <span class="dialog-kv__val">{{ formatDialogConnType(peerDetailDialog.peer.conn_type) }}</span>
            </div>
            <div v-if="isTopologyLinkOnline(peerDetailDialog.peer) && peerDetailDialog.peer.latency != null" class="dialog-kv">
              <span class="dialog-kv__label">延迟</span>
              <span class="dialog-kv__val mono">{{ peerDetailDialog.peer.latency.toFixed(1) }} ms</span>
            </div>
            <div class="dialog-kv">
              <span class="dialog-kv__label">对端节点 ID</span>
              <span class="dialog-kv__val mono">{{ peerDetailDialog.peer.peer_id }}</span>
            </div>
            <div v-if="peerDetailDialog.peer.virtual_ip" class="dialog-kv">
              <span class="dialog-kv__label">快捷连通测试</span>
              <div class="row items-center q-gutter-xs">
                <code class="mono text-caption">ping -c 3 {{ peerDetailDialog.peer.virtual_ip }}</code>
                <q-btn
                  flat
                  dense
                  no-caps
                  size="xs"
                  color="primary"
                  icon="content_copy"
                  label="复制"
                  @click="copyText(`ping -c 3 ${peerDetailDialog.peer.virtual_ip}`, 'Ping 命令已复制')"
                />
              </div>
            </div>
          </div>
        </q-card-section>

        <q-separator />

        <q-card-actions align="right" class="q-px-md q-py-sm">
          <q-btn unelevated dense no-caps color="primary" label="关闭" class="q-px-md" v-close-popup />
        </q-card-actions>
      </q-card>
    </q-dialog>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { getTopologyLinkStatusLabel, isTopologyLinkOnline } from '../../components/route/topologyHelpers'
import { DEVICE_STATUS_META, resolveDevicePresence } from '../../utils/nodePresence'
import { notifyError } from 'src/composables/useNotify'
import { errorMessage as displayError, feedback } from 'src/utils/feedback'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import debug from '../../utils/debug'
import { useNotify } from '../../composables/useNotify'
import { extractNodeSummaries, type NodeSummary } from '../../models/nodeSummary'
import { nodeService } from '../../services/node/nodeService'
import { api } from '../../services/api'
import { normalizeNodeStatus } from '../../utils/nodeStatus'
import { NODE_STATUS } from '../../types/node'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import NodeRouteCardView from '../../components/route/NodeRouteCardView.vue'
import RouteListView from '../../components/route/RouteListView.vue'
import NodeTopologyView from '../../components/route/NodeTopologyView.vue'

interface SwitcherNode {
  id: string
  name: string
  online: boolean
  nodeStatus: number
  ip: string
}

const router = useRouter()
const route = useRoute()
const $q = useQuasar()
const notify = useNotify()

const peerDetailDialog = ref<{
  show: boolean
  peer: NodeSummary | null
}>({
  show: false,
  peer: null
})

const nodesLoading = ref(false)
const nodesLoadError = ref<string | null>(null)
const routesLoading = ref(false)
const routesLoadError = ref<string | null>(null)
const myNodes = ref<SwitcherNode[]>([])
const activeNodeId = ref<string>('')
const nodeRoutesList = ref<NodeSummary[]>([])
const showAllPeers = ref(false)
const displayMode = ref<'card' | 'list' | 'topology'>('card')

let connectionsReqSeq = 0

const selectedNode = computed(() =>
  myNodes.value.find((n) => n.id === activeNodeId.value) || null
)

const pageTitle = computed(() =>
  selectedNode.value ? `${selectedNode.value.name} · 实时对端监控` : '实时对端与拓扑监控'
)

const nodeSelectOptions = computed(() =>
  myNodes.value.map((n) => ({
    value: n.id,
    label: n.name,
    online: n.online,
    ip: n.ip
  }))
)

const peerStats = computed(() => {
  const total = nodeRoutesList.value.length
  const active = nodeRoutesList.value.filter((s) => s.link_status === 1).length
  return { active, total }
})

const formatVirtualIp = (raw: unknown): string => {
  if (raw === undefined || raw === null || raw === '') return ''
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw <= 0xffffffff) {
    return [(raw >>> 24) & 255, (raw >>> 16) & 255, (raw >>> 8) & 255, raw & 255].join('.')
  }
  const str = String(raw).trim()
  if (/^\d+$/.test(str)) {
    const n = Number(str)
    if (Number.isFinite(n) && n > 0 && n <= 0xffffffff) {
      return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
    }
    return ''
  }
  return str
}

const extractNodesArray = (res: any): any[] => {
  if (Array.isArray(res?.data?.nodes?.data)) return res.data.nodes.data
  if (Array.isArray(res?.nodes?.data)) return res.nodes.data
  if (Array.isArray(res?.data?.data)) return res.data.data
  if (Array.isArray(res?.data)) return res.data
  if (Array.isArray(res)) return res
  return []
}

const syncDisplayModeFromRoute = () => {
  if (route.name === 'routes-active-node-list') {
    displayMode.value = 'list'
  } else if (route.name === 'routes-active-node-topology') {
    displayMode.value = 'topology'
  } else {
    displayMode.value = 'card'
  }
}

const buildTargetPath = (nodeId: string, mode: 'card' | 'list' | 'topology'): string => {
  if (mode === 'list') return `/cloud/routes/active/${nodeId}/list`
  if (mode === 'topology') return `/cloud/routes/active/${nodeId}/topology`
  return `/cloud/routes/active/${nodeId}`
}

const fetchNodeConnections = async (nodeId: string) => {
  if (!nodeId) {
    nodeRoutesList.value = []
    routesLoadError.value = null
    return
  }
  const reqSeq = ++connectionsReqSeq
  routesLoading.value = true
  routesLoadError.value = null
  try {
    const params: Record<string, number> = { last: 1, per_page: 200 }
    if (showAllPeers.value) {
      params.allpeers = 1
    }

    const [monitorRes, meshRes] = await Promise.allSettled([
      api.get(`/nodes/${nodeId}/peer-connections`, { params }),
      api.get(`/nodes/${nodeId}/mesh-peers`)
    ])
    if (reqSeq !== connectionsReqSeq) return

    let monitorSummaries: NodeSummary[] = []
    if (monitorRes.status === 'fulfilled' && monitorRes.value.data?.success) {
      const payload = monitorRes.value.data.data || {}
      const rawConnections: any[] = Array.isArray(payload.connections) ? payload.connections : []
      // 按 peer_id 去重并保留最新快照（兼容后端未按 last=1 去重的情况）
      const latestByPeer = new Map<string, any>()
      for (const conn of rawConnections) {
        const pid = String(conn?.peer_id ?? '')
        if (!pid) continue
        const prev = latestByPeer.get(pid)
        if (!prev) {
          latestByPeer.set(pid, conn)
        } else {
          const prevTs = new Date(prev.snapshot_at || prev.seen_at || 0).getTime()
          const curTs = new Date(conn.snapshot_at || conn.seen_at || 0).getTime()
          if (curTs > prevTs) {
            latestByPeer.set(pid, conn)
          }
        }
      }
      const dedupedConnections = Array.from(latestByPeer.values())
      // 后端返回字段为 peers_metadata，同时兼容旧字段名 nodes_metadata
      const peersMetadata = payload.peers_metadata || payload.nodes_metadata || {}
      monitorSummaries = extractNodeSummaries(dedupedConnections, peersMetadata)
    } else if (monitorRes.status === 'rejected') {
      const err: any = monitorRes.reason
      routesLoadError.value = displayError(err, feedback('monitor'))
    } else if (monitorRes.status === 'fulfilled' && !monitorRes.value.data?.success) {
      routesLoadError.value = monitorRes.value.data?.message || '监控接口返回异常'
    }

    // 合并已配置的同账号互通对端（auto_mesh 全连或显式 mesh_peers），
    // 确保在监控快照尚未上报或监控接口异常时，拓扑/列表/卡片依然能准确反映已配置对端。
    const seenPeerIds = new Set(monitorSummaries.map((s) => String(s.peer_id)))
    let configuredPeerNodes: SwitcherNode[] = []
    let isAutoMesh = true
    if (meshRes.status === 'fulfilled' && meshRes.value.data?.success) {
      const meshData = meshRes.value.data.data || {}
      isAutoMesh = meshData.auto_mesh !== false
      const explicitIds = new Set(
        Array.isArray(meshData.peer_node_ids) ? meshData.peer_node_ids.map((v: any) => String(v)) : []
      )
      configuredPeerNodes = myNodes.value.filter((n) => {
        if (n.id === nodeId) return false
        const isActiveNode = n.nodeStatus === NODE_STATUS.ONLINE || n.nodeStatus === NODE_STATUS.ENABLED
        if (!isActiveNode) return false
        if (!showAllPeers.value && !n.online) return false
        return isAutoMesh ? true : explicitIds.has(n.id)
      })
    }

    const fallbackSummaries: NodeSummary[] = configuredPeerNodes
      .filter((n) => !seenPeerIds.has(n.id))
      .map((n) => ({
        peer_id: Number(n.id),
        node_name: n.name,
        user_name: '我的设备',
        node_status: n.nodeStatus as NodeSummary['node_status'],
        // 无实时监控快照证据时，绝不把双方节点在线当作链路已建立
        link_status: 0 as NodeSummary['link_status'],
        conn_type: 'unknown',
        virtual_ip: n.ip,
        lan_ips: [],
        ip_addresses: [],
        node_id: Number(nodeId)
      }))

    nodeRoutesList.value = [...monitorSummaries, ...fallbackSummaries]
  } catch (error: any) {
    if (reqSeq !== connectionsReqSeq) return
    debug.error('获取节点对端连接失败:', error)
    nodeRoutesList.value = []
    const errMsg = displayError(error, feedback('peers'))
    routesLoadError.value = errMsg
    notify.error(errMsg)
  } finally {
    if (reqSeq === connectionsReqSeq) {
      routesLoading.value = false
    }
  }
}

const loadMyNodes = async () => {
  nodesLoading.value = true
  nodesLoadError.value = null
  try {
    const res = await nodeService.getNodes({ page: 1, per_page: 200 })
    const rawList = extractNodesArray(res)
    myNodes.value = rawList
      .map((raw: any) => {
        const id = String(raw.node_id ?? raw.id ?? '')
        const nodeStatus = Number(normalizeNodeStatus(raw.node_status, raw.status))
        const dp = resolveDevicePresence(raw)
        return {
          id,
          name: raw.node_name || raw.name || `设备 #${id}`,
          online: dp.deviceStatus === 'online',
          nodeStatus,
          ip: formatVirtualIp(raw.vpn_ip ?? raw.virtual_ip ?? raw.node_ip)
        }
      })
      .filter((n) => Boolean(n.id))
  } catch (error: any) {
    debug.error('加载设备列表失败:', error)
    myNodes.value = []
    nodesLoadError.value = displayError(error, feedback('offline'))
    notify.error('加载设备列表失败')
  } finally {
    nodesLoading.value = false
  }
}

const retryLoad = async () => {
  await loadMyNodes()
  await resolveAndLoadActiveNode()
}

const resolveAndLoadActiveNode = async () => {
  if (myNodes.value.length === 0) {
    activeNodeId.value = ''
    nodeRoutesList.value = []
    return
  }

  const paramId = String(route.params.nodeId || '').trim()
  if (paramId && myNodes.value.some((n) => n.id === paramId)) {
    activeNodeId.value = paramId
    await fetchNodeConnections(paramId)
    return
  }

  // 未指定 nodeId（如直接访问 /cloud/routes/active）或参数无效时，自动选中第一台在线设备
  const preferred = myNodes.value.find((n) => n.online) || myNodes.value[0]
  if (preferred) {
    activeNodeId.value = preferred.id
    const target = buildTargetPath(preferred.id, displayMode.value)
    if (route.path !== target) {
      await router.replace(target)
    }
    await fetchNodeConnections(preferred.id)
  }
}

const handleDeviceSwitch = (newNodeId: string) => {
  if (!newNodeId || newNodeId === activeNodeId.value) return
  // 路由作为单一数据源，跳转后由 watch(route.params.nodeId) 统一更新状态并拉取连接
  router.push(buildTargetPath(newNodeId, displayMode.value))
}

const handleViewModeChange = (mode: 'card' | 'list' | 'topology') => {
  if (!activeNodeId.value) return
  const target = buildTargetPath(activeNodeId.value, mode)
  if (route.path !== target) {
    router.push(target)
  }
}

const handleConnectionClick = (connection: NodeSummary) => {
  peerDetailDialog.value = {
    show: true,
    peer: connection
  }
}

const formatDialogConnType = (connType?: string): string => {
  const map: Record<string, string> = {
    direct: 'P2P 直连',
    direct_ipv4: '直连 IPv4',
    direct_ipv6: '直连 IPv6',
    auto_mesh: '同账号自动组网（Auto-Mesh）',
    explicit_mesh: '同账号显式互通',
    friend_route: '跨账号好友直连',
    dual_stack: '双栈直连',
    relay: '中继转发',
    unknown: '未知（暂无实时监控数据）',
    offline: '当前未连接'
  }
  return (connType && map[connType]) || connType || '未知'
}

const copyText = async (text: string, msg: string) => {
  try {
    await navigator.clipboard.writeText(text)
    $q.notify({ type: 'positive', message: msg, timeout: 1600 })
  } catch {
    notifyError(feedback('copy'))
  }
}

const handleRefresh = async () => {
  if (activeNodeId.value) {
    await fetchNodeConnections(activeNodeId.value)
  }
}

watch(
  () => [route.params.nodeId, route.name],
  async ([newNodeId]) => {
    syncDisplayModeFromRoute()
    const idStr = String(newNodeId || '').trim()
    if (idStr && idStr !== activeNodeId.value && myNodes.value.some((n) => n.id === idStr)) {
      activeNodeId.value = idStr
      await fetchNodeConnections(idStr)
    }
  }
)

let refreshTimer: ReturnType<typeof setInterval>
onUnmounted(() => clearInterval(refreshTimer))
onMounted(async () => {
  refreshTimer = setInterval(() => {
    if (!document.hidden && !routesLoading.value && activeNodeId.value) fetchNodeConnections(activeNodeId.value)
  }, 30000)
  syncDisplayModeFromRoute()
  await loadMyNodes()
  await resolveAndLoadActiveNode()
})
</script>

<style lang="scss" scoped>
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.monitor-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 10px;
  background: var(--cloud-surface, #ffffff);
  border: 1px solid var(--cloud-border, #e2e8f0);
}

.monitor-toolbar__left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  flex: 1 1 300px;
}

.monitor-toolbar__right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.device-switcher {
  min-width: 260px;
  max-width: 380px;
  flex: 1 1 260px;
}

.status-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;

  &.dot--ok {
    background: #10b981;
  }

  &.dot--muted {
    background: #94a3b8;
  }
}

.peer-stat-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;

  &--ok {
    background: rgba(16, 185, 129, 0.12);
    color: #047857;
  }
}

.mode-toggle {
  border-radius: 8px;
}

.monitor-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--cloud-text-muted, #64748b);
  padding: 8px 12px;
  border-radius: 8px;
  background: rgba(37, 99, 235, 0.05);
  border: 1px solid rgba(37, 99, 235, 0.12);

  &--warn {
    background: rgba(245, 158, 11, 0.08);
    border-color: rgba(245, 158, 11, 0.25);
    color: #92400e;
  }
}

/* 对端详情弹窗 */
.peer-detail-dialog {
  width: 540px;
  max-width: 92vw;
}

.dialog-endpoints {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
  }
}

.dialog-ep-box {
  padding: 12px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid var(--cloud-border, #e2e8f0);
}

.dialog-ep-box__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 6px;
}

.dialog-role {
  font-size: 11px;
  color: var(--cloud-text-muted, #64748b);
}

.dialog-ep-box__name {
  font-size: 14px;
  font-weight: 700;
  color: var(--cloud-text, #0f172a);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dialog-ep-box__ip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--cloud-text-muted, #64748b);
  margin-top: 4px;
}

.dialog-kv-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dialog-kv {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
}

.dialog-kv__label {
  color: var(--cloud-text-muted, #64748b);
}

.dialog-kv__val {
  color: var(--cloud-text, #0f172a);
  font-weight: 500;
}

.dialog-pill {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 999px;

  &--ok {
    background: rgba(16, 185, 129, 0.12);
    color: #047857;
  }

  &--muted {
    background: #f1f5f9;
    color: #64748b;
  }
}

.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 44px 20px;
  border-radius: 12px;
  background: var(--cloud-surface, #ffffff);
  border: 1px dashed var(--cloud-border, #cbd5e1);
}

.state-card__icon {
  width: 54px;
  height: 54px;
  border-radius: 14px;
  background: rgba(37, 99, 235, 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 10px;
}

.state-card__title {
  font-size: 15px;
  font-weight: 600;
  color: var(--cloud-text, #0f172a);
}

.state-card__desc {
  font-size: 13px;
  color: var(--cloud-text-muted, #64748b);
  max-width: 420px;
  margin-top: 4px;
}

.body--dark {
  .monitor-toolbar,
  .state-card {
    background: var(--cloud-surface, #1e293b);
    border-color: var(--cloud-border, #334155);
  }

  .peer-stat-pill {
    background: #334155;
    color: #cbd5e1;
  }
}
</style>
