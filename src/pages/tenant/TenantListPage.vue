<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell tenant-settings-page">
      <AppPageHeader
        title="网络区设置"
        subtitle="控制当前网络区的基础服务开关，或在归属的多个网络区之间切换"
        :badge="currentTenant?.name || ''"
        badge-tone="brand"
      >
        <template #actions>
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="loading || switchesLoading"
            @click="handleRefresh"
          >
            <q-spinner v-if="loading || switchesLoading" size="13px" />
            <q-icon v-else name="refresh" size="15px" />
            <span>{{ $t('common.refresh') }}</span>
          </button>
        </template>
      </AppPageHeader>

      <!-- 1. 网络区服务开关（AppSettingGroup + AppSettingRow，0 嵌套） -->
      <AppSettingGroup
        v-if="currentTenant"
        title="网络区服务开关"
        description="控制当前网络区允许开启的基础网络能力（AI 加速、UTC 加速节点服务）"
      >
        <template v-if="!canManageServices && !switchesLoading" #headerAction>
          <span class="ui-pill ui-pill--muted">只读（需网络区管理员权限）</span>
        </template>

        <div v-if="switchesLoading && !serviceSwitches" class="tenant-page__center">
          <q-spinner-dots color="primary" size="2em" />
        </div>

        <template v-else-if="serviceSwitches">
          <AppSettingRow
            :label="formatSwitchLabel('proxy', serviceSwitches.proxy.label)"
            :hint="formatSwitchDesc('proxy', serviceSwitches.proxy.description)"
          >
            <span class="ui-pill" :class="serviceSwitches.proxy.enabled ? 'ui-pill--ok' : 'ui-pill--muted'">
              <span class="ui-dot" :class="serviceSwitches.proxy.enabled ? 'ui-dot--ok' : 'ui-dot--muted'" />
              {{ serviceSwitches.proxy.enabled ? '已开启' : '未开启' }}
            </span>
            <template #action>
              <q-toggle
                class="ui-accent-toggle"
                :model-value="serviceSwitches.proxy.enabled"
                :disable="!canManageServices || updatingKey === 'proxy'"
                @update:model-value="(val) => handleToggleService('proxy', val)"
              />
            </template>
          </AppSettingRow>

          <AppSettingRow
            :label="serviceSwitches.utc_acceleration.label"
            :hint="serviceSwitches.utc_acceleration.description"
          >
            <span class="ui-pill" :class="serviceSwitches.utc_acceleration.enabled ? 'ui-pill--ok' : 'ui-pill--muted'">
              <span class="ui-dot" :class="serviceSwitches.utc_acceleration.enabled ? 'ui-dot--ok' : 'ui-dot--muted'" />
              {{ serviceSwitches.utc_acceleration.enabled ? '已开启' : '未开启' }}
            </span>
            <template #action>
              <q-toggle
                class="ui-accent-toggle"
                :model-value="serviceSwitches.utc_acceleration.enabled"
                :disable="!canManageServices || updatingKey === 'utc_acceleration'"
                @update:model-value="(val) => handleToggleService('utc_acceleration', val)"
              />
            </template>
          </AppSettingRow>
        </template>
      </AppSettingGroup>

      <!-- 2. 可用网络区列表（平铺表格，微底表头 + 左对齐 + 仅操作列靠右） -->
      <section class="ui-card tenant-page__card">
        <div class="ui-table-toolbar">
          <div>
            <div class="tenant-page__title">{{ $t('zones.availableZones') }}</div>
            <div class="tenant-page__sub">切换归属网络区后，设备、路由与加速数据将随之切换</div>
          </div>
          <span class="ui-pill ui-pill--muted">共 {{ availableTenants.length }} 个网络区</span>
        </div>

        <div v-if="loading && availableTenants.length === 0" class="tenant-page__center">
          <q-spinner-dots color="primary" size="2em" />
        </div>

        <div v-else-if="availableTenants.length === 0" class="tenant-page__center">
          <div class="tenant-page__sub">{{ $t('zones.noAvailableZones') }}</div>
        </div>

        <div v-else class="tenant-page__table-wrap">
          <table class="ui-table">
            <thead>
              <tr>
                <th>网络区名称</th>
                <th>网关域名 / 标识</th>
                <th>基础服务</th>
                <th>状态</th>
                <th class="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="tenant in availableTenants"
                :key="tenant.tenant_id"
                :class="{ 'is-current': currentTenant?.tenant_id === tenant.tenant_id }"
              >
                <td>
                  <div class="tenant-page__name">{{ tenant.name }}</div>
                  <div v-if="tenant.description" class="tenant-page__sub">{{ tenant.description }}</div>
                </td>
                <td class="ui-mono tenant-page__muted">
                  {{ tenant.gateway_domain || tenant.domain || tenant.slug || `ID: ${tenant.tenant_id}` }}
                </td>
                <td>
                  <div v-if="tenant.service_switches" class="tenant-page__badges">
                    <span
                      class="ui-pill"
                      :class="tenant.service_switches.proxy.enabled ? 'ui-pill--ok' : 'ui-pill--muted'"
                    >
                      <span
                        class="ui-dot"
                        :class="tenant.service_switches.proxy.enabled ? 'ui-dot--ok' : 'ui-dot--muted'"
                      />
                      AI 加速
                    </span>
                    <span
                      class="ui-pill"
                      :class="tenant.service_switches.utc_acceleration.enabled ? 'ui-pill--ok' : 'ui-pill--muted'"
                    >
                      <span
                        class="ui-dot"
                        :class="tenant.service_switches.utc_acceleration.enabled ? 'ui-dot--ok' : 'ui-dot--muted'"
                      />
                      UTC
                    </span>
                  </div>
                  <span v-else class="tenant-page__muted">—</span>
                </td>
                <td>
                  <span class="ui-pill" :class="tenant.status === 'active' ? 'ui-pill--ok' : 'ui-pill--muted'">
                    <span class="ui-dot" :class="tenant.status === 'active' ? 'ui-dot--ok' : 'ui-dot--muted'" />
                    {{ tenant.status === 'active' ? $t('common.active') : $t('common.inactive') }}
                  </span>
                </td>
                <td class="col-actions">
                  <span
                    v-if="currentTenant?.tenant_id === tenant.tenant_id"
                    class="ui-pill ui-pill--brand"
                  >
                    {{ $t('zones.currentZone') }}
                  </span>
                  <button
                    v-else
                    type="button"
                    class="ui-btn ui-btn--outline ui-btn--sm"
                    @click="handleSwitchTenant(tenant)"
                  >
                    {{ $t('zones.switchToZone') }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <AppConfirmDialog
        v-model="switchDialog.show"
        :title="$t('zones.dialogs.switchZone.title')"
        :confirm-text="$t('zones.actions.switch')"
        :cancel-text="$t('common.cancel')"
        :danger="false"
        :loading="loading"
        @confirm="confirmSwitchTenant"
      >
        <div>{{ $t('zones.dialogs.switchZone.message', { zoneName: switchDialog.tenantName }) }}</div>
        <div class="tenant-page__warn-box q-mt-sm">
          {{ $t('zones.dialogs.switchZone.warning') }}
        </div>
      </AppConfirmDialog>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { notifyError } from 'src/composables/useNotify'
import { errorMessage as displayError, feedback } from 'src/utils/feedback'
import { ref, onMounted } from 'vue'
import { useQuasar } from 'quasar'
import { useTenants } from '../../composables/useTenants'
import { useZoneWorkspaceStore } from '../../stores/zoneWorkspace'
import { tenantService } from '../../services/tenant/tenantService'
import type { Tenant, TenantServiceSwitches } from '../../types'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppSettingGroup from '../../components/ui/AppSettingGroup.vue'
import AppSettingRow from '../../components/ui/AppSettingRow.vue'
import AppConfirmDialog from '../../components/ui/AppConfirmDialog.vue'

const $q = useQuasar()
const zoneWorkspaceStore = useZoneWorkspaceStore()

const {
  loading,
  currentTenant,
  availableTenants,
  switchTenant,
  init
} = useTenants()

const switchesLoading = ref(false)
const updatingKey = ref<'' | 'proxy' | 'utc_acceleration'>('')
const canManageServices = ref(false)
const serviceSwitches = ref<TenantServiceSwitches | null>(null)

const loadServiceSwitches = async () => {
  if (!currentTenant.value) {
    serviceSwitches.value = null
    return
  }
  switchesLoading.value = true
  try {
    const res = await tenantService.getServiceSwitches()
    serviceSwitches.value = res.switches
    canManageServices.value = res.can_manage
  } catch {
    if (currentTenant.value.service_switches) {
      serviceSwitches.value = currentTenant.value.service_switches
      canManageServices.value = Boolean(currentTenant.value.can_manage_services)
    }
  } finally {
    switchesLoading.value = false
  }
}

function formatSwitchLabel(key: 'proxy' | 'utc_acceleration', raw?: string): string {
  if (key === 'proxy') return 'AI 加速'
  return raw || 'UTC 加速节点服务'
}

function formatSwitchDesc(key: 'proxy' | 'utc_acceleration', raw?: string): string {
  if (!raw) return key === 'proxy' ? '控制当前网络区是否允许开启 AI 加速服务' : ''
  if (key === 'proxy') {
    return raw.replace(/Proxy\s*代理服务|Proxy\s*代理|代理服务|域名加速/gi, 'AI 加速')
  }
  return raw
}

const handleToggleService = async (key: 'proxy' | 'utc_acceleration', enabled: boolean) => {
  if (!canManageServices.value) return
  updatingKey.value = key
  try {
    const res = await tenantService.updateServiceSwitches({ [key]: enabled })
    serviceSwitches.value = res.switches
    canManageServices.value = res.can_manage
    if (currentTenant.value) {
      currentTenant.value.service_switches = res.switches
    }
    $q.notify({
      type: 'positive',
      message: `${formatSwitchLabel(key, res.switches[key].label)}已${enabled ? '开启' : '关闭'}`,
      timeout: 2000
    })
  } catch (error: any) {
    const msg = displayError(error, feedback('toggle'))
    notifyError(msg)
  } finally {
    updatingKey.value = ''
  }
}

const switchDialog = ref({
  show: false,
  tenant: null as Tenant | null,
  tenantName: ''
})

const handleSwitchTenant = (tenant: Tenant) => {
  if (currentTenant.value?.tenant_id === tenant.tenant_id) return
  switchDialog.value = {
    show: true,
    tenant,
    tenantName: tenant.name
  }
}

const confirmSwitchTenant = async () => {
  if (!switchDialog.value.tenant) return
  const switched = await switchTenant(switchDialog.value.tenant.tenant_id)
  if (switched) {
    switchDialog.value.show = false
    await Promise.all([loadServiceSwitches(), zoneWorkspaceStore.refreshSummary(true)])
  }
}

const handleRefresh = async () => {
  await init()
  await loadServiceSwitches()
}

onMounted(async () => {
  await init()
  await loadServiceSwitches()
})
</script>

<style lang="scss" scoped>
.cloud-page-pad {
  padding: 20px 24px 32px;
}

.tenant-page__card {
  overflow: hidden;
}

.tenant-page__title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.tenant-page__sub {
  font-size: 12px;
  color: var(--ui-text-muted);
  margin-top: 2px;
}

.tenant-page__center {
  padding: 36px 20px;
  text-align: center;
}

.tenant-page__table-wrap {
  overflow-x: auto;
}

.tenant-page__name {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.tenant-page__muted {
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.tenant-page__badges {
  display: flex;
  align-items: center;
  gap: 6px;
}

tr.is-current {
  background: var(--ui-accent-soft);
}

.tenant-page__warn-box {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--ui-warn-soft);
  color: var(--ui-warn-text);
  font-size: 12.5px;
}
</style>
