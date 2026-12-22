import { localHttp, readLocalTenantId } from './localApi'
import { isNodeStatusOnline } from '../../utils/onboardingState'

export async function bindDevice(nodeId: string, separateFrom?: string) {
  const { data } = await localHttp.post('/wizard/bind-machine', {
    node_id: nodeId,
    ...(separateFrom ? { separate_from: separateFrom } : {}),
  }, { timeout: 60000 })
  if (data?.success !== true || String(data.data?.node?.node_id ?? '') !== nodeId) {
    throw new Error('云端未确认所选配置，已停止部署，请重新检测')
  }
  return String(data.data.tenant_id || '')
}

export async function activateDevice(node: string, tenantOverride?: string) {
  const tenant = tenantOverride || await readLocalTenantId()
  if (!tenant) throw new Error('未能获取当前网络区，请重新登录')
  const { data } = await localHttp.post('/config/active', { tenant, node, setup_only: true }, { timeout: 60000 })
  if (!data?.success) throw new Error(data?.message || '激活配置失败')
}

export async function checkDeviceOnline(id: string) {
  try {
    const { data } = await localHttp.get('/node-status', { timeout: 8000 })
    return isNodeStatusOnline(data?.data ?? data, id)
  } catch {
    return false
  }
}

export async function bindAndConnect(id: string, cancelled: () => boolean) {
  const tenant = await bindDevice(id)
  await activateDevice(id, tenant)
  // connect performs keys ensure/sync before starting the service.
  const { data } = await localHttp.post('/config/connect', {}, { timeout: 180000 })
  if (data?.success !== true) throw new Error(data?.message || '启动连接失败')
  for (let attempt = 0; attempt < 10 && !cancelled(); attempt++) {
    if (await checkDeviceOnline(id)) return true
    if (attempt < 9) await new Promise(resolve => setTimeout(resolve, 1500))
  }
  return false
}
