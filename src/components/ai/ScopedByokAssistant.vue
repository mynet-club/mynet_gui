<template>
  <UserAiAssistant
    v-if="serviceMode === 'official'"
    :key="key"
    :session-key="key"
    :target="target"
    :model-value="modelValue"
    :ui-mode="uiMode"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #header-extra>
      <div class="row items-center q-mx-sm q-my-xs q-gutter-xs no-wrap">
        <q-select
          v-model="serviceMode"
          :options="SERVICE_MODE_OPTIONS"
          dense
          outlined
          emit-value
          map-options
          class="col-5"
          label="服务模式"
        />
        <q-select
          v-model="target"
          :options="options"
          dense
          outlined
          emit-value
          map-options
          class="col"
          label="当前会话"
          @popup-show="refresh"
        />
      </div>
      <q-banner v-if="showOfficialNotice" dense class="bg-blue-1 text-dark q-mx-sm q-mb-xs">
        <div class="text-caption">{{ OFFICIAL_CLOUD_PRIVACY_NOTICE }}</div>
        <template #action>
          <q-btn flat dense no-caps size="sm" color="primary" label="我知道了" @click="onAckOfficialNotice" />
        </template>
      </q-banner>
    </template>
  </UserAiAssistant>

  <LocalByokAiAssistant
    v-else
    :key="key"
    :session-key="key"
    :target="target"
    :service-mode="serviceMode"
    :target-offline="targetOffline"
    :known-nodes="nodes"
    :local-node-id="localId"
    :model-value="modelValue"
    :ui-mode="uiMode"
    @switch-target="next => { target = next }"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="row items-center q-mx-sm q-my-xs q-gutter-xs no-wrap">
      <q-select
        v-model="serviceMode"
        :options="SERVICE_MODE_OPTIONS"
        dense
        outlined
        emit-value
        map-options
        class="col-5"
        label="服务模式"
      />
      <q-select
        v-model="target"
        :options="options"
        dense
        outlined
        emit-value
        map-options
        class="col"
        label="当前会话"
        @popup-show="refresh"
      />
    </div>
    <q-banner v-if="targetOffline" dense class="bg-orange-1 text-dark q-mx-sm q-mb-xs">
      <div class="text-caption">
        当前选中的设备处于离线状态，已禁止自动排队写入；设备恢复在线后可再生成操作预览。
      </div>
    </q-banner>
  </LocalByokAiAssistant>
</template>

<script lang="ts">
import { ref } from 'vue'
import type { AssistantTarget } from '../../services/ai/assistantScope'
import { loadSavedServiceMode, type AssistantServiceMode } from '../../services/ai/assistantMode'

// 两种布局共享当前选择，不跨登录身份沿用。
const target = ref<AssistantTarget>('local')
const serviceMode = ref<AssistantServiceMode>(loadSavedServiceMode() ?? 'byo')
const localId = ref('')
const nodes = ref<Awaited<ReturnType<typeof listCloudNodes>>>([])
let owner = ''
let request = 0
</script>

<script setup lang="ts">
import { computed, watch } from 'vue'
import LocalByokAiAssistant from './LocalByokAiAssistant.vue'
import UserAiAssistant from './UserAiAssistant.vue'
import { useAuthStore } from '../../stores/auth'
import { listCloudNodes, localGatewayApi } from '../../services/local/localApi'
import { isNodeOffline, isTargetOffline, scopeKey } from '../../services/ai/assistantScope'
import {
  acknowledgeOfficialNotice,
  isOfficialNoticeAcknowledged,
  OFFICIAL_CLOUD_PRIVACY_NOTICE,
  saveServiceMode,
  SERVICE_MODE_OPTIONS,
} from '../../services/ai/assistantMode'
import { leaveByokSession } from '../../services/ai/assistantSessionController'
import type { AssistantUiMode } from '../../services/ai/liteNavigation'

const props = defineProps<{ modelValue: boolean; uiMode?: AssistantUiMode }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
const auth = useAuthStore()
const tenant = computed(() => auth.currentTenant?.tenant_id ?? auth.user?.tenant_id)
const identity = computed(() => JSON.stringify([tenant.value, auth.user?.user_id]))
const key = computed(() =>
  scopeKey(tenant.value, auth.user?.user_id, localId.value, target.value, serviceMode.value),
)
const officialNoticeAck = ref(isOfficialNoticeAcknowledged())
const showOfficialNotice = computed(() => serviceMode.value === 'official' && !officialNoticeAck.value)
const targetOffline = computed(() => isTargetOffline(target.value, nodes.value))

watch(serviceMode, (next) => saveServiceMode(next))
watch(key, (_, previous) => leaveByokSession(previous), { flush: 'sync' })
watch(identity, id => {
  if (id === owner) return
  owner = id
  request++
  nodes.value = []
  target.value = 'local'
}, { immediate: true, flush: 'sync' })

const options = computed(() => [
  { label: '本机', value: 'local' },
  ...nodes.value
    .filter(n => n.node_id && String(n.node_id) !== localId.value)
    .map(n => ({
      label: `${n.node_name || n.name || '设备'} · ${n.node_id}${isNodeOffline(n) ? '（离线）' : ''}`,
      value: 'node:' + n.node_id,
    })),
  { label: '全网诊断（只读）', value: 'network' },
  { label: '使用帮助', value: 'help' },
])

function onAckOfficialNotice(): void {
  acknowledgeOfficialNotice()
  officialNoticeAck.value = true
}

async function refresh() {
  const id = ++request
  const status = await localGatewayApi.getNodeStatus().catch(() => null)
  if (id !== request) return
  if (status?.node_id) localId.value = String(status.node_id)
  const list = await listCloudNodes().catch(() => null)
  if (id !== request || !list) return
  nodes.value = list
  if (!options.value.some(o => o.value === target.value)) target.value = 'local'
}
watch(() => props.modelValue, open => { if (open) return refresh() }, { immediate: true })
</script>
