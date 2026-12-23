<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell cloud-nodes">
      <AppPageHeader
        title="我的设备"
        subtitle="管理当前网络区下的所有设备、在线状态、虚拟 IP 与实时对端拓扑"
        :badge="`${onlineNodesCount} / ${allMergedNodes.length} 在线`"
        :badge-tone="onlineNodesCount > 0 ? 'ok' : 'muted'"
        :badge-dot="true"
      >
        <template #actions>
          <div class="ui-segmented" aria-label="视图切换">
            <button type="button" :class="{ 'is-active': viewMode === 'table' }" @click="viewMode = 'table'">
              列表
            </button>
            <button type="button" :class="{ 'is-active': viewMode === 'card' }" @click="viewMode = 'card'">
              卡片
            </button>
          </div>
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="loading"
            @click="() => refreshNodes(true)"
          >
            <q-spinner v-if="loading" size="13px" />
            <q-icon v-else name="refresh" size="15px" />
            <span>{{ $t('common.refresh') }}</span>
          </button>
          <button
            type="button"
            class="ui-btn ui-btn--primary ui-btn--sm"
            :disabled="loading"
            @click="goToCreate"
          >
            <q-icon name="add" size="16px" />
            <span>{{ $t('nodes.createNode') }}</span>
          </button>
        </template>
      </AppPageHeader>

      <section class="ui-card cloud-nodes__card">
        <div class="ui-table-toolbar">
          <div class="cloud-nodes__filters">
            <input
              v-model="searchQuery"
              type="text"
              class="cloud-nodes__search"
              placeholder="搜索设备名称、ID、虚拟 IP 或公网端点…"
            />
            <q-toggle
              v-if="inactiveNodesCount > 0"
              v-model="showInactive"
              dense
              class="ui-accent-toggle cloud-nodes__toggle"
              :label="`显示 ${inactiveNodesCount} 台离线 / 未配置设备`"
            />
          </div>
          <span class="ui-pill ui-pill--muted">
            显示 {{ visibleNodes.length }} / {{ allMergedNodes.length }}
          </span>
        </div>

        <!-- 视图 1：统一平铺表格（微底表头 + 左对齐 + 仅操作列靠右） -->
        <div v-if="viewMode === 'table'" class="cloud-nodes__table-wrap">
          <div v-if="loading && visibleNodes.length === 0" class="cloud-nodes__center">
            <q-spinner color="primary" size="26px" />
          </div>

          <div v-else-if="visibleNodes.length === 0" class="cloud-nodes__empty">
            <q-icon name="devices_other" size="34px" class="cloud-nodes__muted" />
            <div class="cloud-nodes__empty-title">
              {{ searchQuery ? '没有匹配的设备' : '当前网络区还没有设备' }}
            </div>
            <div class="cloud-nodes__empty-sub">
              {{ searchQuery ? '请尝试修改搜索关键词或展开离线设备' : $t('nodes.noDataDescription') }}
            </div>
            <button
              v-if="!searchQuery"
              type="button"
              class="ui-btn ui-btn--primary ui-btn--sm q-mt-md"
              @click="goToCreate"
            >
              <q-icon name="add" size="16px" />
              <span>{{ $t('nodes.createFirstNode') }}</span>
            </button>
          </div>

          <table v-else class="ui-table cloud-nodes__table">
            <thead>
              <tr>
                <th>设备名称</th>
                <th class="cloud-nodes__col-nowrap">状态</th>
                <th class="cloud-nodes__col-nowrap">虚拟 IP</th>
                <th>公网端点</th>
                <th class="cloud-nodes__col-nowrap">最近活跃</th>
                <th class="col-actions cloud-nodes__col-nowrap">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in visibleNodes"
                :key="row.node_id"
                class="cloud-nodes__row"
                @click="goToDetail(row.node_id)"
              >
                <td class="cloud-nodes__name-cell">
                  <div class="cloud-nodes__name-row">
                    <span class="cloud-nodes__name" :title="row.node_name || `节点 ${row.node_id}`">
                      {{ row.node_name || `节点 ${row.node_id}` }}
                    </span>
                    <span
                      v-if="row.auto_mesh === false"
                      class="ui-pill ui-pill--muted"
                      title="已关闭全网自动互通，仅连接显式路由指定的对端"
                    >
                      按需
                    </span>
                  </div>
                  <div class="cloud-nodes__meta-line" :title="getDeviceMetaTooltip(row)">
                    <button
                      type="button"
                      class="cloud-nodes__copy-btn ui-mono cloud-nodes__muted"
                      @click.stop="copyValue(String(row.node_id), '设备 ID 已复制')"
                    >
                      <span>{{ row.node_id }}</span>
                      <q-icon name="content_copy" size="11px" class="cloud-nodes__copy-icon" />
                    </button>
                    <span v-if="getPlatformCompact(row)" class="cloud-nodes__muted cloud-nodes__platform">
                      · {{ getPlatformCompact(row) }}
                    </span>
                  </div>
                </td>

                <td class="cloud-nodes__col-nowrap">
                  <span class="ui-pill" :class="getStatusPillClass(row)">
                    <span class="ui-dot" :class="getStatusDotClass(row)" />
                    {{ getStatusLabel(row) }}
                  </span>
                </td>

                <td class="cloud-nodes__col-nowrap">
                  <button
                    v-if="getVirtualIp(row) !== '—'"
                    type="button"
                    class="cloud-nodes__copy-btn ui-mono cloud-nodes__ip"
                    @click.stop="copyValue(getVirtualIp(row), '虚拟 IP 已复制')"
                  >
                    <span>{{ getVirtualIp(row) }}</span>
                    <q-icon name="content_copy" size="11px" class="cloud-nodes__copy-icon" />
                  </button>
                  <span v-else class="cloud-nodes__muted">—</span>
                </td>

                <td class="cloud-nodes__endpoint-cell" :title="getEndpointTooltip(row).join('\n')">
                  <div class="ui-mono cloud-nodes__endpoint-addr" :class="{ 'cloud-nodes__muted': getRawEndpoint(row) === '—' }">
                    {{ formatEndpointCompact(getRawEndpoint(row)) }}
                  </div>
                  <div v-if="getTransportBadge(row) || getLatencyText(row)" class="cloud-nodes__endpoint-sub">
                    <span
                      v-if="getTransportBadge(row)"
                      class="cloud-nodes__transport-tag"
                      :class="getTransportBadge(row)!.cls"
                    >
                      {{ getTransportBadge(row)!.label }}
                    </span>
                    <span v-if="getLatencyText(row)" class="cloud-nodes__muted">
                      {{ getLatencyText(row) }}
                    </span>
                  </div>
                </td>

                <td class="cloud-nodes__muted cloud-nodes__col-nowrap" :title="getLastActiveExact(row)">
                  {{ getLastActiveRelative(row) }}
                </td>

                <td class="col-actions" @click.stop>
                  <div class="cloud-nodes__actions">
                    <button
                      v-if="!isUnconfigured(row)"
                      type="button"
                      class="ui-btn ui-btn--ghost ui-btn--sm"
                      title="查看实时对端与星图拓扑"
                      @click="goToPeerMonitor(row.node_id)"
                    >
                      拓扑
                    </button>
                    <button
                      type="button"
                      class="ui-btn ui-btn--ghost ui-btn--sm"
                      :disabled="Boolean(statusChanging[row.node_id])"
                    >
                      <q-spinner v-if="statusChanging[row.node_id]" size="12px" />
                      <q-icon v-else name="more_horiz" size="17px" />
                      <q-menu anchor="bottom right" self="top right">
                        <q-list dense style="min-width: 156px; padding: 4px">
                          <q-item clickable v-close-popup @click="goToDetail(row.node_id)">
                            <q-item-section>查看详情</q-item-section>
                          </q-item>
                          <q-item
                            v-if="!isUnconfigured(row)"
                            clickable
                            v-close-popup
                            @click="goToPeerMonitor(row.node_id)"
                          >
                            <q-item-section>对端监控 / 星图</q-item-section>
                          </q-item>
                          <q-item clickable v-close-popup @click="goToEdit(row.node_id)">
                            <q-item-section>编辑配置</q-item-section>
                          </q-item>

                          <template v-if="!isUnconfigured(row)">
                            <q-separator class="q-my-xs" />
                            <q-item
                              v-if="isEnabledOrOnline(row)"
                              clickable
                              v-close-popup
                              @click="handleDisable(row)"
                            >
                              <q-item-section>禁用设备</q-item-section>
                            </q-item>
                            <q-item v-else clickable v-close-popup @click="handleEnable(row)">
                              <q-item-section>启用设备</q-item-section>
                            </q-item>
                            <q-item clickable v-close-popup @click="handleStart(row)">
                              <q-item-section>启动</q-item-section>
                            </q-item>
                            <q-item clickable v-close-popup @click="handleStop(row)">
                              <q-item-section>停止</q-item-section>
                            </q-item>
                            <q-item clickable v-close-popup @click="handleRestart(row)">
                              <q-item-section>重启</q-item-section>
                            </q-item>
                          </template>

                          <q-separator class="q-my-xs" />
                          <q-item clickable v-close-popup @click="confirmDelete(row)">
                            <q-item-section class="text-negative">删除设备</q-item-section>
                          </q-item>
                        </q-list>
                      </q-menu>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 视图 2：卡片视图（按需切换） -->
        <div v-else class="cloud-nodes__cards-wrap">
          <ResponsiveCardGrid
            :items="visibleNodes"
            :loading="loading"
            variant="standard"
            spacing="normal"
            empty-icon="device_hub"
            :empty-title="$t('nodes.noData')"
            :empty-description="$t('nodes.noDataDescription')"
            @card-click="goToDetail($event.node_id)"
          >
            <template #default="{ item: node }">
              <NodeCardContent
                :node="transformNode(node)"
                @connect="handleConnect(node)"
                @enable="handleEnable(node)"
                @disable="handleDisable(node)"
                @configure="goToEdit(node.node_id)"
                @view-details="goToDetail(node.node_id)"
                @edit="goToEdit(node.node_id)"
                @start="handleStart(node)"
                @stop="handleStop(node)"
                @restart="handleRestart(node)"
                @delete="confirmDelete(node)"
              />
            </template>
          </ResponsiveCardGrid>
        </div>
      </section>

      <AppConfirmDialog
        v-model="showDeleteDialog"
        title="删除设备？"
        :message="$t('nodes.deleteConfirm', { name: nodeToDelete?.node_name })"
        :confirm-text="$t('nodes.deleteConfirmAction')"
        :cancel-text="$t('nodes.deleteCancel')"
        :danger="true"
        :loading="deleting"
        @confirm="deleteNode"
      />
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { feedback } from 'src/utils/feedback'
import { ref, computed, onMounted, watch } from 'vue'
import debug from 'src/utils/debug'
import { useRouter, useRoute, onBeforeRouteLeave } from 'vue-router'
import { useQuasar, LocalStorage } from 'quasar'
import { useI18n } from 'vue-i18n'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppConfirmDialog from '../../components/ui/AppConfirmDialog.vue'
import ResponsiveCardGrid from '../../components/common/ResponsiveCardGrid.vue'
import NodeCardContent from '../../components/node/NodeCardContent.vue'
import { useNodes, useNotify } from '../../composables'
import { useZoneWorkspaceStore } from '../../stores/zoneWorkspace'
import { useAuthStore } from '../../stores/auth'
import { Node, NODE_STATUS, NodeDeviceInfo } from '../../types/node'
import { nodeService } from '../../services/node/nodeService'
import { NodeStatusManager, normalizeNodeStatus } from '../../utils/nodeStatus'
import { resolveDevicePresence } from '../../utils/nodePresence'

const router = useRouter()
const route = useRoute()
const $q = useQuasar()
const { t } = useI18n()
const { success: notifySuccess, error: notifyError } = useNotify()
const zoneWorkspaceStore = useZoneWorkspaceStore()
const authStore = useAuthStore()

const { nodes, loading, loadNodes, deleteNode: removeNode } = useNodes()

const searchQuery = ref('')
const showInactive = ref(false)
const viewMode = ref<'table' | 'card'>(
  (LocalStorage.getItem<'table' | 'card'>('mynet_nodes_view_mode') ?? 'table')
)

watch(viewMode, (val) => LocalStorage.set('mynet_nodes_view_mode', val))

const showDeleteDialog = ref(false)
const nodeToDelete = ref<Node | null>(null)
const deleting = ref(false)

onBeforeRouteLeave(() => !deleting.value)

const statusChanging = ref<Record<string | number, boolean>>({})
const nodeDeviceInfo = ref<Record<string | number, NodeDeviceInfo>>({})
const loadingDeviceInfo = ref<Record<string | number, boolean>>({})

const loadAllNodesDeviceInfo = async (force = false) => {
  if (force) {
    nodeDeviceInfo.value = {}
  }

  const nodesToLoad = nodes.value.filter(node =>
    (force || !nodeDeviceInfo.value[node.node_id]) && !loadingDeviceInfo.value[node.node_id]
  )

  if (nodesToLoad.length === 0) return

  const nodeIds = nodesToLoad.map(node => node.node_id)

  try {
    nodeIds.forEach(id => {
      loadingDeviceInfo.value[id] = true
    })

    const response = await nodeService.getBatchNodeDeviceInfo(nodeIds)

    if (response.success && response.data.devices) {
      response.data.devices.forEach(item => {
        if (item.exists && item.device_info) {
          nodeDeviceInfo.value[item.node_id] = item.device_info
        }
      })
    }
  } catch (error) {
    debug.error('批量获取节点设备信息失败:', error)
  } finally {
    nodeIds.forEach(id => {
      loadingDeviceInfo.value[id] = false
    })
  }
}

const allMergedNodes = computed<Node[]>(() => {
  return [...(nodes.value || [])].map((node): Node => {
    const baseLocalIps = Array.isArray(node.local_ips) ? [...node.local_ips] : node.local_ips
    const baseNode: Node = {
      ...node,
      ...(baseLocalIps !== undefined ? { local_ips: baseLocalIps } : {}),
      ...(node.stats ? { stats: { ...node.stats } } : {})
    }
    const deviceInfo = nodeDeviceInfo.value[node.node_id]
    if (!deviceInfo) {
      return baseNode
    }
    const mergedLocalIps = deviceInfo.local_ips
      ? (Array.isArray(deviceInfo.local_ips) ? [...deviceInfo.local_ips] : deviceInfo.local_ips)
      : baseLocalIps
    const mergedLatency = deviceInfo.latency ?? baseNode.latency
    const mergedStatsLatency = deviceInfo.latency ?? baseNode.stats?.latency
    return {
      ...baseNode,
      ...(deviceInfo.os_name ? { os_name: deviceInfo.os_name } : {}),
      ...(deviceInfo.os_version ? { os_version: deviceInfo.os_version } : {}),
      ...(deviceInfo.kernel_version ? { kernel_version: deviceInfo.kernel_version } : {}),
      ...(deviceInfo.architecture ? { architecture: deviceInfo.architecture } : {}),
      ...(deviceInfo.cpu_arch ? { cpu_arch: deviceInfo.cpu_arch } : {}),
      ...(deviceInfo.system_arch ? { system_arch: deviceInfo.system_arch } : {}),
      ...(deviceInfo.cpu_model ? { cpu_model: deviceInfo.cpu_model } : {}),
      ...(deviceInfo.cpu_cores !== undefined ? { cpu_cores: deviceInfo.cpu_cores } : {}),
      ...(deviceInfo.memory_total_mb !== undefined ? { memory_total_mb: deviceInfo.memory_total_mb } : {}),
      ...(deviceInfo.public_ip ? { public_ip: deviceInfo.public_ip } : {}),
      ...(mergedLocalIps !== undefined ? { local_ips: mergedLocalIps } : {}),
      ...(deviceInfo.lan_ips ? { lan_ips: deviceInfo.lan_ips } : {}),
      ...(deviceInfo.endpoint_ip ? { endpoint_ip: deviceInfo.endpoint_ip } : {}),
      ...(deviceInfo.endpoint_port !== undefined ? { endpoint_port: deviceInfo.endpoint_port } : {}),
      ...(deviceInfo.mynetd_version ? { mynetd_version: deviceInfo.mynetd_version } : {}),
      ...(deviceInfo.mynetd_commit ? { mynetd_commit: deviceInfo.mynetd_commit } : {}),
      ...(deviceInfo.gnb_version ? { gnb_version: deviceInfo.gnb_version } : {}),
      ...(mergedLatency !== undefined ? { latency: mergedLatency } : {}),
      stats: {
        ...baseNode.stats,
        ...(mergedStatsLatency !== undefined ? { latency: mergedStatsLatency } : {})
      }
    }
  })
})

function getNumericStatus(node: Node): number | string {
  return normalizeNodeStatus(node.node_status, node.status)
}

function isOnline(node: Node): boolean {
  return resolveDevicePresence(node as unknown as Record<string, unknown>).deviceStatus === 'online'
}

function isUnconfigured(node: Node): boolean {
  return getNumericStatus(node) === NODE_STATUS.UNCONFIGURED
}

function isEnabledOrOnline(node: Node): boolean {
  const s = getNumericStatus(node)
  return s === NODE_STATUS.ONLINE || s === NODE_STATUS.ENABLED
}

const onlineNodesCount = computed(() => allMergedNodes.value.filter(isOnline).length)
const inactiveNodesCount = computed(() => allMergedNodes.value.length - onlineNodesCount.value)

const visibleNodes = computed<Node[]>(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const shouldFilterInactive = !showInactive.value && onlineNodesCount.value > 0 && !q

  const list = allMergedNodes.value.filter(node => {
    if (shouldFilterInactive && !isOnline(node)) {
      return false
    }
    if (!q) return true
    const haystack = [
      node.node_name,
      String(node.node_id),
      getVirtualIp(node),
      getRawEndpoint(node),
      node.os_name,
      node.mynetd_version
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })

  const weight = (node: Node) => {
    const s = getNumericStatus(node)
    if (s === NODE_STATUS.ONLINE) return 0
    if (s === NODE_STATUS.ENABLED) return 1
    if (s === NODE_STATUS.UNCONFIGURED) return 2
    if (s === NODE_STATUS.MAINTENANCE) return 3
    return 4
  }
  return [...list].sort((a, b) => weight(a) - weight(b))
})

function getStatusLabel(node: Node): string {
  const s = getNumericStatus(node)
  if (s === NODE_STATUS.ONLINE) return '在线'
  if (s === NODE_STATUS.ENABLED) return '离线'
  if (s === NODE_STATUS.DISABLED) return '已禁用'
  if (s === NODE_STATUS.UNCONFIGURED) return '未配置'
  if (s === NODE_STATUS.MAINTENANCE) return '维护中'
  return NodeStatusManager.getStatusText(s)
}

function getStatusPillClass(node: Node): string {
  const s = getNumericStatus(node)
  if (s === NODE_STATUS.ONLINE) return 'ui-pill--ok'
  if (s === NODE_STATUS.ENABLED || s === NODE_STATUS.UNCONFIGURED) return 'ui-pill--warn'
  return 'ui-pill--muted'
}

function getStatusDotClass(node: Node): string {
  const s = getNumericStatus(node)
  if (s === NODE_STATUS.ONLINE) return 'ui-dot--ok'
  if (s === NODE_STATUS.ENABLED || s === NODE_STATUS.UNCONFIGURED) return 'ui-dot--warn'
  return 'ui-dot--muted'
}

function getVirtualIp(node: Node): string {
  const raw: unknown = node.vpn_ip ?? node.node_ip ?? (node as unknown as { virtual_ip?: unknown }).virtual_ip
  if (raw === undefined || raw === null || raw === '') return '—'
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return [(raw >>> 24) & 255, (raw >>> 16) & 255, (raw >>> 8) & 255, raw & 255].join('.')
  }
  const str = String(raw).trim()
  if (/^\d+$/.test(str)) {
    const n = Number(str)
    if (Number.isFinite(n) && n > 0 && n <= 0xffffffff) {
      return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
    }
  }
  return str || '—'
}

function getRawEndpoint(node: Node): string {
  if (node.endpoint) return node.endpoint
  if (node.endpoint_ip) {
    return node.endpoint_port ? `${node.endpoint_ip}:${node.endpoint_port}` : node.endpoint_ip
  }
  if (node.public_ip) return node.public_ip
  if (node.wan_ip) return node.wan_ip
  return '—'
}

function formatEndpointCompact(raw: string): string {
  if (!raw || raw === '—') return '—'
  if (raw.length <= 24) return raw
  const match = raw.match(/^\[?([0-9a-fA-F:]+)\]?(?:[:/](\d+))?$/)
  if (match) {
    const ip = match[1]
    const port = match[2]
    if (ip && ip.length > 18) {
      const compactIp = `${ip.slice(0, 9)}…${ip.slice(-5)}`
      return port ? `${compactIp}/${port}` : compactIp
    }
  }
  return `${raw.slice(0, 14)}…${raw.slice(-8)}`
}

function getTransportBadge(node: Node): { label: string; cls: string } | null {
  if (zoneWorkspaceStore.isNodeUtcAccelerated(node.node_id)) {
    return { label: 'UTC 中继', cls: 'ui-pill--brand' }
  }
  if (isOnline(node) && getRawEndpoint(node) !== '—') {
    return { label: '直连', cls: 'ui-pill--ok' }
  }
  return null
}

function getLatencyText(node: Node): string {
  const val = node.stats?.latency ?? node.latency
  if (val !== undefined && val !== null && Number.isFinite(Number(val)) && Number(val) >= 0) {
    return `${val} ms`
  }
  return ''
}

function getEndpointTooltip(node: Node): string[] {
  const lines: string[] = []
  const raw = getRawEndpoint(node)
  if (raw !== '—') lines.push(`公网端点：${raw}`)
  if (node.local_ips || node.lan_ips) {
    const lan = Array.isArray(node.local_ips)
      ? node.local_ips.join(', ')
      : String(node.local_ips || node.lan_ips || '')
    if (lan) lines.push(`局域网 IP：${lan}`)
  }
  const lat = getLatencyText(node)
  if (lat) lines.push(`探测延迟：${lat}`)
  return lines
}

function getVersionLine(node: Node): string {
  const ver = (node.mynetd_version || node.node_app_version || '').trim()
  if (ver) return `mynetd ${ver}`
  const gnb = (node.gnb_version || '').trim()
  if (gnb) {
    const m = gnb.match(/GNB\s+version\s+(?:Dev\s+)?([0-9][^\s,;]*)/i)
    return m?.[1] ? `GNB ${m[1]}` : gnb.slice(0, 18)
  }
  return '—'
}

function getPlatformCompact(node: Node): string {
  const os = (node.os_name || '').trim().split(/[\s/]/)[0] || ''
  const arch = (node.system_arch || node.cpu_arch || node.architecture || '').trim()
  if (os && arch) return `${os} ${arch}`
  return os || arch || ''
}

function getDeviceMetaTooltip(node: Node): string {
  const parts: string[] = [`设备 ID：${node.node_id}`]
  const ver = getVersionLine(node)
  if (ver !== '—') parts.push(`版本：${ver}`)
  const plat = getPlatformCompact(node)
  if (plat) parts.push(`平台：${plat}`)
  return parts.join('\n')
}

function getLastActiveDate(node: Node): Date | null {
  const raw = node.last_heartbeat_at || node.last_seen || node.stats?.last_seen
  if (!raw) return null
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? null : d
}

function getLastActiveRelative(node: Node): string {
  const d = getLastActiveDate(node)
  if (!d) return '—'
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000))
  if (diffSec < 60) return '刚刚'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} 分钟前`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour} 小时前`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 30) return `${diffDay} 天前`
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${month}-${day}`
}

function getLastActiveExact(node: Node): string {
  const d = getLastActiveDate(node)
  if (!d) return ''
  return d.toLocaleString('zh-CN', { hour12: false })
}

async function copyValue(val: string, msg: string) {
  if (!val || val === '—') return
  try {
    await navigator.clipboard.writeText(val)
    $q.notify({ type: 'positive', message: msg, timeout: 1600 })
  } catch {
    notifyError(feedback('copy'))
  }
}

const transformNode = (node: Node) => ({
  ...node,
  node_status: normalizeNodeStatus(node.node_status, node.status),
  vpn_ip: node.vpn_ip || node.node_ip,
  endpoint_ip: node.endpoint_ip || '',
  endpoint_port: node.endpoint_port || 0,
  last_seen: node.last_seen || node.updated_at
})

const handleConnect = async (node: Node) => {
  notifySuccess(t('nodes.operations.connectStart', { name: node.node_name }))
  goToDetail(node.node_id)
}

const handleEnable = async (node: Node) => changeNodeStatus(node, NODE_STATUS.ENABLED)
const handleDisable = async (node: Node) => changeNodeStatus(node, NODE_STATUS.DISABLED)
const handleStart = async (node: Node) => handleNodeAction(node, 'start')
const handleStop = async (node: Node) => handleNodeAction(node, 'stop')
const handleRestart = async (node: Node) => handleNodeAction(node, 'restart')

const handleNodeAction = async (node: Node, action: 'start' | 'stop' | 'restart') => {
  const nodeId = node.node_id
  try {
    statusChanging.value[nodeId] = true
    let result: any
    switch (action) {
      case 'start':
        result = await nodeService.startNode(String(nodeId))
        break
      case 'stop':
        result = await nodeService.stopNode(String(nodeId))
        break
      case 'restart':
        result = await nodeService.restartNode(String(nodeId))
        break
    }
    if (result && result.data) {
      notifySuccess(t('nodes.operations.commandCreated', {
        name: node.node_name,
        action: t(`nodes.operations.${action}`),
        commandId: result.data.command_id
      }))
    } else {
      notifySuccess(t('nodes.operations.commandCreatedSimple', {
        name: node.node_name,
        action: t(`nodes.operations.${action}`)
      }))
    }
    await refreshNodes(true)
  } catch (error) {
    debug.error(`节点${action}操作失败:`, error)
    notifyError(t('nodes.operations.actionFailed', { action: t(`nodes.operations.${action}`) }))
  } finally {
    statusChanging.value[nodeId] = false
  }
}

const goToCreate = () => router.push('/cloud/nodes/create')
const goToDetail = (nodeId: string | number) => router.push(`/cloud/nodes/${nodeId}`)
const goToPeerMonitor = (nodeId: string | number) => router.push(`/cloud/routes/active/${nodeId}`)
const goToEdit = (nodeId: string | number) => router.push(`/cloud/nodes/${nodeId}/edit`)

const refreshNodes = async (force = true) => {
  await loadNodes({ page: 1, per_page: 200 }, force)
  zoneWorkspaceStore.setNodeCounts(allMergedNodes.value.length, onlineNodesCount.value)
  await loadAllNodesDeviceInfo(force)
}

const confirmDelete = (node: Node) => {
  nodeToDelete.value = node
  showDeleteDialog.value = true
}

const deleteNode = async () => {
  if (deleting.value || !nodeToDelete.value) return
  try {
    deleting.value = true
    await removeNode(String(nodeToDelete.value.node_id))
    notifySuccess(t('nodes.deleteSuccess'))
    showDeleteDialog.value = false
    nodeToDelete.value = null
    await refreshNodes(true)
  } catch (error) {
    debug.error('删除节点失败:', error)
    notifyError(t('nodes.deleteFailed'))
  } finally {
    deleting.value = false
  }
}

const changeNodeStatus = async (node: Node, newStatus: number) => {
  const nodeId = node.node_id
  try {
    statusChanging.value[nodeId] = true
    await nodeService.updateNodeStatusCode(String(nodeId), newStatus)
    await refreshNodes(true)
    const statusText = NodeStatusManager.getStatusText(newStatus)
    notifySuccess(t('nodes.status.updateSuccess', { status: statusText }))
  } catch (error) {
    debug.error('更新节点状态失败:', error)
    notifyError(t('nodes.status.updateFailed'))
  } finally {
    statusChanging.value[nodeId] = false
  }
}

watch(
  () => authStore.currentTenant?.tenant_id,
  (newId, oldId) => {
    if (newId && newId !== oldId) {
      refreshNodes(true)
    }
  }
)

onMounted(async () => {
  const filterParam = String(route.query.filter || '')
  if (filterParam === 'offline' || filterParam === 'unconfigured') {
    showInactive.value = true
  }
  await refreshNodes(true)
})
</script>

<style lang="scss" scoped>
.cloud-page-pad {
  padding: 20px 24px 32px;
}

.cloud-nodes__card {
  overflow: hidden;
}

.cloud-nodes__filters {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.cloud-nodes__search {
  width: 280px;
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

.cloud-nodes__toggle {
  font-size: 12.5px;
  color: var(--ui-text-secondary);
}

.cloud-nodes__table-wrap {
  overflow-x: auto;
}

.cloud-nodes__center,
.cloud-nodes__empty {
  padding: 40px 20px;
  text-align: center;
}

.cloud-nodes__empty-title {
  margin-top: 8px;
  font-size: 14.5px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.cloud-nodes__empty-sub {
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.cloud-nodes__row {
  cursor: pointer;
}

.cloud-nodes__table {
  min-width: 680px;

  th {
    white-space: nowrap;
  }
}

.cloud-nodes__col-nowrap {
  white-space: nowrap;
}

.cloud-nodes__name-cell {
  min-width: 170px;
  max-width: 240px;
}

.cloud-nodes__name-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.cloud-nodes__name {
  font-weight: 600;
  color: var(--ui-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cloud-nodes__meta-line {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
}

.cloud-nodes__platform {
  overflow: hidden;
  text-overflow: ellipsis;
}

.cloud-nodes__copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;

  .cloud-nodes__copy-icon {
    opacity: 0;
    transition: opacity 0.12s ease;
  }

  &:hover {
    color: var(--ui-accent);

    .cloud-nodes__copy-icon {
      opacity: 0.9;
    }
  }
}

.cloud-nodes__ip {
  font-size: 13px;
  color: var(--ui-text-primary);
}

.cloud-nodes__endpoint-cell {
  min-width: 150px;
  max-width: 210px;
}

.cloud-nodes__endpoint-addr {
  font-size: 12.5px;
  color: var(--ui-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cloud-nodes__endpoint-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
  white-space: nowrap;
}

.cloud-nodes__transport-tag {
  font-size: 11px;
  font-weight: 600;
  padding: 0 6px;
  height: 18px;
  line-height: 18px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
}

.cloud-nodes__muted {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.cloud-nodes__actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.cloud-nodes__cards-wrap {
  padding: 16px 20px;
}
</style>
