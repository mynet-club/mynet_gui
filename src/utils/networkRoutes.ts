import type { LocalNodeStatus, LocalPeer } from '../types/local'
import { peerDisplayName, type NodeNameSource } from './nodeDisplay'

export interface LanSubnetItem {
  cidr: string
  rawIp: string
  mask: string
  ownerNodeId: string
  iface: string
  ok: boolean
}

export interface EndpointTreeNode {
  nodeId: string
  name: string
  overlay: string
  link: string
  latencyMs: number | null
  routed: boolean
  isSelf: boolean
  lanSubnets: LanSubnetItem[]
}

export interface SystemRouteEntry {
  id: string
  destination: string
  gateway: string
  flags: string
  iface: string
  isMyNet: boolean
  deletable: boolean
  protectReason: string
  raw: string
}

/** 判断一个目标字符串是否属于网段/子网路由（非单机 /32 端节点）。 */
export function isSubnetDest(dest: string): boolean {
  const s = dest.trim()
  if (!s) return false
  if (s.includes('/')) return !/\/32$/.test(s)
  return /^\d+\.\d+\.\d+\.0$/.test(s)
}

/** 将点分掩码（如 255.255.255.0）转为前缀长度（24）。 */
export function maskToPrefix(mask: string): number {
  const parts = mask.trim().split('.').map((x) => Number(x))
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return 24
  }
  let bits = 0
  for (const octet of parts) {
    let v = octet
    while (v & 0x80) {
      bits++
      v = (v << 1) & 0xff
    }
  }
  return bits
}

/**
 * 将 node-status 中的端节点与 route.conf 中的子网/LAN 路由分离并组装为树形结构：
 * - 主体只包含真实端节点（排除混在 peers 里的 .0/24 网段行）；
 * - 每个端节点下挂其拥有的 LAN 子网列表（按 node_id 精确归属）。
 */
export function buildEndpointTree(
  status: LocalNodeStatus,
  names: NodeNameSource,
): {
  selfNode: EndpointTreeNode | null
  endpoints: EndpointTreeNode[]
  orphanSubnets: LanSubnetItem[]
  totalSubnets: number
} {
  const missingSet = new Set((status.missing_routes || []).map((x) => x.trim()))
  const tunIface = status.tun_iface || 'utun'
  const rawPeers: LocalPeer[] = status.peers || []

  // 1. 先从 peers 中提取真实端节点（排除网段行）
  const nodeMap = new Map<string, EndpointTreeNode>()
  let selfNode: EndpointTreeNode | null = null

  // 记录 peers 里的网段行可达性（key = rawIp 或 cidr）
  const subnetRoutedMap = new Map<string, boolean>()

  for (const p of rawPeers) {
    const overlay = String(p.overlay || '').trim()
    const nodeId = String(p.node_id || '').trim()
    if (!p.is_self && isSubnetDest(overlay)) {
      subnetRoutedMap.set(overlay, Boolean(p.routed))
      subnetRoutedMap.set(`${overlay}/24`, Boolean(p.routed))
      continue
    }
    const key = nodeId || overlay
    if (!key) continue
    const node: EndpointTreeNode = {
      nodeId,
      name: peerDisplayName(p, names),
      overlay: overlay || '—',
      link: String(p.link || (p.is_self ? 'local' : 'unknown')),
      latencyMs: typeof p.latency_ms === 'number' && p.latency_ms > 0 ? p.latency_ms : null,
      routed: p.is_self ? true : Boolean(p.routed),
      isSelf: Boolean(p.is_self),
      lanSubnets: [],
    }
    if (p.is_self) {
      selfNode = node
    } else {
      nodeMap.set(key, node)
    }
  }

  // 2. 解析 route.conf 中的非主机掩码行（node_id|network|netmask），挂到对应端节点下
  const seenSubnet = new Set<string>()
  const ownedCidrs = new Set<string>()
  const orphanSubnets: LanSubnetItem[] = []
  const routeLines = String(status.route_conf_text || '').split('\n')

  for (const rawLine of routeLines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const parts = line.split('|').map((s) => s.trim())
    if (parts.length < 3) continue
    const [ownerId, ip, mask] = parts
    if (!ownerId || !ip || !mask || ip.includes(':')) continue
    if (mask === '255.255.255.255') continue

    const prefix = maskToPrefix(mask)
    const cidr = ip.includes('/') ? ip : `${ip}/${prefix}`
    const dedupKey = `${ownerId}|${cidr}`
    if (seenSubnet.has(dedupKey)) continue
    seenSubnet.add(dedupKey)

    const ok = !missingSet.has(ip)
      && !missingSet.has(cidr)
      && (subnetRoutedMap.has(ip) ? Boolean(subnetRoutedMap.get(ip)) : true)

    const item: LanSubnetItem = {
      cidr,
      rawIp: ip,
      mask,
      ownerNodeId: ownerId,
      iface: tunIface,
      ok,
    }

    const parent = nodeMap.get(ownerId)
    if (parent) {
      parent.lanSubnets.push(item)
      ownedCidrs.add(cidr)
    } else if (selfNode && selfNode.nodeId === ownerId) {
      selfNode.lanSubnets.push(item)
      ownedCidrs.add(cidr)
    } else {
      orphanSubnets.push(item)
    }
  }

  // 3. 兜底：若 peers 中有网段行但 route.conf 没涵盖，按 node_id 补挂；
  // 若该网段已在 route.conf 中归属某个端节点，则跳过无 node_id 的重复行。
  for (const p of rawPeers) {
    const overlay = String(p.overlay || '').trim()
    if (p.is_self || !isSubnetDest(overlay)) continue
    const ownerId = String(p.node_id || '').trim()
    const cidr = overlay.includes('/') ? overlay : `${overlay}/24`
    if (!ownerId && ownedCidrs.has(cidr)) continue
    const dedupKey = `${ownerId}|${cidr}`
    if (seenSubnet.has(dedupKey)) continue
    seenSubnet.add(dedupKey)

    const item: LanSubnetItem = {
      cidr,
      rawIp: overlay.split('/')[0] || overlay,
      mask: '255.255.255.0',
      ownerNodeId: ownerId,
      iface: tunIface,
      ok: Boolean(p.routed) && !missingSet.has(overlay) && !missingSet.has(cidr),
    }
    const parent = ownerId ? nodeMap.get(ownerId) : undefined
    if (parent) {
      parent.lanSubnets.push(item)
      ownedCidrs.add(cidr)
    } else if (!ownedCidrs.has(cidr)) {
      orphanSubnets.push(item)
    }
  }

  const endpoints = Array.from(nodeMap.values()).sort((a, b) =>
    a.overlay.localeCompare(b.overlay, undefined, { numeric: true }),
  )
  for (const ep of endpoints) {
    ep.lanSubnets.sort((a, b) => a.cidr.localeCompare(b.cidr, undefined, { numeric: true }))
  }

  const totalSubnets = endpoints.reduce((sum, ep) => sum + ep.lanSubnets.length, 0) + orphanSubnets.length

  return { selfNode, endpoints, orphanSubnets, totalSubnets }
}

function protectReasonForDest(dest: string, gateway: string): string {
  const d = dest.trim().toLowerCase()
  if (!d || d === 'default' || d === '0.0.0.0' || d === '0.0.0.0/0') {
    return '默认路由受保护，禁止删除'
  }
  if (d.startsWith('127.') || d === '127') {
    return '本机回环路由受保护，禁止删除'
  }
  if (d.startsWith('169.254')) {
    return '链路本地路由受保护，禁止删除'
  }
  if (/^(22[4-9]|23\d|24\d|25[0-5])(\.|\/|$)/.test(d)) {
    return '组播/广播路由受保护，禁止删除'
  }
  if (gateway.toLowerCase().startsWith('link#') && !d.includes('/')) {
    return '本机直连链路由受保护'
  }
  return ''
}

/**
 * 将 macOS `netstat -rn -f inet` / Linux `ip route` / `route -n` 输出解析为逐条结构化路由。
 */
export function parseSystemRoutes(rawText?: string, tunIface?: string): SystemRouteEntry[] {
  if (!rawText || !rawText.trim()) return []
  const lines = rawText.split('\n')
  const entries: SystemRouteEntry[] = []
  const tun = (tunIface || '').trim()

  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx]?.trim() ?? ''
    if (
      !raw
      || raw.startsWith('Routing tables')
      || raw.startsWith('Internet')
      || raw.startsWith('Destination')
      || raw.startsWith('Kernel IP')
      || raw.startsWith('…')
    ) {
      continue
    }

    const cols = raw.split(/\s+/)
    if (cols.length < 3) continue

    // Linux `ip route show` 风格：`<dest> via <gw> dev <iface> ...` 或 `<dest> dev <iface> ...`
    if (cols.includes('dev')) {
      const dest = cols[0] || ''
      const viaIdx = cols.indexOf('via')
      const devIdx = cols.indexOf('dev')
      const gateway = viaIdx >= 0 && cols[viaIdx + 1] ? cols[viaIdx + 1]! : 'direct'
      const iface = devIdx >= 0 && cols[devIdx + 1] ? cols[devIdx + 1]! : '—'
      const protoIdx = cols.indexOf('proto')
      const flags = protoIdx >= 0 && cols[protoIdx + 1] ? cols[protoIdx + 1]! : ''
      const protectReason = protectReasonForDest(dest, gateway)
      entries.push({
        id: `${idx}_${dest}_${iface}`,
        destination: dest,
        gateway,
        flags,
        iface,
        isMyNet: Boolean(tun && iface === tun),
        deletable: protectReason === '',
        protectReason,
        raw,
      })
      continue
    }

    // macOS / BSD `netstat -rn -f inet`：Destination Gateway Flags Netif [Expire]
    const destination = cols[0] || ''
    const gateway = cols[1] || ''
    const flags = cols[2] || ''
    const iface = cols[3] || ''
    if (!destination || !iface) continue

    const protectReason = protectReasonForDest(destination, gateway)
    entries.push({
      id: `${idx}_${destination}_${iface}`,
      destination,
      gateway,
      flags,
      iface,
      isMyNet: Boolean(tun && iface === tun),
      deletable: protectReason === '',
      protectReason,
      raw,
    })
  }

  return entries
}
