import { describe, expect, it } from 'vitest'
import { linkedPeerIds } from '../../utils/linkedPeerIds'
import { mergeExitPeers } from './proxyExits'

describe('完整版 Proxy 出口', () => {
  const linked = linkedPeerIds([
    { node_id: 'a', target_node_id: 'local' },
    { node_id: 'local', target_node_id: 'b' },
    { node_id: 'another', target_node_id: 'c' },
  ], 'local')
  it('合并双向配对和本机快照，按 ID 去重，不混入其他设备的好友', () => {
    const list = mergeExitPeers([{ node_id: 'local' }, { node_id: 'a', overlay: '10.0.0.2' }],
      {}, 'local', linked, [{ friend_alias: '小明', nodes: [
        { id: 'a', name: '家里' }, { id: 'b', name: '办公室' }, { id: 'c' },
      ] }])
    expect(list.map(d => d.label)).toEqual(['小明 · 家里 · 10.0.0.2', '小明 · 办公室'])
    expect(list.map(d => d.value)).toEqual(['a', 'b'])
  })
  it('目录不可用时保留配对，配对不可用时保留本机快照', () => {
    expect(mergeExitPeers([], {}, 'local', linked, []).map(d => d.value)).toEqual(['a', 'b'])
    expect(mergeExitPeers([{ node_id: 'a' }, { node_id: 'net', overlay: '10.0.0.0' }],
      {}, 'local', new Set(), []).map(d => d.value)).toEqual(['a'])
  })
})
