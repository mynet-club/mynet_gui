import { LinkStatus, type NodeSummary } from '../../models/nodeSummary'

export type VisualConnection = NodeSummary & { x: number; y: number; angle: number }

export interface TopologyTooltipState {
  show: boolean
  type: 'node' | 'connection'
  x: number
  y: number
  data: VisualConnection | null
}

export function isTopologyLinkOnline(conn: Pick<NodeSummary, 'link_status'> | null | undefined): boolean {
  return conn?.link_status === LinkStatus.ONLINE
}

export function getTopologyLinkStatusLabel(
  conn: Pick<NodeSummary, 'link_status' | 'conn_type'> | null | undefined
): string {
  if (!conn) return '未知'
  if (conn.link_status === LinkStatus.ONLINE) return '在线'
  if (conn.conn_type === 'unknown' || conn.conn_type === 'inferred_unverified') {
    return '未知（无监控数据）'
  }
  return '离线'
}

export function getTopologyConnectionColor(conn: Pick<NodeSummary, 'link_status' | 'conn_type'>): string {
  if (!isTopologyLinkOnline(conn) || conn.conn_type === 'offline' || conn.conn_type === 'unknown') {
    return '#bbb'
  }
  const connType = conn.conn_type || 'none'
  if (connType === 'dual_stack' || connType === 'direct_ipv4' || connType === 'direct_ipv6' || connType.startsWith('direct')) {
    return '#4caf50'
  }
  if (connType === 'relay' || connType === 'derp') {
    return '#2196f3'
  }
  return '#bbb'
}

export function getTopologyConnectionWidth(conn: Pick<NodeSummary, 'link_status' | 'latency'>): number {
  if (!isTopologyLinkOnline(conn) || conn.latency === undefined || conn.latency === null) {
    return 1.5
  }
  if (conn.latency < 50) return 3
  if (conn.latency < 100) return 2.5
  return 2
}

export function getTopologyNodeBorderColor(
  conn: Pick<NodeSummary, 'node_status'> & { peer_node_status?: number }
): string {
  const status = Number(conn.peer_node_status !== undefined ? conn.peer_node_status : conn.node_status)
  if (status === 2) return '#4caf50'
  if (status === 1) return '#ff9800'
  if (status === 0) return '#9e9e9e'
  if (status === -1) return '#ffc107'
  return '#9e9e9e'
}

export function formatTopologyLatency(latency: number | null | undefined): string | null {
  if (latency === undefined || latency === null || !Number.isFinite(latency)) {
    return null
  }
  return `${latency.toFixed(1)} ms`
}

export function resetTopologyTooltip(tooltip: TopologyTooltipState): void {
  tooltip.show = false
  tooltip.data = null
}
