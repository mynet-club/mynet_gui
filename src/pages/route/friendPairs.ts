import type { PendingConnection, RouteDataResponse } from '../../types'

type RequestPair = Pick<PendingConnection, 'source_node_id' | 'target_node_id'>
type PairData = Pick<RouteDataResponse, 'connected_pairs'> & {
  requests: { sent: RequestPair[]; pending: RequestPair[] }
}

export type PairState = '已连接' | '待对方审批' | '待我审批'

export function indexPairs(data: PairData) {
  const states = new Map<string, PairState>()
  for (const r of data.requests.sent) {
    states.set(`${r.source_node_id}:${r.target_node_id}`, '待对方审批')
  }
  for (const r of data.requests.pending) {
    states.set(`${r.target_node_id}:${r.source_node_id}`, '待我审批')
  }
  for (const r of data.connected_pairs ?? []) {
    states.set(`${r.node_id}:${r.target_node_id}`, '已连接')
    states.set(`${r.target_node_id}:${r.node_id}`, '已连接')
  }
  return states
}

export function pairSummary(states: Map<string, PairState>, sources: string[], target: string) {
  const counts = new Map<PairState, number>()
  for (const source of sources) {
    const state = states.get(`${source}:${target}`)
    if (state) counts.set(state, (counts.get(state) ?? 0) + 1)
  }
  return Array.from(counts, ([state, count]) => `${count} 组${state}`).join(' · ')
}
