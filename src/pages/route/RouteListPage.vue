<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell cloud-routes">
      <AppPageHeader
        title="连接与路由"
        subtitle="管理跨账号好友直连申请、查看生效显式路由与好友可发现设备"
      >
        <template #actions>
          <button
            type="button"
            class="ui-btn ui-btn--ghost ui-btn--sm"
            @click="showGuideDialog = true"
          >
            <q-icon name="help_outline" size="15px" />
            <span>连接说明</span>
          </button>
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="refreshing"
            @click="handleRefreshAll"
          >
            <q-spinner v-if="refreshing" size="13px" />
            <q-icon v-else name="refresh" size="15px" />
            <span>刷新</span>
          </button>
          <router-link to="/cloud/routes/create" class="ui-btn ui-btn--primary ui-btn--sm">
            <q-icon name="add" size="16px" />
            <span>发起好友连接</span>
          </router-link>
        </template>
      </AppPageHeader>

      <!-- 3 张平铺 KPI 概览卡 -->
      <div class="cloud-routes__kpis">
        <div class="ui-card cloud-routes__kpi" @click="router.push('/cloud/routes/active')">
          <div class="cloud-routes__kpi-top">
            <span class="cloud-routes__kpi-label">生效显式路由</span>
            <q-icon name="chevron_right" size="16px" class="cloud-routes__muted" />
          </div>
          <div class="cloud-routes__kpi-val ui-mono">{{ overview.active_routes }}</div>
          <div class="cloud-routes__kpi-sub">含好友直连与按需路由</div>
        </div>

        <div
          class="ui-card cloud-routes__kpi"
          :class="{ 'is-highlight': incomingConnections.length > 0 }"
          @click="activeRequestTab = 'incoming'"
        >
          <div class="cloud-routes__kpi-top">
            <span class="cloud-routes__kpi-label">待我审批</span>
            <span v-if="incomingConnections.length > 0" class="ui-pill ui-pill--warn">待处理</span>
          </div>
          <div class="cloud-routes__kpi-val ui-mono">{{ incomingConnections.length }}</div>
          <div class="cloud-routes__kpi-sub">我发出 {{ outgoingConnections.length }} 条待确认</div>
        </div>

        <div class="ui-card cloud-routes__kpi" @click="router.push('/cloud/routes/friends')">
          <div class="cloud-routes__kpi-top">
            <span class="cloud-routes__kpi-label">好友可发现设备</span>
            <q-icon name="chevron_right" size="16px" class="cloud-routes__muted" />
          </div>
          <div class="cloud-routes__kpi-val ui-mono">{{ friendNodesSummary.total }}</div>
          <div class="cloud-routes__kpi-sub">
            {{ friendNodesSummary.online }} 台在线 · {{ friendNodesSummary.friends }} 位好友
          </div>
        </div>
      </div>

      <!-- 主工作区：跨账号连接审批（平铺表格） -->
      <section class="ui-card cloud-routes__card">
        <div class="ui-table-toolbar">
          <div class="ui-segmented" role="tablist">
            <button
              type="button"
              role="tab"
              :class="{ 'is-active': activeRequestTab === 'incoming' }"
              @click="activeRequestTab = 'incoming'"
            >
              待我审批 ({{ incomingConnections.length }})
            </button>
            <button
              type="button"
              role="tab"
              :class="{ 'is-active': activeRequestTab === 'outgoing' }"
              @click="activeRequestTab = 'outgoing'"
            >
              我发出的申请 ({{ outgoingConnections.length }})
            </button>
          </div>

          <router-link to="/cloud/routes/pending" class="ui-btn ui-btn--ghost ui-btn--sm">
            <span>完整申请页</span>
            <q-icon name="open_in_new" size="14px" />
          </router-link>
        </div>

        <div v-if="loading && displayedRequests.length === 0" class="cloud-routes__center">
          <q-spinner-dots color="primary" size="2em" />
        </div>

        <div v-else-if="displayedRequests.length === 0" class="cloud-routes__empty">
          <div class="cloud-routes__empty-title">
            {{ activeRequestTab === 'incoming' ? '暂无待你审批的连接申请' : '暂无已发出的待确认申请' }}
          </div>
          <div class="cloud-routes__empty-sub">
            {{
              activeRequestTab === 'incoming'
                ? '同网络区好友申请直连你的设备时，会第一时间出现在这里供你审批。'
                : '需要与好友设备建立点对点直连时，可点击右上角发起好友连接。'
            }}
          </div>
          <div class="cloud-routes__empty-actions">
            <router-link to="/cloud/routes/create" class="ui-btn ui-btn--primary ui-btn--sm">
              发起好友连接
            </router-link>
            <router-link to="/cloud/social/friends" class="ui-btn ui-btn--outline ui-btn--sm">
              管理好友
            </router-link>
          </div>
        </div>

        <div v-else class="cloud-routes__table-wrap">
          <table class="ui-table">
            <thead>
              <tr>
                <th>连接端点</th>
                <th>{{ activeRequestTab === 'incoming' ? '发起好友' : '目标好友' }}</th>
                <th>协议</th>
                <th>申请时间</th>
                <th class="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="req in displayedRequests" :key="req.id">
                <td>
                  <div class="cloud-routes__endpoints">
                    <span class="cloud-routes__strong">{{ getSourceNodeLabel(req) }}</span>
                    <q-icon name="arrow_forward" size="14px" class="cloud-routes__muted" />
                    <span class="cloud-routes__strong">{{ getTargetNodeLabel(req) }}</span>
                  </div>
                  <div v-if="getRequestMessage(req)" class="cloud-routes__muted">
                    附言：{{ getRequestMessage(req) }}
                  </div>
                </td>
                <td>{{ getPeerUserName(req, activeRequestTab) }}</td>
                <td>
                  <span class="ui-pill ui-pill--brand">{{ formatVpnType(req.vpn_type) }}</span>
                </td>
                <td class="ui-mono cloud-routes__muted">{{ formatDateTime(req.created_at) }}</td>
                <td class="col-actions">
                  <div class="cloud-routes__row-actions">
                    <button
                      type="button"
                      class="ui-btn ui-btn--ghost ui-btn--sm"
                      @click="openRequestDetail(req, activeRequestTab)"
                    >
                      详情
                    </button>
                    <template v-if="activeRequestTab === 'incoming'">
                      <button
                        type="button"
                        class="ui-btn ui-btn--primary ui-btn--sm"
                        :disabled="busyActionKey !== null"
                        @click="handleApprove(req)"
                      >
                        <q-spinner v-if="busyActionKey === `approve-${req.id}`" size="12px" color="white" />
                        <span>同意</span>
                      </button>
                      <button
                        type="button"
                        class="ui-btn ui-btn--danger-ghost ui-btn--sm"
                        :disabled="busyActionKey !== null"
                        @click="handleReject(req)"
                      >
                        拒绝
                      </button>
                    </template>
                    <span v-else class="ui-pill ui-pill--warn">待对方审批</span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 3 张紧凑快捷入口卡 -->
      <div class="cloud-routes__links">
        <div class="ui-card cloud-routes__link" @click="router.push('/cloud/routes/active')">
          <div class="cloud-routes__link-icon">
            <q-icon name="hub" size="18px" />
          </div>
          <div class="cloud-routes__link-body">
            <div class="cloud-routes__strong">活跃连接与拓扑</div>
            <div class="cloud-routes__muted">查看本区各设备实时连接关系与对端状态</div>
          </div>
          <q-icon name="arrow_forward" size="15px" class="cloud-routes__muted" />
        </div>

        <div class="ui-card cloud-routes__link" @click="router.push('/cloud/routes/friends')">
          <div class="cloud-routes__link-icon">
            <q-icon name="devices" size="18px" />
          </div>
          <div class="cloud-routes__link-body">
            <div class="cloud-routes__strong">浏览好友设备</div>
            <div class="cloud-routes__muted">按好友查看可发现设备、协议与连接容量</div>
          </div>
          <q-icon name="arrow_forward" size="15px" class="cloud-routes__muted" />
        </div>

        <div class="ui-card cloud-routes__link" @click="router.push('/cloud/social/friends')">
          <div class="cloud-routes__link-icon">
            <q-icon name="people_outline" size="18px" />
          </div>
          <div class="cloud-routes__link-body">
            <div class="cloud-routes__strong">好友与协作</div>
            <div class="cloud-routes__muted">添加同区成员、处理好友申请或复制邀请码</div>
          </div>
          <q-icon name="arrow_forward" size="15px" class="cloud-routes__muted" />
        </div>
      </div>

      <!-- 连接说明弹窗（原顶部三栏引导条收进弹窗，保持画布清爽） -->
      <q-dialog v-model="showGuideDialog">
        <div class="route-info-modal">
          <div class="route-info-modal__head">
            <h2 class="route-info-modal__title">连接与路由分工说明</h2>
            <button
              type="button"
              class="ui-btn ui-btn--ghost route-info-modal__close"
              aria-label="关闭"
              @click="showGuideDialog = false"
            >
              <q-icon name="close" size="18px" />
            </button>
          </div>
          <div class="route-info-modal__body">
            <div class="route-info-modal__step">
              <strong>1. 自家设备自动直连</strong>
              <div>同账号设备默认自动全网状直连（auto-mesh），无需在此手动建路由；如需按需限制直连对端，请在「我的设备」修改组网模式。</div>
            </div>
            <div class="route-info-modal__step">
              <strong>2. 跨账号好友需申请审批</strong>
              <div>与好友的设备直连需先成为同网络区好友，再点击右上角「发起好友连接」提交申请，对方同意后自动下发双向路由。</div>
            </div>
            <div class="route-info-modal__step">
              <strong>3. 本页直接审批与核验</strong>
              <div>收到的连接申请可直接在本页同意或拒绝；已建立的互联状态可在「活跃连接与拓扑」中核验。</div>
            </div>
          </div>
          <div class="route-info-modal__foot">
            <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" @click="showGuideDialog = false">
              知道了
            </button>
          </div>
        </div>
      </q-dialog>

      <!-- 连接申请详情弹窗 -->
      <q-dialog v-model="detailDialog.show">
        <div class="route-info-modal">
          <div class="route-info-modal__head">
            <h2 class="route-info-modal__title">连接申请详情</h2>
            <button
              type="button"
              class="ui-btn ui-btn--ghost route-info-modal__close"
              aria-label="关闭"
              @click="detailDialog.show = false"
            >
              <q-icon name="close" size="18px" />
            </button>
          </div>

          <div v-if="detailDialog.request" class="route-info-modal__body">
            <div class="route-info-modal__kv">
              <span>发起设备</span>
              <strong>{{ getSourceNodeLabel(detailDialog.request) }}</strong>
            </div>
            <div class="route-info-modal__kv">
              <span>目标设备</span>
              <strong>{{ getTargetNodeLabel(detailDialog.request) }}</strong>
            </div>
            <div class="route-info-modal__kv">
              <span>{{ detailDialog.direction === 'incoming' ? '发起好友' : '目标好友' }}</span>
              <strong>{{ getPeerUserName(detailDialog.request, detailDialog.direction) }}</strong>
            </div>
            <div class="route-info-modal__kv">
              <span>VPN 协议</span>
              <strong>{{ formatVpnType(detailDialog.request.vpn_type) }}</strong>
            </div>
            <div class="route-info-modal__kv">
              <span>申请时间</span>
              <strong class="ui-mono">{{ formatDateTime(detailDialog.request.created_at) }}</strong>
            </div>
            <div v-if="(detailDialog.request as any).expired_at" class="route-info-modal__kv">
              <span>有效期至</span>
              <strong class="ui-mono">{{ formatDateTime((detailDialog.request as any).expired_at) }}</strong>
            </div>
            <div v-if="getRequestMessage(detailDialog.request)" class="route-info-modal__note">
              {{ getRequestMessage(detailDialog.request) }}
            </div>
          </div>

          <div class="route-info-modal__foot">
            <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="detailDialog.show = false">
              关闭
            </button>
            <template v-if="detailDialog.request && detailDialog.direction === 'incoming'">
              <button
                type="button"
                class="ui-btn ui-btn--danger-ghost ui-btn--sm"
                :disabled="busyActionKey !== null"
                @click="handleReject(detailDialog.request, true)"
              >
                拒绝
              </button>
              <button
                type="button"
                class="ui-btn ui-btn--primary ui-btn--sm"
                :disabled="busyActionKey !== null"
                @click="handleApprove(detailDialog.request, true)"
              >
                同意连接
              </button>
            </template>
          </div>
        </div>
      </q-dialog>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useRoutes } from '../../composables/useRoutes'
import { socialService } from '../../services/social/socialService'
import type { PendingConnection } from '../../types'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'

const router = useRouter()
const {
  loading,
  overview,
  incomingConnections,
  outgoingConnections,
  fetchOverview,
  approveConnection,
  rejectConnection
} = useRoutes()

const showGuideDialog = ref(false)
const refreshing = ref(false)
const activeRequestTab = ref<'incoming' | 'outgoing'>('incoming')
const busyActionKey = ref<string | null>(null)

const friendNodesSummary = ref({
  friends: 0,
  total: 0,
  online: 0
})

const detailDialog = ref<{
  show: boolean
  direction: 'incoming' | 'outgoing'
  request: PendingConnection | null
}>({
  show: false,
  direction: 'incoming',
  request: null
})

const displayedRequests = computed(() =>
  activeRequestTab.value === 'incoming'
    ? incomingConnections.value
    : outgoingConnections.value
)

const getSourceNodeLabel = (req: PendingConnection): string =>
  String((req as any).source_node_name || `设备 #${req.source_node_id}`)

const getTargetNodeLabel = (req: PendingConnection): string =>
  String((req as any).target_node_name || `设备 #${req.target_node_id}`)

const getPeerUserName = (req: PendingConnection, direction: 'incoming' | 'outgoing'): string => {
  if (direction === 'incoming') {
    return String((req as any).source_user_name || `用户 #${(req as any).source_user_id || '-'}`)
  }
  return String((req as any).target_user_name || `用户 #${(req as any).target_user_id || '-'}`)
}

const getRequestMessage = (req: PendingConnection): string =>
  String((req as any).request_message || (req as any).message || '').trim()

const formatVpnType = (raw?: string): string => {
  const s = String(raw || 'gnb').toLowerCase()
  return s === 'wireguard' || s === 'wg' ? 'WireGuard' : 'GNB'
}

const formatDateTime = (raw?: string): string => {
  if (!raw) return '-'
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return raw
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

const loadFriendNodesSummary = async () => {
  try {
    const social = await socialService.getOverview()
    const list = social?.friends || []
    let total = 0
    let online = 0
    for (const f of list) {
      total += Number((f as any).nodes_count ?? f.node_count ?? 0)
      online += Number((f as any).online_nodes_count ?? f.online_node_count ?? 0)
    }
    friendNodesSummary.value = { friends: list.length, total, online }
  } catch {
    // ignore
  }
}

const handleRefreshAll = async () => {
  refreshing.value = true
  try {
    await Promise.allSettled([fetchOverview(), loadFriendNodesSummary()])
  } finally {
    refreshing.value = false
  }
}

const openRequestDetail = (req: PendingConnection, direction: 'incoming' | 'outgoing') => {
  detailDialog.value = {
    show: true,
    direction,
    request: req
  }
}

const handleApprove = async (req: PendingConnection, closeDialog = false) => {
  busyActionKey.value = `approve-${req.id}`
  try {
    const ok = await approveConnection(req.id)
    if (ok && closeDialog) {
      detailDialog.value.show = false
    }
  } finally {
    busyActionKey.value = null
  }
}

const handleReject = async (req: PendingConnection, closeDialog = false) => {
  busyActionKey.value = `reject-${req.id}`
  try {
    const ok = await rejectConnection(req.id)
    if (ok && closeDialog) {
      detailDialog.value.show = false
    }
  } finally {
    busyActionKey.value = null
  }
}

onMounted(async () => {
  await handleRefreshAll()
  if (incomingConnections.value.length === 0 && outgoingConnections.value.length > 0) {
    activeRequestTab.value = 'outgoing'
  }
})
</script>

<style lang="scss" scoped>
.cloud-page-pad {
  padding: 20px 24px 32px;
}

.cloud-routes__kpis {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 16px;
}

.cloud-routes__kpi {
  margin-bottom: 0;
  padding: 16px 18px;
  cursor: pointer;
  transition: border-color 0.15s ease;

  &:hover {
    border-color: var(--ui-accent-border);
  }

  &.is-highlight {
    border-color: rgba(217, 119, 6, 0.5);
  }
}

.cloud-routes__kpi-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.cloud-routes__kpi-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-muted);
}

.cloud-routes__kpi-val {
  margin-top: 8px;
  font-size: 24px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.cloud-routes__kpi-sub {
  margin-top: 4px;
  font-size: 12px;
  color: var(--ui-text-muted);
}

.cloud-routes__card {
  overflow: hidden;
}

.cloud-routes__center,
.cloud-routes__empty {
  padding: 36px 20px;
  text-align: center;
}

.cloud-routes__empty-title {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.cloud-routes__empty-sub {
  margin-top: 5px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.cloud-routes__empty-actions {
  margin-top: 14px;
  display: flex;
  justify-content: center;
  gap: 8px;
}

.cloud-routes__table-wrap {
  overflow-x: auto;
}

.cloud-routes__endpoints {
  display: flex;
  align-items: center;
  gap: 6px;
}

.cloud-routes__row-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.cloud-routes__strong {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.cloud-routes__muted {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.cloud-routes__links {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.cloud-routes__link {
  margin-bottom: 0;
  padding: 14px 16px;
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
  transition: border-color 0.15s ease;

  &:hover {
    border-color: var(--ui-accent-border);
  }
}

.cloud-routes__link-icon {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: var(--ui-accent-soft);
  color: var(--ui-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.cloud-routes__link-body {
  flex: 1;
  min-width: 0;
}

.route-info-modal {
  width: 520px;
  max-width: calc(100vw - 32px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  overflow: hidden;
}

.route-info-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.route-info-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.route-info-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.route-info-modal__body {
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 13px;
  color: var(--ui-text-secondary);
}

.route-info-modal__step {
  line-height: 1.55;

  strong {
    display: block;
    color: var(--ui-text-primary);
    margin-bottom: 2px;
  }
}

.route-info-modal__kv {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;

  span {
    color: var(--ui-text-muted);
  }

  strong {
    color: var(--ui-text-primary);
    font-weight: 600;
  }
}

.route-info-modal__note {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
  line-height: 1.5;
}

.route-info-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 900px) {
  .cloud-routes__kpis,
  .cloud-routes__links {
    grid-template-columns: 1fr;
  }
}
</style>
