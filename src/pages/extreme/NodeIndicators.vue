<script setup lang="ts">
import { ref, watch } from 'vue'
import { CONNECTION_STATUS_META, DEVICE_STATUS_META, isConnectionActive, type ConnectionPresence, type DevicePresence } from '../../utils/nodePresence'
import { heartbeatAdvanced } from './indicatorActivity'

const props = defineProps<{ device: DevicePresence; link: ConnectionPresence; traffic?: number | undefined }>()
const heart = ref<HTMLElement>()
const chain = ref<HTMLElement>()

function pulse(el?: HTMLElement) {
  if (!el || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  // A single pulse per observed change. No repeating or synthetic animation.
  el.animate([
    { backgroundColor: 'currentColor', boxShadow: '0 0 7px currentColor', offset: 0 },
    { backgroundColor: 'currentColor', boxShadow: '0 0 5px currentColor', offset: .32 },
    { boxShadow: '0 0 0 transparent' }
  ], { duration: 530, easing: 'ease-out' })
  el.firstElementChild?.animate([{ stroke: '#fff' }, { stroke: '#fff', offset: .35 }, { stroke: 'currentColor' }], 530)
}
watch(() => props.device, (next, prev) => {
  if (heartbeatAdvanced(prev, next, Date.now() / 1000)) pulse(heart.value)
})
watch(() => props.traffic, value => {
  if (value && isConnectionActive(props.link.connectionStatus)) pulse(chain.value)
})
</script>

<template>
  <span class="node-leds">
    <span :class="device.deviceStatus">
      <i ref="heart" data-led="heartbeat" aria-label="设备心跳">
        <svg viewBox="0 0 24 24"><path d="M2 12h5l3-8 4 16 3-8h5"/></svg>
      </i>
      {{ DEVICE_STATUS_META[device.deviceStatus].label }}
    </span>
    <span :class="link.connectionStatus">
      <i ref="chain" data-led="traffic" aria-label="网络连接">
        <svg viewBox="0 0 24 24"><path d="M10 14a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1L11.5 5.5M14 10a5 5 0 0 0-7.1 0l-3 3A5 5 0 0 0 11 20l1.5-1.5"/></svg>
      </i>
      {{ CONNECTION_STATUS_META[link.connectionStatus].label }}
      <small v-if="link.latencyMs != null">{{ link.latencyMs }} ms</small>
    </span>
  </span>
</template>

<style scoped>
.node-leds { display:grid; flex:none; gap:2px; width:105px; font-size:11.5px; font-weight:500; line-height:18px; text-align:left }
.node-leds > span { display:flex; gap:5px; align-items:center; color:var(--label-2); white-space:nowrap }
.node-leds .online,.node-leds .direct { color:var(--green) }
.node-leds .relay { color:var(--accent) }
.node-leds .connecting { color:var(--orange) }
.node-leds i { display:grid; place-items:center; width:22px; height:16px; flex:none; border-radius:5px; background:color-mix(in srgb,currentColor 13%,transparent) }
.node-leds svg { width:14px; height:14px; stroke:currentColor; stroke-width:2.2; stroke-linecap:round; stroke-linejoin:round; fill:none }
.node-leds small { margin-left:auto; font:500 10.5px Menlo,monospace; letter-spacing:-.35px }
</style>
