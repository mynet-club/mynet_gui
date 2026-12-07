<template>
  <section class="ui-card utc-accel-card">
    <div class="ui-table-toolbar">
      <div>
        <div class="card-title">设备加速准入（云端开关）</div>
        <div class="card-desc">
          控制云端策略与配额放行；设备实际加速需该设备本地开关同时开启。
        </div>
      </div>

      <div class="toolbar-actions">
        <slot name="toolbarActions" />
        <button
          type="button"
          class="ui-btn ui-btn--ghost ui-btn--sm"
          :disabled="loading"
          @click="load"
        >
          <q-icon name="refresh" size="16px" :class="{ 'spin-anim': loading }" />
          <span>刷新</span>
        </button>
      </div>
    </div>

    <div v-if="actionError || error || hasPending" class="card-notices">
      <AppNoticeBanner
        v-if="actionError"
        tone="err"
        :message="actionError"
        dismissible
        @dismiss="actionError = ''"
      />
      <AppNoticeBanner
        v-else-if="error"
        tone="err"
        :message="error"
      >
        <template #actions>
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="load">重试</button>
        </template>
      </AppNoticeBanner>
      <AppNoticeBanner
        v-else-if="hasPending"
        tone="info"
        message="「云端已放行」表示策略与配额已允许加速；设备本地同时开启并产生连接后将转为「加速运行中」。"
      />
    </div>

    <table v-if="!error" class="ui-table">
      <thead>
        <tr>
          <th>设备名称</th>
          <th>设备编号</th>
          <th>加速状态</th>
          <th>更新时间</th>
          <th class="col-actions">云端准入</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.transport_id">
          <td>
            <div class="dev-name">{{ deviceTitleOf(row) }}</div>
            <div v-if="deviceIpOf(row)" class="dev-sub ui-mono">{{ deviceIpOf(row) }}</div>
          </td>
          <td class="ui-mono dev-id">{{ row.transport_id }}</td>
          <td>
            <span class="ui-pill" :class="pillClassOf(row)">
              <span v-if="showOkDot(row)" class="ui-dot ui-dot--ok" />
              {{ metaOf(row).label }}
            </span>
            <div v-if="gateOf(row).blocked" class="dev-note" :class="gateOf(row).tone === 'err' ? 'is-err' : 'is-warn'">
              {{ gateOf(row).reason }}
              <span v-if="gateOf(row).actionHint"> · {{ gateOf(row).actionHint }}</span>
            </div>
            <div v-else-if="row.observed_detail" class="dev-note">
              {{ row.observed_detail }}
            </div>
          </td>
          <td class="dev-time">{{ row.updated_at ? formatUtcTime(row.updated_at) : '—' }}</td>
          <td class="col-actions">
            <q-toggle
              :model-value="row.desired_enabled"
              class="ui-accent-toggle"
              dense
              :disable="row.saving"
              :aria-label="t('utcAcceleration.toggleAria', { transport: deviceTitleOf(row) })"
              @update:model-value="(value: boolean) => onToggleRequest(row, value)"
            />
          </td>
        </tr>
        <tr v-if="!loading && rows.length === 0">
          <td colspan="5" class="empty-cell">
            暂无已接入的设备。在目标机器安装并登录 MyNet 后，设备会自动出现在这里。
          </td>
        </tr>
        <tr v-if="loading && rows.length === 0">
          <td colspan="5" class="empty-cell">正在加载设备加速状态…</td>
        </tr>
      </tbody>
    </table>

    <!-- 统一 420px 高危确认弹窗 -->
    <AppConfirmDialog
      v-model="confirmOpen"
      title="确认关闭云端加速准入？"
      :message="pendingDisableRow ? `关闭后「${deviceTitleOf(pendingDisableRow)}」将不再使用 UTC 加速，网络抖动时可能影响直连体验。` : ''"
      confirm-text="确认关闭"
      :danger="true"
      @confirm="confirmDisable"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import AppNoticeBanner from '../ui/AppNoticeBanner.vue'
import AppConfirmDialog from '../ui/AppConfirmDialog.vue'
import { describeUtcError, utcService } from '../../services/utc/utcService'
import type { UtcAccelerationItem } from '../../types/utc'
import { accelerationState, formatUtcTime, type UtcAccelerationState } from '../../utils/utcFormat'
import { resolveCapabilityGate } from '../../utils/capabilityGate'

export interface DeviceDisplayInfo {
  name: string
  vpnIp?: string
}

const props = withDefaults(defineProps<{
  deviceMap?: Record<string, DeviceDisplayInfo>
}>(), {
  deviceMap: () => ({})
})

const emit = defineEmits<{
  updated: []
}>()

type Row = UtcAccelerationItem & { saving: boolean }

const STATE_LABEL: Record<UtcAccelerationState, string> = {
  applied: '加速运行中',
  pending: '云端已放行',
  disabled: '已关闭'
}

const { t } = useI18n()
const $q = useQuasar()

const loading = ref(false)
const error = ref('')
const actionError = ref('')
const rows = ref<Row[]>([])
const confirmOpen = ref(false)
const pendingDisableRow = ref<Row | null>(null)

const hasPending = computed(() =>
  rows.value.some((row) => !gateOf(row).blocked && accelerationState(row.desired_enabled, row.observed_state) === 'pending')
)

function deviceTitleOf(row: Row): string {
  return props.deviceMap[row.transport_id]?.name || `设备 ${row.transport_id.slice(-6)}`
}

function deviceIpOf(row: Row): string {
  return props.deviceMap[row.transport_id]?.vpnIp || ''
}

function gateOf(row: Row) {
  return resolveCapabilityGate(row)
}

function metaOf(row: Row): { label: string } {
  const gate = gateOf(row)
  if (gate.blocked) return { label: gate.chipLabel }
  return { label: STATE_LABEL[accelerationState(row.desired_enabled, row.observed_state)] }
}

function showOkDot(row: Row): boolean {
  if (gateOf(row).blocked) return false
  return accelerationState(row.desired_enabled, row.observed_state) === 'applied'
}

function pillClassOf(row: Row): string {
  const gate = gateOf(row)
  if (gate.blocked) return gate.tone === 'err' ? 'ui-pill--err' : 'ui-pill--warn'
  const st = accelerationState(row.desired_enabled, row.observed_state)
  if (st === 'applied') return 'ui-pill--ok'
  if (st === 'pending') return 'ui-pill--brand'
  return 'ui-pill--muted'
}

function isUnauthorized(e: unknown): boolean {
  const status = (e as { response?: { status?: number } })?.response?.status
  return status === 401 || status === 403
}

function onToggleRequest(row: Row, next: boolean) {
  if (row.saving) return
  if (!next) {
    pendingDisableRow.value = row
    confirmOpen.value = true
    return
  }
  void applyToggle(row, true)
}

async function confirmDisable() {
  const row = pendingDisableRow.value
  confirmOpen.value = false
  pendingDisableRow.value = null
  if (row) {
    await applyToggle(row, false)
  }
}

async function applyToggle(row: Row, next: boolean): Promise<void> {
  const previous = row.desired_enabled
  row.desired_enabled = next
  row.saving = true
  actionError.value = ''
  try {
    const updated = await utcService.setAcceleration(row.transport_id, next)
    Object.assign(row, updated, { saving: false })
    emit('updated')
    $q.notify({
      type: next ? 'positive' : 'warning',
      message: next ? `已放行「${deviceTitleOf(row)}」加速` : `已关闭「${deviceTitleOf(row)}」加速`,
      timeout: 2200,
      position: 'bottom'
    })
  } catch (e) {
    row.desired_enabled = previous
    row.saving = false
    const base = next ? '开启加速失败：' : '关闭加速失败：'
    const reason = isUnauthorized(e) ? '无权限修改该设备' : describeUtcError(e)
    actionError.value = `${base}${reason}`
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  actionError.value = ''
  try {
    const data = await utcService.getAcceleration()
    rows.value = data.items.map((item) => ({ ...item, saving: false }))
  } catch (e) {
    rows.value = []
    error.value = isUnauthorized(e) ? '无权限查看加速状态，请确认登录账号。' : describeUtcError(e)
  } finally {
    loading.value = false
  }
}

onMounted(load)

defineExpose({ reload: load })
</script>

<style lang="scss" scoped>
.card-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.card-desc {
  font-size: 12px;
  color: var(--ui-text-muted);
  margin-top: 2px;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.card-notices {
  padding: 12px 16px 0;

  :deep(.app-notice-banner) {
    margin-bottom: 12px;
  }
}

.dev-name {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.dev-sub,
.dev-id {
  font-size: 12px;
  color: var(--ui-text-muted);
  margin-top: 2px;
}

.dev-note {
  font-size: 11.5px;
  color: var(--ui-text-muted);
  margin-top: 3px;

  &.is-err { color: var(--ui-err-text); }
  &.is-warn { color: var(--ui-warn-text); }
}

.dev-time {
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.empty-cell {
  text-align: center !important;
  color: var(--ui-text-muted);
  padding: 28px 20px !important;
}

.spin-anim {
  animation: uiSpin 0.9s linear infinite;
}

@keyframes uiSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>
