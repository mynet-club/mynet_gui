export type AssistantTarget = 'local' | 'network' | 'help' | `node:${string}`

export function scopeKey(tenant: unknown, user: unknown, local: string, target: AssistantTarget) {
  return JSON.stringify([String(tenant ?? ''), String(user ?? ''), local, target])
}

export function allowsTool(target: AssistantTarget, name: string) {
  if (name === 'search_mynet_kb') return true
  if (target === 'help') return false
  if (target === 'network') return ['network_health_audit', 'diagnose_connection', 'get_network_topology',
    'get_network_history', 'get_task_status', 'remote_check_health'].includes(name)
  if (target.startsWith('node:')) return ['remote_check_health', 'remote_upgrade'].includes(name)
  return !['remote_upgrade', 'remote_deploy_node', 'remote_deploy_openwrt', 'remote_set_gateway_dns',
    'rollback_operation'].includes(name)
}

export function scopedArgs(target: AssistantTarget, name: string, raw: string) {
  if (!allowsTool(target, name)) throw new Error('请切换到对应会话，再重新预览。')
  if (name === 'remote_check_health' && target.startsWith('node:')) {
    return JSON.stringify({ node_id: target.slice(5), mode: 'api' })
  }
  if (target === 'local' && name === 'apply_network_tuning' && JSON.parse(raw || '{}').scope === 'remote') {
    throw new Error('请先选择目标设备。')
  }
  return raw
}
