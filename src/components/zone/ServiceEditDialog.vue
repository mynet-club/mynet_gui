<template>
  <q-dialog v-model="showDialog" persistent>
    <div class="svc-modal">
      <div class="svc-modal__head">
        <div class="svc-modal__head-left">
          <button
            v-if="showNodeSelector"
            type="button"
            class="ui-btn ui-btn--ghost svc-modal__icon-btn"
            aria-label="返回表单"
            @click="showNodeSelector = false"
          >
            <q-icon name="arrow_back" size="18px" />
          </button>
          <div>
            <h2 class="svc-modal__title">
              {{ showNodeSelector ? $t('zoneServices.form.selectNode') : (isEdit ? $t('zoneServices.editService') : $t('zoneServices.addService')) }}
            </h2>
            <div v-if="showNodeSelector" class="svc-modal__sub">在当前弹窗内直接选择承载此服务的设备</div>
          </div>
        </div>
        <button
          type="button"
          class="ui-btn ui-btn--ghost svc-modal__icon-btn"
          aria-label="关闭"
          @click="handleCancel"
        >
          <q-icon name="close" size="18px" />
        </button>
      </div>

      <!-- 视图 B：同弹窗内切到选择设备（彻底消除弹窗套弹窗） -->
      <div v-if="showNodeSelector" class="svc-modal__body">
        <div v-if="loadingNodes" class="svc-modal__center">
          <q-spinner color="primary" size="26px" />
        </div>
        <div v-else-if="allNodes.length === 0" class="svc-modal__center svc-modal__muted">
          {{ $t('zoneServices.form.noNodes') }}
        </div>
        <div v-else class="svc-node-list">
          <button
            v-for="node in allNodes"
            :key="node.id || node.node_id"
            type="button"
            class="svc-node-opt"
            :class="{ 'is-selected': formData.node_id === (node.id || node.node_id) }"
            @click="selectNodeAndClose(node)"
          >
            <div class="svc-node-opt__main">
              <div class="svc-node-opt__name">
                {{ node.node_name }}
                <span v-if="isGatewayNode(node)" class="ui-pill ui-pill--brand q-ml-xs">
                  {{ $t('zoneServices.form.gatewayNode') }}
                </span>
              </div>
              <div class="svc-node-opt__meta ui-mono">
                IP: {{ node.node_ip || $t('common.noIP') }}
                <template v-if="(node as any).network_config?.lan_ips?.length">
                  · LAN: {{ (node as any).network_config.lan_ips[0] }}
                </template>
              </div>
            </div>
            <q-icon
              v-if="formData.node_id === (node.id || node.node_id)"
              name="check_circle"
              size="18px"
              class="svc-node-opt__check"
            />
          </button>
        </div>
      </div>

      <!-- 视图 A：服务编辑表单 -->
      <div v-else class="svc-modal__body">
        <q-form @submit="handleSubmit" class="q-gutter-md">
          <q-input
            v-model="formData.service_name"
            :label="$t('zoneServices.form.serviceName')"
            dense
            outlined
            :hint="formData.service_name ? '' : $t('zoneServices.form.serviceNameRequired')"
            lazy-rules
            :rules="[val => !!val || '']"
          />

          <div class="row q-col-gutter-sm">
            <div class="col-6">
              <q-select
                v-model="formData.service_type"
                :label="$t('zoneServices.form.serviceType')"
                :options="serviceTypeOptions"
                dense
                outlined
                emit-value
                map-options
                @update:model-value="handleServiceTypeChange"
              />
            </div>
            <div class="col-6">
              <q-select
                v-model="formData.service_protocol"
                :label="$t('zoneServices.form.serviceProtocol')"
                :options="protocolOptions"
                dense
                outlined
                emit-value
                map-options
              />
            </div>
          </div>

          <button
            type="button"
            class="svc-node-trigger"
            :disabled="loadingNodes"
            @click="showNodeSelector = true"
          >
            <span class="svc-node-trigger__left">
              <q-icon name="devices" size="16px" class="svc-node-trigger__icon" />
              <span>{{ selectedNodeLabel }}</span>
            </span>
            <span class="svc-node-trigger__act">选择设备</span>
          </button>

          <div class="svc-mode-block">
            <div class="svc-mode-block__label">{{ $t('zoneServices.form.provideMode') }}</div>
            <div class="svc-mode-pills">
              <button
                v-for="option in provideModeOptions"
                :key="option.value"
                type="button"
                class="svc-mode-pill"
                :class="{ 'is-active': formData.bind_mode === option.value }"
                :disabled="option.disable || !formData.node_id"
                :title="option.disableReason || ''"
                @click="handleProvideModeChange(option.value)"
              >
                {{ option.label }}
              </button>
            </div>
            <div v-if="provideModeDescription && formData.node_id" class="svc-mode-desc">
              {{ provideModeDescription }}
            </div>
          </div>

          <div class="row q-col-gutter-sm">
            <div class="col-8">
              <q-input
                ref="ipAddressInput"
                v-model="formData.service_address"
                :label="ipAddressLabel"
                :hint="ipAddressPlaceholder"
                dense
                outlined
                :readonly="formData.bind_mode === 'direct'"
                lazy-rules
                :rules="ipAddressRules"
                @focus="ipAddressInput?.resetValidation()"
              />
            </div>
            <div class="col-4">
              <q-input
                v-model.number="formData.service_port"
                :label="$t('zoneServices.form.servicePort')"
                dense
                outlined
                type="number"
                lazy-rules
                :rules="[val => !!val || '', val => (val > 0 && val <= 65535) || '']"
              />
            </div>
          </div>

          <div v-if="formData.bind_mode === 'public' || formData.bind_mode === 'proxy' || formData.service_auth_required">
            <div class="row items-center q-gutter-md">
              <q-checkbox
                v-model="formData.service_auth_required"
                dense
                :label="$t('zoneServices.form.authRequired')"
                :disable="formData.bind_mode === 'public'"
              />
              <template v-if="formData.service_auth_required">
                <q-radio v-model="formData.service_auth_type" dense val="bearer" :label="$t('zoneServices.form.authTypes.bearer')" />
                <q-radio v-model="formData.service_auth_type" dense val="basic" :label="$t('zoneServices.form.authTypes.basic')" />
                <q-radio v-model="formData.service_auth_type" dense val="password" :label="$t('zoneServices.form.authTypes.password')" />
              </template>
            </div>
            <div v-if="formData.bind_mode === 'public'" class="text-caption text-warning q-mt-xs">
              {{ $t('zoneServices.form.publicExposeWarning') }}
            </div>
          </div>

          <q-input
            v-if="formData.service_auth_required && formData.service_auth_type === 'bearer'"
            v-model="formData.service_auth_token"
            :label="$t('zoneServices.form.authToken')"
            :type="showToken ? 'text' : 'password'"
            dense
            outlined
          >
            <template #append>
              <q-btn :icon="showToken ? 'visibility_off' : 'visibility'" flat round dense @click="showToken = !showToken" />
            </template>
          </q-input>

          <q-input
            v-if="formData.service_auth_required && formData.service_auth_type === 'basic'"
            v-model="formData.service_auth_username"
            :label="$t('zoneServices.form.authUsername')"
            dense
            outlined
          />

          <q-input
            v-if="formData.service_auth_required && (formData.service_auth_type === 'basic' || formData.service_auth_type === 'password')"
            v-model="formData.service_auth_password"
            :label="$t('zoneServices.form.authPassword')"
            :type="showPassword ? 'text' : 'password'"
            dense
            outlined
          >
            <template #append>
              <q-btn :icon="showPassword ? 'visibility_off' : 'visibility'" flat round dense @click="showPassword = !showPassword" />
            </template>
          </q-input>

          <q-input
            v-model="formData.service_description"
            :label="$t('zoneServices.form.serviceDescription')"
            type="textarea"
            rows="2"
            dense
            outlined
          />
        </q-form>
      </div>

      <div class="svc-modal__foot">
        <button
          v-if="showNodeSelector"
          type="button"
          class="ui-btn ui-btn--outline ui-btn--sm"
          @click="showNodeSelector = false"
        >
          返回表单
        </button>
        <template v-else>
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="handleCancel">
            {{ $t('common.cancel') }}
          </button>
          <button
            type="button"
            class="ui-btn ui-btn--primary ui-btn--sm"
            :disabled="loading"
            @click="handleSubmit"
          >
            <q-spinner v-if="loading" size="13px" color="white" />
            <span>{{ isEdit ? $t('common.update') : $t('common.create') }}</span>
          </button>
        </template>
      </div>
    </div>
  </q-dialog>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import debug from 'src/utils/debug'
import { useZoneServices } from '../../composables/useZoneServices'
import { useNodes } from '../../composables/useNodes'
import type { ZoneService, CreateZoneServiceRequest, UpdateZoneServiceRequest, ServiceType, BindMode } from '../../types/zoneService'

interface Props {
  modelValue: boolean
  service?: ZoneService
}

interface Emits {
  (e: 'update:modelValue', value: boolean): void
  (e: 'success'): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const { t } = useI18n()
const { createService, updateService, serviceTypes, loading } = useZoneServices()
const { loadNodes, nodes: allNodes } = useNodes()

const showDialog = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
})

const isEdit = computed(() => !!props.service)
const showToken = ref(false)
const showPassword = ref(false)
const loadingNodes = ref(false)
const showNodeSelector = ref(false)
const ipAddressInput = ref<any>(null)

const formData = ref<CreateZoneServiceRequest & {
  service_id?: number
  service_address?: string
  node_id?: string | number
  bind_mode?: BindMode
  service_auth_username?: string
  service_auth_password?: string
}>({
  service_name: '',
  service_type: '',
  service_description: '',
  service_address: '',
  service_port: 9000,
  service_protocol: '',
  service_auth_required: false,
  service_auth_type: 'none',
  service_auth_token: '',
  node_id: undefined,
  bind_mode: 'direct',
  service_auth_username: '',
  service_auth_password: ''
})

const selectedNode = computed(() => {
  if (!formData.value.node_id) return null
  return allNodes.value.find(n => (n.id || n.node_id) === formData.value.node_id)
})

const selectedNodeLabel = computed(() => {
  if (!selectedNode.value) return t('zoneServices.form.selectNode')
  return `${selectedNode.value.node_name}${selectedNode.value.node_ip ? ':' + selectedNode.value.node_ip : ''}`
})

const isGatewayNode = (node: any) => {
  if (!node) return false
  const nodeType = node.node_type
  if (typeof nodeType === 'number') {
    return (nodeType & 0x04) !== 0
  }
  return false
}

const provideModeDescription = computed(() => {
  const mode = formData.value.bind_mode
  if (mode === 'direct') return t('zoneServices.form.hints.directMode')
  if (mode === 'dnat') return t('zoneServices.form.hints.dnatMode')
  if (mode === 'lan') return t('zoneServices.form.hints.lanMode')
  if (mode === 'proxy') return t('zoneServices.form.hints.proxyMode')
  if (mode === 'public') return t('zoneServices.form.hints.publicMode')
  return ''
})

const provideModeOptions = computed(() => {
  const node: any = selectedNode.value
  const isGateway = isGatewayNode(node)
  const lanDisableReason = !isGateway ? t('zoneServices.form.lanDisableReason.notGateway') : ''
  return [
    { label: t('zoneServices.form.provideModes.direct'), value: 'direct' },
    { label: t('zoneServices.form.provideModes.dnat'), value: 'dnat' },
    { label: t('zoneServices.form.provideModes.lan'), value: 'lan', disable: !isGateway, disableReason: lanDisableReason },
    { label: t('zoneServices.form.provideModes.proxy'), value: 'proxy' },
    { label: t('zoneServices.form.provideModes.public'), value: 'public' }
  ]
})

const serviceTypeOptions = computed(() => {
  const options = serviceTypes.value
    .filter(type => !type.systemOnly)
    .map(type => ({ label: type.label, value: type.key }))
  return [{ label: '服务类型', value: '' }, ...options]
})

const protocolOptions = [
  { label: '协议', value: '' },
  { label: 'HTTP', value: 'http' },
  { label: 'HTTPS', value: 'https' },
  { label: 'TCP', value: 'tcp' },
  { label: 'UDP', value: 'udp' }
]

const ipAddressLabel = computed(() => {
  const mode = formData.value.bind_mode
  if (mode === 'direct') return t('zoneServices.form.targetIP')
  if (mode === 'dnat') return t('zoneServices.form.dnatTargetIP')
  if (mode === 'lan') return t('zoneServices.form.lanIP')
  return t('zoneServices.form.serviceAddress')
})

const ipAddressPlaceholder = computed(() => {
  const mode = formData.value.bind_mode
  if (mode === 'direct') return '192.168.1.100'
  if (mode === 'dnat') return '10.0.0.50'
  if (mode === 'lan') return '192.168.0.100'
  if (mode === 'public') return 'example.com or 1.2.3.4'
  return '192.168.1.100 or example.com'
})

const ipAddressRules = computed(() => {
  const rules: any[] = [(val: string) => !!val || t('zoneServices.form.serviceAddressRequired')]
  const mode = formData.value.bind_mode
  if (mode === 'direct' || mode === 'dnat' || mode === 'lan') {
    rules.push((val: string) => {
      const ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/
      return ipv4Regex.test(val) || t('zoneServices.form.invalidIPv4')
    })
  }
  if (mode === 'public') {
    rules.push((val: string) => {
      const ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/
      const domainRegex = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/
      return ipv4Regex.test(val) || domainRegex.test(val) || t('zoneServices.form.invalidAddress')
    })
  }
  return rules
})

const loadNodeList = async () => {
  loadingNodes.value = true
  try {
    await loadNodes()
  } catch (error) {
    debug.error('Failed to load nodes:', error)
  } finally {
    loadingNodes.value = false
  }
}

const handleServiceTypeChange = (serviceType: string) => {
  if (!serviceType) return
  formData.value.service_type = serviceType as ServiceType
  const typeConfig = serviceTypes.value.find(t => t.key === serviceType)
  if (typeConfig) {
    formData.value.service_port = typeConfig.defaultPort
    formData.value.service_protocol = typeConfig.defaultProtocol
  }
}

const selectNodeAndClose = (node: any) => {
  formData.value.node_id = node.id || node.node_id
  showNodeSelector.value = false
  autoFillServiceAddress()
}

const handleProvideModeChange = (mode: string) => {
  formData.value.bind_mode = mode as BindMode
}

const autoFillServiceAddress = () => {
  const node: any = selectedNode.value
  if (!node) return
  const mode = formData.value.bind_mode
  if (mode === 'direct' && node.node_ip) {
    formData.value.service_address = node.node_ip
  } else if (mode === 'lan') {
    const lanIp = node.network_config?.lan_ip || node.lan_ip
    if (lanIp) {
      const segments = lanIp.split('.')
      formData.value.service_address = segments.length >= 3 ? `${segments[0]}.${segments[1]}.${segments[2]}.` : ''
    } else {
      formData.value.service_address = ''
    }
  } else if (mode === 'public') {
    formData.value.service_address = node.network_config?.public_ips?.[0] || ''
  } else {
    formData.value.service_address = ''
  }
}

watch(() => formData.value.bind_mode, (newMode) => {
  if (newMode === 'public') {
    formData.value.service_auth_required = true
  }
  if (newMode === 'lan' && !isGatewayNode(selectedNode.value)) {
    formData.value.bind_mode = 'direct'
    return
  }
  autoFillServiceAddress()
})

watch(() => formData.value.node_id, () => {
  autoFillServiceAddress()
})

onMounted(() => {
  void loadNodeList()
})

watch(() => props.modelValue, (show) => {
  if (show) {
    showNodeSelector.value = false
    void loadNodeList()
    if (props.service) {
      const serviceConfig = (props.service as any).service_config || {}
      const authConfig = serviceConfig.auth || {}
      const bindConfig = serviceConfig.bind || {}
      formData.value = {
        service_id: parseInt(props.service.service_id as any) || 0,
        service_name: props.service.service_name,
        service_type: props.service.service_type,
        service_description: props.service.service_description || '',
        service_address: props.service.service_address,
        service_port: props.service.service_port,
        service_protocol: props.service.service_protocol,
        service_auth_required: authConfig.required || false,
        service_auth_type: authConfig.type || 'bearer',
        service_auth_token: authConfig.token || '',
        node_id: (props.service as any).node_id || undefined,
        bind_mode: (bindConfig.mode || (props.service as any).bind_mode || 'direct') as BindMode,
        service_auth_username: authConfig.username || '',
        service_auth_password: authConfig.password || ''
      }
    } else {
      formData.value = {
        service_name: '',
        service_type: '',
        service_description: '',
        service_address: '',
        service_port: 9000,
        service_protocol: '',
        service_auth_required: false,
        service_auth_type: 'bearer',
        service_auth_token: '',
        node_id: undefined,
        bind_mode: 'direct',
        service_auth_username: '',
        service_auth_password: ''
      }
    }
    showToken.value = false
    showPassword.value = false
  }
})

const handleSubmit = async () => {
  if (formData.value.bind_mode === 'public' && !formData.value.service_auth_required) {
    formData.value.service_auth_required = true
  }
  const portNumber = parseInt(formData.value.service_port as any)
  if (isNaN(portNumber) || portNumber < 1 || portNumber > 65535) return

  const submitData = { ...formData.value, service_port: portNumber }
  if (isEdit.value && props.service) {
    const updateData: UpdateZoneServiceRequest & {
      node_id?: string | number
      service_bind_mode?: BindMode
      service_auth_username?: string
      service_auth_password?: string
    } = {
      service_name: submitData.service_name,
      service_address: submitData.service_address,
      service_port: submitData.service_port,
      service_protocol: submitData.service_protocol,
      service_auth_required: submitData.service_auth_required,
      service_auth_type: submitData.service_auth_type
    }
    if (submitData.service_description) updateData.service_description = submitData.service_description
    if (submitData.service_auth_token) updateData.service_auth_token = submitData.service_auth_token
    if (submitData.node_id) updateData.node_id = submitData.node_id
    if (submitData.bind_mode) updateData.service_bind_mode = submitData.bind_mode
    if (submitData.service_auth_username) updateData.service_auth_username = submitData.service_auth_username
    if (submitData.service_auth_password) updateData.service_auth_password = submitData.service_auth_password

    const success = await updateService(parseInt(props.service.service_id), updateData)
    if (success) {
      emit('success')
      showDialog.value = false
    }
  } else {
    const createData = {
      ...submitData,
      ...(submitData.node_id && { node_id: submitData.node_id }),
      ...(submitData.bind_mode && { service_bind_mode: submitData.bind_mode }),
      ...(submitData.service_auth_username && { service_auth_username: submitData.service_auth_username }),
      ...(submitData.service_auth_password && { service_auth_password: submitData.service_auth_password })
    }
    const success = await createService(createData)
    if (success) {
      emit('success')
      showDialog.value = false
    }
  }
}

const handleCancel = () => {
  showDialog.value = false
}
</script>

<style scoped lang="scss">
.svc-modal {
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

.svc-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.svc-modal__head-left {
  display: flex;
  align-items: center;
  gap: 8px;
}

.svc-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.svc-modal__sub {
  margin-top: 2px;
  font-size: 12px;
  color: var(--ui-text-muted);
}

.svc-modal__icon-btn {
  width: 30px;
  height: 30px;
  padding: 0;
}

.svc-modal__body {
  padding: 16px 20px;
  overflow-y: auto;
  flex: 1;
}

.svc-modal__center {
  padding: 32px 16px;
  text-align: center;
}

.svc-modal__muted {
  font-size: 13px;
  color: var(--ui-text-muted);
}

.svc-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.svc-node-trigger {
  width: 100%;
  height: 38px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-bg-canvas);
  color: var(--ui-text-primary);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  cursor: pointer;

  &:hover {
    border-color: var(--ui-accent);
  }
}

.svc-node-trigger__left {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
}

.svc-node-trigger__icon,
.svc-node-trigger__act {
  color: var(--ui-accent);
  font-weight: 600;
  font-size: 12.5px;
}

.svc-node-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.svc-node-opt {
  width: 100%;
  padding: 11px 14px;
  border-radius: 10px;
  border: 1px solid var(--ui-border);
  background: var(--ui-bg-surface);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  text-align: left;
  cursor: pointer;

  &:hover {
    border-color: var(--ui-accent);
  }

  &.is-selected {
    border-color: var(--ui-accent);
    background: var(--ui-accent-soft);
  }
}

.svc-node-opt__name {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.svc-node-opt__meta {
  margin-top: 2px;
  font-size: 12px;
  color: var(--ui-text-muted);
}

.svc-node-opt__check {
  color: var(--ui-accent);
}

.svc-mode-block {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
}

.svc-mode-block__label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-secondary);
  margin-bottom: 8px;
}

.svc-mode-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.svc-mode-pill {
  height: 30px;
  padding: 0 11px;
  border-radius: 7px;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-bg-surface);
  color: var(--ui-text-secondary);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &.is-active {
    border-color: var(--ui-accent);
    background: var(--ui-accent-soft);
    color: var(--ui-accent);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.svc-mode-desc {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--ui-text-muted);
}
</style>
