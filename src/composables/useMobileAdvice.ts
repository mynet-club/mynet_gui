import { ref } from 'vue'
import { nodeService, type MobileAdvice } from '../services/node/nodeService'

type AdviceRow = MobileAdvice & { state: 'ready' | 'saving' | 'done' | 'error' }

export function adviceDetail(item: AdviceRow): string {
  if (item.state === 'done') return `已保存 MTU ${item.mtu}。请在该设备同步配置后，断开并重新连接 MyNet VPN。`
  if (item.state === 'error') return '未能保存。请重试，或刷新控制中心检查设备状态。'
  return `建议将已保存的 MTU 从 ${item.mtu} 调至 ${item.target}，减少移动网络中的分片。保存后需要重新连接 VPN。`
}

export function useMobileAdvice() {
  const mobileAdvice = ref<AdviceRow[]>([])
  let revision = 0

  async function loadAdvice() {
    if (mobileAdvice.value.some(row => row.state === 'saving')) return
    const request = ++revision
    const rows = await nodeService.mobileRecommendations()
    if (revision === request) mobileAdvice.value = rows.map(row => ({ ...row, state: 'ready' }))
  }

  async function optimize(item: AdviceRow) {
    if (item.state === 'saving' || item.state === 'done') return
    revision++
    item.state = 'saving'
    try {
      const result = await nodeService.optimizeMobileMtu(item.node_id)
      if (!result.changed) {
        mobileAdvice.value = mobileAdvice.value.filter(row => row.node_id !== item.node_id)
        return
      }
      item.mtu = result.mtu
      item.state = 'done'
    } catch {
      item.state = 'error'
    }
  }

  return { mobileAdvice, loadAdvice, optimize }
}
