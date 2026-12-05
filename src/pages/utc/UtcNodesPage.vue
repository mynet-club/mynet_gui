<template>
  <ZoneWorkspaceShell active-tab="acceleration">
    <template #headerActions>
      <q-btn
        dense
        no-caps
        class="btn-ghost"
        icon="refresh"
        label="刷新"
        :loading="loading"
        @click="load"
      />
    </template>

    <!-- 一级功能切换：UTC 网络加速 | 服务与出口 -->
    <div class="row items-center justify-between q-gutter-sm q-mb-md">
      <div class="sub-segment-bar">
        <button type="button" class="sub-segment-btn sub-segment-btn--active">
          <q-icon name="speed" size="16px" />
          <span>网络加速</span>
        </button>
        <button
          type="button"
          class="sub-segment-btn"
          @click="router.push('/cloud/services')"
        >
          <q-icon name="apps" size="16px" />
          <span>服务与出口</span>
        </button>
      </div>

      <!-- 页内视角切换：我的加速 | 共享中转赚额度 -->
      <q-btn-toggle
        v-model="activeView"
        no-caps
        unelevated
        rounded
        toggle-color="primary"
        color="grey-2"
        text-color="grey-8"
        :options="[
          { label: '我的加速', value: 'accel', icon: 'bolt' },
          { label: '共享中转赚额度', value: 'relay', icon: 'volunteer_activism' }
        ]"
      />
    </div>

    <MynetErrorPanel
      v-if="error"
      :message="error"
      retryable
      @retry="load"
    />

    <!-- 视角 1：我的加速（给自己的设备开加速 + 看剩余流量） -->
    <template v-else-if="activeView === 'accel'">
      <div class="row q-col-gutter-md q-mb-md">
        <div class="col-12 col-sm-4">
          <MynetMetricCard
            label="已接入设备"
            :value="String(transports.length)"
            sub="支持 UTC 加速的在线/已绑定设备"
          />
        </div>
        <div class="col-12 col-sm-4">
          <MynetMetricCard
            label="加速已开启"
            :value="`${accelerationEnabled} / ${accelerationTotal}`"
            sub="按设备独立控制"
            :tone="accelerationEnabled > 0 ? 'ok' : 'default'"
          />
        </div>
        <div class="col-12 col-sm-4">
          <MynetMetricCard
            label="本期已用流量"
            :value="formatBytes(usageTotals.used_bytes)"
            :sub="usageTotals.quota_bytes > 0 ? `总配额 ${formatBytes(usageTotals.quota_bytes)}（剩余 ${formatBytes(usageTotals.remaining_bytes)}）` : '暂未分配加速配额'"
          />
        </div>
      </div>

      <!-- 总配额进度条（人类一眼看懂） -->
      <q-card v-if="usageTotals.quota_bytes > 0" flat bordered class="q-mb-md">
        <q-card-section class="q-py-sm">
          <div class="row items-center justify-between q-mb-xs">
            <span class="text-body2 text-weight-medium">本期加速流量配额</span>
            <span class="text-caption text-grey-8">
              已用 {{ formatBytes(usageTotals.used_bytes) }} / 共 {{ formatBytes(usageTotals.quota_bytes) }}
              （{{ overallUsagePercent }}%）
            </span>
          </div>
          <q-linear-progress
            :value="overallUsagePercent / 100"
            rounded
            size="10px"
            :color="overallUsagePercent > 85 ? 'warning' : 'primary'"
            track-color="grey-3"
          />
        </q-card-section>
      </q-card>

      <!-- 设备加速开关列表（用设备名称展示） -->
      <UtcAccelerationPanel ref="accelPanelRef" :device-map="deviceMap" @updated="load" />

      <!-- 工程明细收进高级折叠，日常不打扰用户 -->
      <q-expansion-item
        flat
        bordered
        class="bg-white rounded-borders"
        icon="tune"
        label="高级：设备证书绑定与分链路用量明细"
        caption="手动登记设备证书或排查单条加速通道时展开"
      >
        <q-separator />
        <q-card-section>
          <div class="row items-center justify-between q-mb-sm">
            <div class="text-subtitle2">已绑定证书的设备</div>
            <q-btn
              outline
              dense
              no-caps
              size="sm"
              color="primary"
              icon="add"
              label="手动绑定设备"
              @click="openRegister"
            />
          </div>
          <q-table
            :rows="transports"
            :columns="transportColumns"
            row-key="transport_id"
            dense
            flat
            :pagination="{ rowsPerPage: 10 }"
            no-data-label="暂无已绑定证书的设备"
          >
            <template #body-cell-device_name="cellProps">
              <q-td :props="cellProps">
                <span class="text-weight-medium">
                  {{ deviceMap[cellProps.row.transport_id]?.name || `设备 ${cellProps.row.transport_id.slice(-6)}` }}
                </span>
              </q-td>
            </template>
            <template #body-cell-spki_sha256="cellProps">
              <q-td :props="cellProps">
                <span class="mono" :title="cellProps.row.spki_sha256">{{ shortSpki(cellProps.row.spki_sha256) }}</span>
              </q-td>
            </template>
            <template #body-cell-registered_at="cellProps">
              <q-td :props="cellProps">{{ formatUtcTime(cellProps.row.registered_at) }}</q-td>
            </template>
          </q-table>

          <q-separator class="q-my-md" />
          <div class="text-subtitle2 q-mb-xs">分链路流量切片明细</div>
          <div v-if="usage.length === 0" class="text-caption text-grey-7">
            暂无分链路流量切片（开启加速并产生流量后自动统计）。
          </div>
          <div v-else class="q-gutter-sm">
            <div v-for="row in usage" :key="`${row.transport_id}-${row.pair_id}-${row.side}-${row.direction}`">
              <div class="row items-center q-mb-xs text-caption">
                <span class="text-weight-medium">
                  {{ deviceMap[row.transport_id]?.name || row.transport_id }}
                </span>
                <q-chip dense size="sm" class="q-ml-sm">通道 #{{ row.pair_id }}</q-chip>
                <q-chip dense size="sm">{{ sideLabel(row.side) }}</q-chip>
                <q-chip dense size="sm">{{ row.direction }}</q-chip>
                <q-space />
                <span class="text-grey-8">
                  {{ formatBytes(row.used_bytes) }} / {{ formatBytes(row.quota_bytes) }}
                </span>
              </div>
              <q-linear-progress
                :value="usagePercent(row.used_bytes, row.quota_bytes) / 100"
                rounded
                size="6px"
                color="primary"
                track-color="grey-3"
              />
            </div>
          </div>
        </q-card-section>
      </q-expansion-item>
    </template>

    <!-- 视角 2：共享中转赚额度 -->
    <template v-else>
      <PersonalRelayPanel :candidate-nodes="relayCandidates" />
    </template>

    <!-- 手动绑定设备证书弹窗（支持下拉选已有设备） -->
    <q-dialog v-model="registerOpen">
      <q-card style="min-width: 440px; max-width: 94vw">
        <q-card-section class="text-subtitle1 text-weight-semibold">手动绑定设备 UTC 证书</q-card-section>
        <q-card-section class="q-gutter-sm">
          <div class="text-caption text-grey-7">
            通常客户端安装后会自动完成登记，仅在手动迁移或调试设备时需要在此补绑。
          </div>
          <q-select
            v-if="cloudNodes.length > 0"
            v-model="selectedCloudNodeId"
            :options="cloudNodes.map((n) => ({ label: `${n.node_name} (${n.vpn_ip || n.node_id})`, value: n.node_id }))"
            emit-value
            map-options
            dense
            outlined
            label="选择我的设备（自动带入 ID）"
            @update:model-value="onSelectCloudNode"
          />
          <q-input
            v-model="draft.transportId"
            dense
            outlined
            label="设备号（transport_id，通常与 node_id 相同）"
          />
          <q-input v-model="draft.nodeId" dense outlined label="关联节点 ID（可选）" />
          <q-input
            v-model="draft.spki"
            dense
            outlined
            label="UTC 证书指纹（SPKI SHA-256，64 位十六进制）"
          />
          <div v-if="registerError" class="text-negative text-caption">{{ registerError }}</div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="取消" v-close-popup />
          <q-btn
            color="primary"
            unelevated
            label="确认绑定"
            :loading="registering"
            @click="submitRegister"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </ZoneWorkspaceShell>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import ZoneWorkspaceShell from '../../components/zone/ZoneWorkspaceShell.vue'
import MynetMetricCard from '../../components/mynet/MynetMetricCard.vue'
import MynetErrorPanel from '../../components/mynet/MynetErrorPanel.vue'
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

const router = useRouter()
const activeView = ref<'accel' | 'relay'>('accel')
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
      ...(node.vpn_ip ? { vpnIp: node.vpn_ip } : {}),
    }
  }
  for (const tr of transports.value) {
    const matched = (tr.node_id ? byNodeId.get(String(tr.node_id)) : undefined) ?? byNodeId.get(String(tr.transport_id))
    if (matched) {
      map[tr.transport_id] = {
        name: matched.node_name,
        ...(matched.vpn_ip ? { vpnIp: matched.vpn_ip } : {}),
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
        ...(spki ? { spki } : {}),
      }
    })
    .filter((n) => Number.isFinite(n.nodeId) && n.nodeId > 0)
})

const accelerationTotal = computed(() => acceleration.value.length)
const accelerationEnabled = computed(() => acceleration.value.filter((row) => row.desired_enabled).length)
const overallUsagePercent = computed(() => usagePercent(usageTotals.value.used_bytes, usageTotals.value.quota_bytes))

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
  draft.value.nodeId = nodeId
  if (!draft.value.transportId) {
    draft.value.transportId = nodeId
  }
}

async function submitRegister(): Promise<void> {
  registerError.value = ''
  const transportId = draft.value.transportId.trim()
  const nodeId = draft.value.nodeId.trim()
  const spki = draft.value.spki.trim().toLowerCase()
  if (!/^[1-9][0-9]{0,19}$/.test(transportId)) {
    registerError.value = '设备号必须是正整数'
    return
  }
  if (nodeId && !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(nodeId)) {
    registerError.value = 'node_id 含非法字符'
    return
  }
  if (!/^[a-f0-9]{64}$/.test(spki)) {
    registerError.value = 'SPKI 必须是 64 位十六进制'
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
    await load()
  } catch (e) {
    registerError.value = describeUtcError(e)
  } finally {
    registering.value = false
  }
}

const transportColumns = [
  { name: 'device_name', label: '设备名称', field: 'transport_id', align: 'left' as const },
  { name: 'transport_id', label: '设备号 (transport_id)', field: 'transport_id', align: 'left' as const },
  { name: 'spki_sha256', label: '证书指纹 (SPKI)', field: 'spki_sha256', align: 'left' as const },
  { name: 'registered_at', label: '绑定时间', field: 'registered_at', align: 'left' as const }
]

function shortSpki(value: string): string {
  if (!value) return '—'
  return `${value.slice(0, 12)}…${value.slice(-8)}`
}

async function loadCloudNodes(): Promise<void> {
  try {
    const resp = await nodeService.getNodes({ per_page: 100 })
    const rawList = (resp as unknown as { data?: { nodes?: { data?: unknown[] } | unknown[] } })?.data?.nodes
    const arr = Array.isArray(rawList)
      ? rawList
      : Array.isArray((rawList as { data?: unknown[] } | undefined)?.data)
        ? (rawList as { data: unknown[] }).data
        : []
    cloudNodes.value = arr
      .map((item) => {
        const rec = item as Record<string, unknown>
        const id = String(rec.node_id ?? rec.id ?? '')
        const name = String(rec.node_name ?? rec.name ?? `设备 ${id.slice(-6)}`)
        const vpnIp = typeof rec.vpn_ip === 'string' && rec.vpn_ip ? rec.vpn_ip : undefined
        return { node_id: id, node_name: name, ...(vpnIp ? { vpn_ip: vpnIp } : {}) }
      })
      .filter((n) => n.node_id !== '')
  } catch {
    cloudNodes.value = []
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [list, usageList, accelerationList] = await Promise.all([
      utcService.listTransports(),
      utcService.listUsage(),
      utcService.getAcceleration(),
      loadCloudNodes(),
    ])
    transports.value = list.transports
    usage.value = usageList.items
    usageTotals.value = usageList.totals
    acceleration.value = accelerationList.items
    accelPanelRef.value?.reload()
  } catch (e) {
    error.value = describeUtcError(e)
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<style lang="scss" scoped>
.sub-segment-bar {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border-radius: 11px;
  background: var(--cloud-surface, #ffffff);
  border: 1px solid var(--cloud-border, #e2e8f0);
}

.sub-segment-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--cloud-text-secondary, #475569);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover {
    color: var(--cloud-text, #0f172a);
  }

  &--active {
    background: var(--cloud-primary-soft, #eff6ff);
    color: var(--cloud-primary, #2563eb);
    font-weight: 600;
  }
}

.mono {
  font-family: var(--cloud-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
}

.body--dark {
  .sub-segment-btn--active {
    background: rgba(59, 130, 246, 0.2);
    color: #93c5fd;
  }
}
</style>
