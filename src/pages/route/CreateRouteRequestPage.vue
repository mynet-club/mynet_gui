<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell">
      <AppPageHeader
        title="发起好友连接申请"
        subtitle="选择同网络区好友与双方兼容设备，一次性提交跨账号直连申请"
      >
        <template #actions>
          <button type="button" class="ui-btn ui-btn--ghost ui-btn--sm" @click="toggleGuide">
            <q-icon :name="showGuide ? 'expand_less' : 'help_outline'" size="15px" />
            <span>{{ showGuide ? '收起说明' : '连接说明' }}</span>
          </button>
          <router-link to="/cloud/routes/pending" class="ui-btn ui-btn--outline ui-btn--sm">
            待处理连接
          </router-link>
          <router-link to="/cloud/social/friends" class="ui-btn ui-btn--outline ui-btn--sm">
            好友与协作
          </router-link>
        </template>
      </AppPageHeader>

    <!-- 简短连接引导条 -->
    <div v-if="showGuide" class="route-guide q-mb-md">
      <div class="route-guide__head">
        <div class="route-guide__title">
          <q-icon name="tips_and_updates" size="16px" color="primary" />
          <span>跨账号设备直连注意事项</span>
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
      <div class="route-guide__grid">
        <div class="guide-item">
          <span class="guide-item__num">1</span>
          <div>
            <strong>同协议才能直连</strong>：双方设备必须共享至少一种 VPN 驱动（如 GNB ↔ GNB 或 WireGuard ↔ WireGuard），不兼容组合会自动跳过。
          </div>
        </div>
        <div class="guide-item">
          <span class="guide-item__num">2</span>
          <div>
            <strong>离线设备也可先申请</strong>：已启用但暂离线的设备同样可以提交申请，对方同意并上线后会自动建立双向路由。
          </div>
        </div>
        <div class="guide-item">
          <span class="guide-item__num">3</span>
          <div>
            <strong>防重入与限流</strong>：单次最多提交 50 组；已有待审批或已连接的配对会自动标灰跳过，同一源设备每小时最多发起 3 次申请。
          </div>
        </div>
      </div>
    </div>

    <!-- URL 预选好友未找到提示 -->
    <q-banner
      v-if="missingPreselectFriendNotice"
      rounded
      class="bg-orange-1 text-grey-9 q-mb-md"
    >
      <template #avatar><q-icon name="info" color="orange" /></template>
      {{ missingPreselectFriendNotice }}
      <template #action>
        <q-btn flat dense no-caps color="primary" label="前往好友管理" to="/cloud/social/friends" />
      </template>
    </q-banner>

    <!-- 3 栏联动选择区 -->
    <div class="selector-grid">
      <!-- 第 1 栏：选择好友 -->
      <div class="selector-panel">
        <div class="selector-panel__head">
          <div>
            <div class="selector-panel__title">1. 选择好友</div>
            <div class="selector-panel__sub">点击好友后自动加载其可发现设备</div>
          </div>
          <span class="count-pill">{{ friends.length }}</span>
        </div>

        <q-input
          v-model="friendSearch"
          dense
          outlined
          clearable
          placeholder="按名称、邮箱或 ID 搜索好友..."
          class="q-mb-sm"
        >
          <template #prepend><q-icon name="search" size="18px" /></template>
        </q-input>

        <div v-if="loadingFriends" class="panel-center">
          <q-spinner-dots color="primary" size="2em" />
        </div>

        <div v-else-if="friends.length === 0" class="panel-center">
          <q-icon name="group_off" size="34px" color="grey-5" />
          <div class="panel-empty-title">当前网络区暂无好友</div>
          <div class="panel-empty-desc">先添加好友后，即可在此向对方设备发起直连申请。</div>
          <q-btn
            unelevated
            dense
            no-caps
            color="primary"
            icon="person_add"
            label="去添加 / 邀请好友"
            to="/cloud/social/friends?tab=add"
            class="q-mt-sm q-px-md"
          />
        </div>

        <div v-else-if="filteredFriends.length === 0" class="panel-center">
          <q-icon name="search_off" size="30px" color="grey-5" />
          <div class="panel-empty-desc">没有匹配的好友</div>
        </div>

        <div v-else class="scroll-list">
          <button
            v-for="friend in filteredFriends"
            :key="friend.id"
            type="button"
            class="friend-option"
            :class="{ 'friend-option--active': String(selectedFriendId) === String(friend.id) }"
            @click="selectFriend(friend)"
          >
            <div class="friend-avatar-wrap">
              <q-avatar size="36px" color="primary" text-color="white">
                <img
                  v-if="hasValidAvatar(friend)"
                  :src="friend.avatar || ''"
                  :alt="getFriendDisplayName(friend)"
                  @error="markAvatarBroken(friend.id)"
                />
                <span v-else class="avatar-initial">
                  {{ getAvatarInitial(getFriendDisplayName(friend)) }}
                </span>
              </q-avatar>
              <span
                class="status-dot"
                :class="getFriendOnlineNodes(friend) > 0 ? 'dot--ok' : 'dot--muted'"
              />
            </div>

            <div class="friend-option__body">
              <div class="friend-option__name">{{ getFriendDisplayName(friend) }}</div>
              <div class="friend-option__meta">
                <template v-if="getFriendTotalNodes(friend) > 0">
                  {{ getFriendOnlineNodes(friend) }} / {{ getFriendTotalNodes(friend) }} 台设备在线
                </template>
                <template v-else>暂无可用设备</template>
              </div>
            </div>

            <q-icon
              v-if="String(selectedFriendId) === String(friend.id)"
              name="check_circle"
              size="18px"
              color="primary"
            />
          </button>
        </div>
      </div>

      <!-- 第 2 栏：选择好友设备 -->
      <div class="selector-panel">
        <div class="selector-panel__head">
          <div>
            <div class="selector-panel__title">2. 选择好友设备（可多选）</div>
            <div class="selector-panel__sub">
              {{ selectedFriend ? `${getFriendDisplayName(selectedFriend)} 的可发现设备` : '请先在左侧选择一位好友' }}
            </div>
          </div>
          <div v-if="selectableFriendNodes.length > 0" class="row items-center q-gutter-xs">
            <q-btn flat dense no-caps size="sm" color="primary" label="全选" @click="selectAllFriendNodes" />
            <q-btn flat dense no-caps size="sm" color="grey-7" label="清空" @click="selectedFriendNodeIds = []" />
          </div>
        </div>

        <div v-if="!selectedFriend" class="panel-center">
          <q-icon name="touch_app" size="34px" color="grey-4" />
          <div class="panel-empty-desc">在左侧选择好友后，此处将自动列出对方可发现设备</div>
        </div>

        <div v-else-if="loadingFriendNodes" class="panel-center">
          <q-spinner-dots color="primary" size="2em" />
        </div>

        <div v-else-if="friendNodes.length === 0" class="panel-center">
          <q-icon name="router" size="34px" color="grey-5" />
          <div class="panel-empty-title">该好友暂无可发现设备</div>
          <div class="panel-empty-desc">对方在当前网络区启用并配置设备后，才会出现在此处。</div>
        </div>

        <div v-else class="scroll-list">
          <label
            v-for="node in friendNodes"
            :key="node.id"
            class="node-option"
            :class="{
              'node-option--checked': selectedFriendNodeIds.includes(node.id),
              'node-option--disabled': !node.selectable
            }"
          >
            <q-checkbox
              v-model="selectedFriendNodeIds"
              :val="node.id"
              :disable="!node.selectable"
              dense
              color="primary"
            />
            <div class="node-option__body">
              <div class="node-option__top">
                <span class="node-option__name">{{ node.name }}</span>
                <span
                  v-if="node.atCapacity"
                  class="mini-pill mini-pill--danger"
                >
                  连接已满
                </span>
                <span
                  v-else-if="node.hintLabel"
                  class="mini-pill mini-pill--warn"
                >
                  {{ node.hintLabel }}
                </span>
              </div>
              <div class="node-option__tags">
                <span class="mini-pill" :class="node.online ? 'mini-pill--ok' : 'mini-pill--muted'">
                  {{ node.statusLabel }}
                </span>
                <span
                  v-for="drv in node.vpnTypes"
                  :key="drv"
                  class="mini-pill mini-pill--brand"
                >
                  {{ formatDriverLabel(drv) }}
                </span>
                <span v-if="node.secondaryText" class="node-option__extra mono">
                  {{ node.secondaryText }}
                </span>
              </div>
            </div>
          </label>
        </div>
      </div>

      <!-- 第 3 栏：选择我的设备 -->
      <div class="selector-panel">
        <div class="selector-panel__head">
          <div>
            <div class="selector-panel__title">3. 选择我的设备（可多选）</div>
            <div class="selector-panel__sub">
              将与右侧已选好友设备两两组合生成申请
            </div>
          </div>
          <div v-if="selectableMyNodes.length > 0" class="row items-center q-gutter-xs">
            <q-btn flat dense no-caps size="sm" color="primary" label="全选" @click="selectAllMyNodes" />
            <q-btn flat dense no-caps size="sm" color="grey-7" label="清空" @click="selectedMyNodeIds = []" />
          </div>
        </div>

        <div v-if="loadingMyNodes" class="panel-center">
          <q-spinner-dots color="primary" size="2em" />
        </div>

        <div v-else-if="myNodes.length === 0" class="panel-center">
          <q-icon name="dns" size="34px" color="grey-5" />
          <div class="panel-empty-title">当前网络区还没有你的设备</div>
          <div class="panel-empty-desc">先创建至少一台设备后，才能发起好友直连申请。</div>
          <q-btn
            unelevated
            dense
            no-caps
            color="primary"
            icon="add"
            label="去创建设备"
            to="/cloud/nodes/create"
            class="q-mt-sm q-px-md"
          />
        </div>

        <div v-else class="scroll-list">
          <label
            v-for="node in myNodes"
            :key="node.id"
            class="node-option"
            :class="{
              'node-option--checked': selectedMyNodeIds.includes(node.id),
              'node-option--disabled': !node.selectable
            }"
          >
            <q-checkbox
              v-model="selectedMyNodeIds"
              :val="node.id"
              :disable="!node.selectable"
              dense
              color="primary"
            />
            <div class="node-option__body">
              <div class="node-option__top">
                <span class="node-option__name">{{ node.name }}</span>
                <span v-if="!node.selectable" class="mini-pill mini-pill--muted">
                  {{ node.statusLabel }}
                </span>
              </div>
              <div class="node-option__tags">
                <span
                  v-if="node.selectable"
                  class="mini-pill"
                  :class="node.online ? 'mini-pill--ok' : 'mini-pill--muted'"
                >
                  {{ node.statusLabel }}
                </span>
                <span
                  v-for="drv in node.vpnTypes"
                  :key="drv"
                  class="mini-pill mini-pill--brand"
                >
                  {{ formatDriverLabel(drv) }}
                </span>
                <span v-if="node.secondaryText" class="node-option__extra mono">
                  {{ node.secondaryText }}
                </span>
              </div>
            </div>
          </label>
        </div>
      </div>
    </div>

    <!-- 第 4 区：组合预览与提交 -->
    <div class="submit-panel q-mt-md">
      <div class="submit-panel__head">
        <div>
          <div class="selector-panel__title">4. 确认连接组合并提交</div>
          <div class="selector-panel__sub">
            已选 <strong>{{ selectedMyNodeIds.length }}</strong> 台我的设备 ×
            <strong>{{ selectedFriendNodeIds.length }}</strong> 台好友设备，
            其中 <strong class="text-primary">{{ actionablePairs.length }}</strong> 组可新发起申请
            <span v-if="skippedPairs.length > 0">
              （自动跳过 {{ skippedPairs.length }} 组不可用 / 待审批）
            </span>
          </div>
        </div>

        <q-btn
          unelevated
          no-caps
          color="primary"
          icon="send"
          :label="`提交 ${actionablePairs.length} 条连接申请`"
          :disable="actionablePairs.length === 0 || actionablePairs.length > MAX_BATCH_SIZE || submitting"
          :loading="submitting"
          class="q-px-md"
          @click="submitBatch"
        />
      </div>

      <!-- 超过 50 组上限警告 -->
      <q-banner
        v-if="actionablePairs.length > MAX_BATCH_SIZE"
        rounded
        class="bg-orange-1 text-grey-9 q-mb-md"
      >
        <template #avatar><q-icon name="warning" color="orange" /></template>
        单次最多提交 {{ MAX_BATCH_SIZE }} 组连接申请（当前选中 {{ actionablePairs.length }} 组），请减少勾选数量后分批提交。
      </q-banner>

      <!-- 存在对方已向你发起的待审批提示 -->
      <q-banner
        v-if="hasReversePendingPair"
        rounded
        class="bg-blue-1 text-grey-9 q-mb-md"
      >
        <template #avatar><q-icon name="mark_email_unread" color="primary" /></template>
        检测到有配对已被对方先发起了连接申请，无需重复提交，可直接前往「待处理连接」一键同意。
        <template #action>
          <q-btn flat dense no-caps color="primary" label="去处理" to="/cloud/routes/pending" />
        </template>
      </q-banner>

      <!-- 组合标签预览 -->
      <div v-if="candidatePairs.length > 0" class="pairs-preview q-mb-md">
        <div
          v-for="pair in candidatePairs"
          :key="`${pair.sourceNodeId}-${pair.targetNodeId}`"
          class="pair-chip"
          :class="pair.skipReason ? 'pair-chip--skip' : 'pair-chip--ok'"
        >
          <q-icon :name="pair.skipReason ? 'block' : 'sync_alt'" size="14px" />
          <span>{{ pair.sourceNodeName }} → {{ pair.targetNodeName }}</span>
          <span v-if="!pair.skipReason" class="pair-chip__drv">
            {{ formatDriverLabel(pair.vpnType) }}
          </span>
          <span v-else class="pair-chip__reason">({{ pair.skipReason }})</span>
        </div>
      </div>

      <q-input
        v-model="requestMessage"
        outlined
        dense
        type="textarea"
        rows="2"
        maxlength="500"
        counter
        placeholder="可选：填写连接申请附言（例如：需要访问你的内网测试机，将同步应用到本次所有申请）"
      />

      <!-- 批量提交结果反馈 -->
      <q-banner
        v-if="lastSubmitResult"
        rounded
        class="q-mt-md"
        :class="lastSubmitResult.summary.created_count > 0 ? 'bg-green-1 text-grey-9' : 'bg-orange-1 text-grey-9'"
      >
        <template #avatar>
          <q-icon
            :name="lastSubmitResult.summary.created_count > 0 ? 'check_circle' : 'info'"
            :color="lastSubmitResult.summary.created_count > 0 ? 'positive' : 'orange'"
          />
        </template>
        <div class="text-weight-medium">
          提交完成：成功创建 {{ lastSubmitResult.summary.created_count }} 条，跳过
          {{ lastSubmitResult.summary.skipped_count }} 条。
        </div>
        <div v-if="lastSubmitResult.skipped.length > 0" class="text-caption text-grey-8 q-mt-xs">
          <div v-for="(item, idx) in lastSubmitResult.skipped" :key="idx">
            跳过（{{ resolveNodeName(item.source_node_id) }} → {{ resolveNodeName(item.target_node_id) }}）：{{ item.reason }}
          </div>
        </div>
        <template #action>
          <q-btn flat dense no-caps color="primary" label="查看待处理连接" to="/cloud/routes/pending" />
        </template>
      </q-banner>
    </div>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useQuasar } from 'quasar'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import { socialService } from '../../services/social/socialService'
import { nodeService } from '../../services/node/nodeService'
import { routesService, type BatchRouteRequestResult } from '../../services/route/routesService'
import { normalizeNodeStatus } from '../../utils/nodeStatus'
import { NODE_STATUS } from '../../types/node'
import type { Friend } from '../../types'

type DriverType = 'gnb' | 'wireguard'

interface NormalizedNode {
  id: string
  name: string
  online: boolean
  statusLabel: string
  vpnTypes: DriverType[]
  secondaryText: string
  selectable: boolean
  atCapacity: boolean
  hintLabel: string | null
}

const MAX_BATCH_SIZE = 50
const GUIDE_STORAGE_KEY = 'mynet.routes.create.guideVisible'

const route = useRoute()
const $q = useQuasar()

const showGuide = ref(readGuidePreference())
function readGuidePreference(): boolean {
  try {
    const saved = localStorage.getItem(GUIDE_STORAGE_KEY)
    return saved === null ? true : saved === '1'
  } catch {
    return true
  }
}
function toggleGuide() {
  showGuide.value = !showGuide.value
  try {
    localStorage.setItem(GUIDE_STORAGE_KEY, showGuide.value ? '1' : '0')
  } catch {
    // ignore storage errors
  }
}

const loadingFriends = ref(false)
const loadingFriendNodes = ref(false)
const loadingMyNodes = ref(false)
const submitting = ref(false)

const friends = ref<Friend[]>([])
const friendSearch = ref('')
const selectedFriendId = ref<string>('')
const friendNodes = ref<NormalizedNode[]>([])
const selectedFriendNodeIds = ref<string[]>([])
const brokenAvatarIds = ref<Set<string>>(new Set())
const missingPreselectFriendNotice = ref<string | null>(null)

const myNodes = ref<NormalizedNode[]>([])
const selectedMyNodeIds = ref<string[]>([])
const requestMessage = ref('')
const lastSubmitResult = ref<BatchRouteRequestResult | null>(null)

// 已存在的活跃路由或待审批申请：key = `${sourceId}:${targetId}` -> 状态说明
const existingPairStatus = ref<Record<string, { label: string; isReversePending?: boolean }>>({})

// 防并发竞态序号
let friendNodesReqSeq = 0

// 节点名称索引（用于提交结果跳过明细展示名称而非裸 ID）
const nodeNameMap = computed(() => {
  const m = new Map<string, string>()
  for (const n of myNodes.value) m.set(n.id, n.name)
  for (const n of friendNodes.value) m.set(n.id, n.name)
  return m
})

const resolveNodeName = (nodeId: string | number): string => {
  const key = String(nodeId)
  return nodeNameMap.value.get(key) || `设备 #${key}`
}

const getFriendDisplayName = (friend: Friend): string =>
  (friend as any).alias || friend.name || `用户 ${friend.id}`

const getFriendTotalNodes = (friend: Friend): number =>
  Number((friend as any).nodes_count ?? friend.node_count ?? 0)

const getFriendOnlineNodes = (friend: Friend): number =>
  Number((friend as any).online_nodes_count ?? friend.online_node_count ?? 0)

const hasValidAvatar = (friend: Friend): boolean => {
  const src = (friend.avatar || '').trim()
  if (!src || src === '/images/default-avatar.svg') return false
  return !brokenAvatarIds.value.has(String(friend.id))
}

const markAvatarBroken = (id: string | number) => {
  const next = new Set(brokenAvatarIds.value)
  next.add(String(id))
  brokenAvatarIds.value = next
}

const getAvatarInitial = (name?: string): string => {
  const t = (name || '').trim()
  return t ? t.charAt(0).toUpperCase() : '?'
}

const filteredFriends = computed(() => {
  const kw = friendSearch.value.trim().toLowerCase()
  if (!kw) return friends.value
  return friends.value.filter((f) => {
    const name = getFriendDisplayName(f).toLowerCase()
    const email = (f.email || '').toLowerCase()
    const id = String(f.id || '')
    return name.includes(kw) || email.includes(kw) || id.includes(kw)
  })
})

const selectedFriend = computed(() =>
  friends.value.find((f) => String(f.id) === String(selectedFriendId.value)) || null
)

const selectableFriendNodes = computed(() => friendNodes.value.filter((n) => n.selectable))
const selectableMyNodes = computed(() => myNodes.value.filter((n) => n.selectable))

const formatDriverLabel = (driver: DriverType): string =>
  driver === 'wireguard' ? 'WireGuard' : 'GNB'

const parseDrivers = (raw: unknown): DriverType[] => {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : []
  const set = new Set<DriverType>()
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

const normalizeMyNode = (raw: any): NormalizedNode => {
  const id = String(raw.node_id ?? raw.id ?? '')
  const name = raw.node_name || raw.name || `设备 #${id}`
  const normalizedStatus = normalizeNodeStatus(raw.node_status, raw.status)
  const online = normalizedStatus === NODE_STATUS.ONLINE
  const enabled = normalizedStatus === NODE_STATUS.ENABLED
  const selectable = online || enabled

  let statusLabel = '离线'
  if (online) statusLabel = '在线'
  else if (enabled) statusLabel = '已启用(离线)'
  else if (normalizedStatus === NODE_STATUS.DISABLED) statusLabel = '已禁用'
  else if (normalizedStatus === NODE_STATUS.UNCONFIGURED) statusLabel = '未配置'
  else if (normalizedStatus === NODE_STATUS.MAINTENANCE) statusLabel = '维护中'

  const ip = formatVirtualIp(raw.vpn_ip ?? raw.virtual_ip ?? raw.node_ip)

  return {
    id,
    name,
    online,
    statusLabel,
    vpnTypes: parseDrivers(raw.vpn_type ?? raw.driver_type),
    secondaryText: ip,
    selectable,
    atCapacity: false,
    hintLabel: null
  }
}

const normalizeFriendNode = (raw: any): NormalizedNode => {
  const id = String(raw.id ?? raw.node_id ?? '')
  const name = raw.name || raw.node_name || `设备 #${id}`
  const statusStr = String(raw.status || '').toLowerCase()
  const online = statusStr === 'online' || raw.node_status === NODE_STATUS.ONLINE
  const statusLabel = online ? '在线' : statusStr === 'enabled' || statusStr === 'active' ? '已启用(离线)' : '离线'

  const currentConn = Number(raw.current_connections ?? 0)
  const maxConn = Number(raw.max_connections ?? 0)
  const atCapacity = maxConn > 0 && currentConn >= maxConn

  // 后端 can_connect 在「你已有任一设备连向它」或「有待审批」时也会为 false，
  // 因此不能因为 can_connect=false 就禁用整台好友设备（你可能想用自己的另一台设备连它），仅对满载禁用并给温和提示。
  const hintLabel = !atCapacity && raw.can_connect === false ? '已有连接/申请' : null

  const secondaryParts: string[] = []
  if (raw.location && raw.location !== 'Unknown') secondaryParts.push(String(raw.location))
  if (maxConn > 0) secondaryParts.push(`连接 ${currentConn}/${maxConn}`)

  return {
    id,
    name,
    online,
    statusLabel,
    vpnTypes: parseDrivers(raw.vpn_type ?? raw.driver_type),
    secondaryText: secondaryParts.join(' · '),
    selectable: !atCapacity,
    atCapacity,
    hintLabel
  }
}

const selectFriend = async (friend: Friend, preselectNodeId?: string) => {
  const reqSeq = ++friendNodesReqSeq
  selectedFriendId.value = String(friend.id)
  selectedFriendNodeIds.value = []
  lastSubmitResult.value = null
  missingPreselectFriendNotice.value = null
  loadingFriendNodes.value = true

  try {
    const list = await socialService.getFriendNodes(String(friend.id))
    if (reqSeq !== friendNodesReqSeq) return
    const arr = Array.isArray(list) ? list : []
    friendNodes.value = arr.map(normalizeFriendNode)
    if (preselectNodeId) {
      const target = friendNodes.value.find((n) => n.id === preselectNodeId && n.selectable)
      if (target) {
        selectedFriendNodeIds.value = [target.id]
      }
    }
  } catch (error: any) {
    if (reqSeq !== friendNodesReqSeq) return
    friendNodes.value = []
    $q.notify({
      type: 'negative',
      message: error?.response?.data?.message || '加载好友设备失败'
    })
  } finally {
    if (reqSeq === friendNodesReqSeq) {
      loadingFriendNodes.value = false
    }
  }
}

const selectAllFriendNodes = () => {
  selectedFriendNodeIds.value = selectableFriendNodes.value.map((n) => n.id)
}

const selectAllMyNodes = () => {
  selectedMyNodeIds.value = selectableMyNodes.value.map((n) => n.id)
}

const candidatePairs = computed(() => {
  if (!selectedFriend.value) return []
  const myMap = new Map(myNodes.value.map((n) => [n.id, n]))
  const friendMap = new Map(friendNodes.value.map((n) => [n.id, n]))

  const pairs: Array<{
    sourceNodeId: string
    sourceNodeName: string
    targetNodeId: string
    targetNodeName: string
    targetUserId: string
    vpnType: DriverType
    skipReason: string | null
    isReversePending: boolean
  }> = []

  for (const sourceId of selectedMyNodeIds.value) {
    const src = myMap.get(sourceId)
    if (!src) continue
    for (const targetId of selectedFriendNodeIds.value) {
      const dst = friendMap.get(targetId)
      if (!dst) continue

      const sharedDrivers = src.vpnTypes.filter((drv) => dst.vpnTypes.includes(drv))
      const key = `${sourceId}:${targetId}`
      const reverseKey = `${targetId}:${sourceId}`
      const existing = existingPairStatus.value[key] || existingPairStatus.value[reverseKey] || null

      let skipReason: string | null = null
      let isReversePending = false
      if (existing) {
        skipReason = existing.label
        isReversePending = Boolean(existing.isReversePending)
      } else if (sharedDrivers.length === 0) {
        skipReason = `驱动不兼容 (${src.vpnTypes.map(formatDriverLabel).join('/')} ≠ ${dst.vpnTypes.map(formatDriverLabel).join('/')})`
      }

      pairs.push({
        sourceNodeId: sourceId,
        sourceNodeName: src.name,
        targetNodeId: targetId,
        targetNodeName: dst.name,
        targetUserId: String(selectedFriend.value.id),
        vpnType: sharedDrivers[0] ?? src.vpnTypes[0] ?? 'gnb',
        skipReason,
        isReversePending
      })
    }
  }
  return pairs
})

const actionablePairs = computed(() => candidatePairs.value.filter((p) => !p.skipReason))
const skippedPairs = computed(() => candidatePairs.value.filter((p) => Boolean(p.skipReason)))
const hasReversePendingPair = computed(() => candidatePairs.value.some((p) => p.isReversePending))

const loadExistingConnections = async () => {
  try {
    const overview = await routesService.getOverview()
    const map: Record<string, { label: string; isReversePending?: boolean }> = {}

    // 兼容可能返回的 routes 数组（当前 /route/data 主要返回 requests.pending / requests.sent）
    for (const r of (overview as any)?.routes || []) {
      const s = String(r.node_id ?? r.source_node_id ?? '')
      const t = String(r.target_node_id ?? '')
      if (s && t) map[`${s}:${t}`] = { label: '已连接' }
    }
    for (const req of overview?.requests?.sent || []) {
      const s = String(req.source_node_id ?? '')
      const t = String(req.target_node_id ?? '')
      if (s && t) map[`${s}:${t}`] = { label: '已申请待对方审批' }
    }
    for (const req of overview?.requests?.pending || []) {
      const s = String(req.source_node_id ?? '')
      const t = String(req.target_node_id ?? '')
      if (s && t) map[`${s}:${t}`] = { label: '对方已申请(待你审批)', isReversePending: true }
    }
    existingPairStatus.value = map
  } catch {
    existingPairStatus.value = {}
  }
}

const submitBatch = async () => {
  if (actionablePairs.value.length === 0 || actionablePairs.value.length > MAX_BATCH_SIZE || submitting.value) {
    return
  }
  submitting.value = true
  lastSubmitResult.value = null
  try {
    const msg = requestMessage.value.trim()
    const payload = actionablePairs.value.map((p) => ({
      source_node_id: p.sourceNodeId,
      target_node_id: p.targetNodeId,
      target_user_id: p.targetUserId,
      vpn_type: p.vpnType,
      message: msg
    }))
    const res = await routesService.createBatchRouteRequests(payload, msg || undefined)
    if (res.data) {
      lastSubmitResult.value = res.data
    }
    await loadExistingConnections()
    if ((res.data?.summary.created_count ?? 0) > 0) {
      requestMessage.value = ''
    }
    $q.notify({
      type: (res.data?.summary.created_count ?? 0) > 0 ? 'positive' : 'warning',
      message: res.message || '连接申请已提交'
    })
  } catch (error: any) {
    $q.notify({
      type: 'negative',
      message: error?.response?.data?.message || error?.message || '批量提交连接申请失败'
    })
  } finally {
    submitting.value = false
  }
}

const extractMyNodesArray = (res: any): any[] => {
  if (Array.isArray(res?.data?.nodes?.data)) return res.data.nodes.data
  if (Array.isArray(res?.nodes?.data)) return res.nodes.data
  if (Array.isArray(res?.data?.data)) return res.data.data
  if (Array.isArray(res?.data)) return res.data
  if (Array.isArray(res)) return res
  return []
}

const applyRouteQueryPreselect = async () => {
  const qFriendId = String(route.query.friendId || route.query.friend_id || '').trim()
  const qFriendNodeId = String(route.query.friendNodeId || route.query.friend_node_id || '').trim()
  if (qFriendId) {
    const target = friends.value.find((f) => String(f.id) === qFriendId)
    if (target) {
      missingPreselectFriendNotice.value = null
      await selectFriend(target, qFriendNodeId || undefined)
    } else {
      missingPreselectFriendNotice.value = `未在当前网络区好友列表中找到用户（ID: ${qFriendId}），请确认你们已在当前网络区建立好友关系。`
    }
  } else if (!selectedFriendId.value && friends.value.length === 1 && friends.value[0]) {
    await selectFriend(friends.value[0])
  }
}

watch(
  () => [route.query.friendId, route.query.friend_id, route.query.friendNodeId, route.query.friend_node_id],
  () => {
    if (friends.value.length > 0) {
      void applyRouteQueryPreselect()
    }
  }
)

onMounted(async () => {
  loadingFriends.value = true
  loadingMyNodes.value = true
  try {
    const [socialRes, myNodesRes] = await Promise.allSettled([
      socialService.getOverview(),
      nodeService.getNodes({ page: 1, per_page: 200 }),
      loadExistingConnections()
    ])

    if (socialRes.status === 'fulfilled') {
      friends.value = socialRes.value?.friends || []
      await applyRouteQueryPreselect()
    } else {
      friends.value = []
      $q.notify({ type: 'negative', message: '加载好友列表失败，请稍后重试' })
    }

    if (myNodesRes.status === 'fulfilled') {
      myNodes.value = extractMyNodesArray(myNodesRes.value).map(normalizeMyNode)
    } else {
      myNodes.value = []
      $q.notify({ type: 'negative', message: '加载我的设备列表失败，请稍后重试' })
    }
  } finally {
    loadingFriends.value = false
    loadingMyNodes.value = false
  }
})
</script>

<style lang="scss" scoped>
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

/* 引导条 */
.route-guide {
  background: var(--cloud-surface, #ffffff);
  border: 1px solid var(--cloud-border, #e2e8f0);
  border-left: 3px solid var(--cloud-primary, #2563eb);
  border-radius: 10px;
  padding: 12px 16px;
}

.route-guide__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.route-guide__title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--cloud-text, #0f172a);
}

.route-guide__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;

  @media (max-width: 960px) {
    grid-template-columns: 1fr;
  }
}

.guide-item {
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

.guide-item__num {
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

/* 三栏选择区 */
.selector-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;

  @media (max-width: 1080px) {
    grid-template-columns: 1fr;
  }
}

.selector-panel,
.submit-panel {
  display: flex;
  flex-direction: column;
  padding: 16px;
  border-radius: 10px;
  background: var(--cloud-surface, #ffffff);
  border: 1px solid var(--cloud-border, #e2e8f0);
}

.selector-panel__head,
.submit-panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.selector-panel__title {
  font-size: 14.5px;
  font-weight: 700;
  color: var(--cloud-text, #0f172a);
}

.selector-panel__sub {
  font-size: 12px;
  color: var(--cloud-text-muted, #64748b);
  margin-top: 2px;
}

.count-pill {
  font-size: 11.5px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(37, 99, 235, 0.1);
  color: #2563eb;
}

.scroll-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 360px;
  overflow-y: auto;
  padding-right: 2px;
}

.panel-center {
  flex: 1;
  min-height: 180px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 20px 12px;
  gap: 6px;
}

.panel-empty-title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--cloud-text, #0f172a);
}

.panel-empty-desc {
  font-size: 12px;
  color: var(--cloud-text-muted, #64748b);
  max-width: 240px;
  line-height: 1.5;
}

/* 好友选项 */
.friend-option {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  text-align: left;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--cloud-border, #e2e8f0);
  background: transparent;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;

  &:hover {
    border-color: #cbd5e1;
    background: #f8fafc;
  }

  &--active {
    border-color: var(--cloud-primary, #2563eb);
    background: rgba(37, 99, 235, 0.06);
  }
}

.friend-avatar-wrap {
  position: relative;
  flex-shrink: 0;
}

.avatar-initial {
  font-size: 14px;
  font-weight: 700;
}

.status-dot {
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid var(--cloud-surface, #ffffff);

  &.dot--ok {
    background: #10b981;
  }

  &.dot--muted {
    background: #94a3b8;
  }
}

.friend-option__body {
  flex: 1;
  min-width: 0;
}

.friend-option__name {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--cloud-text, #0f172a);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.friend-option__meta {
  font-size: 11.5px;
  color: var(--cloud-text-muted, #64748b);
  margin-top: 2px;
}

/* 设备多选项 */
.node-option {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--cloud-border, #e2e8f0);
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;

  &:hover:not(.node-option--disabled) {
    border-color: #cbd5e1;
    background: #f8fafc;
  }

  &--checked {
    border-color: var(--cloud-primary, #2563eb);
    background: rgba(37, 99, 235, 0.05);
  }

  &--disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.node-option__body {
  flex: 1;
  min-width: 0;
}

.node-option__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.node-option__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--cloud-text, #0f172a);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-option__tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 5px;
}

.node-option__extra {
  font-size: 11px;
  color: var(--cloud-text-muted, #64748b);
}

.mini-pill {
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  font-weight: 500;
  padding: 1px 7px;
  border-radius: 999px;

  &--ok {
    background: rgba(16, 185, 129, 0.12);
    color: #047857;
  }

  &--brand {
    background: rgba(37, 99, 235, 0.1);
    color: #2563eb;
  }

  &--warn {
    background: rgba(245, 158, 11, 0.14);
    color: #b45309;
  }

  &--danger {
    background: rgba(239, 68, 68, 0.12);
    color: #b91c1c;
  }

  &--muted {
    background: #f1f5f9;
    color: #64748b;
  }
}

/* 组合预览 */
.pairs-preview {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pair-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 999px;

  &--ok {
    background: rgba(37, 99, 235, 0.08);
    color: #1d4ed8;
  }

  &--skip {
    background: #f1f5f9;
    color: #64748b;
  }
}

.pair-chip__drv {
  font-size: 10.5px;
  font-weight: 600;
  padding: 0 5px;
  border-radius: 4px;
  background: rgba(37, 99, 235, 0.12);
}

.pair-chip__reason {
  font-size: 11px;
}

/* 深色模式适配 */
.body--dark {
  .route-guide,
  .selector-panel,
  .submit-panel {
    background: var(--cloud-surface, #1e293b);
    border-color: var(--cloud-border, #334155);
  }

  .friend-option,
  .node-option {
    border-color: #334155;

    &:hover:not(.node-option--disabled) {
      background: rgba(15, 23, 42, 0.4);
    }
  }

  .mini-pill--muted,
  .pair-chip--skip {
    background: #334155;
    color: #cbd5e1;
  }
}
</style>
