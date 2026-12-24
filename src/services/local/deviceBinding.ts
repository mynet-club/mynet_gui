import { localHttp, readLocalTenantId } from './localApi'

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
  if (!id.trim()) return false
  try {
    const { data } = await localHttp.get('/node-status', { params: { expected_node_id: id }, timeout: 8000 })
    return data?.target_running === true
  } catch {
    return false
  }
}

export interface AtomicConnectResponse {
  success?: boolean
  stage?: string
  message?: string
  steps?: unknown
  data?: {
    created?: boolean
    tenant_id?: string
    machine_id?: string
    node?: { node_id?: string | number; node_ip?: string }
  }
}

function requireStarted(body?: AtomicConnectResponse): AtomicConnectResponse {
  if (body?.success !== true || body.stage !== 'started') {
    throw new Error(body?.message || '本机 Agent 未确认启动，请检查版本和连接状态')
  }
  return body
}

export async function activateAndConnect(tenant: string, node: string, vpnType?: string) {
  const { data } = await localHttp.post('/config/activate-connect', {
    tenant, node, connect: true, vpn_type: vpnType
  }, { timeout: 180000 })
  return requireStarted(data)
}

export async function deployAndConnect(
  nodeId: string,
  options?: { separateFrom?: string; privateHex?: string }
): Promise<AtomicConnectResponse> {
  const { data } = await localHttp.post('/wizard/deploy-connect', {
    node_id: nodeId,
    ...(options?.separateFrom ? { separate_from: options.separateFrom } : {}),
    ...(options?.privateHex ? { private_hex: options.privateHex } : {}),
  }, { timeout: 300000 })
  return requireStarted(data)
}

export async function autoCreateAndConnect(payload: {
  nodeName: string
  separateFrom?: string
  vpnType?: string
}): Promise<AtomicConnectResponse> {
  const { data } = await localHttp.post('/wizard/create-connect', {
    node_name: payload.nodeName,
    ...(payload.separateFrom ? { separate_from: payload.separateFrom } : {}),
    vpn_type: payload.vpnType || 'gnb',
    connect: true,
  }, { timeout: 300000 })
  if (data?.success === true && data.data?.created === false) return data
  return requireStarted(data)
}

export async function bindAndConnect(id: string, cancelled: () => boolean) {
  await deployAndConnect(id)
  for (let attempt = 0; attempt < 10 && !cancelled(); attempt++) {
    if (await checkDeviceOnline(id)) return true
    if (attempt < 9) await new Promise(resolve => setTimeout(resolve, 1500))
  }
  return false
}
