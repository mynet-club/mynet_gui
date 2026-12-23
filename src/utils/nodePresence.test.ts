import { describe, expect, it } from 'vitest'
import {
  CONNECTION_STATUS_META,
  ConnectionPresenceStore,
  DEVICE_STATUS_META,
  canAttemptNetworkAccess,
  canUseManagementService,
  compareByDualStatus,
  getCombinedStatusTooltip,
  matchesDualStatusFilter,
  resolveConnectionPresence,
  resolveDevicePresence,
  resolveSnapshotConnectionPresence,
  summarizeDualStatus,
  type ConnectionStatus,
  type DeviceStatus,
} from './nodePresence'

describe('nodePresence dual-status architecture (all 19 required regression scenarios)', () => {
  const NOW = 1_800_000_000

  it('1. validates full DeviceStatus x ConnectionStatus matrix independently without mutual overwrite', () => {
    const deviceStates: DeviceStatus[] = ['online', 'offline', 'unmanaged', 'unknown']
    const connStates: ConnectionStatus[] = ['direct', 'relay', 'disconnected', 'connecting', 'unknown']

    for (const ds of deviceStates) {
      for (const cs of connStates) {
        const device = resolveDevicePresence({
          node_id: 'n1',
          device_status: ds,
          management_supported: ds === 'online' || ds === 'offline' ? true : ds === 'unmanaged' ? false : null,
          // Deliberately inject conflicting connection fields to ensure device status ignores them
          link: cs,
          latency_ms: 15,
          routed: true,
        })
        const conn = resolveConnectionPresence(
          {
            node_id: 'n1',
            connection_status: cs,
            latency_ms: cs === 'direct' ? 20 : 20,
            last_confirmed_at: cs === 'direct' || cs === 'relay' ? NOW - 5 : null,
            routed: true,
          },
          { localNodeId: 'local-1', localRunning: true, nowSec: NOW }
        )

        expect(device.deviceStatus).toBe(ds)
        expect(conn.connectionStatus).toBe(cs)

        // Every combination allows attempting network access when VIP + auth + local network are ready
        const netAccess = canAttemptNetworkAccess({
          hasVirtualIp: true,
          authorized: true,
          localNetworkReady: true,
          deviceStatus: device.deviceStatus,
          connectionStatus: conn.connectionStatus,
        })
        expect(netAccess.allowed).toBe(true)

        // Management service is only allowed when deviceStatus === 'online'
        const mgmtAccess = canUseManagementService(device)
        expect(mgmtAccess.allowed).toBe(ds === 'online')
      }
    }
  })

  it('2. distinguishes fresh direct/relay evidence from stale historical records (75s window)', () => {
    const freshDirect = resolveConnectionPresence(
      { node_id: 'p1', connection_status: 'direct', latency_ms: 51, last_confirmed_at: NOW - 10, observed_at: NOW },
      { localNodeId: 'local-1', localRunning: true, nowSec: NOW }
    )
    expect(freshDirect.connectionStatus).toBe('direct')
    expect(freshDirect.latencyMs).toBe(51)
    expect(freshDirect.lastConfirmedAt).toBe(NOW - 10)

    // Peer powered off 120s ago: observed_at is fresh (just read), but last_confirmed_at is stale (>75s)
    const staleDirect = resolveConnectionPresence(
      { node_id: 'p1', connection_status: 'direct', latency_ms: 51, last_confirmed_at: NOW - 120, observed_at: NOW },
      { localNodeId: 'local-1', localRunning: true, nowSec: NOW }
    )
    expect(staleDirect.connectionStatus).toBe('disconnected')
    expect(staleDirect.latencyMs).toBeNull()
    expect(staleDirect.lastConfirmedAt).toBeNull()

    // Cloud historical snapshot also enforces 75s window
    const staleSnap = resolveSnapshotConnectionPresence(
      { node_id: 'local-1', peer_id: 'p1', online: true, conn_type: 'direct_ipv4', latency: 12, seen_at: new Date((NOW - 100) * 1000).toISOString() },
      { nowMs: NOW * 1000 }
    )
    expect(staleSnap.connectionStatus).toBe('disconnected')
    expect(staleSnap.latencyMs).toBeNull()
  })

  it('3. handles device offline + local direct connection (both coexist)', () => {
    const device = resolveDevicePresence({
      node_id: '2001',
      device_status: 'offline',
      management_supported: true,
      last_heartbeat_ts: NOW - 600,
    })
    const conn = resolveConnectionPresence(
      { node_id: '2001', connection_status: 'direct', latency_ms: 32, last_confirmed_at: NOW - 4, routed: true },
      { localNodeId: '1001', localRunning: true, nowSec: NOW }
    )

    expect(device.deviceStatus).toBe('offline')
    expect(conn.connectionStatus).toBe('direct')
    expect(conn.latencyMs).toBe(32)
    expect(getCombinedStatusTooltip(device.deviceStatus, conn.connectionStatus)).toBe(
      '设备管理服务当前离线，网络连接仍然可用。'
    )
    expect(canAttemptNetworkAccess({ hasVirtualIp: true, deviceStatus: device.deviceStatus, connectionStatus: conn.connectionStatus }).allowed).toBe(true)
    expect(canUseManagementService(device).allowed).toBe(false)
  })

  it('4. handles device online + local disconnected (never infer connected from cloud heartbeat)', () => {
    const device = resolveDevicePresence({
      node_id: '2002',
      device_status: 'online',
      management_supported: true,
      last_heartbeat_ts: NOW - 15,
    })
    const conn = resolveConnectionPresence(
      { node_id: '2002', connection_status: 'disconnected', latency_ms: 0, routed: true },
      { localNodeId: '1001', localRunning: true, nowSec: NOW }
    )

    expect(device.deviceStatus).toBe('online')
    expect(conn.connectionStatus).toBe('disconnected')
    expect(conn.latencyMs).toBeNull()
  })

  it('5. handles pure GNB unmanaged node with direct or relay connection (real-world case regression)', () => {
    // Cloud reports recently_online=false, node_status=2, machine_id=null, legacy_binding=true
    const device = resolveDevicePresence({
      node_id: '3822453162555334',
      node_status: 2,
      recently_online: false,
      machine_id: null,
      machine_bound: false,
      legacy_binding: true,
      node_ip: '10.182.236.185',
    })
    expect(device.deviceStatus).toBe('unmanaged')
    expect(device.managementSupported).toBe(false)
    expect(DEVICE_STATUS_META[device.deviceStatus].label).toBe('未托管')

    const directConn = resolveConnectionPresence(
      { node_id: '3822453162555334', link: 'direct', connection_status: 'direct', latency_ms: 51, last_confirmed_at: NOW - 5, routed: true },
      { localNodeId: '3764021915150630', localRunning: true, nowSec: NOW }
    )
    expect(directConn.connectionStatus).toBe('direct')
    expect(directConn.latencyMs).toBe(51)
    expect(CONNECTION_STATUS_META[directConn.connectionStatus].label).toBe('直连')

    const relayConn = resolveConnectionPresence(
      { node_id: '3822453162555334', link: 'relay', connection_status: 'relay', latency_ms: 86, last_confirmed_at: NOW - 5, routed: true },
      { localNodeId: '3764021915150630', localRunning: true, nowSec: NOW }
    )
    expect(relayConn.connectionStatus).toBe('relay')
    expect(relayConn.latencyMs).toBeNull()

    expect(canAttemptNetworkAccess({ hasVirtualIp: true, deviceStatus: device.deviceStatus, connectionStatus: directConn.connectionStatus }).allowed).toBe(true)
    expect(canUseManagementService(device).allowed).toBe(false)
  })

  it('6. sets connectionStatus to disconnected when local GNB stops without altering cloud DeviceStatus', () => {
    const store = new ConnectionPresenceStore()
    const seq1 = store.nextRequestSeq()
    store.applyLocalNodeStatus(
      seq1,
      {
        node_id: '1001',
        state: 'RUNNING',
        process_up: true,
        tun_up: true,
        observed_at: NOW,
        peers: [{ node_id: '2001', overlay: '10.0.0.2', connection_status: 'direct', latency_ms: 12, last_confirmed_at: NOW - 2 }],
      },
      NOW
    )
    expect(store.get('2001').connectionStatus).toBe('direct')

    const seq2 = store.nextRequestSeq()
    store.applyLocalNodeStatus(
      seq2,
      {
        node_id: '1001',
        state: 'STOPPED',
        process_up: false,
        tun_up: false,
        observed_at: NOW + 10,
        peers: [{ node_id: '2001', overlay: '10.0.0.2', connection_status: 'direct', latency_ms: 12, last_confirmed_at: NOW - 2 }],
      },
      NOW + 10
    )
    expect(store.get('2001').connectionStatus).toBe('disconnected')
    expect(store.get('2001').latencyMs).toBeNull()
  })

  it('7. sets connectionStatus to unknown (not bulk offline) on local API failure', () => {
    const store = new ConnectionPresenceStore()
    const seq1 = store.nextRequestSeq()
    store.applyLocalNodeStatus(seq1, {
      node_id: '1001',
      state: 'RUNNING',
      process_up: true,
      tun_up: true,
      peers: [{ node_id: '2001', connection_status: 'direct', latency_ms: 12, last_confirmed_at: NOW - 2 }],
    }, NOW)

    const seq2 = store.nextRequestSeq()
    store.markLocalApiFailure(seq2)
    expect(store.isLocalApiHealthy()).toBe(false)
    expect(store.get('2001').connectionStatus).toBe('unknown')
  })

  it('8. preserves valid local connection state when cloud API fails or returns empty', () => {
    const store = new ConnectionPresenceStore()
    const seq = store.nextRequestSeq()
    store.applyLocalNodeStatus(seq, {
      node_id: '1001',
      state: 'RUNNING',
      process_up: true,
      tun_up: true,
      peers: [{ node_id: '2001', connection_status: 'direct', latency_ms: 18, last_confirmed_at: NOW - 3 }],
    }, NOW)

    // Cloud API unavailable -> device presence falls back to unknown, local connection stays direct
    const device = resolveDevicePresence(null)
    expect(device.deviceStatus).toBe('unknown')
    expect(store.get('2001').connectionStatus).toBe('direct')
    expect(store.get('2001').latencyMs).toBe(18)
  })

  it('9. drops out-of-order stale async responses via monotonic request sequence', () => {
    const store = new ConnectionPresenceStore()
    const seqOld = store.nextRequestSeq()
    const seqNew = store.nextRequestSeq()

    // Newer response arrives first
    const appliedNew = store.applyLocalNodeStatus(seqNew, {
      node_id: '1001',
      state: 'RUNNING',
      process_up: true,
      tun_up: true,
      peers: [{ node_id: '2001', connection_status: 'direct', latency_ms: 15, last_confirmed_at: NOW }],
    }, NOW)
    expect(appliedNew).toBe(true)

    // Older response arrives late with disconnected state -> must be ignored
    const appliedOld = store.applyLocalNodeStatus(seqOld, {
      node_id: '1001',
      state: 'RUNNING',
      process_up: true,
      tun_up: true,
      peers: [{ node_id: '2001', connection_status: 'disconnected', latency_ms: 0 }],
    }, NOW)
    expect(appliedOld).toBe(false)
    expect(store.get('2001').connectionStatus).toBe('direct')
    expect(store.get('2001').latencyMs).toBe(15)
  })

  it('10 & 18. isolates connection cache across local identity switches and multiple observers', () => {
    const store = new ConnectionPresenceStore()

    // Observer A sees B as direct
    store.applyLocalNodeStatus(store.nextRequestSeq(), {
      node_id: 'observer-A',
      state: 'RUNNING',
      process_up: true,
      tun_up: true,
      peers: [{ node_id: 'target-B', overlay: '10.0.0.2', connection_status: 'direct', latency_ms: 11, last_confirmed_at: NOW }],
    }, NOW)

    // Observer C sees B as relay
    store.applyLocalNodeStatus(store.nextRequestSeq(), {
      node_id: 'observer-C',
      state: 'RUNNING',
      process_up: true,
      tun_up: true,
      peers: [{ node_id: 'target-B', overlay: '10.0.0.2', connection_status: 'relay', last_confirmed_at: NOW }],
    }, NOW)

    // Observer D sees B as disconnected
    store.applyLocalNodeStatus(store.nextRequestSeq(), {
      node_id: 'observer-D',
      state: 'RUNNING',
      process_up: true,
      tun_up: true,
      peers: [{ node_id: 'target-B', overlay: '10.0.0.2', connection_status: 'disconnected' }],
    }, NOW)

    expect(store.get('target-B', '10.0.0.2', 'observer-A').connectionStatus).toBe('direct')
    expect(store.get('target-B', '10.0.0.2', 'observer-C').connectionStatus).toBe('relay')
    expect(store.get('target-B', '10.0.0.2', 'observer-D').connectionStatus).toBe('disconnected')

    // Switching to fresh observer E must not leak cached status from A/C/D
    store.switchObserver('observer-E')
    expect(store.get('target-B', '10.0.0.2').connectionStatus).toBe('unknown')
  })

  it('11. handles direct -> relay -> direct transitions cleanly', () => {
    const store = new ConnectionPresenceStore()
    store.applyLocalNodeStatus(store.nextRequestSeq(), {
      node_id: '1001',
      state: 'RUNNING',
      process_up: true,
      tun_up: true,
      peers: [{ node_id: '2001', connection_status: 'direct', latency_ms: 20, last_confirmed_at: NOW }],
    }, NOW)
    expect(store.get('2001').connectionStatus).toBe('direct')
    expect(store.get('2001').latencyMs).toBe(20)

    store.applyLocalNodeStatus(store.nextRequestSeq(), {
      node_id: '1001',
      state: 'RUNNING',
      process_up: true,
      tun_up: true,
      peers: [{ node_id: '2001', connection_status: 'relay', latency_ms: 20, last_confirmed_at: NOW + 10 }],
    }, NOW + 10)
    expect(store.get('2001').connectionStatus).toBe('relay')
    expect(store.get('2001').latencyMs).toBeNull()

    store.applyLocalNodeStatus(store.nextRequestSeq(), {
      node_id: '1001',
      state: 'RUNNING',
      process_up: true,
      tun_up: true,
      peers: [{ node_id: '2001', connection_status: 'direct', latency_ms: 19, last_confirmed_at: NOW + 20 }],
    }, NOW + 20)
    expect(store.get('2001').connectionStatus).toBe('direct')
    expect(store.get('2001').latencyMs).toBe(19)
  })

  it('12. stays backward-compatible with legacy mynetd and legacy cloud API responses', () => {
    // Legacy mynetd: only has `link`, no `connection_status`, no `last_confirmed_at`
    const legacyPeer = resolveConnectionPresence(
      { node_id: '2001', link: 'direct', latency_ms: 45, routed: true },
      { localNodeId: '1001', localRunning: true, nowSec: NOW }
    )
    expect(legacyPeer.connectionStatus).toBe('direct')
    expect(legacyPeer.latencyMs).toBe(45)

    // Legacy cloud API: has machine_id + last_seen, no device_status
    const legacyOnline = resolveDevicePresence(
      { node_id: '2001', node_status: 2, machine_id: 'm1', last_seen: new Date((NOW - 20) * 1000).toISOString() },
      { nowSec: NOW }
    )
    expect(legacyOnline.deviceStatus).toBe('online')
    expect(legacyOnline.managementSupported).toBe(true)

    // Legacy cloud API: missing machine_id but has node_app_version -> offline (not unmanaged!)
    const legacyManagedOffline = resolveDevicePresence(
      { node_id: '2002', node_status: 1, machine_id: null, node_app_version: '0.8.0' },
      { nowSec: NOW }
    )
    expect(legacyManagedOffline.deviceStatus).toBe('offline')
    expect(legacyManagedOffline.managementSupported).toBe(true)

    // Missing evidence -> unknown (never blindly unmanaged)
    const insufficient = resolveDevicePresence({ node_id: '2003', node_status: -1 }, { nowSec: NOW })
    expect(insufficient.deviceStatus).toBe('unknown')
    expect(insufficient.managementSupported).toBeNull()
  })

  it('13 & 14. validates dual-dimension summaries, filters, and sorting', () => {
    const items = [
      { name: 'shizheng', deviceStatus: 'unmanaged' as DeviceStatus, connectionStatus: 'direct' as ConnectionStatus, latencyMs: 51 },
      { name: 'MacBook', deviceStatus: 'online' as DeviceStatus, connectionStatus: 'direct' as ConnectionStatus, latencyMs: 12 },
      { name: 'NAS', deviceStatus: 'online' as DeviceStatus, connectionStatus: 'relay' as ConnectionStatus, latencyMs: null },
      { name: 'Office-PC', deviceStatus: 'online' as DeviceStatus, connectionStatus: 'disconnected' as ConnectionStatus, latencyMs: null },
      { name: 'Windows-PC', deviceStatus: 'offline' as DeviceStatus, connectionStatus: 'disconnected' as ConnectionStatus, latencyMs: null },
      { name: 'Linux-PC', deviceStatus: 'offline' as DeviceStatus, connectionStatus: 'direct' as ConnectionStatus, latencyMs: 32 },
    ]

    const summary = summarizeDualStatus(items)
    expect(summary).toEqual({
      total: 6,
      deviceOnline: 3,
      deviceOffline: 2,
      deviceUnmanaged: 1,
      deviceUnknown: 0,
      connected: 4,
      direct: 3,
      relay: 1,
      connecting: 0,
      disconnected: 2,
      connectionUnknown: 0,
    })

    expect(items.filter((i) => matchesDualStatusFilter(i, 'connected')).map((i) => i.name)).toEqual([
      'shizheng',
      'MacBook',
      'NAS',
      'Linux-PC',
    ])
    expect(items.filter((i) => matchesDualStatusFilter(i, 'device_unmanaged')).map((i) => i.name)).toEqual(['shizheng'])

    const sorted = [...items].sort(compareByDualStatus).map((i) => i.name)
    expect(sorted).toEqual(['MacBook', 'Linux-PC', 'shizheng', 'NAS', 'Office-PC', 'Windows-PC'])
  })

  it('15. enforces authorization and local network readiness boundaries on network access', () => {
    expect(canAttemptNetworkAccess({ hasVirtualIp: true, authorized: false, localNetworkReady: true }).allowed).toBe(false)
    expect(canAttemptNetworkAccess({ hasVirtualIp: false, authorized: true, localNetworkReady: true }).allowed).toBe(false)
    expect(canAttemptNetworkAccess({ hasVirtualIp: true, authorized: true, localNetworkReady: false }).allowed).toBe(false)
  })

  it('16. keeps direct status when latency is missing or 0', () => {
    const zeroLat = resolveConnectionPresence(
      { node_id: 'p1', connection_status: 'direct', latency_ms: 0, last_confirmed_at: NOW - 2 },
      { localNodeId: 'local-1', localRunning: true, nowSec: NOW }
    )
    expect(zeroLat.connectionStatus).toBe('direct')
    expect(zeroLat.latencyMs).toBeNull()
  })

  it('17. never infers connected from routed=true or positive latency when link is invalid', () => {
    const routedOnly = resolveConnectionPresence(
      { node_id: 'p1', connection_status: 'disconnected', latency_ms: 25, routed: true },
      { localNodeId: 'local-1', localRunning: true, nowSec: NOW }
    )
    expect(routedOnly.connectionStatus).toBe('disconnected')
    expect(routedOnly.latencyMs).toBeNull()
    expect(routedOnly.routed).toBe(true)
  })
})

it('isolates observer and target identities even when addresses are reused', () => {
  const store = new ConnectionPresenceStore()
  const peer = { node_id: 'old', overlay: '10.0.0.2', link: 'direct', latency_ms: 42, routed: true }
  const status = { node_id: 'A', state: 'RUNNING', peers: [peer] }
  store.applyLocalNodeStatus(store.nextRequestSeq(), status)
  expect(store.get('old')).toMatchObject({ connectionStatus: 'direct', latencyMs: 42, routed: true })
  expect(store.get('new', peer.overlay).connectionStatus).toBe('unknown')
  expect(store.get('', peer.overlay).connectionStatus).toBe('direct')
  store.applyLocalNodeStatus(store.nextRequestSeq(), { ...status, peers: [peer, { ...peer, node_id: 'new' }] })
  expect(store.get('', peer.overlay).connectionStatus).toBe('unknown')
  store.applyLocalNodeStatus(store.nextRequestSeq(), { ...status, peers: [{ ...peer, local_node_id: 'B' }] })
  expect(store.get('old').connectionStatus).toBe('unknown')
  const pending = store.nextRequestSeq()
  store.switchObserver('B')
  expect(store.applyLocalNodeStatus(pending, status)).toBe(false)
  store.applyLocalNodeStatus(store.nextRequestSeq(), { ...status, active_node_id: 'B' })
  expect(store.get('old').connectionStatus).toBe('unknown')
})

it('does not interpret missing machine identity and an allocated IP as unmanaged', () => {
  expect(resolveDevicePresence({ machine_id: null, node_ip: '10.0.0.2', node_status: 2 }).deviceStatus).toBe('unknown')
})
