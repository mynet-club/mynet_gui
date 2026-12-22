<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell">
      <AppPageHeader
        :title="pageTitle"
        subtitle="查看两台设备之间的网络拓扑关系、虚拟 IP 与协议互通状态"
      >
        <template #actions>
          <button type="button" class="ui-btn ui-btn--ghost ui-btn--sm" @click="handleBack">
            <q-icon name="arrow_back" size="15px" />
            <span>返回对端视图</span>
          </button>
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" :disabled="loading" @click="loadLinkInfo">
            <q-spinner v-if="loading" size="13px" />
            <q-icon v-else name="refresh" size="15px" />
            <span>刷新</span>
          </button>
        </template>
      </AppPageHeader>

    <div v-if="loading && !sourceNode && !peerNode" class="state-card">
      <q-spinner-dots color="primary" size="2.2em" />
      <div class="state-card__desc q-mt-sm">正在加载链路网络信息…</div>
    </div>

    <div v-else class="link-page">
      <!-- 1. 两端网络卡片 -->
      <div class="endpoints-grid">
        <!-- 源节点 -->
        <div class="endpoint-card">
          <div class="endpoint-card__head">
            <span class="role-badge role-badge--src">本端设备</span>
            <span class="status-pill" :class="sourceNode?.online ? 'status-pill--ok' : 'status-pill--muted'">
              {{ sourceNode?.statusLabel || '未知' }}
            </span>
          </div>

          <div class="endpoint-card__name">
            {{ sourceNode?.name || `设备 #${nodeId}` }}
          </div>

          <div class="endpoint-meta-list">
            <div class="meta-row">
              <span class="meta-row__label">虚拟 IP</span>
              <div class="meta-row__val-group">
                <span class="mono text-weight-medium">{{ sourceNode?.ip || '未分配' }}</span>
                <q-btn
                  v-if="sourceNode?.ip"
                  flat
                  dense
                  round
                  size="xs"
                  icon="content_copy"
                  color="grey-6"
                  @click="copyText(sourceNode.ip, '本端虚拟 IP 已复制')"
                />
              </div>
            </div>

            <div class="meta-row">
              <span class="meta-row__label">VPN 驱动</span>
              <div class="driver-tags">
                <span
                  v-for="drv in sourceNode?.drivers || ['gnb']"
                  :key="drv"
                  class="driver-pill"
                >
                  {{ formatDriver(drv) }}
                </span>
              </div>
            </div>

            <div class="meta-row">
              <span class="meta-row__label">节点 ID</span>
              <span class="mono text-grey-7">{{ nodeId }}</span>
            </div>
          </div>
        </div>

        <!-- 中间连接桥 -->
        <div class="link-bridge">
          <div class="link-bridge__line" :class="{ 'link-bridge__line--ok': linkUp }" />
          <div class="link-bridge__badge" :class="linkUp ? 'link-bridge__badge--ok' : ''">
            <q-icon :name="linkUp ? 'sync_alt' : 'link_off'" size="18px" />
            <span>{{ linkSummaryLabel }}</span>
          </div>
          <div class="link-bridge__line" :class="{ 'link-bridge__line--ok': linkUp }" />
        </div>

        <!-- 对端节点 -->
        <div class="endpoint-card">
          <div class="endpoint-card__head">
            <span class="role-badge role-badge--dst">
              {{ peerNode?.isOwn ? '同账号对端' : '好友对端' }}
            </span>
            <span class="status-pill" :class="peerNode?.online ? 'status-pill--ok' : 'status-pill--muted'">
              {{ peerNode?.statusLabel || '未知' }}
            </span>
          </div>

          <div class="endpoint-card__name">
            {{ peerNode?.name || `对端 #${peerId}` }}
          </div>

          <div class="endpoint-meta-list">
            <div class="meta-row">
              <span class="meta-row__label">虚拟 IP</span>
              <div class="meta-row__val-group">
                <span class="mono text-weight-medium">{{ peerNode?.ip || '未分配' }}</span>
                <q-btn
                  v-if="peerNode?.ip"
                  flat
                  dense
                  round
                  size="xs"
                  icon="content_copy"
                  color="grey-6"
                  @click="copyText(peerNode.ip, '对端虚拟 IP 已复制')"
                />
              </div>
            </div>

            <div class="meta-row">
              <span class="meta-row__label">VPN 驱动</span>
              <div class="driver-tags">
                <span
                  v-for="drv in peerNode?.drivers || ['gnb']"
                  :key="drv"
                  class="driver-pill"
                >
                  {{ formatDriver(drv) }}
                </span>
              </div>
            </div>

            <div class="meta-row">
              <span class="meta-row__label">节点 ID</span>
              <span class="mono text-grey-7">{{ peerId }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. 网络链路参数摘要（纯网络信息，无冗余流量/硬件卡片） -->
      <div class="network-summary-card">
        <div class="network-summary-card__title">网络互通状态</div>

        <div class="summary-grid">
          <div class="summary-item">
            <div class="summary-item__label">互通模式</div>
            <div class="summary-item__val">{{ relationModeText }}</div>
          </div>

          <div class="summary-item">
            <div class="summary-item__label">共享驱动</div>
            <div class="summary-item__val">
              <template v-if="sharedDrivers.length > 0">
                {{ sharedDrivers.map(formatDriver).join(' / ') }}
              </template>
              <span v-else class="text-negative">无兼容驱动</span>
            </div>
          </div>

          <div class="summary-item">
            <div class="summary-item__label">数据面通道</div>
            <div class="summary-item__val">
              <template v-if="liveSnapshot">
                {{ liveSnapshot.conn_type }}
                <span v-if="linkUp && liveSnapshot.latency > 0" class="text-grey-7 q-ml-xs">
                  ({{ liveSnapshot.latency.toFixed(1) }} ms)
                </span>
              </template>
              <span v-else class="text-grey-7">
                未连接（暂无链路数据）
              </span>
            </div>
          </div>

          <div class="summary-item">
            <div class="summary-item__label">快捷连通测试</div>
            <div class="summary-item__val">
              <div v-if="peerNode?.ip" class="ping-cmd-box">
                <code class="mono">ping -c 3 {{ peerNode.ip }}</code>
                <q-btn
                  flat
                  dense
                  no-caps
                  size="xs"
                  color="primary"
                  icon="content_copy"
                  label="复制"
                  @click="copyText(`ping -c 3 ${peerNode.ip}`, 'Ping 命令已复制')"
                />
              </div>
              <span v-else class="text-grey-6">对端暂无虚拟 IP</span>
            </div>
          </div>
        </div>

        <div class="network-note">
          <q-icon name="info_outline" size="15px" color="primary" />
          <span>
            当前采用轻量心跳策略，仅同步节点在线状态与网络拓扑，不做云端高频流量/延迟周期上报。本机实时打洞通道与延迟可直接在本机「网络诊断」查看。
          </span>
        </div>
      </div>
    </div>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { snapshotLink } from '../../utils/peerLink'
import { notifyError } from 'src/composables/useNotify'
import { feedback } from 'src/utils/feedback'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import { api } from '../../services/api'
import { nodeService } from '../../services/node/nodeService'
import { socialService } from '../../services/social/socialService'
import { normalizeNodeStatus } from '../../utils/nodeStatus'
import { NODE_STATUS } from '../../types/node'

interface LinkNodeInfo {
  id: string
  name: string
  ip: string
  online: boolean
  statusLabel: string
  drivers: string[]
  isOwn: boolean
}

interface LiveSnapshot {
  online: boolean
  conn_type: string
  latency: number
}

const route = useRoute()
const router = useRouter()
const $q = useQuasar()

const loading = ref(false)
const sourceNode = ref<LinkNodeInfo | null>(null)
const peerNode = ref<LinkNodeInfo | null>(null)
const autoMeshEnabled = ref<boolean | null>(null)
const isExplicitMeshPeer = ref(false)
const liveSnapshot = ref<LiveSnapshot | null>(null)

const nodeId = computed(() => String(route.params.nodeId || ''))
const peerId = computed(() => String(route.params.peerId || '').replace(/^p-/, ''))

const pageTitle = computed(() => {
  const src = sourceNode.value?.name || `设备 #${nodeId.value}`
  const dst = peerNode.value?.name || `对端 #${peerId.value}`
  return `${src} ↔ ${dst}`
})

const linkUp = computed(() => liveSnapshot.value?.online === true)

const sharedDrivers = computed(() => {
  const a = sourceNode.value?.drivers || ['gnb']
  const b = peerNode.value?.drivers || ['gnb']
  return a.filter((d) => b.includes(d))
})

const linkSummaryLabel = computed(() => {
  if (sharedDrivers.value.length === 0) return '驱动不兼容'
  return liveSnapshot.value?.conn_type || '未连接'
})

const relationModeText = computed(() => {
  if (!peerNode.value) return '—'
  if (!peerNode.value.isOwn) return '跨账号好友组网'
  if (autoMeshEnabled.value === true) return '同账号自动组网（Auto-Mesh）'
  if (isExplicitMeshPeer.value) return '同账号显式按需互通'
  return '同账号设备'
})

const formatDriver = (drv: string): string => {
  const s = String(drv || 'gnb').toLowerCase()
  return s === 'wireguard' || s === 'wg' ? 'WireGuard' : 'GNB'
}

const parseDrivers = (raw: unknown): string[] => {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []
  const set = new Set<string>()
  for (const item of list) {
    const s = String(item || '').trim().toLowerCase()
    if (s === 'wireguard' || s === 'wg') set.add('wireguard')
    else if (s === 'gnb') set.add('gnb')
  }
  return set.size > 0 ? Array.from(set) : ['gnb']
}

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

const formatStatusLabel = (status: number): string => {
  if (status === NODE_STATUS.ONLINE) return '在线'
  if (status === NODE_STATUS.ENABLED) return '已启用(离线)'
  if (status === NODE_STATUS.DISABLED) return '已禁用'
  if (status === NODE_STATUS.UNCONFIGURED) return '未配置'
  return '离线'
}

const extractNodesArray = (res: any): any[] => {
  if (Array.isArray(res?.data?.nodes?.data)) return res.data.nodes.data
  if (Array.isArray(res?.nodes?.data)) return res.nodes.data
  if (Array.isArray(res?.data?.data)) return res.data.data
  if (Array.isArray(res?.data)) return res.data
  if (Array.isArray(res)) return res
  return []
}

const mapRawNode = (raw: any, isOwn: boolean): LinkNodeInfo => {
  const id = String(raw.node_id ?? raw.id ?? '')
  const status = Number(normalizeNodeStatus(raw.node_status, raw.status))
  return {
    id,
    name: raw.node_name || raw.name || `设备 #${id}`,
    ip: formatVirtualIp(raw.vpn_ip ?? raw.virtual_ip ?? raw.node_ip),
    online: status === NODE_STATUS.ONLINE && raw.recently_online !== false,
    statusLabel: status === NODE_STATUS.ONLINE && raw.recently_online === false ? '离线' : formatStatusLabel(status),
    drivers: parseDrivers(raw.vpn_type ?? raw.driver_type),
    isOwn
  }
}

const loadLinkInfo = async () => {
  loading.value = true
  liveSnapshot.value = null
  try {
    const [ownRes, meshRes, snapshotRes] = await Promise.allSettled([
      nodeService.getNodes({ page: 1, per_page: 200 }),
      api.get(`/nodes/${nodeId.value}/mesh-peers`),
      api.get(`/nodes/${nodeId.value}/peer-connections`, {
        params: { peer_id: peerId.value, per_page: 1 }
      })
    ])

    const ownList = ownRes.status === 'fulfilled' ? extractNodesArray(ownRes.value) : []
    const srcRaw = ownList.find((n) => String(n.node_id ?? n.id) === nodeId.value)
    sourceNode.value = srcRaw ? mapRawNode(srcRaw, true) : null

    const peerOwnRaw = ownList.find((n) => String(n.node_id ?? n.id) === peerId.value)
    if (peerOwnRaw) {
      peerNode.value = mapRawNode(peerOwnRaw, true)
    } else {
      // 对端非自有设备时，从好友可发现设备中查找基础网络信息
      try {
        const friendNodesRes = await socialService.getAllFriendNodes()
        const friendList = Array.isArray(friendNodesRes?.data)
          ? friendNodesRes.data
          : Array.isArray(friendNodesRes)
            ? friendNodesRes
            : []
        const found = friendList.find((n: any) => String(n.node_id ?? n.id) === peerId.value)
        peerNode.value = found ? mapRawNode(found, false) : null
      } catch {
        peerNode.value = null
      }
    }

    if (meshRes.status === 'fulfilled' && meshRes.value.data?.success) {
      const meshData = meshRes.value.data.data || {}
      autoMeshEnabled.value = Boolean(meshData.auto_mesh ?? true)
      const explicit = Array.isArray(meshData.peer_node_ids)
        ? meshData.peer_node_ids.map((v: any) => String(v))
        : []
      isExplicitMeshPeer.value = explicit.includes(peerId.value)
    }

    if (snapshotRes.status === 'fulfilled' && snapshotRes.value.data?.success) {
      const conn = snapshotRes.value.data.data?.connections?.[0]
      if (conn && String(conn.peer_id) === peerId.value) {
        const link = snapshotLink(conn)
        liveSnapshot.value = {
          online: link !== '未连接',
          conn_type: link,
          latency: Number(conn.latency || 0)
        }
      }
    }
  } finally {
    loading.value = false
  }
}

const copyText = async (text: string, msg: string) => {
  try {
    await navigator.clipboard.writeText(text)
    $q.notify({ type: 'positive', message: msg, timeout: 1600 })
  } catch {
    notifyError(feedback('copy'))
  }
}

const handleBack = () => {
  router.push(`/cloud/routes/active/${nodeId.value}`)
}

watch([nodeId, peerId], () => {
  loadLinkInfo()
})

let refreshTimer: ReturnType<typeof setInterval>
onUnmounted(() => clearInterval(refreshTimer))
onMounted(() => {
  refreshTimer = setInterval(() => {
    if (!document.hidden && !loading.value) loadLinkInfo()
  }, 30000)
  loadLinkInfo()
})
</script>

<style lang="scss" scoped>
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.link-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.endpoints-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 14px;

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
}

.endpoint-card,
.network-summary-card {
  padding: 18px;
  border-radius: 12px;
  background: var(--cloud-surface, #ffffff);
  border: 1px solid var(--cloud-border, #e2e8f0);
}

.endpoint-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.role-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;

  &--src {
    background: rgba(37, 99, 235, 0.1);
    color: #2563eb;
  }

  &--dst {
    background: rgba(16, 185, 129, 0.12);
    color: #047857;
  }
}

.endpoint-card__name {
  font-size: 17px;
  font-weight: 700;
  color: var(--cloud-text, #0f172a);
  margin-bottom: 12px;
}

.endpoint-meta-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
}

.meta-row__label {
  color: var(--cloud-text-muted, #64748b);
}

.meta-row__val-group {
  display: flex;
  align-items: center;
  gap: 4px;
}

.driver-tags {
  display: flex;
  gap: 6px;
}

.driver-pill {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(37, 99, 235, 0.1);
  color: #2563eb;
}

.status-pill {
  font-size: 11.5px;
  font-weight: 600;
  padding: 2px 8px;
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

.link-bridge {
  display: flex;
  align-items: center;
  gap: 8px;

  @media (max-width: 900px) {
    justify-content: center;
  }
}

.link-bridge__line {
  width: 24px;
  height: 2px;
  background: #cbd5e1;

  &--ok {
    background: #10b981;
  }
}

.link-bridge__badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  background: #f1f5f9;
  color: #475569;
  white-space: nowrap;

  &--ok {
    background: rgba(16, 185, 129, 0.12);
    color: #047857;
  }
}

.network-summary-card__title {
  font-size: 14.5px;
  font-weight: 700;
  color: var(--cloud-text, #0f172a);
  margin-bottom: 14px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
  }
}

.summary-item {
  padding: 12px 14px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid var(--cloud-border, #e2e8f0);
}

.summary-item__label {
  font-size: 12px;
  color: var(--cloud-text-muted, #64748b);
  margin-bottom: 4px;
}

.summary-item__val {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--cloud-text, #0f172a);
}

.ping-cmd-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;

  code {
    font-size: 12.5px;
  }
}

.network-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--cloud-text-muted, #64748b);
  background: rgba(37, 99, 235, 0.05);
}

.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 44px 20px;
  border-radius: 12px;
  background: var(--cloud-surface, #ffffff);
  border: 1px dashed var(--cloud-border, #cbd5e1);
}

.state-card__desc {
  font-size: 13px;
  color: var(--cloud-text-muted, #64748b);
}

.body--dark {
  .endpoint-card,
  .network-summary-card,
  .state-card {
    background: var(--cloud-surface, #1e293b);
    border-color: var(--cloud-border, #334155);
  }

  .summary-item {
    background: rgba(15, 23, 42, 0.45);
    border-color: #334155;
  }

  .status-pill--muted,
  .link-bridge__badge {
    background: #334155;
    color: #cbd5e1;
  }
}
</style>
