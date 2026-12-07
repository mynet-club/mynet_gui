<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell">
      <!-- 第 0 层：统一页头（3 个平级视角：我的加速 | 共享中转 | 证书与用量，彻底消除弹窗套弹窗） -->
      <AppPageHeader
        title="网络加速与服务"
        subtitle="管理当前网络区的设备 UTC 加速准入、个人加密中转共享、设备证书与分通道用量。"
        :badge="`${accelerationEnabled} / ${accelerationTotal} 台已开启`"
        :badge-tone="accelerationEnabled > 0 ? 'brand' : 'muted'"
      >
        <template #actions>
          <div class="ui-segmented" role="tablist">
            <button
              type="button"
              role="tab"
              :class="{ 'is-active': activeView === 'accel' }"
              @click="activeView = 'accel'"
            >
              我的加速
            </button>
            <button
              type="button"
              role="tab"
              :class="{ 'is-active': activeView === 'relay' }"
              @click="activeView = 'relay'"
            >
              共享中转
            </button>
            <button
              type="button"
              role="tab"
              :class="{ 'is-active': activeView === 'certs' }"
              @click="activeView = 'certs'"
            >
              证书与用量
            </button>
          </div>
          <router-link to="/cloud/services" class="ui-btn ui-btn--outline ui-btn--sm">
            <q-icon name="apps" size="15px" />
            <span>服务与出口</span>
          </router-link>
          <button
            type="button"
            class="ui-btn ui-btn--ghost ui-btn--sm"
            aria-label="加速说明"
            @click="guideOpen = true"
          >
            <q-icon name="help_outline" size="17px" />
          </button>
        </template>
      </AppPageHeader>

      <AppNoticeBanner v-if="error" tone="err" :message="error">
        <template #actions>
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="handleManualRefresh">
            重试
          </button>
        </template>
      </AppNoticeBanner>

      <!-- ==================== 视角 1：我的加速 ==================== -->
      <template v-if="activeView === 'accel'">
        <div class="utc-kpi-grid">
          <div class="ui-card utc-kpi-card">
            <div class="utc-kpi-label">已接入设备</div>
            <div class="utc-kpi-val">{{ transports.length }}</div>
            <div class="utc-kpi-sub">已绑定加速证书的设备</div>
          </div>

          <div class="ui-card utc-kpi-card">
            <div class="utc-kpi-label">加速已开启</div>
            <div class="utc-kpi-val">{{ accelerationEnabled }} / {{ accelerationTotal }}</div>
            <div class="utc-kpi-sub">
              <span class="utc-dot-inline">
                <span class="ui-dot" :class="accelerationEnabled > 0 ? 'ui-dot--ok' : 'ui-dot--muted'" />
                按设备独立控制准入
              </span>
            </div>
          </div>

          <div class="ui-card utc-kpi-card">
            <div class="utc-kpi-head">
              <span class="utc-kpi-label">本期加速配额</span>
              <span v-if="usageTotals.quota_bytes > 0" class="utc-quota-pct" :class="{ 'is-warn': isQuotaHigh }">
                {{ overallUsagePercent }}%
              </span>
            </div>
            <div class="utc-kpi-val-row">
              <span class="utc-kpi-val">{{ formatBytes(usageTotals.used_bytes) }}</span>
              <span class="utc-kpi-sub">
                <template v-if="usageTotals.quota_bytes > 0">
                  / {{ formatBytes(usageTotals.quota_bytes) }}（剩 {{ formatBytes(usageTotals.remaining_bytes) }}）
                </template>
                <template v-else>暂未分配配额</template>
              </span>
            </div>
            <q-linear-progress
              v-if="usageTotals.quota_bytes > 0"
              :value="overallUsagePercent / 100"
              rounded
              size="5px"
              :color="isQuotaHigh ? 'warning' : 'primary'"
              track-color="grey-3"
              class="q-mt-xs"
            />
          </div>
        </div>

        <UtcAccelerationPanel
          ref="accelPanelRef"
          :device-map="deviceMap"
          @updated="refreshSummaryOnly"
        />
      </template>

      <!-- ==================== 视角 2：共享中转 ==================== -->
      <template v-else-if="activeView === 'relay'">
        <PersonalRelayPanel :candidate-nodes="relayCandidates" />
      </template>

      <!-- ==================== 视角 3：证书与用量（平铺第 1 层白卡，彻底告别弹窗套弹窗） ==================== -->
      <template v-else>
        <section class="ui-card utc-flat-card">
          <div class="ui-table-toolbar">
            <div>
              <div class="utc-card-title">设备证书绑定（{{ transports.length }}）</div>
              <div class="utc-card-sub">客户端安装登录后会自动登记证书，仅在手动迁移或排查时补绑</div>
            </div>
            <div class="utc-toolbar-actions">
              <button
                type="button"
                class="ui-btn ui-btn--outline ui-btn--sm"
                :disabled="loading"
                @click="handleManualRefresh"
              >
                <q-spinner v-if="loading" size="13px" />
                <q-icon v-else name="refresh" size="15px" />
                <span>刷新</span>
              </button>
              <button
                type="button"
                class="ui-btn ui-btn--primary ui-btn--sm"
                @click="openRegister"
              >
                <q-icon name="add" size="15px" />
                <span>手动绑定设备</span>
              </button>
            </div>
          </div>

          <div class="utc-table-wrap">
            <table class="ui-table">
              <thead>
                <tr>
                  <th>设备名称</th>
                  <th>设备编号</th>
                  <th>证书指纹</th>
                  <th>绑定时间</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="tr in transports" :key="tr.transport_id">
                  <td class="text-weight-medium">
                    {{ deviceMap[tr.transport_id]?.name || `设备 ${tr.transport_id.slice(-6)}` }}
                  </td>
                  <td class="ui-mono">{{ tr.transport_id }}</td>
                  <td class="ui-mono" :title="tr.spki_sha256">{{ shortSpki(tr.spki_sha256) }}</td>
                  <td class="ui-mono utc-muted">{{ formatUtcTime(tr.registered_at) }}</td>
                </tr>
                <tr v-if="transports.length === 0">
                  <td colspan="4" class="empty-cell">暂无已绑定证书的设备</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="ui-card utc-flat-card">
          <div class="ui-table-toolbar">
            <div>
              <div class="utc-card-title">分通道流量明细（{{ usage.length }}）</div>
              <div class="utc-card-sub">按设备与单条加速通道展示本期已用流量与配额占比</div>
            </div>
            <span class="ui-pill ui-pill--muted ui-mono">
              已用 {{ formatBytes(usageTotals.used_bytes) }}
              <template v-if="usageTotals.quota_bytes > 0">
                / {{ formatBytes(usageTotals.quota_bytes) }}
              </template>
            </span>
          </div>

          <div class="utc-table-wrap">
            <table v-if="usage.length > 0" class="ui-table">
              <thead>
                <tr>
                  <th>设备</th>
                  <th>通道</th>
                  <th>方向</th>
                  <th>已用 / 配额</th>
                  <th style="width: 180px">使用进度</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in usage"
                  :key="`${row.transport_id}-${row.pair_id}-${row.side}-${row.direction}`"
                >
                  <td class="text-weight-medium">
                    {{ deviceMap[row.transport_id]?.name || row.transport_id }}
                  </td>
                  <td class="ui-mono">#{{ row.pair_id }}</td>
                  <td>
                    <span class="ui-pill ui-pill--muted">{{ sideLabel(row.side) }} · {{ directionLabel(row.direction) }}</span>
                  </td>
                  <td class="ui-mono">
                    {{ formatBytes(row.used_bytes) }} / {{ formatBytes(row.quota_bytes) }}
                  </td>
                  <td>
                    <div class="utc-progress-cell">
                      <q-linear-progress
                        :value="usagePercent(row.used_bytes, row.quota_bytes) / 100"
                        rounded
                        size="5px"
                        color="primary"
                        track-color="grey-3"
                        class="col"
                      />
                      <span class="ui-mono utc-muted">{{ usagePercent(row.used_bytes, row.quota_bytes) }}%</span>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
            <div v-else class="empty-cell">
              暂无分通道流量明细（开启加速并产生流量后自动统计）。
            </div>
          </div>
        </section>
      </template>
    </div>

    <!-- 第 2 层：加速说明轻弹窗 -->
    <q-dialog v-model="guideOpen">
      <div class="utc-modal">
        <div class="utc-modal__head">
          <div>
            <h2 class="utc-modal__title">网络加速与个人中转说明</h2>
            <div class="utc-modal__sub">快速了解云端准入与带宽共享机制</div>
          </div>
          <button type="button" class="ui-btn ui-btn--ghost utc-modal__close" @click="guideOpen = false">
            <q-icon name="close" size="18px" />
          </button>
        </div>
        <div class="utc-modal__body guide-list">
          <div class="guide-item">
            <span class="guide-num">1</span>
            <div><strong>什么是网络加速</strong>：当跨运营商或复杂 NAT 导致直连丢包、延迟高时，系统通过加密高速通道自动优化传输；局域网或优质直连无需干预。</div>
          </div>
          <div class="guide-item">
            <span class="guide-num">2</span>
            <div><strong>按设备独立开关</strong>：在此页控制云端策略与配额放行，设备实际启用还需对应机器本地开关处于开启状态。</div>
          </div>
          <div class="guide-item">
            <span class="guide-num">3</span>
            <div><strong>共享中转赚额度（可选）</strong>：将闲置公网 / IPv6 设备设为个人中继，仅转发端到端密文（不解密、非上网代理），即可赚取额外加速额度。</div>
          </div>
        </div>
        <div class="utc-modal__foot">
          <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" @click="guideOpen = false">知道了</button>
        </div>
      </div>
    </q-dialog>

    <!-- 第 2 层：手动绑定设备证书 Modal（从主画布直接打开，无弹窗套弹窗） -->
    <q-dialog v-model="registerOpen">
      <div class="utc-modal">
        <div class="utc-modal__head">
          <div>
            <h2 class="utc-modal__title">手动绑定设备加速证书</h2>
            <div class="utc-modal__sub">通常客户端安装登录后会自动登记，仅在手动迁移或调试时补绑。</div>
          </div>
          <button type="button" class="ui-btn ui-btn--ghost utc-modal__close" @click="registerOpen = false">
            <q-icon name="close" size="18px" />
          </button>
        </div>
        <div class="utc-modal__body utc-form">
          <div v-if="cloudNodes.length > 0" class="utc-field">
            <label class="utc-field__label">快捷选择我的设备（自动带入编号）</label>
            <select
              class="utc-field__input"
              :value="selectedCloudNodeId || ''"
              @change="onSelectCloudNode(($event.target as HTMLSelectElement).value)"
            >
              <option value="">不自动带入（手动填写）</option>
              <option v-for="n in cloudNodes" :key="n.node_id" :value="n.node_id">
                {{ n.node_name }} ({{ n.vpn_ip || n.node_id }})
              </option>
            </select>
          </div>
          <div class="utc-field">
            <label class="utc-field__label">设备编号（通常与节点 ID 一致）</label>
            <input v-model="draft.transportId" type="text" class="utc-field__input ui-mono" placeholder="例如：1001" />
          </div>
          <div class="utc-field">
            <label class="utc-field__label">关联节点 ID（可选）</label>
            <input v-model="draft.nodeId" type="text" class="utc-field__input ui-mono" placeholder="留空则默认按设备编号关联" />
          </div>
          <div class="utc-field">
            <label class="utc-field__label">设备证书指纹（64 位十六进制 SPKI SHA-256）</label>
            <input v-model="draft.spki" type="text" class="utc-field__input ui-mono" placeholder="64 位 hex 指纹" />
          </div>
          <AppNoticeBanner v-if="registerError" tone="err" :message="registerError" />
        </div>
        <div class="utc-modal__foot">
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="registerOpen = false">取消</button>
          <button
            type="button"
            class="ui-btn ui-btn--primary ui-btn--sm"
            :disabled="registering"
            @click="submitRegister"
          >
            <q-spinner v-if="registering" size="14px" color="white" />
            <span>确认绑定</span>
          </button>
        </div>
      </div>
    </q-dialog>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppNoticeBanner from '../../components/ui/AppNoticeBanner.vue'
import UtcAccelerationPanel, { type DeviceDisplayInfo } from '../../components/utc/UtcAccelerationPanel.vue'
import PersonalRelayPanel, { type RelayCandidateNode } from '../../components/utc/PersonalRelayPanel.vue'
import { describeUtcError, utcService } from '../../services/utc/utcService'
import { nodeService } from '../../services/node/nodeService'
import type {
  UtcAccelerationItem,
  UtcTransport,
  UtcTransportDraft,
  UtcUsageRecord,
  UtcUsageTotals
} from '../../types/utc'
import { formatBytes, formatUtcTime, sideLabel, usagePercent } from '../../utils/utcFormat'

interface SimpleCloudNode {
  node_id: string
  node_name: string
  vpn_ip?: string
}

const QUOTA_WARN_THRESHOLD = 85

const activeView = ref<'accel' | 'relay' | 'certs'>('accel')
const guideOpen = ref(false)

const loading = ref(false)
const error = ref('')
const transports = ref<UtcTransport[]>([])
const usage = ref<UtcUsageRecord[]>([])
const usageTotals = ref<UtcUsageTotals>({
  quota_bytes: 0,
  used_bytes: 0,
  reserved_bytes: 0,
  uncertain_bytes: 0,
  remaining_bytes: 0,
  overage_bytes: 0
})
const acceleration = ref<UtcAccelerationItem[]>([])
const cloudNodes = ref<SimpleCloudNode[]>([])
const accelPanelRef = ref<InstanceType<typeof UtcAccelerationPanel> | null>(null)

const deviceMap = computed<Record<string, DeviceDisplayInfo>>(() => {
  const map: Record<string, DeviceDisplayInfo> = {}
  const byNodeId = new Map<string, SimpleCloudNode>()
  for (const node of cloudNodes.value) {
    byNodeId.set(String(node.node_id), node)
    map[String(node.node_id)] = {
      name: node.node_name,
      ...(node.vpn_ip ? { vpnIp: node.vpn_ip } : {})
    }
  }
  for (const tr of transports.value) {
    const matched = (tr.node_id ? byNodeId.get(String(tr.node_id)) : undefined) ?? byNodeId.get(String(tr.transport_id))
    if (matched) {
      map[tr.transport_id] = {
        name: matched.node_name,
        ...(matched.vpn_ip ? { vpnIp: matched.vpn_ip } : {})
      }
    }
  }
  return map
})

const relayCandidates = computed<RelayCandidateNode[]>(() => {
  const spkiByNode = new Map<string, string>()
  for (const tr of transports.value) {
    if (tr.spki_sha256) {
      if (tr.node_id) spkiByNode.set(String(tr.node_id), tr.spki_sha256)
      spkiByNode.set(String(tr.transport_id), tr.spki_sha256)
    }
  }
  return cloudNodes.value
    .map((n) => {
      const numId = Number(n.node_id)
      const spki = spkiByNode.get(String(n.node_id))
      return {
        nodeId: numId,
        label: n.vpn_ip ? `${n.node_name} (${n.vpn_ip})` : `${n.node_name} (#${n.node_id})`,
        ...(spki ? { spki } : {})
      }
    })
    .filter((n) => Number.isFinite(n.nodeId) && n.nodeId > 0)
})

const accelerationTotal = computed(() => acceleration.value.length)
const accelerationEnabled = computed(() => acceleration.value.filter((row) => row.desired_enabled).length)
const overallUsagePercent = computed(() => usagePercent(usageTotals.value.used_bytes, usageTotals.value.quota_bytes))
const isQuotaHigh = computed(() => overallUsagePercent.value >= QUOTA_WARN_THRESHOLD)

const registerOpen = ref(false)
const registering = ref(false)
const registerError = ref('')
const selectedCloudNodeId = ref<string | null>(null)
const draft = ref({ transportId: '', nodeId: '', spki: '' })

function openRegister(): void {
  registerError.value = ''
  selectedCloudNodeId.value = null
  draft.value = { transportId: '', nodeId: '', spki: '' }
  registerOpen.value = true
}

function onSelectCloudNode(nodeId: string): void {
  selectedCloudNodeId.value = nodeId || null
  if (!nodeId) return
  draft.value.nodeId = nodeId
  if (!draft.value.transportId) draft.value.transportId = nodeId
}

async function submitRegister(): Promise<void> {
  registerError.value = ''
  const transportId = draft.value.transportId.trim()
  const nodeId = draft.value.nodeId.trim()
  const spki = draft.value.spki.trim().toLowerCase()
  if (!/^[1-9][0-9]{0,19}$/.test(transportId)) {
    registerError.value = '设备编号必须是正整数'
    return
  }
  if (nodeId && !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(nodeId)) {
    registerError.value = '节点 ID 含非法字符'
    return
  }
  if (!/^[a-f0-9]{64}$/.test(spki)) {
    registerError.value = '设备证书指纹必须是 64 位十六进制字符'
    return
  }
  const payload: UtcTransportDraft = {
    transport_id: transportId,
    node_id: nodeId || null,
    spki_sha256: spki
  }
  registering.value = true
  try {
    await utcService.registerTransport(payload)
    registerOpen.value = false
    await handleManualRefresh()
  } catch (e) {
    registerError.value = describeUtcError(e)
  } finally {
    registering.value = false
  }
}

function shortSpki(value: string): string {
  if (!value) return '—'
  return `${value.slice(0, 12)}…${value.slice(-8)}`
}

function directionLabel(dir?: string): string {
  const s = String(dir || '').toLowerCase()
  if (s === 'up' || s === 'tx' || s === 'outbound') return '上行'
  if (s === 'down' || s === 'rx' || s === 'inbound') return '下行'
  return dir || '双向'
}

function formatVirtualIp(raw: unknown): string | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw <= 0xffffffff) {
    return [(raw >>> 24) & 255, (raw >>> 16) & 255, (raw >>> 8) & 255, raw & 255].join('.')
  }
  if (typeof raw === 'string' && raw.trim()) {
    const str = raw.trim()
    if (/^\d+$/.test(str)) {
      const n = Number(str)
      if (Number.isFinite(n) && n > 0 && n <= 0xffffffff) {
        return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
      }
      return undefined
    }
    return str
  }
  return undefined
}

async function loadCloudNodes(): Promise<void> {
  try {
    const resp = await nodeService.getNodes({ page: 1, per_page: 200 })
    const rawAny = resp as any
    const arr: unknown[] = Array.isArray(rawAny?.data?.nodes?.data)
      ? rawAny.data.nodes.data
      : Array.isArray(rawAny?.data?.nodes)
        ? rawAny.data.nodes
        : Array.isArray(rawAny?.data)
          ? rawAny.data
          : []
    cloudNodes.value = arr
      .map((item) => {
        const rec = item as Record<string, unknown>
        const id = String(rec.node_id ?? rec.id ?? '')
        const name = String(rec.node_name ?? rec.name ?? `设备 ${id.slice(-6)}`)
        const vpnIp = formatVirtualIp(rec.vpn_ip ?? rec.virtual_ip ?? rec.node_ip)
        return { node_id: id, node_name: name, ...(vpnIp ? { vpn_ip: vpnIp } : {}) }
      })
      .filter((n) => n.node_id !== '')
  } catch {
    cloudNodes.value = []
  }
}

async function refreshSummaryOnly(): Promise<void> {
  try {
    const [usageList, accelerationList] = await Promise.all([
      utcService.listUsage(),
      utcService.getAcceleration()
    ])
    usage.value = usageList.items
    usageTotals.value = usageList.totals
    acceleration.value = accelerationList.items
  } catch {
    // 子面板已有独立错误反馈
  }
}

async function load(reloadChild = false): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [list, usageList, accelerationList] = await Promise.all([
      utcService.listTransports(),
      utcService.listUsage(),
      utcService.getAcceleration(),
      loadCloudNodes()
    ])
    transports.value = list.transports
    usage.value = usageList.items
    usageTotals.value = usageList.totals
    acceleration.value = accelerationList.items
    if (reloadChild) {
      await accelPanelRef.value?.reload()
    }
  } catch (e) {
    error.value = describeUtcError(e)
  } finally {
    loading.value = false
  }
}

async function handleManualRefresh(): Promise<void> {
  await load(true)
}

onMounted(() => {
  void load(false)
})
</script>

<style lang="scss" scoped>
.cloud-page-pad {
  padding: 20px 24px 36px;
  background: var(--ui-bg-canvas);
}

.utc-kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 16px;
}

.utc-kpi-card {
  padding: 18px 20px;
  margin-bottom: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.utc-kpi-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.utc-kpi-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-muted);
}

.utc-kpi-val-row {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
}

.utc-kpi-val {
  font-size: 22px;
  font-weight: 700;
  color: var(--ui-text-primary);
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}

.utc-kpi-sub {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.utc-dot-inline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.utc-quota-pct {
  font-size: 12px;
  font-weight: 600;
  color: var(--ui-accent);

  &.is-warn {
    color: var(--ui-warn-text);
  }
}

.utc-flat-card {
  overflow: hidden;
}

.utc-card-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.utc-card-sub {
  font-size: 12px;
  color: var(--ui-text-muted);
  margin-top: 2px;
}

.utc-toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.utc-table-wrap {
  overflow-x: auto;
}

.utc-muted {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.utc-progress-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}

.utc-modal {
  width: 520px;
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

.utc-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.utc-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.utc-modal__sub {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.utc-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.utc-modal__body {
  padding: 16px 20px;
  overflow-y: auto;
  flex: 1;
}

.utc-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.utc-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.utc-field__label {
  display: block;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-secondary);
  margin-bottom: 5px;
}

.utc-field__input {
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

.guide-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.guide-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 13px;
  line-height: 1.55;
  color: var(--ui-text-secondary);

  strong {
    color: var(--ui-text-primary);
  }
}

.guide-num {
  width: 20px;
  height: 20px;
  border-radius: 999px;
  background: var(--ui-accent-soft);
  color: var(--ui-accent);
  font-size: 11.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 2px;
}

.empty-cell {
  text-align: center !important;
  color: var(--ui-text-muted);
  padding: 28px 16px !important;
  font-size: 13px;
}
</style>
