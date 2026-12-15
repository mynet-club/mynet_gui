<template>
  <div class="local-utc-page">
    <!-- 第 0 层：统一页头（与域名加速 1:1 对齐） -->
    <AppPageHeader
      title="TCP 加速"
      subtitle="管理本机 UTC 加密传输通道与对端接线；查看加速额度或个人中转共享请前往云端空间。"
      :badge="statusBadge.label"
      :badge-tone="statusBadge.tone"
      :badge-dot="true"
    >
      <template #actions>
        <router-link to="/cloud/utc/nodes" class="ui-btn ui-btn--outline">
          <q-icon name="open_in_new" size="15px" />
          <span>云端网络加速</span>
        </router-link>
        <button
          type="button"
          class="ui-btn ui-btn--primary"
          :disabled="loading || toggling || syncing"
          @click="onSyncConfig"
        >
          <q-spinner v-if="syncing" size="14px" color="white" />
          <q-icon v-else name="cloud_download" size="16px" />
          <span>同步配置</span>
        </button>
      </template>
    </AppPageHeader>

    <!-- 统一通知条 -->
    <AppNoticeBanner
      v-if="errorMsg"
      tone="err"
      :message="errorMsg"
      dismissible
      @dismiss="errorMsg = ''"
    />
    <AppNoticeBanner
      v-else-if="status?.last_error"
      tone="warn"
      :message="`utcd.conf 读取异常：${status.last_error}`"
    />
    <AppNoticeBanner
      v-else-if="status && !configured"
      tone="info"
      message="本机未检测到 utcd.conf，点击右上「同步配置」从云端拉取后即可开启 TCP 加速。"
    />

    <!-- 第 1 层（形态 A）：顶部通栏状态主控条（零套娃） -->
    <section class="ui-card ui-hero-strip">
      <div class="ui-hero-strip__left">
        <div
          class="ui-hero-icon"
          :class="status?.enabled && status?.running ? 'ui-hero-icon--brand' : 'ui-hero-icon--muted'"
        >
          <q-icon name="bolt" size="22px" />
        </div>
        <div>
          <div class="ui-hero-title">
            <span>{{ heroTitle }}</span>
            <span v-if="configured" class="ui-pill ui-pill--muted">
              {{ activeTcpCount }} / {{ peerRows.length }} 个对端已连 TCP
            </span>
          </div>
          <div class="ui-hero-meta">
            <span v-if="status?.edge_candidates?.length" class="ui-mono">
              Edge {{ status.edge_candidates[0] }}
            </span>
            <span v-else>未配置 Edge 入口</span>
            <span v-if="configured">·</span>
            <button
              v-if="configured"
              type="button"
              class="utc-detail-link"
              @click="detailModalOpen = true"
            >
              查看运行态与路径详情
            </button>
          </div>
        </div>
      </div>

      <div class="ui-hero-strip__right">
        <div class="hero-toggle-item">
          <span class="hero-toggle-label">UTC 开关</span>
          <q-toggle
            :model-value="status?.enabled ?? false"
            class="ui-accent-toggle"
            dense
            :disable="loading || toggling || syncing || !configured"
            @update:model-value="onToggle"
          />
        </div>
      </div>
    </section>

    <!-- 第 1 层（形态 D）：TCP 连接列表卡（微底表头 + 内容严格左对齐 + 仅操作列靠右） -->
    <section v-if="status && configured" class="ui-card">
      <div class="ui-table-toolbar">
        <div class="utc-search-box">
          <q-icon name="search" size="16px" class="utc-search-ico" />
          <input
            v-model="searchQuery"
            type="text"
            placeholder="搜索对端名称或节点 ID…"
          />
        </div>

        <div class="utc-toolbar-right">
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm">
            <span>筛选：{{ filterLabel }}</span>
            <q-icon name="expand_more" size="16px" />
            <q-menu anchor="bottom right" self="top right" :offset="[0, 6]">
              <div class="utc-popover-menu">
                <button
                  v-for="opt in FILTER_OPTIONS"
                  :key="opt.value"
                  type="button"
                  class="utc-popover-item"
                  :class="{ 'is-selected': filterState === opt.value }"
                  v-close-popup
                  @click="filterState = opt.value"
                >
                  <span>{{ opt.label }}</span>
                  <q-icon v-if="filterState === opt.value" name="check" size="15px" />
                </button>
              </div>
            </q-menu>
          </button>

          <button
            type="button"
            class="ui-btn ui-btn--ghost ui-btn--sm"
            :disabled="loading || toggling || syncing"
            @click="refresh"
          >
            <q-icon name="refresh" size="16px" :class="{ 'spin-anim': loading }" />
            <span>刷新</span>
          </button>
        </div>
      </div>

      <table class="ui-table">
        <thead>
          <tr>
            <th>对端</th>
            <th>状态</th>
            <th>模式 / 桥</th>
            <th>Pair ID</th>
            <th class="col-actions">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in filteredPeerRows" :key="row.peerId">
            <td>
              <div class="peer-name">{{ row.name }}</div>
              <div class="peer-id ui-mono">ID {{ row.peerId }}</div>
            </td>
            <td>
              <span class="ui-pill" :class="pairPillClass(row.pair?.state)">
                {{ utcPairStateMeta(row.pair?.state).label }}
              </span>
              <div v-if="row.pair?.reason" class="peer-reason" :title="row.pair.reason">
                {{ utcPairReasonLabel(row.pair.reason) }}
              </div>
            </td>
            <td class="ui-mono">
              <template v-if="row.pair">
                {{ utcModeLabel(row.pair.mode) }} · {{ row.pair.bridge_up ? 'TCP 桥已连' : 'TCP 桥未连' }}
              </template>
              <template v-else>—</template>
            </td>
            <td class="ui-mono">{{ row.pair?.pair_id || '—' }}</td>
            <td class="col-actions">
              <button
                v-if="canDisconnect(row.pair)"
                type="button"
                class="ui-btn ui-btn--danger-ghost ui-btn--sm"
                :disabled="pairBusy !== null"
                @click="askDisconnect(row)"
              >
                <q-spinner v-if="pairBusy === row.peerId" size="13px" />
                <span>断开</span>
              </button>
              <button
                v-else
                type="button"
                class="ui-btn ui-btn--outline ui-btn--sm"
                :disabled="pairBusy !== null || !status?.enabled"
                @click="onPairIntent(row.peerId, 'on')"
              >
                <q-spinner v-if="pairBusy === row.peerId" size="13px" />
                <span>建立 TCP 连接</span>
              </button>
            </td>
          </tr>
          <tr v-if="filteredPeerRows.length === 0">
            <td colspan="5" class="utc-empty-cell">
              {{ peerRows.length === 0 ? '暂无对端节点' : '没有符合筛选条件的对端' }}
            </td>
          </tr>
        </tbody>
      </table>

      <div v-if="status && !status.enabled" class="utc-table-foot">
        总开关关闭时无法建立 TCP；请先打开上方 UTC 开关。TCP 只对显式建立的对端生效，未选择的对端不占用 TCP 带宽。
      </div>
    </section>

    <!-- 第 2 层：utcd 运行态与本地路径详情 Modal -->
    <q-dialog v-model="detailModalOpen">
      <div class="utc-detail-modal">
        <div class="utc-detail-modal__head">
          <div>
            <h2 class="utc-detail-modal__title">
              utcd 运行态与接线详情
              <span v-if="status?.config_version" class="ui-mono">· v{{ status.config_version }}</span>
            </h2>
            <div class="utc-detail-modal__sub">本机配置文件、Edge 候选与底层 Peer 接线表</div>
          </div>
          <button
            type="button"
            class="ui-btn ui-btn--ghost utc-detail-modal__close"
            aria-label="关闭"
            @click="detailModalOpen = false"
          >
            <q-icon name="close" size="18px" />
          </button>
        </div>

        <div class="utc-detail-modal__body">
          <div class="utc-kv-grid">
            <div class="utc-kv-k">运行状态</div>
            <div class="utc-kv-v">
              <span class="ui-pill" :class="status?.running ? 'ui-pill--ok' : 'ui-pill--muted'">
                {{ status?.running ? '运行中' : '已停止' }}
              </span>
            </div>
            <div class="utc-kv-k">配置文件</div>
            <div class="utc-kv-v ui-mono">{{ status?.config_path || '—' }}</div>
            <div class="utc-kv-k">状态目录</div>
            <div class="utc-kv-v ui-mono">{{ status?.state_dir || '—' }}</div>
            <div class="utc-kv-k">Edge 候选</div>
            <div class="utc-kv-v ui-mono">{{ status?.edge_candidates?.join(', ') || '—' }}</div>
          </div>

          <div v-if="peers.length > 0" class="utc-wire-section">
            <div class="utc-wire-title">本机 Peer 接线（{{ peers.length }}）</div>
            <div class="utc-wire-table-wrap">
              <table class="ui-table">
                <thead>
                  <tr>
                    <th>Peer 名称</th>
                    <th>Transport ID</th>
                    <th>UDP Bind</th>
                    <th>UDP Target</th>
                    <th>Pair ID</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="peer in peers" :key="peer.name">
                    <td class="ui-mono">{{ peer.name }}</td>
                    <td class="ui-mono">{{ peer.transport_id ?? '—' }}</td>
                    <td class="ui-mono">{{ peer.udp_bind || '—' }}</td>
                    <td class="ui-mono">{{ peer.udp_target || '—' }}</td>
                    <td class="ui-mono">{{ peer.pair_id ?? 'Core 派发' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="utc-detail-modal__foot">
          <button
            type="button"
            class="ui-btn ui-btn--primary ui-btn--sm"
            @click="detailModalOpen = false"
          >
            关闭
          </button>
        </div>
      </div>
    </q-dialog>

    <!-- 第 2 层：断开 TCP 连接 420px 高危确认弹窗 -->
    <AppConfirmDialog
      v-model="disconnectDialogOpen"
      title="确认断开 TCP 加速？"
      :message="disconnectTarget ? `断开与「${disconnectTarget.name}」的 TCP 加密连接后，流量将回退至原生 UDP 直连，可随时重新建立。` : ''"
      confirm-text="确认断开"
      :danger="true"
      :loading="pairBusy !== null"
      @confirm="confirmDisconnect"
    />
  </div>
</template>

<script setup lang="ts">
import { notifyError } from 'src/composables/useNotify'
import { errorMessage as displayError } from 'src/utils/feedback'
import { computed, onMounted, ref } from 'vue'
import { useQuasar } from 'quasar'
import { localApi, localGatewayApi } from '../../services/local/localApi'
import { describeUtcError, utcService } from '../../services/utc/utcService'
import type { LocalNodeStatus, LocalUtcPairView, LocalUtcStatus } from '../../types/local'
import { utcModeLabel, utcPairReasonLabel, utcPairStateMeta } from '../../utils/utcFormat'
import { loadPersistedNames, peerDisplayName } from '../../utils/nodeDisplay'
import { enrollUtcEndpoint } from '../../utils/utcEnrollment'
import { applyPairIntent } from '../../utils/utcPairAction'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppNoticeBanner from '../../components/ui/AppNoticeBanner.vue'
import AppConfirmDialog from '../../components/ui/AppConfirmDialog.vue'

const $q = useQuasar()

const status = ref<LocalUtcStatus | null>(null)
const nodeStatus = ref<LocalNodeStatus | null>(null)
const pairs = ref<LocalUtcPairView[]>([])
const pairBusy = ref<number | null>(null)
const nodeNames = ref(loadPersistedNames())
const loading = ref(false)
const toggling = ref(false)
const syncing = ref(false)
const errorMsg = ref('')

const searchQuery = ref('')
const filterState = ref<'all' | 'active' | 'udp'>('all')
const detailModalOpen = ref(false)
const disconnectDialogOpen = ref(false)
const disconnectTarget = ref<PeerRow | null>(null)

const FILTER_OPTIONS = [
  { value: 'all' as const, label: '全部对端' },
  { value: 'active' as const, label: '已连 TCP' },
  { value: 'udp' as const, label: '原生 UDP / 未选' }
]

const filterLabel = computed(() =>
  FILTER_OPTIONS.find((o) => o.value === filterState.value)?.label || '全部对端'
)

const configured = computed(() => Boolean(status.value?.configured))
const peers = computed(() => status.value?.peers || [])

interface PeerRow {
  peerId: number
  name: string
  pair: LocalUtcPairView | null
}

const peerRows = computed<PeerRow[]>(() => {
  const byId = new Map<number, LocalUtcPairView>()
  for (const pair of pairs.value) byId.set(Number(pair.peer_id), pair)
  const rows: PeerRow[] = []
  const seen = new Set<number>()
  for (const peer of nodeStatus.value?.peers || []) {
    if (peer.is_self) continue
    const id = Number(peer.node_id || 0)
    if (!id) continue
    seen.add(id)
    rows.push({
      peerId: id,
      name: peerDisplayName(peer, nodeNames.value),
      pair: byId.get(id) || null
    })
  }
  for (const [id, pair] of byId) {
    if (seen.has(id)) continue
    rows.push({
      peerId: id,
      name: peerDisplayName({ node_id: String(id) }, nodeNames.value),
      pair
    })
  }
  rows.sort((a, b) => a.peerId - b.peerId)
  return rows
})

const activeTcpCount = computed(() =>
  peerRows.value.filter((r) => r.pair && canDisconnect(r.pair)).length
)

const filteredPeerRows = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return peerRows.value.filter((row) => {
    if (filterState.value === 'active' && !canDisconnect(row.pair)) return false
    if (filterState.value === 'udp' && canDisconnect(row.pair)) return false
    if (q && !`${row.name} ${row.peerId}`.toLowerCase().includes(q)) return false
    return true
  })
})

const statusBadge = computed<{
  label: string
  tone: 'ok' | 'warn' | 'err' | 'muted' | 'brand'
}>(() => {
  if (!status.value) return { label: loading.value ? '加载中' : '未知', tone: 'muted' }
  if (!configured.value) return { label: '未配置', tone: 'muted' }
  if (status.value.last_error) return { label: '配置异常', tone: 'warn' }
  if (status.value.enabled) {
    return status.value.running
      ? { label: `utcd${status.value.config_version ? ' v' + status.value.config_version : ''} 运行中`, tone: 'ok' }
      : { label: '已开启（等待运行）', tone: 'warn' }
  }
  return { label: '已关闭', tone: 'muted' }
})

const heroTitle = computed(() => {
  if (!configured.value) return 'UTC 加密传输通道未配置'
  if (status.value?.enabled) {
    return status.value.running ? 'UTC 加密传输通道已开启' : 'UTC 开关已开，等待 utcd 就绪'
  }
  return 'UTC 加密传输通道已暂停'
})

function pairPillClass(state?: string): string {
  const tone = utcPairStateMeta(state).tone
  if (tone === 'positive') return 'ui-pill--ok'
  if (tone === 'warning') return 'ui-pill--warn'
  if (tone === 'negative') return 'ui-pill--err'
  if (tone === 'primary') return 'ui-pill--brand'
  return 'ui-pill--muted'
}

function canDisconnect(pair: LocalUtcPairView | null): boolean {
  if (!pair) return false
  return (
    pair.intent === 'on' ||
    pair.state === 'tcp' ||
    pair.state === 'degraded' ||
    pair.state === 'revoking'
  )
}

function notify(message: string, type: 'positive' | 'warning' | 'negative' = 'positive') {
  if (type === 'negative') return notifyError(message)
  $q.notify({ type, message, timeout: 2200, position: 'bottom' })
}

async function refresh() {
  loading.value = true
  errorMsg.value = ''
  try {
    const [nextStatus, nextPairs, nextNodeStatus] = await Promise.all([
      localApi.getUtcStatus(),
      localApi.getUtcPairs().catch(() => null),
      localGatewayApi.getNodeStatus().catch(() => null)
    ])
    status.value = nextStatus
    pairs.value = nextPairs?.pairs || []
    nodeStatus.value = nextNodeStatus
    nodeNames.value = loadPersistedNames()
  } catch (e) {
    errorMsg.value = displayError(e)
  } finally {
    loading.value = false
  }
}

async function ensureEnrollment() {
  if (status.value?.refs_ready || status.value?.configured) return
  const nodeId = nodeStatus.value?.node_id
  status.value = await enrollUtcEndpoint(nodeId ? String(nodeId) : undefined, {
    createUtcEnrollCsr: localApi.createUtcEnrollCsr,
    enrollClient: utcService.enrollClient,
    installUtcEnrollBundle: localApi.installUtcEnrollBundle
  })
}

async function onSyncConfig() {
  syncing.value = true
  errorMsg.value = ''
  try {
    await ensureEnrollment()
    const remote = await utcService.getClientConfig(
      nodeStatus.value?.node_id ? { node_id: String(nodeStatus.value.node_id) } : undefined
    )
    if (!remote.peers || remote.peers.length === 0) {
      errorMsg.value = '云端暂无已建立的 UTC 配对，请先对目标对端点击「建立 TCP 连接」'
      return
    }
    status.value = await localApi.syncUtcConfig({
      edge_candidates: remote.edge_candidates,
      ...(remote.edge_candidate_pins ? { edge_candidate_pins: remote.edge_candidate_pins } : {}),
      peers: remote.peers.map((p) => ({
        name: p.name,
        transport_id: p.transport_id
      }))
    })
    notify(`已同步 utcd.conf（${status.value.peers.length} 个对端）`)
  } catch (e) {
    errorMsg.value = describeUtcError(e)
  } finally {
    syncing.value = false
  }
}

function askDisconnect(row: PeerRow) {
  disconnectTarget.value = row
  disconnectDialogOpen.value = true
}

async function confirmDisconnect() {
  if (!disconnectTarget.value) return
  const targetId = disconnectTarget.value.peerId
  await onPairIntent(targetId, 'off')
  disconnectDialogOpen.value = false
  disconnectTarget.value = null
}

async function onPairIntent(peerId: number, intent: 'on' | 'off') {
  pairBusy.value = peerId
  errorMsg.value = ''
  try {
    const result = await applyPairIntent(peerId, intent, {
      ensureEnrollment,
      putLocalIntent: (id, next) => localApi.putUtcPairIntent(id, next),
      getClientConfig: () =>
        utcService.getClientConfig(
          nodeStatus.value?.node_id ? { node_id: String(nodeStatus.value.node_id) } : undefined
        ),
      createPairApproval: (a, b, reason) => utcService.createPairApproval(a, b, reason),
      setAcceleration: (transportId, enabled) => utcService.setAcceleration(transportId, enabled),
      listPairApprovals: () => utcService.listPairApprovals(),
      revokePairApproval: (pairId, revision, reason) =>
        utcService.revokePairApproval(pairId, revision, reason),
      syncUtcConfig: (payload) => localApi.syncUtcConfig(payload),
      disableLocalUtc: () => localApi.putUtcAcceleration(false),
      recordResult: (id, result, reason) => localApi.putUtcPairResult(id, result, reason)
    })
    status.value = result.localStatus
    pairs.value = result.localPairs
    notify(result.message, intent === 'off' ? 'warning' : 'positive')
    await refresh()
  } catch (e) {
    const httpStatus = (e as { response?: { status?: number } })?.response?.status
    const rawMsg = e instanceof Error ? e.message : String(e)
    const isAuthExpired = httpStatus === 401 || /no refresh token available/i.test(rawMsg)
    const hint = isAuthExpired
      ? '（登录已过期，请重新登录后再试）'
      : httpStatus === 403
        ? '（请重新登录后重试）'
        : ''
    await refresh()
    errorMsg.value = isAuthExpired
      ? '本地已记录，云端同步失败：登录已过期，请重新登录后再试'
      : `本地已记录，云端同步失败${hint}：${describeUtcError(e)}`
  } finally {
    pairBusy.value = null
  }
}

async function onToggle(val: boolean | number | null) {
  const next = Boolean(val)
  toggling.value = true
  errorMsg.value = ''
  try {
    status.value = await localApi.putUtcAcceleration(next)
    notify(next ? 'UTC 加密通道已开启' : 'UTC 加密通道已关闭')
  } catch (e) {
    await refresh()
    errorMsg.value = displayError(e)
  } finally {
    toggling.value = false
  }
}

onMounted(() => {
  refresh()
})
</script>

<style lang="scss" scoped>
.hero-toggle-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.hero-toggle-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--ui-text-secondary);
}

.utc-detail-link {
  border: none;
  background: transparent;
  padding: 0;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-accent);
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.utc-search-box {
  position: relative;
  width: 260px;

  input {
    width: 100%;
    height: 32px;
    padding: 0 10px 0 30px;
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
}

.utc-search-ico {
  position: absolute;
  left: 9px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--ui-text-muted);
  pointer-events: none;
}

.utc-toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.utc-popover-menu {
  min-width: 168px;
  padding: 6px;
  background: var(--ui-bg-surface);
}

.utc-popover-item {
  width: 100%;
  border: none;
  background: transparent;
  color: var(--ui-text-primary);
  font-size: 13px;
  padding: 7px 10px;
  border-radius: 7px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  text-align: left;

  &:hover {
    background: var(--ui-bg-subtle);
  }

  &.is-selected {
    background: var(--ui-accent-soft);
    color: var(--ui-accent);
    font-weight: 600;
  }
}

.peer-name {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.peer-id {
  font-size: 11.5px;
  color: var(--ui-text-muted);
  margin-top: 2px;
}

.peer-reason {
  font-size: 11.5px;
  color: var(--ui-text-muted);
  margin-top: 3px;
}

.utc-empty-cell {
  text-align: center !important;
  color: var(--ui-text-muted);
  padding: 28px 20px !important;
}

.utc-table-foot {
  padding: 10px 20px;
  border-top: 1px solid var(--ui-border-subtle);
  font-size: 12px;
  color: var(--ui-text-muted);
}

.utc-detail-modal {
  width: 640px;
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 56px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.utc-detail-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.utc-detail-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.utc-detail-modal__sub {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.utc-detail-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.utc-detail-modal__body {
  padding: 16px 20px;
  overflow-y: auto;
  flex: 1;
}

.utc-kv-grid {
  display: grid;
  grid-template-columns: 100px 1fr;
  gap: 10px 14px;
  font-size: 13px;
  align-items: center;
}

.utc-kv-k {
  color: var(--ui-text-muted);
  font-weight: 500;
}

.utc-kv-v {
  color: var(--ui-text-primary);
  word-break: break-all;
}

.utc-wire-section {
  margin-top: 18px;
}

.utc-wire-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ui-text-primary);
  margin-bottom: 8px;
}

.utc-wire-table-wrap {
  border: 1px solid var(--ui-border);
  border-radius: 10px;
  overflow: hidden;
}

.utc-detail-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
}

.spin-anim {
  animation: uiSpin 0.9s linear infinite;
}

@keyframes uiSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>
