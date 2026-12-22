<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell create-device-page">
      <AppPageHeader
        :title="$t(createdDevice ? 'workflow.deviceCreated' : 'nodes.createNode')"
        :subtitle="$t(createdDevice ? 'workflow.deviceCreatedHint' : 'workflow.simpleCreateHint')"
      >
        <template #actions>
          <router-link to="/cloud/nodes" class="ui-btn ui-btn--outline ui-btn--sm">
            <q-icon name="arrow_back" size="15px" />
            <span>返回设备列表</span>
          </router-link>
        </template>
      </AppPageHeader>

      <div class="create-device">
        <q-form v-if="!createdDevice" ref="createForm" @submit="onSubmit">
          <AppSettingGroup title="设备基本信息" :description="$t('workflow.automaticDefaults')">
            <AppSettingRow :label="$t('nodes.name')" :hint="$t('nodes.quickCreate.nameRule')">
              <q-input
                v-model="form.node_name"
                :placeholder="$t('nodes.namePlaceholder')"
                dense
                outlined
                autofocus
                maxlength="255"
                lazy-rules
                :readonly="isCreating"
                :rules="[value => (!!value && value.trim().length >= 3 && value.trim().length <= 255) || $t('nodes.quickCreate.nameRule')]"
              />
            </AppSettingRow>

            <AppSettingRow :label="$t('workflow.vpnType')" hint="默认推荐使用 GNB，按需可切换 WireGuard">
              <div class="ui-segmented" :aria-label="$t('workflow.vpnType')">
                <button
                  v-for="opt in vpnOptions"
                  :key="opt.value"
                  type="button"
                  :class="{ 'is-active': form.vpn_type === opt.value }"
                  :disabled="isCreating"
                  @click="form.vpn_type = opt.value as VpnType"
                >
                  {{ opt.label }}
                </button>
              </div>
            </AppSettingRow>

            <AppSettingRow
              v-if="!ipPoolId && !ipGroupSequenceNumber && form.vpn_type !== 'openvpn'"
              label="运行设备系统"
              :hint="deviceHint"
            >
              <q-select
                :model-value="selectedOS"
                :options="deviceOptions"
                dense outlined emit-value map-options :disable="isCreating"
                @update:model-value="deviceOS = $event"
              />
            </AppSettingRow>

            <AppSettingRow :label="$t('workflow.expertMode')" hint="可选填写设备备注或指定 IP 池">
              <q-toggle v-model="expertMode" dense class="ui-accent-toggle" :disable="isCreating" />
            </AppSettingRow>

            <template v-if="expertMode">
              <AppSettingRow v-if="ipPoolId || ipGroupSequenceNumber" :label="$t('workflow.selectedPool')">
                <span class="ui-pill ui-pill--brand ui-mono">{{ ipPoolId || ipGroupSequenceNumber }}</span>
              </AppSettingRow>
              <AppSettingRow :label="$t('workflow.optionalDescription')" :hint="$t('workflow.expertAfterCreate')">
                <q-input
                  v-model="form.description"
                  dense
                  outlined
                  type="textarea"
                  rows="3"
                  maxlength="1000"
                  :readonly="isCreating"
                />
                <template #action>
                  <router-link to="/cloud/ip-resources" class="ui-btn ui-btn--ghost ui-btn--sm">
                    {{ $t('workflow.manageIpPools') }}
                  </router-link>
                </template>
              </AppSettingRow>
            </template>

            <div v-if="createError" class="create-device__err">
              <AppNoticeBanner tone="err" :message="createError" />
            </div>

            <div class="create-device__foot">
              <router-link to="/cloud/nodes" class="ui-btn ui-btn--outline ui-btn--sm">
                {{ $t('common.cancel') }}
              </router-link>
              <button
                type="submit"
                class="ui-btn ui-btn--primary ui-btn--sm"
                :disabled="isCreating"
              >
                <q-spinner v-if="isCreating" size="13px" color="white" />
                <span>{{ $t('nodes.createNode') }}</span>
              </button>
            </div>
          </AppSettingGroup>
        </q-form>

        <section v-else class="ui-card create-device__done" role="status">
          <div class="create-device__done-badge">
            <span class="ui-pill ui-pill--ok">
              <span class="ui-dot ui-dot--ok" />
              创建成功
            </span>
          </div>
          <h2 class="create-device__done-name">{{ createdDevice.name }}</h2>
          <div class="create-device__done-meta ui-mono">
            {{ createdDevice.ip || $t('nodes.quickCreate.ipPending') }} · {{ createdDevice.vpnType }}
          </div>
          <p v-if="createdDevice.poolCreated" class="create-device__done-sub">{{ $t('workflow.firstPoolCreated') }}</p>
          <p class="create-device__done-sub">{{ $t('workflow.deviceNextStep') }}</p>

          <div class="create-device__done-actions">
            <button v-if="isLocalPanel" type="button" class="ui-btn ui-btn--primary ui-btn--sm" @click="connectLocally">
              {{ $t('workflow.connectLocally') }}
            </button>
            <router-link
              :to="`/cloud/nodes/${createdDevice.id}`"
              class="ui-btn ui-btn--sm"
              :class="isLocalPanel ? 'ui-btn--outline' : 'ui-btn--primary'"
            >
              {{ $t('nodes.quickCreate.viewNode') }}
            </router-link>
            <router-link
              :to="`/cloud/nodes/${createdDevice.id}/edit/config?mode=expert`"
              class="ui-btn ui-btn--ghost ui-btn--sm"
            >
              {{ $t('workflow.expertMode') }}
            </router-link>
            <button type="button" class="ui-btn ui-btn--ghost ui-btn--sm" @click="createAnother">
              {{ $t('workflow.createAnotherDevice') }}
            </button>
          </div>
        </section>
      </div>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { errorMessage as displayError } from 'src/utils/feedback'
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, onBeforeRouteLeave } from 'vue-router'
import type { QForm } from 'quasar'
import { isLocalMode } from '../../config/localMode'
import { localApi } from '../../services/local/localApi'
import { recognizedOS } from '../../services/node/nodeDefaults'
import { nodeService } from '../../services/node/nodeService'
import type { VpnType } from '../../types/node'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppSettingGroup from '../../components/ui/AppSettingGroup.vue'
import AppSettingRow from '../../components/ui/AppSettingRow.vue'
import AppNoticeBanner from '../../components/ui/AppNoticeBanner.vue'

const route = useRoute()
const { t } = useI18n()
const createForm = ref<QForm | null>(null)
const form = ref({ node_name: '', description: '', vpn_type: 'gnb' as VpnType })
const isCreating = ref(false)
const createError = ref('')
const ipPoolId = computed(() => route.query.ip_pool_id as string | undefined)
const ipGroupSequenceNumber = computed(() => route.query.ip_group_sequence_number as string | undefined)
const expertMode = ref(!!(ipPoolId.value || ipGroupSequenceNumber.value))

watch(expertMode, enabled => {
  if (!enabled && form.value.vpn_type === 'openvpn') form.value.vpn_type = 'gnb'
})

const vpnOptions = computed(() => [
  { label: 'GNB', value: 'gnb' },
  { label: 'WireGuard', value: 'wireguard' },
  ...(expertMode.value ? [{ label: 'OpenVPN', value: 'openvpn' }] : [])
])

const isLocalPanel = window.parent !== window && window.location.pathname.startsWith('/gui/')
const deviceOptions = [
  { label: '其他或未知', value: '' },
  ...['Linux', 'OpenWrt', 'iOS', 'Android'].map(label => ({ label, value: label.toLowerCase() }))
]
const deviceOS = ref<string | null>(null)
const detectedOS = ref('')
if (isLocalPanel || isLocalMode()) {
  localApi.getCapabilities().then(({ platform }) => {
    detectedOS.value = recognizedOS(platform)
  }).catch(() => { /* 无法判断设备系统时保留边缘类型 */ })
}
const selectedOS = computed(() => deviceOS.value ?? detectedOS.value)
const deviceHint = computed(() => {
  if (['ios', 'android'].includes(selectedOS.value)) return '边缘设备，移动端 MTU 1324'
  return selectedOS.value ? '网关设备，启用 MASQ 地址转换，MTU 1400' : '边缘设备，MTU 1400'
})
const connectLocally = () => {
  if (!createdDevice.value) return
  window.parent.postMessage({ type: 'mynet:connect-device', nodeId: String(createdDevice.value.id) }, window.location.origin)
}

const createdDevice = ref<{ id: string | number; name: string; ip?: string | null; vpnType: string; poolCreated: boolean } | null>(null)
onBeforeRouteLeave(() => !isCreating.value)

const onSubmit = async () => {
  if (isCreating.value || createdDevice.value) return
  if (!await createForm.value?.validate() || isCreating.value) return
  isCreating.value = true
  createError.value = ''
  try {
    if (ipPoolId.value || ipGroupSequenceNumber.value || form.value.vpn_type === 'openvpn') {
      const response = await nodeService.createNode({
        node_name: form.value.node_name.trim(),
        vpn_type: form.value.vpn_type,
        ...(form.value.description && { description: form.value.description }),
        ...(ipPoolId.value && { ip_pool_id: ipPoolId.value }),
        ...(ipGroupSequenceNumber.value && { ip_group_sequence_number: ipGroupSequenceNumber.value })
      })
      if (!response.success || !response.data) throw new Error(response.message || t('nodes.operations.createFailed'))
      const node = response.data
      createdDevice.value = { id: node.node_id || node.id, name: node.node_name, ip: node.node_ip ?? null, vpnType: form.value.vpn_type.toUpperCase(), poolCreated: false }
    } else {
      const response = await nodeService.quickCreateNode(form.value.node_name.trim(), form.value.vpn_type, form.value.description, selectedOS.value)
      if (!response.success || !response.data?.node?.node_id) throw new Error(response.message || t('nodes.operations.createFailed'))
      const node = response.data.node
      createdDevice.value = { id: node.node_id, name: node.node_name, ip: node.node_ip ?? null, vpnType: form.value.vpn_type.toUpperCase(), poolCreated: response.data.ip_pool_created ?? false }
    }
  } catch (error: any) {
    createError.value = displayError(error, t('nodes.operations.createFailed'))
  } finally {
    isCreating.value = false
  }
}

const createAnother = () => {
  form.value = { node_name: '', description: '', vpn_type: 'gnb' }
  deviceOS.value = null
  createdDevice.value = null
  createError.value = ''
}
</script>

<style scoped lang="scss">
.cloud-page-pad {
  padding: 20px 24px 32px;
}

.create-device {
  max-width: 780px;
}

.create-device__err {
  padding: 12px 20px 0;
}

.create-device__foot {
  padding: 14px 20px;
  border-top: 1px solid var(--ui-border-subtle);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.create-device__done {
  padding: 32px 24px;
  text-align: center;
}

.create-device__done-name {
  margin: 12px 0 4px;
  font-size: 18px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.create-device__done-meta {
  font-size: 13px;
  color: var(--ui-text-secondary);
}

.create-device__done-sub {
  margin: 10px 0 0;
  font-size: 13px;
  color: var(--ui-text-muted);
}

.create-device__done-actions {
  margin-top: 20px;
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
