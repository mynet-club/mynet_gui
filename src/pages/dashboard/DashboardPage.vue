<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell cloud-dashboard">
      <AppPageHeader
        title="控制中心"
        :subtitle="headerSubtitle"
        :badge="currentTenantName || ''"
        badge-tone="brand"
      >
        <template #actions>
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="pageLoading"
            @click="handleRefresh"
          >
            <q-spinner v-if="pageLoading" size="13px" />
            <q-icon v-else name="refresh" size="15px" />
            <span>{{ $t('common.refresh') }}</span>
          </button>
          <router-link to="/cloud/nodes/create" class="ui-btn ui-btn--primary ui-btn--sm">
            <q-icon name="add" size="16px" />
            <span>{{ $t('nodes.createNode') }}</span>
          </router-link>
        </template>
      </AppPageHeader>

      <!-- 首次创建设备引导（仅 0 设备时展示） -->
      <AppNoticeBanner
        v-if="!pageLoading && dashboardData.totalNodes === 0"
        tone="info"
        :message="$t('workflow.createFirstDevice')"
        :detail="$t('workflow.automaticDefaults')"
      >
        <template #actions>
          <router-link to="/cloud/nodes/create" class="ui-btn ui-btn--primary ui-btn--sm">
            {{ $t('nodes.createNode') }}
          </router-link>
        </template>
      </AppNoticeBanner>

      <AppNoticeBanner
        v-for="item in mobileAdvice"
        :key="item.node_id"
        :tone="item.state === 'done' ? 'ok' : item.state === 'error' ? 'err' : 'info'"
        :message="item.node_name + '（' + item.os + '） · ' + (item.state === 'done' ? 'MTU 已优化' : '建议优化移动网络 MTU')"
        :detail="adviceDetail(item)"
        :dismissible="item.state === 'done'"
        @dismiss="mobileAdvice = mobileAdvice.filter(row => row.node_id !== item.node_id)"
      >
        <template v-if="item.state !== 'done'" #actions>
          <button
            type="button"
            class="ui-btn ui-btn--primary ui-btn--sm"
            :disabled="item.state === 'saving'"
            @click="optimize(item)"
          >
            {{ item.state === 'saving' ? '正在保存…' : item.state === 'error' ? '重试' : '一键优化 MTU' }}
          </button>
        </template>
      </AppNoticeBanner>

      <!-- 待关注事项集中条 -->
      <AppNoticeBanner
        v-if="attentionItems.length > 0"
        tone="warn"
        message="待关注事项"
      >
        <div class="cloud-dash__attention">
          <span class="cloud-dash__attention-label">待关注：</span>
          <button
            v-for="item in attentionItems"
            :key="item.key"
            type="button"
            class="cloud-dash__chip"
            :class="`cloud-dash__chip--${item.tone}`"
            @click="router.push(item.to)"
          >
            <q-icon :name="item.icon" size="13px" />
            <span>{{ item.text }}</span>
            <q-icon name="chevron_right" size="13px" />
          </button>
        </div>
      </AppNoticeBanner>

      <!-- 第一行：4 张资产 KPI 卡（快速入口直接融入各卡片底部） -->
      <div class="cloud-dash__kpis">
        <div class="ui-card cloud-dash__kpi" @click="router.push('/cloud/nodes')">
          <div class="cloud-dash__kpi-top">
            <span class="cloud-dash__kpi-label">我的设备</span>
            <span class="cloud-dash__kpi-icon">
              <q-icon name="devices" size="17px" />
            </span>
          </div>
          <div class="cloud-dash__kpi-val-row">
            <span class="cloud-dash__kpi-val ui-mono">{{ dashboardData.onlineNodes }}</span>
            <span class="cloud-dash__kpi-denom">/ {{ dashboardData.totalNodes }} 在线</span>
          </div>
          <div class="cloud-dash__kpi-foot">
            <span class="cloud-dash__kpi-status">
              <span class="ui-dot" :class="dashboardData.onlineNodes > 0 ? 'ui-dot--ok' : 'ui-dot--muted'" />
              <span>在线率 {{ onlineRate }}%</span>
            </span>
            <router-link to="/cloud/nodes/create" class="cloud-dash__kpi-action" @click.stop>
              + 新增设备
            </router-link>
          </div>
        </div>

        <div class="ui-card cloud-dash__kpi" @click="router.push('/cloud/routes')">
          <div class="cloud-dash__kpi-top">
            <span class="cloud-dash__kpi-label">连接与路由</span>
            <span class="cloud-dash__kpi-icon">
              <q-icon name="alt_route" size="17px" />
            </span>
          </div>
          <div class="cloud-dash__kpi-val-row">
            <span class="cloud-dash__kpi-val ui-mono">{{ dashboardData.activeRoutes }}</span>
            <span class="cloud-dash__kpi-denom">已启用路由</span>
          </div>
          <div class="cloud-dash__kpi-foot">
            <span v-if="pendingConnections.length > 0" class="cloud-dash__warn">
              {{ pendingConnections.length }} 条待审批
            </span>
            <span v-else>共 {{ dashboardData.totalRoutes }} 条路由</span>
            <router-link to="/cloud/routes/create" class="cloud-dash__kpi-action" @click.stop>
              发起连接
            </router-link>
          </div>
        </div>

        <div class="ui-card cloud-dash__kpi" @click="router.push('/cloud/ip-resources')">
          <div class="cloud-dash__kpi-top">
            <span class="cloud-dash__kpi-label">IP 资源</span>
            <span class="cloud-dash__kpi-icon">
              <q-icon name="layers" size="17px" />
            </span>
          </div>
          <div class="cloud-dash__kpi-val-row">
            <span class="cloud-dash__kpi-val ui-mono">{{ ipStats.allocated_pools }}</span>
            <span class="cloud-dash__kpi-denom">/ {{ ipStats.user_quota || 3 }} 资源包</span>
          </div>
          <div class="cloud-dash__kpi-foot">
            <span v-if="ipStats.blocked_by === 'quota'" class="cloud-dash__err">配额已满</span>
            <span v-else-if="ipStats.blocked_by === 'platform'" class="cloud-dash__err">平台维护中</span>
            <span v-else>已用 {{ ipStats.allocated_ips }}/{{ ipStats.total_ips }} IP</span>
            <router-link to="/cloud/ip-resources" class="cloud-dash__kpi-action" @click.stop>
              管理资源包
            </router-link>
          </div>
        </div>

        <div class="ui-card cloud-dash__kpi" @click="router.push('/cloud/utc/nodes')">
          <div class="cloud-dash__kpi-top">
            <span class="cloud-dash__kpi-label">加速与服务</span>
            <span class="cloud-dash__kpi-icon">
              <q-icon name="speed" size="17px" />
            </span>
          </div>
          <div class="cloud-dash__kpi-val-row">
            <span class="cloud-dash__kpi-val ui-mono">{{ utcSummary.effective }}</span>
            <span class="cloud-dash__kpi-denom">/ {{ utcSummary.total }} 已生效</span>
          </div>
          <div class="cloud-dash__kpi-foot">
            <span v-if="utcSummary.blockedLabel" class="cloud-dash__warn">{{ utcSummary.blockedLabel }}</span>
            <span v-else-if="utcSummary.total === 0">暂未开启</span>
            <span v-else>通道正常</span>
            <router-link to="/cloud/utc/nodes" class="cloud-dash__kpi-action" @click.stop>
              配置加速
            </router-link>
          </div>
        </div>
      </div>

      <!-- 第二行：左 2/3 部分节点速览 + 右 1/3 社交信息 / 社区群 / AI 机器人 BYO 引导 -->
      <div class="cloud-dash__main">
        <section class="ui-card cloud-dash__panel">
          <div class="ui-table-toolbar">
            <div class="cloud-dash__panel-title">
              <span>我的设备</span>
              <span class="ui-pill ui-pill--muted">{{ dashboardData.totalNodes }}</span>
            </div>
            <router-link to="/cloud/nodes" class="ui-btn ui-btn--ghost ui-btn--sm">
              <span>查看全部</span>
              <q-icon name="arrow_forward" size="14px" />
            </router-link>
          </div>

          <div v-if="pageLoading && sortedNodes.length === 0" class="cloud-dash__center">
            <q-spinner color="primary" size="26px" />
          </div>

          <div v-else-if="sortedNodes.length === 0" class="cloud-dash__center">
            <div class="cloud-dash__muted">当前网络区还没有设备</div>
            <router-link to="/cloud/nodes/create" class="ui-btn ui-btn--outline ui-btn--sm q-mt-sm">
              立即创建
            </router-link>
          </div>

          <table v-else class="ui-table">
            <thead>
              <tr>
                <th>设备名称</th>
                <th>虚拟 IP</th>
                <th>状态</th>
                <th class="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="node in sortedNodes"
                :key="node.id"
                class="cloud-dash__row"
                @click="router.push(`/cloud/nodes/${node.id}`)"
              >
                <td>
                  <div class="cloud-dash__name">{{ node.node_name || `节点 ${node.id}` }}</div>
                  <div v-if="node.last_seen" class="cloud-dash__muted">最近活跃 {{ formatSeen(node.last_seen) }}</div>
                </td>
                <td class="ui-mono">{{ formatNodeIp(node) }}</td>
                <td>
                  <span class="ui-pill" :class="nodeStatusPillClass(node.node_status)">
                    <span class="ui-dot" :class="nodeStatusDotClass(node.node_status)" />
                    {{ nodeStatusText(node.node_status) }}
                  </span>
                </td>
                <td class="col-actions">
                  <button
                    type="button"
                    class="ui-btn ui-btn--ghost ui-btn--sm"
                    @click.stop="router.push(`/cloud/nodes/${node.id}`)"
                  >
                    详情
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <!-- 右栏：社交协作 + 电报/微信群 + AI 机器人 BYO 引导 -->
        <div class="cloud-dash__side">
          <!-- 1. 好友与协作 -->
          <section class="ui-card cloud-dash__panel">
            <div class="ui-table-toolbar">
              <div class="cloud-dash__panel-title">好友与协作</div>
              <router-link to="/cloud/social/friends" class="ui-btn ui-btn--ghost ui-btn--sm">
                进入好友
              </router-link>
            </div>
            <div class="cloud-dash__social-stats">
              <div class="cloud-dash__social-item" @click="router.push('/cloud/social/friends')">
                <div class="cloud-dash__social-val ui-mono">{{ socialSummary.friendsCount }}</div>
                <div class="cloud-dash__muted">好友</div>
              </div>
              <div class="cloud-dash__social-sep" />
              <div class="cloud-dash__social-item" @click="router.push('/cloud/social/requests')">
                <div
                  class="cloud-dash__social-val ui-mono"
                  :class="{ 'cloud-dash__warn': socialSummary.pendingRequests > 0 }"
                >
                  {{ socialSummary.pendingRequests }}
                </div>
                <div class="cloud-dash__muted">待处理申请</div>
              </div>
            </div>
            <div class="cloud-dash__social-actions">
              <router-link to="/cloud/routes/create" class="ui-btn ui-btn--outline ui-btn--sm cloud-dash__flex1">
                发起连接
              </router-link>
              <router-link to="/cloud/social/invitations" class="ui-btn ui-btn--outline ui-btn--sm cloud-dash__flex1">
                邀请码
              </router-link>
            </div>
          </section>

          <!-- 2. 社区交流（Telegram + 微信群） -->
          <section class="ui-card cloud-dash__panel">
            <div class="ui-table-toolbar">
              <div class="cloud-dash__panel-title">社区与交流</div>
              <span class="ui-pill ui-pill--muted">官方社群</span>
            </div>
            <div class="cloud-dash__community-list">
              <a
                href="https://t.me/+QjdreEYp2ZRkMjc1"
                target="_blank"
                rel="noopener noreferrer"
                class="cloud-dash__community-row"
              >
                <span class="cloud-dash__community-icon">
                  <q-icon name="send" size="16px" />
                </span>
                <div class="cloud-dash__community-body">
                  <div class="cloud-dash__community-name">Telegram 交流群</div>
                  <div class="cloud-dash__muted">版本发布、技术讨论与故障互助</div>
                </div>
                <q-icon name="open_in_new" size="15px" class="cloud-dash__muted" />
              </a>

              <button
                type="button"
                class="cloud-dash__community-row"
                @click="wechatDialogOpen = true"
              >
                <span class="cloud-dash__community-icon">
                  <q-icon name="forum" size="16px" />
                </span>
                <div class="cloud-dash__community-body">
                  <div class="cloud-dash__community-name">微信交流群</div>
                  <div class="cloud-dash__muted">查看扫码入群方式与群内答疑</div>
                </div>
                <q-icon name="qr_code_2" size="16px" class="cloud-dash__muted" />
              </button>
            </div>
          </section>

        </div>
      </div>

      <!-- 微信交流群弹窗 -->
      <q-dialog v-model="wechatDialogOpen">
        <div class="dash-modal">
          <div class="dash-modal__head">
            <div>
              <h2 class="dash-modal__title">加入 MyNet 微信交流群</h2>
              <div class="cloud-dash__muted">获取最新内测通知、OpenWrt / 桌面端配置交流</div>
            </div>
            <button type="button" class="ui-btn ui-btn--ghost dash-modal__close" @click="wechatDialogOpen = false">
              <q-icon name="close" size="18px" />
            </button>
          </div>
          <div class="dash-modal__body">
            <div class="dash-modal__qr-box">
              <q-icon name="qr_code_2" size="48px" class="cloud-dash__muted" />
              <div class="dash-modal__qr-title">微信群二维码定期更新</div>
              <div class="cloud-dash__muted">
                为防止群二维码过期，可通过官网文档或 Telegram 群置顶消息获取最新微信入群码。
              </div>
            </div>
          </div>
          <div class="dash-modal__foot">
            <a
              href="https://t.me/+QjdreEYp2ZRkMjc1"
              target="_blank"
              rel="noopener noreferrer"
              class="ui-btn ui-btn--outline ui-btn--sm"
            >
              前往 Telegram 群
            </a>
            <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" @click="wechatDialogOpen = false">
              知道了
            </button>
          </div>
        </div>
      </q-dialog>

    </div>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../../stores/auth'
import { useMobileAdvice, adviceDetail } from '../../composables/useMobileAdvice'
import { useDashboard } from '../../composables/useDashboard'
import { useIPPools } from '../../composables/useIPPools'
import { utcService } from '../../services/utc/utcService'
import { socialService } from '../../services/social/socialService'
import { formatRelativeTime } from '../../utils/dateFormat'
import { normalizeNodeStatus, NodeStatusManager } from '../../utils/nodeStatus'
import { NODE_STATUS } from '../../types/node'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppNoticeBanner from '../../components/ui/AppNoticeBanner.vue'

const router = useRouter()
const authStore = useAuthStore()

const {
  dashboardData,
  nodes,
  pendingConnections,
  onlineRate,
  isLoading,
  fetchDashboardData
} = useDashboard()

const { statistics: ipStats, fetchStatistics } = useIPPools()

const { mobileAdvice, loadAdvice, optimize } = useMobileAdvice()
watch(() => authStore.currentTenant?.tenant_id, () => {
  mobileAdvice.value = []
  void loadAdvice().catch(() => { /* 手动刷新时重试 */ })
})
const extraLoading = ref(false)
const pageLoading = computed(() => isLoading.value || extraLoading.value)
const currentTenantName = computed(() => authStore.currentTenant?.name || '')

const wechatDialogOpen = ref(false)

const lastUpdateText = computed(() => {
  const d = dashboardData.value.lastUpdate
  if (!d) return '—'
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
})

const headerSubtitle = computed(() => `当前网络区资产与状态概览 · 最后更新 ${lastUpdateText.value}`)

const utcSummary = reactive({
  total: 0,
  effective: 0,
  blockedLabel: ''
})

const socialSummary = reactive({
  friendsCount: 0,
  pendingRequests: 0
})

const attentionItems = computed(() => {
  const items: Array<{ key: string; icon: string; text: string; tone: 'warn' | 'err'; to: string }> = []
  const offlineCount = dashboardData.value.abnormalItems.offlineNodes.length
  const unconfiguredCount = dashboardData.value.abnormalItems.unconfiguredNodes.length

  if (offlineCount > 0) {
    items.push({
      key: 'offline',
      icon: 'wifi_off',
      text: `${offlineCount} 台设备离线`,
      tone: 'err',
      to: '/cloud/nodes?filter=offline'
    })
  }
  if (pendingConnections.value.length > 0) {
    items.push({
      key: 'pending-routes',
      icon: 'schedule',
      text: `${pendingConnections.value.length} 个待处理连接申请`,
      tone: 'warn',
      to: '/cloud/routes/pending'
    })
  }
  if (socialSummary.pendingRequests > 0) {
    items.push({
      key: 'pending-friends',
      icon: 'person_add',
      text: `${socialSummary.pendingRequests} 条好友申请`,
      tone: 'warn',
      to: '/cloud/social/requests'
    })
  }
  if (unconfiguredCount > 0) {
    items.push({
      key: 'unconfigured',
      icon: 'build',
      text: `${unconfiguredCount} 台设备未配置`,
      tone: 'warn',
      to: '/cloud/nodes?filter=unconfigured'
    })
  }
  return items
})

const sortedNodes = computed(() => {
  const weight = (status: number | string) => {
    if (NodeStatusManager.isOnline(status)) return 0
    if (status === NODE_STATUS.ENABLED || status === 'inactive') return 1
    if (status === NODE_STATUS.UNCONFIGURED) return 2
    return 3
  }
  return nodes.value.map(node => ({ ...node, node_status: normalizeNodeStatus(node.node_status, node.status) }))
    .sort((a, b) => weight(a.node_status) - weight(b.node_status))
    .slice(0, 6)
})

function formatNodeIp(node: { virtual_ip?: string | number; node_ip?: string | number }): string {
  const ip = node.virtual_ip ?? node.node_ip
  if (typeof ip === 'number' && ip > 0) {
    return [(ip >>> 24) & 255, (ip >>> 16) & 255, (ip >>> 8) & 255, ip & 255].join('.')
  }
  return ip ? String(ip) : '未分配虚拟 IP'
}

function formatSeen(ts: string): string {
  try {
    return formatRelativeTime(ts)
  } catch {
    return ''
  }
}

function nodeStatusText(status: number | string): string {
  if (NodeStatusManager.isOnline(status)) return '在线'
  if (status === NODE_STATUS.ENABLED || status === 'inactive') return '离线'
  if (status === NODE_STATUS.UNCONFIGURED) return '未配置'
  return NodeStatusManager.getStatusText(status)
}

function nodeStatusDotClass(status: number | string): string {
  if (NodeStatusManager.isOnline(status)) return 'ui-dot--ok'
  if (status === NODE_STATUS.ENABLED || status === 'inactive') return 'ui-dot--warn'
  return 'ui-dot--muted'
}

function nodeStatusPillClass(status: number | string): string {
  if (NodeStatusManager.isOnline(status)) return 'ui-pill--ok'
  if (status === NODE_STATUS.ENABLED || status === 'inactive') return 'ui-pill--warn'
  return 'ui-pill--muted'
}

async function fetchSecondaryAssets() {
  extraLoading.value = true
  try {
    await Promise.allSettled([
      loadAdvice(),
      fetchStatistics(),
      utcService.getAcceleration().then((res) => {
        const items = res?.items || []
        utcSummary.total = items.length
        utcSummary.effective = items.filter((i) => i.effective_enabled).length
        const blocked = items.find((i) => i.blocked_by && i.blocked_by !== 'user')
        if (blocked?.blocked_by === 'quota') utcSummary.blockedLabel = '加速配额已满'
        else if (blocked?.blocked_by === 'tenant') utcSummary.blockedLabel = '当前网络区未开启加速'
        else if (blocked?.blocked_by === 'platform') utcSummary.blockedLabel = '平台加速维护中'
        else utcSummary.blockedLabel = ''
      }),
      socialService.getOverview().then((res) => {
        socialSummary.friendsCount = res?.stats?.friends_count ?? res?.friends?.length ?? 0
        socialSummary.pendingRequests = res?.stats?.pending_count ?? res?.pending_requests?.length ?? 0
      })
    ])
  } finally {
    extraLoading.value = false
  }
}

async function handleRefresh() {
  await Promise.allSettled([fetchDashboardData(), fetchSecondaryAssets()])
}

onMounted(() => {
  fetchSecondaryAssets()
})
</script>

<style lang="scss" scoped>
.cloud-dash__attention {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.cloud-dash__attention-label {
  font-weight: 700;
  font-size: 12.5px;
}

.cloud-dash__chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-bg-surface);
  color: var(--ui-text-primary);
  cursor: pointer;

  &--err {
    color: var(--ui-err-text);
    border-color: rgba(220, 38, 38, 0.35);
  }

  &--warn {
    color: var(--ui-warn-text);
    border-color: rgba(217, 119, 6, 0.35);
  }
}

.cloud-dash__kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 16px;
}

.cloud-dash__kpi {
  margin-bottom: 0;
  padding: 15px 16px 13px;
  cursor: pointer;
  transition: border-color 0.15s ease;

  &:hover {
    border-color: var(--ui-accent-border);
  }
}

.cloud-dash__kpi-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.cloud-dash__kpi-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-muted);
}

.cloud-dash__kpi-icon {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--ui-accent-soft);
  color: var(--ui-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.cloud-dash__kpi-val-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-top: 10px;
}

.cloud-dash__kpi-val {
  font-size: 24px;
  font-weight: 700;
  color: var(--ui-text-primary);
  line-height: 1.1;
}

.cloud-dash__kpi-denom {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.cloud-dash__kpi-foot {
  margin-top: 10px;
  padding-top: 9px;
  border-top: 1px solid var(--ui-border-subtle);
  font-size: 12px;
  color: var(--ui-text-muted);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.cloud-dash__kpi-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.cloud-dash__kpi-action {
  font-size: 12px;
  font-weight: 600;
  color: var(--ui-accent);
  text-decoration: none;
  white-space: nowrap;

  &:hover {
    color: var(--ui-accent-hover);
    text-decoration: underline;
  }
}

.cloud-dash__main {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr);
  gap: 16px;
  align-items: start;
}

.cloud-dash__panel {
  overflow: hidden;
}

.cloud-dash__panel-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.cloud-dash__center {
  padding: 36px 20px;
  text-align: center;
}

.cloud-dash__row {
  cursor: pointer;
}

.cloud-dash__name {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.cloud-dash__muted {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.cloud-dash__warn {
  color: var(--ui-warn-text);
  font-weight: 600;
}

.cloud-dash__err {
  color: var(--ui-err-text);
  font-weight: 600;
}

.cloud-dash__side {
  display: flex;
  flex-direction: column;
}

.cloud-dash__social-stats {
  display: flex;
  align-items: center;
  padding: 14px 16px;
}

.cloud-dash__social-item {
  flex: 1;
  text-align: center;
  cursor: pointer;
  padding: 4px 0;
  border-radius: 8px;

  &:hover {
    background: var(--ui-bg-hover);
  }
}

.cloud-dash__social-val {
  font-size: 22px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.cloud-dash__social-sep {
  width: 1px;
  height: 28px;
  background: var(--ui-border);
}

.cloud-dash__social-actions {
  display: flex;
  gap: 8px;
  padding: 0 16px 14px;
}

.cloud-dash__flex1 {
  flex: 1;
}

.cloud-dash__community-list {
  display: flex;
  flex-direction: column;
}

.cloud-dash__community-row {
  width: 100%;
  padding: 12px 16px;
  border: none;
  border-bottom: 1px solid var(--ui-border-subtle);
  background: transparent;
  display: flex;
  align-items: center;
  gap: 11px;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 0.12s ease;

  &:last-child {
    border-bottom: none;
  }

  &:hover {
    background: var(--ui-bg-hover);
  }
}

.cloud-dash__community-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: var(--ui-accent-soft);
  color: var(--ui-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.cloud-dash__community-body {
  flex: 1;
  min-width: 0;
}

.cloud-dash__community-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.cloud-dash__byo-body {
  padding: 14px 16px 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cloud-dash__byo-model {
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--ui-text-secondary);

  strong {
    color: var(--ui-text-primary);
  }
}

.cloud-dash__byo-btn {
  width: 100%;
}

.dash-modal {
  width: 440px;
  max-width: calc(100vw - 32px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  overflow: hidden;
}

.dash-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.dash-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.dash-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.dash-modal__body {
  padding: 18px 20px;
}

.dash-modal__qr-box {
  padding: 24px 16px;
  border-radius: 10px;
  background: var(--ui-bg-canvas);
  border: 1px dashed var(--ui-border-strong);
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.dash-modal__qr-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.dash-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 960px) {
  .cloud-dash__kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .cloud-dash__main {
    grid-template-columns: 1fr;
  }
}
</style>
