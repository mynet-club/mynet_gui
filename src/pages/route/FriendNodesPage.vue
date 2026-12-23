<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell">
      <AppPageHeader
        title="好友设备"
        subtitle="浏览当前网络区所有好友开放发现的设备，快速筛选并向指定设备发起直连申请"
      >
        <template #actions>
          <button type="button" class="ui-btn ui-btn--ghost ui-btn--sm" @click="toggleGuide">
            <q-icon :name="showGuide ? 'expand_less' : 'help_outline'" size="15px" />
            <span>{{ showGuide ? '收起说明' : '使用说明' }}</span>
          </button>
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" :disabled="loading" @click="loadFriendNodes">
            <q-spinner v-if="loading" size="13px" />
            <q-icon v-else name="refresh" size="15px" />
            <span>刷新</span>
          </button>
          <router-link to="/cloud/social/friends" class="ui-btn ui-btn--outline ui-btn--sm">
            好友与协作
          </router-link>
          <router-link to="/cloud/routes/create" class="ui-btn ui-btn--primary ui-btn--sm">
            <q-icon name="hub" size="15px" />
            <span>发起连接申请</span>
          </router-link>
        </template>
      </AppPageHeader>

    <!-- 1. 简短可折叠引导条 -->
    <div v-if="showGuide" class="fn-guide q-mb-md">
      <div class="fn-guide__head">
        <div class="fn-guide__title">
          <q-icon name="tips_and_updates" size="16px" color="primary" />
          <span>好友设备直连说明</span>
        </div>
        <q-btn
          flat
          dense
          round
          size="xs"
          icon="close"
          color="grey-6"
          aria-label="收起说明"
          @click="toggleGuide"
        />
      </div>

      <div class="fn-guide__steps">
        <div class="guide-step">
          <span class="guide-step__num">1</span>
          <div>
            <strong>只展示同网络区好友设备</strong>：这里汇总了当前网络区所有好友已启用的设备；尚未成为好友的成员请先在「好友与协作」添加。
          </div>
        </div>
        <div class="guide-step">
          <span class="guide-step__num">2</span>
          <div>
            <strong>一键预选发起连接</strong>：点击设备卡片上的「发起连接」，会自动跳转到连接申请页并预选该好友与该台设备，无需重复查找。
          </div>
        </div>
        <div class="guide-step">
          <span class="guide-step__num">3</span>
          <div>
            <strong>状态与容量提示</strong>：选择双方设备后可逐对查看连接和审批状态；连接数达到上限的设备需等对方释放连接后再申请。
          </div>
        </div>
      </div>
    </div>

    <!-- 2. 3 张紧凑 KPI 概览卡 -->
    <div class="fn-kpi-grid q-mb-md">
      <div
        class="fn-kpi-card"
        :class="{ 'fn-kpi-card--active': statusFilter === 'all' }"
        @click="statusFilter = 'all'"
      >
        <div class="fn-kpi-icon fn-kpi-icon--brand">
          <q-icon name="devices" size="20px" />
        </div>
        <div>
          <div class="fn-kpi-label">好友设备总数</div>
          <div class="fn-kpi-val">{{ allNodes.length }}</div>
        </div>
      </div>

      <div
        class="fn-kpi-card"
        :class="{ 'fn-kpi-card--active': statusFilter === 'online' }"
        @click="statusFilter = 'online'"
      >
        <div class="fn-kpi-icon fn-kpi-icon--ok">
          <q-icon name="wifi" size="20px" />
        </div>
        <div>
          <div class="fn-kpi-label">当前在线设备</div>
          <div class="fn-kpi-val">{{ onlineCount }}</div>
        </div>
      </div>

      <div
        class="fn-kpi-card"
        :class="{ 'fn-kpi-card--active': statusFilter === 'available' }"
        @click="statusFilter = 'available'"
      >
        <div class="fn-kpi-icon fn-kpi-icon--info">
          <q-icon name="add_link" size="20px" />
        </div>
        <div>
          <div class="fn-kpi-label">连接未满</div>
          <div class="fn-kpi-val-row">
            <span class="fn-kpi-val">{{ connectableCount }}</span>
            <span class="fn-kpi-sub">来自 {{ friendsWithNodesCount }} 位好友</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 3. 搜索与筛选工具栏 -->
    <div class="fn-toolbar q-mb-md">
      <q-input
        v-model="searchQuery"
        outlined
        dense
        clearable
        class="fn-search"
        placeholder="搜索设备名称、备注或好友名称..."
      >
        <template #prepend>
          <q-icon name="search" size="18px" />
        </template>
      </q-input>

      <div class="fn-toolbar__right">
        <q-select
          v-model="selectedFriendFilter"
          :options="friendFilterOptions"
          emit-value
          map-options
          outlined
          dense
          class="fn-friend-select"
          label="按好友筛选"
        />

        <q-btn-toggle
          v-model="statusFilter"
          no-caps
          unelevated
          dense
          toggle-color="primary"
          color="grey-2"
          text-color="grey-8"
          class="status-toggle"
          :options="[
            { label: '全部', value: 'all' },
            { label: '仅在线', value: 'online' },
            { label: '连接未满', value: 'available' }
          ]"
        />
      </div>
    </div>

    <!-- 错误态 -->
    <MynetErrorPanel
      v-if="loadError"
      :message="loadError"
      retryable
      @retry="loadFriendNodes"
    />

    <!-- 加载骨架 -->
    <div v-else-if="loading && allNodes.length === 0" class="fn-grid">
      <div v-for="n in 3" :key="n" class="fn-card fn-card--skeleton">
        <q-skeleton type="text" width="55%" />
        <q-skeleton type="text" width="80%" class="q-mt-sm" />
        <q-skeleton type="rect" height="32px" class="q-mt-md" />
      </div>
    </div>

    <!-- 空状态：无好友设备 -->
    <div v-else-if="allNodes.length === 0" class="fn-empty-card">
      <div class="fn-empty-icon">
        <q-icon name="devices_other" size="34px" color="primary" />
      </div>
      <div class="fn-empty-title">暂无好友可发现设备</div>
      <div class="fn-empty-desc">
        当前网络区还没有好友，或好友尚未启用设备。你可以先添加好友，或提醒好友在设备列表启用节点。
      </div>
      <div class="fn-empty-actions">
        <q-btn
          unelevated
          dense
          no-caps
          color="primary"
          icon="person_add"
          label="去添加 / 邀请好友"
          to="/cloud/social/friends?tab=add"
          class="q-px-md"
        />
      </div>
    </div>

    <!-- 筛选无匹配 -->
    <div v-else-if="filteredNodes.length === 0" class="fn-empty-card">
      <div class="fn-empty-icon">
        <q-icon name="filter_alt_off" size="32px" color="grey-6" />
      </div>
      <div class="fn-empty-title">没有符合条件的好友设备</div>
      <div class="fn-empty-desc">可以清空关键词或切回「全部」查看所有好友设备。</div>
      <div class="fn-empty-actions">
        <q-btn flat no-caps color="primary" label="重置筛选" @click="resetFilters" />
      </div>
    </div>

    <!-- 4. 好友设备卡片网格 -->
    <div v-else class="fn-grid">
      <div
        v-for="node in filteredNodes"
        :key="node.id"
        class="fn-card"
        @click="openDetailDialog(node)"
      >
        <!-- 卡片头部：设备名 + 在线状态 -->
        <div class="fn-card__top">
          <div class="fn-card__title-wrap">
            <div class="fn-card__name-row">
              <span
                class="status-dot"
                :class="node.online ? 'dot--ok' : 'dot--muted'"
              />
              <span class="fn-card__name">{{ node.name }}</span>
            </div>
            <div v-if="node.description" class="fn-card__desc">
              {{ node.description }}
            </div>
          </div>

          <span
            class="status-pill"
            :class="node.online ? 'status-pill--ok' : 'status-pill--muted'"
            :title="DEVICE_STATUS_META[node.deviceStatus].tooltip"
          >
            {{ DEVICE_STATUS_META[node.deviceStatus].label }}
          </span>
        </div>

        <!-- 卡片中间：所属好友 + 协议 + 容量 -->
        <div class="fn-card__meta">
          <div class="owner-row">
            <q-avatar size="22px" color="primary" text-color="white">
              <img
                v-if="hasValidAvatar(node)"
                :src="node.ownerAvatar"
                :alt="node.ownerDisplay"
                @error="markAvatarBroken(node.ownerId)"
              />
              <span v-else class="owner-initial">{{ getInitial(node.ownerDisplay) }}</span>
            </q-avatar>
            <span class="owner-name">{{ node.ownerDisplay }}</span>
            <span v-if="node.location && node.location !== 'Unknown'" class="owner-loc">
              · {{ node.location }}
            </span>
          </div>

          <div class="tags-row">
            <span
              v-for="drv in node.drivers"
              :key="drv"
              class="mini-pill mini-pill--brand"
            >
              {{ formatDriver(drv) }}
            </span>
            <span v-if="node.maxConnections > 0" class="mini-pill mini-pill--muted">
              连接 {{ node.currentConnections }}/{{ node.maxConnections }}
            </span>
            <span v-if="node.atCapacity" class="mini-pill mini-pill--danger">连接已满</span>
            <span class="ui-mono">{{ node.ip }}</span>
          </div>
        </div>

        <!-- 卡片底部：直达连接申请 -->
        <div class="fn-card__actions" @click.stop>
          <q-btn
            unelevated
            dense
            no-caps
            color="primary"
            icon="hub"
            :label="node.atCapacity ? '连接已满' : '发起连接'"
            :disable="node.atCapacity"
            class="q-px-sm"
            @click="goCreateConnection(node)"
          />
          <q-btn
            flat
            dense
            no-caps
            color="grey-8"
            label="详情"
            @click="openDetailDialog(node)"
          />
        </div>
      </div>
    </div>

    <!-- 轻量设备详情弹窗（居中适中宽度） -->
    <q-dialog v-model="detailDialog.show">
      <q-card class="fn-detail-card">
        <q-card-section class="row items-center justify-between q-pb-sm">
          <div class="row items-center q-gutter-sm">
            <q-icon name="router" color="primary" size="20px" />
            <div class="text-subtitle1 text-weight-bold">
              {{ detailDialog.node?.name || '好友设备详情' }}
            </div>
          </div>
          <q-btn icon="close" flat round dense v-close-popup />
        </q-card-section>

        <q-separator />

        <q-card-section v-if="detailDialog.node" class="q-gutter-sm">
          <div class="detail-kv">
            <span class="detail-kv__label">所属好友</span>
            <span class="detail-kv__val">{{ detailDialog.node.ownerDisplay }}</span>
          </div>
          <div class="detail-kv">
            <span class="detail-kv__label">设备状态</span>
            <span
              class="status-pill"
              :class="detailDialog.node.online ? 'status-pill--ok' : 'status-pill--muted'"
            >
              {{ detailDialog.node.online ? '在线' : '已启用(离线)' }}
            </span>
          </div>
          <div class="detail-kv">
            <span class="detail-kv__label">支持协议</span>
            <span class="detail-kv__val">
              {{ detailDialog.node.drivers.map(formatDriver).join(' / ') }}
            </span>
          </div>
          <div class="detail-kv">
            <span class="detail-kv__label">连接容量</span>
            <span class="detail-kv__val">
              {{ detailDialog.node.currentConnections }} / {{ detailDialog.node.maxConnections }}
            </span>
          </div>
          <div v-if="detailDialog.node.location && detailDialog.node.location !== 'Unknown'" class="detail-kv">
            <span class="detail-kv__label">所属网络区</span>
            <span class="detail-kv__val">{{ detailDialog.node.location }}</span>
          </div>
          <div class="detail-kv">
            <span class="detail-kv__label">设备 ID</span>
            <span class="detail-kv__val mono">{{ detailDialog.node.id }}</span>
          </div>
          <div v-if="detailDialog.node.description" class="q-pt-xs">
            <div class="detail-kv__label q-mb-xs">设备备注</div>
            <div class="detail-note-box">{{ detailDialog.node.description }}</div>
          </div>
        </q-card-section>

        <q-separator />

        <q-card-actions align="right" class="q-px-md q-py-sm">
          <q-btn flat no-caps label="关闭" v-close-popup />
          <q-btn
            v-if="detailDialog.node"
            unelevated
            no-caps
            color="primary"
            icon="hub"
            label="向该设备发起连接"
            :disable="detailDialog.node.atCapacity"
            @click="goCreateConnection(detailDialog.node)"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { errorMessage as displayError, feedback } from 'src/utils/feedback'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import MynetErrorPanel from '../../components/mynet/MynetErrorPanel.vue'
import { socialService } from '../../services/social/socialService'
import { DEVICE_STATUS_META, resolveDevicePresence, type DeviceStatus } from '../../utils/nodePresence'

interface FriendNodeItem {
  id: string
  name: string
  description: string
  location: string
  online: boolean
  deviceStatus: DeviceStatus
  drivers: string[]
  currentConnections: number
  maxConnections: number
  atCapacity: boolean
  ip: string
  ownerId: string
  ownerDisplay: string
  ownerAvatar: string
}

const GUIDE_STORAGE_KEY = 'mynet.routes.friends.guideVisible'

const router = useRouter()

const showGuide = ref(readGuidePreference())
function readGuidePreference(): boolean {
  try {
    const saved = localStorage.getItem(GUIDE_STORAGE_KEY)
    return saved === null ? true : saved === '1'
  } catch {
    return true
  }
}
function toggleGuide(): void {
  showGuide.value = !showGuide.value
  try {
    localStorage.setItem(GUIDE_STORAGE_KEY, showGuide.value ? '1' : '0')
  } catch {
    // ignore storage errors
  }
}

const loading = ref(false)
const loadError = ref('')
let loadReqSeq = 0
const allNodes = ref<FriendNodeItem[]>([])
const searchQuery = ref('')
const selectedFriendFilter = ref<string>('all')
const statusFilter = ref<'all' | 'online' | 'available'>('all')
const brokenAvatarIds = ref<Set<string>>(new Set())

const detailDialog = ref<{
  show: boolean
  node: FriendNodeItem | null
}>({
  show: false,
  node: null
})

const onlineCount = computed(() => allNodes.value.filter((n) => n.online).length)
const connectableCount = computed(() =>
  allNodes.value.filter((n) => !n.atCapacity).length
)
const friendsWithNodesCount = computed(() =>
  new Set(allNodes.value.map((n) => n.ownerId).filter(Boolean)).size
)

const friendFilterOptions = computed(() => {
  const map = new Map<string, string>()
  for (const n of allNodes.value) {
    if (n.ownerId && !map.has(n.ownerId)) {
      map.set(n.ownerId, n.ownerDisplay)
    }
  }
  const opts = Array.from(map.entries()).map(([value, label]) => ({ value, label }))
  return [{ value: 'all', label: '全部好友' }, ...opts]
})

const filteredNodes = computed(() => {
  const kw = searchQuery.value.trim().toLowerCase()
  return allNodes.value.filter((n) => {
    if (selectedFriendFilter.value !== 'all' && n.ownerId !== selectedFriendFilter.value) {
      return false
    }
    if (statusFilter.value === 'online' && !n.online) return false
    if (statusFilter.value === 'available' && n.atCapacity) return false

    if (!kw) return true
    return (
      n.name.toLowerCase().includes(kw) ||
      n.description.toLowerCase().includes(kw) ||
      n.ownerDisplay.toLowerCase().includes(kw) ||
      n.id.includes(kw)
    )
  })
})

function parseDrivers(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []
  const set = new Set<string>()
  for (const item of list) {
    const s = String(item || '').trim().toLowerCase()
    if (s === 'wireguard' || s === 'wg') set.add('wireguard')
    else if (s === 'gnb') set.add('gnb')
  }
  return set.size > 0 ? Array.from(set) : ['gnb']
}

function formatDriver(drv: string): string {
  return drv === 'wireguard' ? 'WireGuard' : 'GNB'
}

function hasValidAvatar(node: FriendNodeItem): boolean {
  const src = node.ownerAvatar.trim()
  if (!src || src === '/images/default-avatar.svg') return false
  return !brokenAvatarIds.value.has(node.ownerId)
}

function markAvatarBroken(ownerId: string): void {
  const next = new Set(brokenAvatarIds.value)
  next.add(ownerId)
  brokenAvatarIds.value = next
}

function getInitial(name: string): string {
  const t = (name || '').trim()
  return t ? t.charAt(0).toUpperCase() : '?'
}

function resetFilters(): void {
  searchQuery.value = ''
  selectedFriendFilter.value = 'all'
  statusFilter.value = 'all'
}

function openDetailDialog(node: FriendNodeItem): void {
  detailDialog.value = { show: true, node }
}

function goCreateConnection(node: FriendNodeItem): void {
  detailDialog.value.show = false
  router.push({
    path: '/cloud/routes/create',
    query: {
      friendId: node.ownerId,
      friendNodeId: node.id
    }
  })
}

async function loadFriendNodes(): Promise<void> {
  const reqSeq = ++loadReqSeq
  loading.value = true
  loadError.value = ''
  try {
    const res = await socialService.getAllFriendNodes()
    if (reqSeq !== loadReqSeq) return
    if (res && res.success === false) {
      throw new Error(res.message || '获取好友设备失败')
    }
    const payload = Array.isArray(res?.data?.friends_nodes)
      ? res.data
      : Array.isArray(res?.data?.data?.friends_nodes)
        ? res.data.data
        : Array.isArray(res?.friends_nodes)
          ? res
          : {}
    const groups: any[] = Array.isArray(payload?.friends_nodes) ? payload.friends_nodes : []

    const list: FriendNodeItem[] = []
    for (const group of groups) {
      const groupFriendId = String(group.friend_id ?? '')
      const groupDisplay = String(
        group.friend_alias || group.friend_name || (groupFriendId ? `好友 ${groupFriendId}` : '好友')
      )
      const groupAvatar = String(group.friend_avatar || '')
      const nodesArr: any[] = Array.isArray(group.nodes) ? group.nodes : []

      for (const raw of nodesArr) {
        const id = String(raw.id ?? raw.node_id ?? '')
        if (!id) continue
        const currentConnections = Number(raw.current_connections ?? 0)
        const maxConnections = Number(raw.max_connections ?? 0)
        const atCapacity = maxConnections > 0 && currentConnections >= maxConnections
        const ownerId = String(raw.owner_id ?? groupFriendId)
        const ownerDisplay = String(raw.friend_alias || raw.owner_name || groupDisplay)
        const dp = resolveDevicePresence(raw)
        list.push({
          id,
          name: String(raw.name || raw.node_name || `设备 #${id}`),
          description: String(raw.description || ''),
          location: String(raw.location || ''),
          online: dp.deviceStatus === 'online',
          deviceStatus: dp.deviceStatus,
          drivers: parseDrivers(raw.vpn_type),
          currentConnections,
          maxConnections,
          atCapacity,
          ip: raw.vpn_ip || (raw.vpn_ip === null ? '未分配' : '暂无数据'),
          ownerId,
          ownerDisplay,
          ownerAvatar: String(raw.owner_avatar || groupAvatar)
        })
      }
    }

    // 在线且可连接的排在前面
    list.sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1
      if (a.atCapacity !== b.atCapacity) return a.atCapacity ? 1 : -1
      return a.name.localeCompare(b.name)
    })

    allNodes.value = list
  } catch (error: any) {
    if (reqSeq !== loadReqSeq) return
    allNodes.value = []
    loadError.value = displayError(error, feedback('friends'))
  } finally {
    if (reqSeq === loadReqSeq) {
      loading.value = false
    }
  }
}

onMounted(() => {
  loadFriendNodes()
})
</script>

<style lang="scss" scoped>
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

/* 1. 引导条 */
.fn-guide {
  background: var(--cloud-surface, #ffffff);
  border: 1px solid var(--cloud-border, #e2e8f0);
  border-left: 3px solid var(--cloud-primary, #2563eb);
  border-radius: 10px;
  padding: 12px 16px;
}

.fn-guide__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.fn-guide__title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--cloud-text, #0f172a);
}

.fn-guide__steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;

  @media (max-width: 960px) {
    grid-template-columns: 1fr;
  }
}

.guide-step {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--cloud-text-muted, #64748b);

  strong {
    color: var(--cloud-text, #0f172a);
  }
}

.guide-step__num {
  width: 19px;
  height: 19px;
  border-radius: 999px;
  background: rgba(37, 99, 235, 0.1);
  color: var(--cloud-primary, #2563eb);
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 1px;
}

/* 2. KPI 网格 */
.fn-kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
  }
}

.fn-kpi-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-radius: 10px;
  background: var(--cloud-surface, #ffffff);
  border: 1px solid var(--cloud-border, #e2e8f0);
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  &:hover {
    border-color: #cbd5e1;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
  }

  &--active {
    border-color: var(--cloud-primary, #2563eb);
    box-shadow: 0 0 0 1px rgba(37, 99, 235, 0.15);
  }
}

.fn-kpi-icon {
  width: 38px;
  height: 38px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  &--brand { background: rgba(37, 99, 235, 0.1); color: #2563eb; }
  &--ok { background: rgba(16, 185, 129, 0.12); color: #059669; }
  &--info { background: #eff6ff; color: #1d4ed8; }
}

.fn-kpi-label {
  font-size: 12px;
  color: var(--cloud-text-muted, #64748b);
}

.fn-kpi-val-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.fn-kpi-val {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.25;
  color: var(--cloud-text, #0f172a);
}

.fn-kpi-sub {
  font-size: 12px;
  color: var(--cloud-text-muted, #64748b);
}

/* 3. 工具栏 */
.fn-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.fn-search {
  flex: 1 1 240px;
  max-width: 360px;
}

.fn-toolbar__right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.fn-friend-select {
  min-width: 170px;
}

.status-toggle {
  border-radius: 8px;
}

/* 4. 卡片网格 */
.fn-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 14px;
}

.fn-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: 10px;
  background: var(--cloud-surface, #ffffff);
  border: 1px solid var(--cloud-border, #e2e8f0);
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  &:hover {
    border-color: #93c5fd;
    box-shadow: 0 4px 12px rgba(37, 99, 235, 0.06);
  }
}

.fn-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.fn-card__title-wrap {
  flex: 1;
  min-width: 0;
}

.fn-card__name-row {
  display: flex;
  align-items: center;
  gap: 7px;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;

  &.dot--ok { background: #10b981; }
  &.dot--muted { background: #94a3b8; }
}

.fn-card__name {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--cloud-text, #0f172a);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fn-card__desc {
  font-size: 12px;
  color: var(--cloud-text-muted, #64748b);
  margin-top: 3px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.status-pill {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  white-space: nowrap;

  &--ok {
    background: rgba(16, 185, 129, 0.12);
    color: #047857;
  }

  &--muted {
    background: #f1f5f9;
    color: #64748b;
  }
}

.fn-card__meta {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.owner-row {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  color: var(--cloud-text-muted, #64748b);
}

.owner-initial {
  font-size: 11px;
  font-weight: 700;
}

.owner-name {
  font-weight: 500;
  color: var(--cloud-text, #334155);
}

.tags-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.mini-pill {
  font-size: 11px;
  font-weight: 500;
  padding: 1px 7px;
  border-radius: 999px;

  &--brand { background: rgba(37, 99, 235, 0.1); color: #2563eb; }
  &--warn { background: rgba(245, 158, 11, 0.14); color: #b45309; }
  &--danger { background: rgba(239, 68, 68, 0.12); color: #b91c1c; }
  &--muted { background: #f1f5f9; color: #64748b; }
}

.fn-card__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--cloud-border, #f1f5f9);
}

/* 空状态 */
.fn-empty-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 40px 20px;
  border-radius: 10px;
  background: var(--cloud-surface, #ffffff);
  border: 1px dashed var(--cloud-border, #cbd5e1);
}

.fn-empty-icon {
  width: 54px;
  height: 54px;
  border-radius: 14px;
  background: rgba(37, 99, 235, 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 12px;
}

.fn-empty-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--cloud-text, #0f172a);
}

.fn-empty-desc {
  font-size: 13px;
  color: var(--cloud-text-muted, #64748b);
  max-width: 440px;
  line-height: 1.5;
  margin-top: 6px;
}

.fn-empty-actions {
  margin-top: 14px;
}

/* 详情弹框 */
.fn-detail-card {
  width: 480px;
  max-width: 92vw;
}

.detail-kv {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
}

.detail-kv__label {
  color: var(--cloud-text-muted, #64748b);
}

.detail-kv__val {
  color: var(--cloud-text, #0f172a);
  font-weight: 500;
}

.detail-note-box {
  font-size: 13px;
  line-height: 1.5;
  padding: 10px 12px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  color: var(--cloud-text, #0f172a);
  word-break: break-word;
}

.body--dark {
  .fn-guide,
  .fn-kpi-card,
  .fn-card,
  .fn-empty-card {
    background: var(--cloud-surface, #1e293b);
    border-color: var(--cloud-border, #334155);
  }

  .detail-note-box {
    background: rgba(15, 23, 42, 0.45);
    border-color: #334155;
  }

  .status-pill--muted,
  .mini-pill--muted {
    background: #334155;
    color: #cbd5e1;
  }
}
</style>
