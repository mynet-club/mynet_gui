import { describe, expect, it } from 'vitest'
import { indexPairs, pairSummary } from './friendPairs'

describe('好友设备配对', () => {
  const states = indexPairs({
    connected_pairs: [{ node_id: 11, target_node_id: 1 }],
    requests: {
      sent: [{ source_node_id: '1', target_node_id: '12' }],
      pending: [{ source_node_id: '11', target_node_id: '2' }]
    }
  })

  it('2 × 2 组合中仅已有关系的三对被标记', () => {
    expect(states.get('1:11')).toBe('已连接')
    expect(states.get('1:12')).toBe('待对方审批')
    expect(states.get('2:11')).toBe('待我审批')
    expect(states.has('2:12')).toBe(false)
  })

  it('只汇总已选的我的设备，切换选择后不沿用其他设备的状态', () => {
    expect(pairSummary(states, ['1', '2'], '11')).toBe('1 组已连接 · 1 组待我审批')
    expect(pairSummary(states, ['1'], '12')).toBe('1 组待对方审批')
    expect(pairSummary(states, ['2'], '12')).toBe('')
    expect(pairSummary(states, [], '11')).toBe('')
  })
})
