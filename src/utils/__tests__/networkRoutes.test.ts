import { describe, it, expect } from 'vitest'
import { buildEndpointTree, parseSystemRoutes } from '../networkRoutes'

describe('networkRoutes', () => {
  it('separates peer endpoints from LAN subnets and builds a hierarchical tree', () => {
    const status = {
      tun_iface: 'utun4',
      overlay_ip: '10.182.236.10',
      peers: [
        { node_id: '100', overlay: '10.182.236.10', is_self: true, routed: true, link: 'local' },
        { node_id: '182', overlay: '10.182.236.182', is_self: false, routed: true, link: 'Direct', latency_ms: 12 },
        { node_id: '182', overlay: '192.168.100.0', is_self: false, routed: true, link: 'unknown' },
        { node_id: '', overlay: '192.168.0.0', is_self: false, routed: true, link: 'unknown' },
        { node_id: '180', overlay: '10.182.236.180', is_self: false, routed: true, link: 'Relay', latency_ms: 48 },
      ],
      route_conf_text: [
        '100|10.182.236.10|255.255.255.255',
        '182|10.182.236.182|255.255.255.255',
        '182|192.168.100.0|255.255.255.0',
        '182|192.168.0.0|255.255.255.0',
      ].join('\n'),
    }

    const res = buildEndpointTree(status, { '182': 'N182 公司网关', '180': 'SG Index' })
    expect(res.endpoints).toHaveLength(2)
    expect(res.orphanSubnets).toHaveLength(0)
    expect(res.totalSubnets).toBe(2)

    const n182 = res.endpoints.find((e) => e.nodeId === '182')
    expect(n182?.name).toBe('N182 公司网关')
    expect(n182?.lanSubnets.map((s) => s.cidr)).toEqual(['192.168.0.0/24', '192.168.100.0/24'])
  })

  it('parses macOS netstat routes and protects default/loopback routes from deletion', () => {
    const sample = `
Routing tables
Internet:
Destination        Gateway            Flags               Netif Expire
default            192.168.0.1        UGScg                 en0
127                127.0.0.1          UCS                   lo0
10.182.236.182     utun4              UHSc                utun4
192.168.100/24     utun4              USc                 utun4
`
    const rows = parseSystemRoutes(sample, 'utun4')
    expect(rows).toHaveLength(4)

    const def = rows.find((r) => r.destination === 'default')
    expect(def?.deletable).toBe(false)

    const lo = rows.find((r) => r.destination === '127')
    expect(lo?.deletable).toBe(false)

    const lan = rows.find((r) => r.destination === '192.168.100/24')
    expect(lan?.isMyNet).toBe(true)
    expect(lan?.deletable).toBe(true)
  })
})
