import type { AssistantServiceMode } from './assistantMode'

export type AssistantTarget = 'local' | 'network' | 'help' | `node:${string}`

export interface KnownScopeNode {
  node_id?: string | number
  id?: string | number
  node_name?: string
  name?: string
  status?: string
  online?: boolean
}

export function scopeKey(
  tenant: unknown,
  user: unknown,
  local: string,
  target: AssistantTarget,
  mode?: AssistantServiceMode,
): string {
  const parts = [String(tenant ?? ''), String(user ?? ''), local, target]
  if (mode) parts.push(mode)
  return JSON.stringify(parts)
}

export function allowsTool(target: AssistantTarget, name: string): boolean {
  if (name === 'search_mynet_kb') return true
  if (target === 'help') return false
  if (target === 'network') {
    return [
      'network_health_audit',
      'diagnose_connection',
      'get_network_topology',
      'get_network_history',
      'get_task_status',
      'remote_check_health',
    ].includes(name)
  }
  if (target.startsWith('node:')) return ['remote_check_health', 'remote_upgrade'].includes(name)
  return ![
    'remote_upgrade',
    'remote_deploy_node',
    'remote_deploy_openwrt',
    'remote_set_gateway_dns',
    'rollback_operation',
  ].includes(name)
}

export function scopedArgs(target: AssistantTarget, name: string, raw: string): string {
  if (!allowsTool(target, name)) throw new Error('请切换到对应会话，再重新预览。')
  if (name === 'remote_check_health' && target.startsWith('node:')) {
    return JSON.stringify({ node_id: target.slice(5), mode: 'api' })
  }
  if (target === 'local' && name === 'apply_network_tuning' && JSON.parse(raw || '{}').scope === 'remote') {
    throw new Error('请先选择目标设备。')
  }
  return raw
}

export function isNodeOffline(node: KnownScopeNode | undefined | null): boolean {
  if (!node) return false
  if (node.online === false) return true
  const status = String(node.status || '').toLowerCase()
  return status === 'offline' || status === 'disconnected' || status === 'stopped'
}

export function isTargetOffline(target: AssistantTarget, nodes: readonly KnownScopeNode[]): boolean {
  if (!target.startsWith('node:')) return false
  const id = target.slice(5)
  const matched = nodes.find((n) => String(n.node_id ?? n.id ?? '') === id)
  return isNodeOffline(matched)
}

/**
 * 在「本机」会话中识别用户想修改其他设备的意图，引导切换至对应设备会话并重新预览，
 * 绝不自动静默修改其他设备。
 */
export function detectCrossDeviceWriteIntent(
  text: string,
  target: AssistantTarget,
  nodes: readonly KnownScopeNode[],
  localNodeId = '',
): { target: AssistantTarget; label: string } | null {
  if (target !== 'local') return null
  const isWriteLike = /(?:修改|关闭|开启|升级|重启|设置|配置|添加|删除|切换|部署|回滚)/.test(text)
  if (!isWriteLike) return null

  const lower = text.toLowerCase()
  for (const node of nodes) {
    const id = String(node.node_id ?? node.id ?? '').trim()
    if (!id || id === localNodeId) continue
    const name = String(node.node_name || node.name || '').trim()
    if (
      (id.length >= 4 && lower.includes(id.toLowerCase())) ||
      (name.length >= 2 && lower.includes(name.toLowerCase()))
    ) {
      return {
        target: `node:${id}`,
        label: `${name || '设备'} · ${id}`,
      }
    }
  }
  return null
}
