<template>
  <section class="ui-card personal-relay-card">
    <div class="ui-table-toolbar">
      <div>
        <div class="relay-head-row">
          <span class="card-title">个人加密中转共享</span>
          <span class="ui-pill ui-pill--brand">仅转发密文 · 不代理上网</span>
        </div>
        <div class="card-desc">
          自己与好友使用免费；加入公开共享可按 {{ ratioPercent }}% 折算比例赚取加速额度。
          <span v-if="items.length > 0" class="relay-stats">
            · 累计协助转发 <strong>{{ formatBytes(summary.total_raw_bytes) }}</strong> · 已赚取 <strong>{{ formatBytes(summary.total_credited_bytes) }}</strong>
          </span>
        </div>
      </div>

      <button
        type="button"
        class="ui-btn ui-btn--primary ui-btn--sm"
        @click="openWizard"
      >
        <q-icon name="add" size="16px" />
        <span>添加共享设备</span>
      </button>
    </div>

    <div v-if="error" class="card-notices">
      <AppNoticeBanner tone="err" :message="error" dismissible @dismiss="error = ''" />
    </div>

    <table class="ui-table">
      <thead>
        <tr>
          <th>共享设备</th>
          <th>接入地址与限速</th>
          <th>可见范围</th>
          <th>激励模式</th>
          <th>状态</th>
          <th class="col-actions">操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in items" :key="item.edge_id">
          <td>
            <div class="relay-name">{{ item.node_name || `设备 #${item.node_id}` }}</div>
            <div v-if="item.desktop_public_hint && item.visibility === 'public'" class="relay-hint">
              {{ item.desktop_public_hint }}
            </div>
          </td>
          <td class="ui-mono relay-meta">
            <div>{{ item.endpoint }}</div>
            <div class="relay-sub">限速 {{ item.bandwidth_mbps }} Mbps · 最多 {{ item.max_pairs }} 组连接</div>
          </td>
          <td>
            <span class="ui-pill ui-pill--muted">{{ visibilityLabel(item.visibility) }}</span>
          </td>
          <td>
            <span class="ui-pill" :class="item.billing_mode === 'free' ? 'ui-pill--muted' : 'ui-pill--brand'">
              {{ item.billing_mode === 'free' ? '0 计费' : `赚取 ${Math.round(item.credit_ratio * 100)}% 额度` }}
            </span>
          </td>
          <td>
            <span class="ui-pill" :class="item.enabled ? 'ui-pill--ok' : 'ui-pill--muted'">
              <span class="ui-dot" :class="item.enabled ? 'ui-dot--ok' : 'ui-dot--muted'" />
              {{ item.enabled ? '共享中' : '已暂停' }}
            </span>
          </td>
          <td class="col-actions">
            <div class="relay-actions">
              <q-toggle
                :model-value="item.enabled"
                class="ui-accent-toggle"
                dense
                :disable="busyEdgeId === item.edge_id"
                @update:model-value="(val: boolean) => toggleRelay(item, val)"
              />
              <button
                type="button"
                class="ui-btn ui-btn--danger-ghost ui-btn--sm"
                :disabled="busyEdgeId === item.edge_id"
                @click="askRevoke(item)"
              >
                移除
              </button>
            </div>
          </td>
        </tr>
        <tr v-if="!loading && items.length === 0">
          <td colspan="6" class="empty-cell">
            暂无共享中的设备。拥有公网 IPv6 或端口映射的路由器、Linux、Mac 或 Windows 均可一键加入。
          </td>
        </tr>
        <tr v-if="loading && items.length === 0">
          <td colspan="6" class="empty-cell">正在加载共享设备…</td>
        </tr>
      </tbody>
    </table>

    <!-- 第 2 层：添加共享设备向导 Modal（540px 标准居中 Modal） -->
    <q-dialog v-model="wizardOpen" persistent>
      <div class="relay-modal">
        <div class="relay-modal__head">
          <div>
            <h2 class="relay-modal__title">添加带宽共享设备</h2>
            <div class="relay-modal__sub">仅转发节点间密文，绝不用您的宽带访问公网网站。</div>
          </div>
          <button
            type="button"
            class="ui-btn ui-btn--ghost relay-modal__close"
            aria-label="关闭"
            @click="wizardOpen = false"
          >
            <q-icon name="close" size="18px" />
          </button>
        </div>

        <div class="relay-modal__body">
          <div class="step-label">1. 选择设备并填写外网接入地址</div>
          <div class="row q-col-gutter-sm q-mb-md">
            <div class="col-12">
              <q-select
                v-if="candidateNodes.length > 0"
                v-model="selectedCandidateId"
                :options="candidateNodes.map((n) => ({ label: n.label, value: n.nodeId }))"
                emit-value
                map-options
                dense
                outlined
                label="选择我的设备"
                @update:model-value="onSelectCandidate"
              />
              <q-input
                v-else
                v-model.number="form.nodeId"
                type="number"
                dense
                outlined
                label="设备节点 ID (node_id)"
              />
            </div>

            <div v-if="needsManualSpki" class="col-12">
              <q-input
                v-model="form.spki"
                dense
                outlined
                label="设备 UTC 证书指纹（64 位十六进制）"
              />
            </div>

            <div class="col-12 col-sm-6">
              <q-input
                v-model="form.ipv6Endpoint"
                dense
                outlined
                label="IPv6 直连地址"
                placeholder="[240e:...]:19447"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-input
                v-model="form.ipv4Endpoint"
                dense
                outlined
                label="IPv4 端口映射/域名"
                placeholder="home.ddns:19447"
              />
            </div>
          </div>

          <div class="step-label">2. 测试外网连通性（必填）</div>
          <div class="probe-row q-mb-md">
            <button
              type="button"
              class="ui-btn ui-btn--outline ui-btn--sm"
              :disabled="probing"
              @click="runProbe"
            >
              <q-spinner v-if="probing" size="13px" />
              <q-icon v-else name="network_check" size="16px" />
              <span>开始连通性测试</span>
            </button>
            <span
              v-if="probeResult"
              class="ui-pill"
              :class="probeResult.passed ? 'ui-pill--ok' : 'ui-pill--err'"
            >
              {{ probeResult.passed ? '测试通过，可以启用' : '未通过，至少需 IPv6 或 IPv4 之一可达' }}
            </span>
          </div>

          <div v-if="probeResult" class="probe-box q-mb-md">
            <div v-if="probeResult.ipv6">
              IPv6：<strong>{{ probeResult.ipv6.ok ? '通过' : '未通过' }}</strong>
              （{{ (probeResult.ipv6.tcp_ms ?? 0) + (probeResult.ipv6.tls_ms ?? 0) }} ms · 证书{{ probeResult.ipv6.pin_match ? '一致' : '不匹配' }}<span v-if="probeResult.ipv6.error"> · {{ probeResult.ipv6.error }}</span>）
            </div>
            <div v-if="probeResult.ipv4">
              IPv4：<strong>{{ probeResult.ipv4.ok ? '通过' : '未通过' }}</strong>
              （{{ (probeResult.ipv4.tcp_ms ?? 0) + (probeResult.ipv4.tls_ms ?? 0) }} ms · 证书{{ probeResult.ipv4.pin_match ? '一致' : '不匹配' }}<span v-if="probeResult.ipv4.error"> · {{ probeResult.ipv4.error }}</span>）
            </div>
          </div>

          <div class="step-label">3. 共享范围与上行带宽上限</div>
          <div class="ui-segmented full-width-seg q-mb-sm">
            <button
              type="button"
              :class="{ 'is-active': form.visibility === 'private' }"
              @click="form.visibility = 'private'"
            >
              仅自己（免费）
            </button>
            <button
              type="button"
              :class="{ 'is-active': form.visibility === 'friends' }"
              @click="form.visibility = 'friends'"
            >
              自己 + 好友
            </button>
            <button
              type="button"
              :class="{ 'is-active': form.visibility === 'public' }"
              @click="form.visibility = 'public'"
            >
              公开共享（赚 {{ ratioPercent }}%）
            </button>
          </div>

          <div v-if="form.visibility === 'public'" class="relay-warn-note q-mb-sm">
            公开共享建议用于长期在线设备；同一宽带出口最多加入 1 台公开共享设备。
          </div>

          <div class="bw-row">
            <span>最大占用上行带宽（不封顶总流量）</span>
            <strong>{{ form.bandwidthMbps }} Mbps</strong>
          </div>
          <q-slider v-model="form.bandwidthMbps" :min="1" :max="100" :step="1" color="primary" />

          <AppNoticeBanner
            v-if="conflictSelfEdgeId"
            tone="warn"
            message="当前宽带出口已有您名下的另一台公开共享设备，可一键切换为此设备（原设备将改为仅自己）。"
          />
          <AppNoticeBanner v-if="wizardError" tone="err" :message="wizardError" />
        </div>

        <div class="relay-modal__foot">
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="enrolling"
            @click="wizardOpen = false"
          >
            取消
          </button>
          <div class="relay-modal__actions">
            <button
              v-if="conflictSelfEdgeId"
              type="button"
              class="ui-btn ui-btn--outline ui-btn--sm"
              :disabled="enrolling"
              @click="submitEnroll(conflictSelfEdgeId)"
            >
              一键切换为此设备
            </button>
            <button
              type="button"
              class="ui-btn ui-btn--primary ui-btn--sm"
              :disabled="!probeResult?.passed || !probeResult?.probe_token || enrolling"
              @click="submitEnroll(null)"
            >
              <q-spinner v-if="enrolling" size="14px" color="white" />
              <span>确认启用</span>
            </button>
          </div>
        </div>
      </div>
    </q-dialog>

    <!-- 统一 420px 高危确认弹窗 -->
    <AppConfirmDialog
      v-model="revokeDialogOpen"
      title="确认移除个人中继？"
      :message="revokeTarget ? `移除中继设备「${revokeTarget.node_name || `设备 #${revokeTarget.node_id}`}」后，该设备将不再转发中转流量。` : ''"
      confirm-text="确认移除"
      :danger="true"
      :loading="busyEdgeId !== null"
      @confirm="confirmRevoke"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import AppNoticeBanner from '../ui/AppNoticeBanner.vue'
import AppConfirmDialog from '../ui/AppConfirmDialog.vue'
import { describeUtcError } from '../../services/utc/utcService'
import {
  personalRelayService,
  type PersonalRelayItem,
  type PersonalRelayProbeResponse,
  type PersonalRelayVisibility
} from '../../services/utc/personalRelayService'
import { formatBytes } from '../../utils/utcFormat'

export interface RelayCandidateNode {
  nodeId: number
  label: string
  spki?: string
}

const props = withDefaults(defineProps<{
  candidateNodes?: RelayCandidateNode[]
}>(), {
  candidateNodes: () => []
})

const $q = useQuasar()
const loading = ref(false)
const error = ref('')
const items = ref<PersonalRelayItem[]>([])
const busyEdgeId = ref<number | null>(null)
const defaultRatio = ref(0.25)
const summary = ref({ total_raw_bytes: 0, total_credited_bytes: 0 })

const ratioPercent = computed(() => Math.round(defaultRatio.value * 100))

const wizardOpen = ref(false)
const probing = ref(false)
const enrolling = ref(false)
const wizardError = ref('')
const conflictSelfEdgeId = ref<number | null>(null)
const probeResult = ref<PersonalRelayProbeResponse | null>(null)
const selectedCandidateId = ref<number | null>(null)

const revokeDialogOpen = ref(false)
const revokeTarget = ref<PersonalRelayItem | null>(null)

const form = ref({
  nodeId: 0,
  spki: '',
  ipv6Endpoint: '',
  ipv4Endpoint: '',
  visibility: 'private' as PersonalRelayVisibility,
  bandwidthMbps: 15,
  maxPairs: 8
})

const needsManualSpki = computed(() => {
  if (props.candidateNodes.length === 0) return true
  if (!selectedCandidateId.value) return false
  const found = props.candidateNodes.find((n) => n.nodeId === selectedCandidateId.value)
  return !found?.spki
})

function onSelectCandidate(nodeId: number): void {
  form.value.nodeId = nodeId
  const found = props.candidateNodes.find((n) => n.nodeId === nodeId)
  form.value.spki = found?.spki ?? ''
}

function visibilityLabel(v: PersonalRelayVisibility): string {
  if (v === 'public') return '公开共享'
  if (v === 'friends') return '自己 + 好友'
  return '仅自己'
}

function openWizard(): void {
  wizardError.value = ''
  conflictSelfEdgeId.value = null
  probeResult.value = null
  const first = props.candidateNodes[0]
  selectedCandidateId.value = first ? first.nodeId : null
  form.value = {
    nodeId: first ? first.nodeId : 0,
    spki: first?.spki ?? '',
    ipv6Endpoint: '',
    ipv4Endpoint: '',
    visibility: 'private',
    bandwidthMbps: 15,
    maxPairs: 8
  }
  wizardOpen.value = true
}

async function runProbe(): Promise<void> {
  wizardError.value = ''
  conflictSelfEdgeId.value = null
  probeResult.value = null
  if (!form.value.nodeId || form.value.nodeId <= 0) {
    wizardError.value = '请选择要共享的设备'
    return
  }
  const spki = form.value.spki.trim().toLowerCase()
  if (!/^[a-f0-9]{64}$/.test(spki)) {
    wizardError.value = '缺少有效的设备证书指纹（64 位十六进制）'
    return
  }
  if (!form.value.ipv6Endpoint.trim() && !form.value.ipv4Endpoint.trim()) {
    wizardError.value = '请至少填写 IPv6 直连地址或 IPv4 端口映射地址之一'
    return
  }
  probing.value = true
  try {
    const ipv6 = form.value.ipv6Endpoint.trim()
    const ipv4 = form.value.ipv4Endpoint.trim()
    probeResult.value = await personalRelayService.probe({
      node_id: form.value.nodeId,
      ...(ipv6 ? { ipv6_endpoint: ipv6 } : {}),
      ...(ipv4 ? { ipv4_endpoint: ipv4 } : {}),
      spki_sha256: spki
    })
  } catch (e) {
    wizardError.value = describeUtcError(e)
  } finally {
    probing.value = false
  }
}

async function submitEnroll(replaceEdgeId: number | null): Promise<void> {
  if (!probeResult.value?.passed || !probeResult.value.probe_token) return
  wizardError.value = ''
  enrolling.value = true
  try {
    await personalRelayService.enroll({
      node_id: form.value.nodeId,
      probe_token: probeResult.value.probe_token,
      visibility: form.value.visibility,
      bandwidth_mbps: form.value.bandwidthMbps,
      max_pairs: form.value.maxPairs,
      replace_existing_edge_id: replaceEdgeId
    })
    wizardOpen.value = false
    await load()
    $q.notify({ type: 'positive', message: '共享设备已启用', timeout: 2200, position: 'bottom' })
  } catch (e: unknown) {
    const err = e as { response?: { data?: { error_code?: string; errors?: { conflict_edge_id?: number } } } }
    if (err?.response?.data?.error_code === 'EXIT_CONFLICT_SELF') {
      conflictSelfEdgeId.value = err.response.data.errors?.conflict_edge_id ?? null
    }
    wizardError.value = describeUtcError(e)
  } finally {
    enrolling.value = false
  }
}

async function toggleRelay(item: PersonalRelayItem, enabled: boolean): Promise<void> {
  busyEdgeId.value = item.edge_id
  error.value = ''
  try {
    await personalRelayService.update(item.edge_id, { enabled })
    await load()
    $q.notify({
      type: enabled ? 'positive' : 'warning',
      message: enabled ? '共享中转已恢复' : '共享中转已暂停',
      timeout: 2200,
      position: 'bottom'
    })
  } catch (e) {
    error.value = describeUtcError(e)
  } finally {
    busyEdgeId.value = null
  }
}

function askRevoke(item: PersonalRelayItem): void {
  revokeTarget.value = item
  revokeDialogOpen.value = true
}

async function confirmRevoke(): Promise<void> {
  const item = revokeTarget.value
  if (!item) return
  busyEdgeId.value = item.edge_id
  error.value = ''
  try {
    await personalRelayService.revoke(item.edge_id)
    revokeDialogOpen.value = false
    revokeTarget.value = null
    await load()
    $q.notify({ type: 'warning', message: '中继设备已移除', timeout: 2200, position: 'bottom' })
  } catch (e) {
    error.value = describeUtcError(e)
  } finally {
    busyEdgeId.value = null
  }
}

watch(
  () => [form.value.nodeId, form.value.spki, form.value.ipv6Endpoint, form.value.ipv4Endpoint],
  () => {
    if (probeResult.value) probeResult.value = null
  }
)

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const res = await personalRelayService.list()
    items.value = res.items
    defaultRatio.value = res.defaults.public_credit_ratio
    summary.value = res.incentive_summary
  } catch (e) {
    error.value = describeUtcError(e)
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<style lang="scss" scoped>
.relay-head-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.card-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.card-desc {
  font-size: 12px;
  color: var(--ui-text-muted);
  margin-top: 3px;
}

.relay-stats strong {
  color: var(--ui-text-primary);
}

.card-notices {
  padding: 12px 16px 0;
}

.relay-name {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.relay-hint {
  font-size: 11.5px;
  color: var(--ui-warn-text);
  margin-top: 2px;
}

.relay-meta {
  font-size: 12.5px;
  color: var(--ui-text-primary);
}

.relay-sub {
  font-size: 11.5px;
  color: var(--ui-text-muted);
  margin-top: 2px;
}

.relay-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.empty-cell {
  text-align: center !important;
  color: var(--ui-text-muted);
  padding: 28px 20px !important;
}

.relay-modal {
  width: 560px;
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

.relay-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.relay-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.relay-modal__sub {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.relay-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.relay-modal__body {
  padding: 16px 20px;
  overflow-y: auto;
  flex: 1;
}

.step-label {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
  margin-bottom: 8px;
}

.probe-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.probe-box {
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
  font-size: 12px;
  line-height: 1.55;
  color: var(--ui-text-secondary);
}

.full-width-seg {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  width: 100%;
}

.relay-warn-note {
  font-size: 12px;
  color: var(--ui-warn-text);
}

.bw-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12.5px;
  color: var(--ui-text-secondary);
  margin-bottom: 4px;

  strong {
    color: var(--ui-text-primary);
  }
}

.relay-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.relay-modal__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
