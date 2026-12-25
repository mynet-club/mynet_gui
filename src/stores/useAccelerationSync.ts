import { onMounted, onUnmounted } from 'vue'
import { runtimeInterval } from './localRead'

export function useAccelerationSync(refresh: () => void) {
  let timer: number
  const sync = () => { if (!document.hidden) refresh() }
  onMounted(() => {
    timer = window.setInterval(sync, runtimeInterval)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
  })
  onUnmounted(() => {
    window.clearInterval(timer)
    window.removeEventListener('focus', sync)
    document.removeEventListener('visibilitychange', sync)
  })
}
