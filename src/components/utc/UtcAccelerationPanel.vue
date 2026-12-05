<template>
  <q-card flat bordered class="utc-acceleration q-mb-md">
    <q-card-section class="row items-center q-pb-sm">
      <div>
        <div class="text-subtitle1 text-weight-semibold">设备加速开关</div>
        <div class="text-caption text-grey-7">
          开启后，跨网传输质量不佳时会自动通过 UTC TCP 隧道加速；默认开启，关闭前需确认。
        </div>
      </div>
      <q-space />
      <q-btn
        flat
        dense
        no-caps
        class="btn-ghost"
        icon="refresh"
        label="刷新"
        :loading="loading"
        @click="load"
      />
    </q-card-section>

    <q-banner
      v-if="hasPending"
      dense
      rounded
      class="utc-acceleration__notice q-mx-md q-mb-sm text-caption"
    >
      <template #avatar>
        <q-icon name="schedule" color="amber-9" />
      </template>
      部分设备正在等待网关同步最新策略，节点下次心跳后即会生效。
    </q-banner>

    <q-banner
      v-if="actionError"
      dense
      rounded
      class="utc-acceleration__error q-mx-md q-mb-sm"
    >
      <template #avatar>
        <q-icon name="error_outline" />
      </template>
      {{ actionError }}
      <template #action>
        <q-btn flat dense icon="close" :aria-label="t('common.cancel')" @click="actionError = ''" />
      </template>
    </q-banner>

    <MynetErrorPanel
      v-if="error"
      :message="error"
      retryable
      class="q-mx-md q-mb-md"
      @retry="load"
    />

    <q-banner
      v-else-if="!loading && rows.length === 0"
      dense
      rounded
      class="bg-grey-1 text-grey-8 q-mx-md q-mb-md"
    >
      <template #avatar>
        <q-icon name="devices" color="grey-6" />
      </template>
      暂无已接入的设备。在目标机器安装并登录 MyNet 后，设备会自动出现在这里。
    </q-banner>

    <q-list v-else separator>
      <q-item v-for="row in rows" :key="row.transport_id" class="q-py-sm">
        <q-item-section avatar>
          <q-avatar size="36px" :color="avatarColorOf(row)" text-color="white" icon="dns" />
        </q-item-section>
        <q-item-section>
          <q-item-label class="row items-center q-gutter-xs">
            <span class="text-weight-semibold">{{ deviceTitleOf(row) }}</span>
            <q-chip dense size="sm" :color="metaOf(row).color" text-color="white">
              {{ metaOf(row).label }}
            </q-chip>
          </q-item-label>
          <q-item-label caption class="q-mt-xs">
            <span v-if="deviceIpOf(row)" class="mono q-mr-sm">{{ deviceIpOf(row) }}</span>
            <span class="mono text-grey-6">设备号 {{ row.transport_id }}</span>
            <span v-if="row.updated_at" class="text-grey-6">
              · 更新于 {{ formatUtcTime(row.updated_at) }}
            </span>
          </q-item-label>
          <q-item-label
            v-if="gateOf(row).blocked"
            caption
            :class="gateOf(row).tone === 'err' ? 'text-negative' : 'text-warning'"
          >
            {{ gateOf(row).reason }}
            <span v-if="gateOf(row).actionHint" class="text-grey-7"> · {{ gateOf(row).actionHint }}</span>
          </q-item-label>
          <q-item-label v-else-if="row.observed_detail" caption class="text-grey-6">
            {{ row.observed_detail }}
          </q-item-label>
        </q-item-section>
        <q-item-section side>
          <q-toggle
            :model-value="row.desired_enabled"
            :disable="row.saving"
            :color="row.desired_enabled ? 'primary' : 'grey'"
            :aria-label="t('utcAcceleration.toggleAria', { transport: deviceTitleOf(row) })"
            @update:model-value="(value: boolean) => toggle(row, value)"
          />
        </q-item-section>
      </q-item>
    </q-list>

    <q-inner-loading :showing="loading" />
  </q-card>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import MynetErrorPanel from '../mynet/MynetErrorPanel.vue'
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
  deviceMap: () => ({}),
})

const emit = defineEmits<{
  updated: []
}>()

type Row = UtcAccelerationItem & { saving: boolean }

const STATE_META: Record<UtcAccelerationState, { color: string; label: string }> = {
  applied: { color: 'positive', label: '加速已生效' },
  pending: { color: 'warning', label: '同步中' },
  disabled: { color: 'grey-6', label: '已关闭' }
}

const { t } = useI18n()
const $q = useQuasar()

const loading = ref(false)
const error = ref('')
const actionError = ref('')
const rows = ref<Row[]>([])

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

function metaOf(row: Row): { color: string; label: string } {
  const gate = gateOf(row)
  if (gate.blocked) {
    return { color: gate.chipColor, label: gate.chipLabel }
  }
  const st = STATE_META[accelerationState(row.desired_enabled, row.observed_state)]
  return { color: st.color, label: st.label }
}

function avatarColorOf(row: Row): string {
  const gate = gateOf(row)
  if (gate.blocked) return gate.tone === 'err' ? 'negative' : 'warning'
  const st = accelerationState(row.desired_enabled, row.observed_state)
  if (st === 'applied') return 'primary'
  if (st === 'pending') return 'warning'
  return 'grey-5'
}

function isUnauthorized(e: unknown): boolean {
  const status = (e as { response?: { status?: number } })?.response?.status
  return status === 401 || status === 403
}

function confirmDisable(row: Row): Promise<boolean> {
  return new Promise((resolve) => {
    $q.dialog({
      title: '确认关闭加速',
      message: `关闭后「${deviceTitleOf(row)}」将不再使用 UTC 加速，网络抖动时可能影响直连体验，确定关闭吗？`,
      cancel: { label: '取消', flat: true },
      ok: { label: '确认关闭', color: 'negative', unelevated: true },
      persistent: true
    })
      .onOk(() => resolve(true))
      .onCancel(() => resolve(false))
      .onDismiss(() => resolve(false))
  })
}

async function toggle(row: Row, next: boolean): Promise<void> {
  if (row.saving) return
  if (!next && !(await confirmDisable(row))) return
  const previous = row.desired_enabled
  row.desired_enabled = next
  row.saving = true
  actionError.value = ''
  try {
    const updated = await utcService.setAcceleration(row.transport_id, next)
    Object.assign(row, updated, { saving: false })
    emit('updated')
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

<style scoped>
.utc-acceleration__notice {
  background: rgba(245, 158, 11, 0.08);
}
.utc-acceleration__error {
  background: rgba(220, 38, 38, 0.06);
  color: var(--err, var(--color-error, #dc2626));
}
.mono {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
}
</style>
