import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { LinkStatus, NodeStatus, type NodeSummary } from '../../../models/nodeSummary'
import {
  isTopologyLinkOnline,
  getTopologyLinkStatusLabel,
  getTopologyConnectionColor,
  getTopologyConnectionWidth,
  getTopologyNodeBorderColor,
  formatTopologyLatency,
  resetTopologyTooltip,
  type TopologyTooltipState,
  type VisualConnection,
} from '../topologyHelpers'

function makeNode(overrides: Partial<NodeSummary> = {}, omitLatency = false): NodeSummary {
  const base: NodeSummary = {
    peer_id: 101,
    node_id: 101,
    node_name: 'peer-a',
    user_name: 'alice',
    node_status: NodeStatus.ONLINE,
    link_status: LinkStatus.ONLINE,
    conn_type: 'direct_ipv4',
    ...(omitLatency ? {} : { latency: 12 }),
    rx_bytes: 1024,
    tx_bytes: 2048,
    wan_ip: '203.0.113.10',
    virtual_ip: '10.66.0.10',
    lan_ips: [],
    ip_addresses: [],
  }
  return { ...base, ...overrides }
}

describe('Q03: NodeTopologyView node/link state separation & tooltip cleanup', () => {
  it('handles all 4 node_status x link_status combinations independently', () => {
    const NODE_OFFLINE = 1 as NodeStatus
    const nOnLOn = makeNode({ node_status: NodeStatus.ONLINE, link_status: LinkStatus.ONLINE, conn_type: 'direct_ipv4', latency: 20 })
    const nOnLOff = makeNode({ node_status: NodeStatus.ONLINE, link_status: LinkStatus.OFFLINE, conn_type: 'direct_ipv4', latency: 20 })
    const nOffLOn = makeNode({ node_status: NODE_OFFLINE, link_status: LinkStatus.ONLINE, conn_type: 'relay', latency: 80 })
    const nOffLOff = makeNode({ node_status: NODE_OFFLINE, link_status: LinkStatus.OFFLINE, conn_type: 'offline' }, true)

    // 1. Node ONLINE + Link ONLINE
    expect(getTopologyNodeBorderColor(nOnLOn)).toBe('#4caf50')
    expect(isTopologyLinkOnline(nOnLOn)).toBe(true)
    expect(getTopologyConnectionColor(nOnLOn)).toBe('#4caf50')
    expect(getTopologyConnectionWidth(nOnLOn)).toBe(3)
    expect(getTopologyLinkStatusLabel(nOnLOn)).toBe('在线')

    // 2. Node ONLINE + Link OFFLINE (node stays green, link becomes grey/thin/offline)
    expect(getTopologyNodeBorderColor(nOnLOff)).toBe('#4caf50')
    expect(isTopologyLinkOnline(nOnLOff)).toBe(false)
    expect(getTopologyConnectionColor(nOnLOff)).toBe('#bbb')
    expect(getTopologyConnectionWidth(nOnLOff)).toBe(1.5)
    expect(getTopologyLinkStatusLabel(nOnLOff)).toBe('离线')

    // 3. Node OFFLINE + Link ONLINE (node orange, link blue relay)
    expect(getTopologyNodeBorderColor(nOffLOn)).toBe('#ff9800')
    expect(isTopologyLinkOnline(nOffLOn)).toBe(true)
    expect(getTopologyConnectionColor(nOffLOn)).toBe('#2196f3')
    expect(getTopologyConnectionWidth(nOffLOn)).toBe(2.5)
    expect(getTopologyLinkStatusLabel(nOffLOn)).toBe('在线')

    // 4. Node OFFLINE + Link OFFLINE
    expect(getTopologyNodeBorderColor(nOffLOff)).toBe('#ff9800')
    expect(isTopologyLinkOnline(nOffLOff)).toBe(false)
    expect(getTopologyConnectionColor(nOffLOff)).toBe('#bbb')
    expect(getTopologyConnectionWidth(nOffLOff)).toBe(1.5)
    expect(getTopologyLinkStatusLabel(nOffLOff)).toBe('离线')
  })

  it('shows unknown status when monitoring evidence is absent', () => {
    const unknownLink = makeNode({ node_status: NodeStatus.ONLINE, link_status: LinkStatus.OFFLINE, conn_type: 'unknown' })
    expect(isTopologyLinkOnline(unknownLink)).toBe(false)
    expect(getTopologyLinkStatusLabel(unknownLink)).toBe('未知（无监控数据）')
    expect(getTopologyConnectionColor(unknownLink)).toBe('#bbb')
  })

  it('preserves 0 ms latency and clears stale tooltip data on hide', () => {
    const zeroLatency = makeNode({ latency: 0 })
    expect(formatTopologyLatency(zeroLatency.latency)).toBe('0.0 ms')
    expect(getTopologyConnectionWidth(zeroLatency)).toBe(3)
    expect(formatTopologyLatency(undefined)).toBeNull()

    const tooltip: TopologyTooltipState = {
      show: true,
      type: 'connection',
      x: 100,
      y: 200,
      data: { ...zeroLatency, x: 10, y: 20, angle: 0 } as VisualConnection,
    }
    resetTopologyTooltip(tooltip)
    expect(tooltip.show).toBe(false)
    expect(tooltip.data).toBeNull()
  })

  it('ensures NodeTopologyView.vue has no legacy .online link checks or wanip typo', () => {
    const vueSrc = readFileSync(resolve(__dirname, '../NodeTopologyView.vue'), 'utf8')
    expect(vueSrc).not.toMatch(/tooltip\.data\.online\b/)
    expect(vueSrc).not.toMatch(/selectedNode\.online\b/)
    expect(vueSrc).not.toMatch(/conn\.online\b/)
    expect(vueSrc).not.toMatch(/selectedNode\.wanip\b/)
  })
})
