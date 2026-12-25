<template>
  <section class="ex-card ex-rows" aria-label="好友配置组网">
    <button
      type="button"
      class="ex-row-item ex-friend-device hoverable"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <span class="ex-glyph k-users"><ExtremeIcon name="users" :size="18" /></span>
      <div class="ex-row-main">
        <div class="ex-row-title">
          <span>配置组网</span>
          <span class="ex-tag">{{ linkedCount }} / {{ rows.length }} 已组网</span>
        </div>
        <div class="ex-row-sub">{{ peer.name }}（{{ peer.vip }}）</div>
      </div>
      <span class="ex-link">{{ expanded ? '收起' : '查看组网' }}</span>
    </button>
    <div v-if="expanded" class="ex-rows">
      <div class="ex-row-item">
        <span class="ex-hint">选择我的其他配置，与这台好友设备组网</span>
        <button type="button" class="ex-btn tonal ex-sm" :disabled="busy" @click="emit('refresh')">
          刷新
        </button>
      </div>
      <p v-if="notice" class="ex-hint" role="status">{{ notice }}</p>
      <div v-if="confirming" class="ex-card q-pa-md">
        <div class="ex-row-main">
          <div class="ex-row-title">确认配置组网</div>
          <div class="ex-row-sub">我的配置：{{ confirming.name }}（{{ confirming.vip }}）</div>
          <div class="ex-row-sub">好友配置：{{ peer.name }}（{{ peer.vip }}）</div>
          <p class="ex-hint">提交后需对方审批同意方可生效。</p>
        </div>
        <div class="ex-row-item">
          <button type="button" class="ex-btn ex-sm" :disabled="busy || !canSend" @click="confirmSend()">
            确认发送
          </button>
          <button type="button" class="ex-btn tonal ex-sm" :disabled="busy" @click="pendingId = null">
            取消
          </button>
        </div>
      </div>
      <p v-if="!rows.length" class="ex-hint">暂无可配置设备</p>
      <div v-for="row in rows" :key="row.device.id" class="ex-row-item" :data-state="row.state">
        <div class="ex-row-main">
          <div class="ex-row-title">
            <span>{{ row.device.name }}</span>
            <span v-if="row.device.isLocal" class="ex-tag">本机</span>
          </div>
          <div class="ex-row-sub">
            <span>{{ row.device.vip || row.device.id }}</span>
            <span class="ex-tag" :class="{ green: row.state === 'linked' }">{{ row.label }}</span>
          </div>
        </div>
        <button
          v-if="row.canRequest"
          type="button"
          class="ex-btn tonal ex-sm"
          :disabled="busy || !canSend"
          @click="startConfirm(row.device, row.canRequest)"
        >
          申请组网
        </button>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ExtremeIcon from './ExtremeIcon.vue'
import type { ExtremeDevice } from './extremePresets'
import type { RouteDataResponse } from '../../types'
import { linkState } from './friendLinks'
const props = defineProps<{
  peer: ExtremeDevice
  devices: ExtremeDevice[]
  data: RouteDataResponse | undefined
  busy: boolean
  canSend: boolean
  notice: string
}>()
const emit = defineEmits<{
  request: [source: ExtremeDevice]
  refresh: []
}>()
const expanded = ref(false)
const pendingId = ref<string | null>(null)
const stateLabels = {
  linked: '已组网',
  sent: '等待对方同意',
  received: '待我处理',
  available: '未组网',
  unknown: '状态未知',
} as const
const rows = computed(() =>
  props.devices.map((device) => {
    const state = linkState(props.data, device.id, props.peer.id)
    return {
      device,
      state,
      label: stateLabels[state],
      canRequest: !device.isLocal && state === 'available',
    }
  }),
)
const linkedCount = computed(() => rows.value.filter((r) => r.state === 'linked').length)
const confirming = computed(() => {
  if (!pendingId.value || props.busy || !props.canSend) return undefined
  return rows.value.find((r) => r.device.id === pendingId.value && r.canRequest)?.device
})
watch(
  () => props.peer.id,
  () => {
    pendingId.value = null
  },
)
function startConfirm(device: ExtremeDevice, canRequest: boolean) {
  if (props.busy || !props.canSend || !canRequest) return
  pendingId.value = device.id
}
function confirmSend() {
  const source = confirming.value
  if (!source || props.busy || !props.canSend) return
  if (source.isLocal || linkState(props.data, source.id, props.peer.id) !== 'available') return
  pendingId.value = null
  emit('request', source)
}
</script>
