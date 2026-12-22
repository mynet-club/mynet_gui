<template>
  <div class="topo-wrap">
    <div class="row items-center justify-between q-mb-sm q-gutter-sm">
      <div class="row items-center q-gutter-sm">
        <span class="text-caption text-grey-7">筛选：</span>
        <q-checkbox v-model="show.direct" dense size="sm" label="直连" />
        <q-checkbox v-model="show.relay" dense size="sm" label="中继" />
        <q-checkbox v-model="show.offline" dense size="sm" label="离线" />
        <q-checkbox v-model="show.unknown" dense size="sm" label="未知" />
      </div>
      <div class="row items-center q-gutter-md text-caption text-grey-7">
        <span><span class="legend-line" style="border-color: #6366f1; border-style: dashed" /> Index 协调</span>
        <span><span class="legend-line" style="border-color: #10b981; border-style: solid" /> 直连</span>
        <span><span class="legend-line" style="border-color: #f59e0b; border-style: dashed" /> 中继</span>
        <span class="text-grey-6">悬停节点查看详情</span>
      </div>
    </div>

    <div class="topo-canvas" @mouseleave="clearHover">
      <svg :viewBox="`0 0 ${W} ${svgHeight}`" width="100%" height="auto" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="topo-bg" cx="50%" cy="34%" r="65%">
            <stop offset="0%" stop-color="#f8fafc" />
            <stop offset="100%" stop-color="#f1f5f9" />
          </radialGradient>

          <filter id="tile-shadow" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="3" stdDeviation="3.5" flood-color="#0f172a" flood-opacity="0.10" />
          </filter>
          <filter id="tile-shadow-lift" x="-35%" y="-35%" width="170%" height="170%">
            <feDropShadow dx="0" dy="10" stdDeviation="8" flood-color="#0f172a" flood-opacity="0.20" />
          </filter>
        </defs>

        <rect x="0" y="0" :width="W" :height="svgHeight" rx="14" fill="url(#topo-bg)" />

        <!-- 1. 本机 ↔ Index 连线（默认极细低透明度，悬停高亮） -->
        <g v-for="(idx, i) in placedIndexes" :key="'idx-line-' + i">
          <path
            :d="curvePath(selfPos.x, selfPos.y - 26, idx.x, idx.y + 24, 0)"
            fill="none"
            stroke="#6366f1"
            :stroke-width="hoveredIndex === i || hoveredSelf ? 2.2 : 1.2"
            stroke-dasharray="4 4"
            :stroke-opacity="hoveredIndex === i || hoveredSelf ? 0.92 : (hasHover ? 0.14 : 0.42)"
            class="topo-edge"
          />
        </g>

        <!-- 2. 本机 ↔ 对端连线（默认无标签、低密度细线，悬停对应节点时高亮） -->
        <g v-for="(nd, i) in placedPeers" :key="'peer-line-' + i">
          <path
            :d="peerEdgePath(nd)"
            fill="none"
            :stroke="nd.color"
            :stroke-width="hoveredPeerIdx === i ? 2.4 : (nd.kind === 'direct' ? 1.35 : 1.15)"
            :stroke-dasharray="nd.kind === 'direct' ? 'none' : '4 4'"
            :stroke-opacity="peerEdgeOpacity(i)"
            class="topo-edge"
          />
        </g>

        <!-- 3. Index 协调节点（云端/信号塔图标，Dock 悬停上浮放大） -->
        <g
          v-for="(idx, i) in placedIndexes"
          :key="'idx-node-' + i"
          class="dock-tile"
          :class="{ 'dock-hover': hoveredIndex === i }"
          :style="{ transformOrigin: `${idx.x}px ${idx.y}px` }"
          @mouseenter="onIndexEnter(idx, i)"
          @mouseleave="hoveredIndex = -1; hoverCard = null"
        >
          <g :filter="hoveredIndex === i ? 'url(#tile-shadow-lift)' : 'url(#tile-shadow)'">
            <rect
              :x="idx.x - 22"
              :y="idx.y - 22"
              width="44"
              height="44"
              rx="13"
              fill="#eef2ff"
              :stroke="hoveredIndex === i ? '#4f46e5' : '#c7d2fe'"
              :stroke-width="hoveredIndex === i ? 2 : 1.2"
            />
            <!-- 云端协调节点图标 -->
            <g :transform="`translate(${idx.x - 12}, ${idx.y - 12})`" fill="none" stroke="#4f46e5" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M6.5 17.5h11a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 8.7 4 4 0 0 0 6.5 17.5Z" />
              <circle cx="12" cy="13" r="1.3" fill="#4f46e5" stroke="none" />
            </g>
          </g>
          <text :x="idx.x" :y="idx.y + 35" text-anchor="middle" font-size="10.5" font-weight="600" fill="#312e81">
            {{ idx.shortTitle }}
          </text>
        </g>

        <!-- 4. 本机中心节点（笔记本电脑图标，Dock 悬停上浮放大） -->
        <g
          class="dock-tile"
          :class="{ 'dock-hover': hoveredSelf }"
          :style="{ transformOrigin: `${selfPos.x}px ${selfPos.y}px` }"
          @mouseenter="onSelfEnter"
          @mouseleave="hoveredSelf = false; hoverCard = null"
        >
          <g :filter="hoveredSelf ? 'url(#tile-shadow-lift)' : 'url(#tile-shadow)'">
            <rect
              :x="selfPos.x - 27"
              :y="selfPos.y - 27"
              width="54"
              height="54"
              rx="16"
              fill="#ecfdf5"
              :stroke="hoveredSelf ? '#059669' : '#34d399'"
              :stroke-width="hoveredSelf ? 2.4 : 1.8"
            />
            <!-- 本机笔记本图标 -->
            <g :transform="`translate(${selfPos.x - 14}, ${selfPos.y - 14})`" fill="none" stroke="#059669" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <rect x="4" y="5" width="20" height="13" rx="2" fill="#d1fae5" />
              <path d="M2 21h24" />
              <path d="M11 21h6" stroke-width="2.4" />
            </g>
            <!-- 在线状态圆点 -->
            <circle :cx="selfPos.x + 19" :cy="selfPos.y - 19" r="4.5" fill="#10b981" stroke="#ffffff" stroke-width="1.6" />
          </g>
          <text :x="selfPos.x" :y="selfPos.y + 42" text-anchor="middle" font-size="11.5" font-weight="700" fill="#065f46">
            {{ selfLabel }}
          </text>
        </g>

        <!-- 5. 对端设备节点（按设备类型匹配图标，无圆球、无 IP/子网堆叠，macOS Dock 悬停波浪上浮） -->
        <g
          v-for="(nd, i) in placedPeers"
          :key="'peer-node-' + i"
          class="dock-tile"
          :class="peerDockClass(nd, i)"
          :style="{ transformOrigin: `${nd.x}px ${nd.y}px` }"
          @mouseenter="onPeerEnter(nd, i)"
          @mouseleave="onPeerLeave"
        >
          <g :filter="hoveredPeerIdx === i ? 'url(#tile-shadow-lift)' : 'url(#tile-shadow)'">
            <rect
              :x="nd.x - 22"
              :y="nd.y - 22"
              width="44"
              height="44"
              rx="13"
              fill="#ffffff"
              :stroke="hoveredPeerIdx === i ? nd.color : '#dbe4ef'"
              :stroke-width="hoveredPeerIdx === i ? 2.2 : 1.2"
            />

            <!-- 设备类型专属矢量图标 -->
            <!-- 路由器 / 网关（带双天线） -->
            <g
              v-if="nd.deviceType === 'router'"
              :transform="`translate(${nd.x - 12}, ${nd.y - 12})`"
              fill="none"
              :stroke="nd.iconStroke"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <rect x="3" y="12" width="18" height="7" rx="2" :fill="nd.iconFill" />
              <path d="M7 12V6" />
              <path d="M17 12V6" />
              <circle cx="7" cy="5" r="1" :fill="nd.iconStroke" stroke="none" />
              <circle cx="17" cy="5" r="1" :fill="nd.iconStroke" stroke="none" />
              <circle cx="7.5" cy="15.5" r="0.9" :fill="nd.iconStroke" stroke="none" />
              <circle cx="11" cy="15.5" r="0.9" :fill="nd.iconStroke" stroke="none" />
              <path d="M14.5 15.5h3" />
            </g>

            <!-- Mac / 笔记本 -->
            <g
              v-else-if="nd.deviceType === 'mac'"
              :transform="`translate(${nd.x - 12}, ${nd.y - 12})`"
              fill="none"
              :stroke="nd.iconStroke"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <rect x="4" y="5" width="16" height="11" rx="1.8" :fill="nd.iconFill" />
              <path d="M2 18.5h20" />
            </g>

            <!-- Windows / 台式机 -->
            <g
              v-else-if="nd.deviceType === 'desktop'"
              :transform="`translate(${nd.x - 12}, ${nd.y - 12})`"
              fill="none"
              :stroke="nd.iconStroke"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <rect x="3.5" y="4.5" width="17" height="11.5" rx="1.8" :fill="nd.iconFill" />
              <path d="M12 16v3.5" />
              <path d="M8.5 19.5h7" />
            </g>

            <!-- 服务器 / NAS / 云主机 -->
            <g
              v-else-if="nd.deviceType === 'server'"
              :transform="`translate(${nd.x - 12}, ${nd.y - 12})`"
              fill="none"
              :stroke="nd.iconStroke"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <rect x="4" y="4.5" width="16" height="6" rx="1.5" :fill="nd.iconFill" />
              <rect x="4" y="13.5" width="16" height="6" rx="1.5" :fill="nd.iconFill" />
              <circle cx="7.5" cy="7.5" r="0.9" :fill="nd.iconStroke" stroke="none" />
              <circle cx="7.5" cy="16.5" r="0.9" :fill="nd.iconStroke" stroke="none" />
              <path d="M13 7.5h4" />
              <path d="M13 16.5h4" />
            </g>

            <!-- 手机 / 移动设备 -->
            <g
              v-else-if="nd.deviceType === 'mobile'"
              :transform="`translate(${nd.x - 12}, ${nd.y - 12})`"
              fill="none"
              :stroke="nd.iconStroke"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <rect x="7" y="3.5" width="10" height="17" rx="2.2" :fill="nd.iconFill" />
              <path d="M10.5 17.5h3" />
            </g>

            <!-- 通用端节点设备 -->
            <g
              v-else
              :transform="`translate(${nd.x - 12}, ${nd.y - 12})`"
              fill="none"
              :stroke="nd.iconStroke"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <rect x="5" y="5" width="14" height="14" rx="3" :fill="nd.iconFill" />
              <circle cx="12" cy="12" r="2.6" />
              <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5" />
            </g>

            <!-- 右上角链路状态小圆点 -->
            <circle :cx="nd.x + 16" :cy="nd.y - 16" r="4.2" :fill="nd.color" stroke="#ffffff" stroke-width="1.5" />

            <!-- 若有下挂子网，右下角给一个极克制的小蓝点角标 -->
            <g v-if="nd.subnets.length > 0">
              <circle :cx="nd.x + 17" :cy="nd.y + 17" r="7.5" fill="#2563eb" stroke="#ffffff" stroke-width="1.4" />
              <text :x="nd.x + 17" :y="nd.y + 20" text-anchor="middle" font-size="8" font-weight="700" fill="#ffffff">
                {{ nd.subnets.length }}
              </text>
            </g>
          </g>

          <!-- 默认仅保留一行简短名称，保持画面清爽 -->
          <text
            :x="nd.x"
            :y="nd.y + 37"
            text-anchor="middle"
            font-size="10.5"
            :font-weight="hoveredPeerIdx === i ? '700' : '500'"
            :fill="hoveredPeerIdx === i ? '#0f172a' : '#334155'"
          >
            {{ nd.shortName }}
          </text>
        </g>

        <text v-if="!placedPeers.length" :x="W / 2" :y="selfPos.y + 110" text-anchor="middle" font-size="12" fill="#64748b">
          当前筛选条件下无对端节点
        </text>
      </svg>

      <!-- 仅在鼠标悬停时浮现的轻量详情卡 -->
      <transition name="fade-pop">
        <div v-if="hoverCard" class="hover-popover">
          <div class="row items-center justify-between no-wrap q-gutter-xs q-mb-xs">
            <div class="text-subtitle2 text-weight-bold ellipsis">{{ hoverCard.title }}</div>
            <q-badge :color="hoverCard.badgeColor" :label="hoverCard.badge" />
          </div>
          <div class="text-caption text-grey-7 q-mb-xs">{{ hoverCard.typeLabel }}</div>
          <div v-if="hoverCard.vip" class="text-caption text-grey-8 mono">虚拟 IP：{{ hoverCard.vip }}</div>
          <div v-if="hoverCard.nodeId" class="text-caption text-grey-7 mono">节点 ID：{{ hoverCard.nodeId }}</div>
          <div v-if="hoverCard.extra" class="text-caption text-grey-7 mono">{{ hoverCard.extra }}</div>
          <div v-if="hoverCard.subnets && hoverCard.subnets.length" class="q-mt-xs">
            <div class="text-caption text-grey-7 q-mb-xs">下挂 LAN 子网（{{ hoverCard.subnets.length }}）：</div>
            <div class="row q-gutter-xs">
              <q-badge v-for="s in hoverCard.subnets" :key="s" outline color="primary" class="mono" :label="s" />
            </div>
          </div>
        </div>
      </transition>
    </div>

    <!-- 图标类型标注栏 -->
    <div class="icon-legend row items-center q-gutter-x-md q-gutter-y-xs q-mt-sm">
      <span class="text-caption text-grey-6 text-weight-medium">图标说明：</span>
      <span class="legend-item">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4f46e5" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 17.5h11a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 8.7 4 4 0 0 0 6.5 17.5Z" /><circle cx="12" cy="13" r="1.3" fill="#4f46e5" stroke="none" /></svg>
        Index 协调
      </span>
      <span class="legend-item">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#334155" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="12" width="18" height="7" rx="2" /><path d="M7 12V6M17 12V6M14.5 15.5h3" /><circle cx="7" cy="5" r="1" fill="#334155" stroke="none" /><circle cx="17" cy="5" r="1" fill="#334155" stroke="none" /></svg>
        网关 / 路由
      </span>
      <span class="legend-item">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#334155" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="11" rx="1.8" /><path d="M2 18.5h20" /></svg>
        Mac / 笔记本
      </span>
      <span class="legend-item">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#334155" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="11.5" rx="1.8" /><path d="M12 16v3.5M8.5 19.5h7" /></svg>
        Windows / 台式机
      </span>
      <span class="legend-item">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#334155" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4.5" width="16" height="6" rx="1.5" /><rect x="4" y="13.5" width="16" height="6" rx="1.5" /><path d="M13 7.5h4M13 16.5h4" /></svg>
        服务器 / 主机
      </span>
      <span class="legend-item">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#334155" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="3.5" width="10" height="17" rx="2.2" /><path d="M10.5 17.5h3" /></svg>
        移动设备
      </span>
      <span class="legend-item">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#334155" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="5" width="14" height="14" rx="3" /><circle cx="12" cy="12" r="2.6" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5" /></svg>
        终端节点
      </span>
      <span class="legend-item">
        <span class="legend-sub-badge">2</span>
        下挂子网数
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { LocalIndexNode } from '../../types/local'
import type { EndpointTreeNode } from '../../utils/networkRoutes'

const props = defineProps<{
  endpoints: EndpointTreeNode[]
  indexNodes?: LocalIndexNode[]
  selfName?: string | undefined
  selfIp?: string | undefined
  tunIface?: string | undefined
}>()

type DeviceType = 'router' | 'mac' | 'desktop' | 'server' | 'mobile' | 'device'

interface PlacedIndex {
  x: number
  y: number
  title: string
  shortTitle: string
  addr: string
  nodeId: string
}

interface PlacedPeer {
  nodeId: string
  fullName: string
  shortName: string
  vip: string
  kind: 'direct' | 'relay' | 'offline' | 'unknown'
  deviceType: DeviceType
  deviceTypeLabel: string
  color: string
  iconStroke: string
  iconFill: string
  badgeColor: string
  linkText: string
  x: number
  y: number
  row: number
  col: number
  subnets: string[]
}

interface HoverCardData {
  title: string
  typeLabel: string
  badge: string
  badgeColor: string
  vip?: string
  nodeId?: string
  extra?: string
  subnets?: string[]
}

const W = 880
const selfPos = { x: W / 2, y: 178 }
const PEERS_PER_ROW = 7
const PEER_START_Y = 294
const PEER_ROW_GAP = 94

const show = ref({ direct: true, relay: true, offline: true, unknown: true })
const hoveredPeerIdx = ref<number>(-1)
const hoveredIndex = ref<number>(-1)
const hoveredSelf = ref<boolean>(false)
const hoverCard = ref<HoverCardData | null>(null)

const hasHover = computed(() => hoveredPeerIdx.value >= 0 || hoveredIndex.value >= 0 || hoveredSelf.value)

const selfLabel = computed(() => {
  const n = (props.selfName || '').trim()
  if (!n) return '本机'
  return n.length > 10 ? `${n.slice(0, 9)}…` : n
})

function inferDeviceType(ep: EndpointTreeNode): { type: DeviceType; label: string } {
  const name = ep.name.toLowerCase()
  if (/(mac|mbp|imac|air|mini|apple|macos)/.test(name)) {
    return { type: 'mac', label: 'Mac 设备' }
  }
  if (/(win|windows|pc|desktop|台式|办公)/.test(name)) {
    return { type: 'desktop', label: 'Windows 主机' }
  }
  if (/(iphone|ipad|android|phone|mobile|手机)/.test(name)) {
    return { type: 'mobile', label: '移动设备' }
  }
  if (ep.lanSubnets.length > 0 || /(router|openwrt|gw|gateway|网关|路由|内网|家庭)/.test(name)) {
    return { type: 'router', label: ep.lanSubnets.length > 0 ? '子网网关 / 路由节点' : '路由网关' }
  }
  if (/(srv|server|vps|ecs|cloud|linux|ubuntu|debian|centos|nas|mynet|维度|机房|主机)/.test(name)) {
    return { type: 'server', label: '服务器 / 主机' }
  }
  return { type: 'device', label: '终端节点' }
}

function linkMeta(ep: EndpointTreeNode): {
  kind: 'direct' | 'relay' | 'offline' | 'unknown'
  text: string
  color: string
  iconStroke: string
  iconFill: string
  badgeColor: string
} {
  const l = String(ep.link || 'unknown').toLowerCase()
  const lat = ep.latencyMs ? ` ${ep.latencyMs}ms` : ''
  if (l === 'direct' || l === 'local') {
    return {
      kind: 'direct',
      text: `直连${lat}`,
      color: '#10b981',
      iconStroke: '#047857',
      iconFill: '#ecfdf5',
      badgeColor: 'positive',
    }
  }
  if (l === 'relay') {
    return {
      kind: 'relay',
      text: `中继${lat}`,
      color: '#f59e0b',
      iconStroke: '#b45309',
      iconFill: '#fffbeb',
      badgeColor: 'warning',
    }
  }
  if (l === 'offline' || !ep.routed) {
    return {
      kind: 'offline',
      text: '未连接',
      color: '#ef4444',
      iconStroke: '#b91c1c',
      iconFill: '#fef2f2',
      badgeColor: 'negative',
    }
  }
  return {
    kind: 'unknown',
    text: `可达${lat}`,
    color: '#64748b',
    iconStroke: '#475569',
    iconFill: '#f1f5f9',
    badgeColor: 'grey-7',
  }
}

const placedIndexes = computed<PlacedIndex[]>(() => {
  const list = props.indexNodes && props.indexNodes.length > 0
    ? props.indexNodes.slice(0, 3)
    : [{ addr: '默认协调服务', port: 0, kind: 'i' } as LocalIndexNode]
  const count = list.length
  const spacing = 190
  const startX = W / 2 - ((count - 1) * spacing) / 2
  return list.map((idx, i) => {
    const addr = idx.port ? `${idx.addr}:${idx.port}` : idx.addr
    const title = idx.node_id ? `Index #${idx.node_id.slice(-4)}` : 'Index 节点'
    return {
      x: startX + i * spacing,
      y: 56,
      title,
      shortTitle: title,
      addr,
      nodeId: idx.node_id || '',
    }
  })
})

const placedPeers = computed<PlacedPeer[]>(() => {
  const filtered = (props.endpoints || [])
    .map((ep) => ({ ep, meta: linkMeta(ep), dev: inferDeviceType(ep) }))
    .filter(({ meta }) => show.value[meta.kind])

  const total = filtered.length
  if (total === 0) return []

  const marginX = 78
  const usableW = W - marginX * 2

  return filtered.map(({ ep, meta, dev }, i) => {
    const row = Math.floor(i / PEERS_PER_ROW)
    const col = i % PEERS_PER_ROW
    const rowStart = row * PEERS_PER_ROW
    const rowCount = Math.min(PEERS_PER_ROW, total - rowStart)

    let x: number
    if (rowCount === 1) {
      x = W / 2
    } else {
      const step = Math.min(116, usableW / (rowCount - 1))
      const rowWidth = step * (rowCount - 1)
      x = W / 2 - rowWidth / 2 + col * step
    }
    const y = PEER_START_Y + row * PEER_ROW_GAP
    const shortName = ep.name.length > 8 ? `${ep.name.slice(0, 7)}…` : ep.name

    return {
      nodeId: ep.nodeId || '',
      fullName: ep.name,
      shortName,
      vip: ep.overlay,
      kind: meta.kind,
      deviceType: dev.type,
      deviceTypeLabel: dev.label,
      color: meta.color,
      iconStroke: meta.iconStroke,
      iconFill: meta.iconFill,
      badgeColor: meta.badgeColor,
      linkText: meta.text,
      x,
      y,
      row,
      col,
      subnets: ep.lanSubnets.map((s) => s.cidr),
    }
  })
})

const svgHeight = computed(() => {
  const rows = Math.max(1, Math.ceil(placedPeers.value.length / PEERS_PER_ROW))
  return PEER_START_Y + (rows - 1) * PEER_ROW_GAP + 72
})

function curvePath(x1: number, y1: number, x2: number, y2: number, bend: number): string {
  const mx = (x1 + x2) / 2 + bend
  const my = (y1 + y2) / 2
  return `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`
}

function peerEdgePath(nd: PlacedPeer): string {
  const startY = selfPos.y + 27
  const endY = nd.y - 23
  const dx = nd.x - selfPos.x
  const ctrlX = selfPos.x + dx * 0.35
  const ctrlY = startY + (endY - startY) * 0.42
  return `M ${selfPos.x} ${startY} Q ${ctrlX} ${ctrlY} ${nd.x} ${endY}`
}

function peerEdgeOpacity(idx: number): number {
  if (hoveredPeerIdx.value === idx) return 0.95
  if (hoveredSelf.value) return 0.55
  if (hasHover.value) return 0.12
  return 0.34
}

function peerDockClass(nd: PlacedPeer, idx: number): string {
  if (hoveredPeerIdx.value < 0) return ''
  if (hoveredPeerIdx.value === idx) return 'dock-hover'
  const hovered = placedPeers.value[hoveredPeerIdx.value]
  if (!hovered || hovered.row !== nd.row) return ''
  const dist = Math.abs(nd.col - hovered.col)
  if (dist === 1) return 'dock-neighbor'
  if (dist === 2) return 'dock-far-neighbor'
  return ''
}

function onPeerEnter(nd: PlacedPeer, idx: number): void {
  hoveredPeerIdx.value = idx
  hoveredIndex.value = -1
  hoveredSelf.value = false
  hoverCard.value = {
    title: nd.fullName,
    typeLabel: nd.deviceTypeLabel,
    badge: nd.linkText,
    badgeColor: nd.badgeColor,
    vip: nd.vip,
    nodeId: nd.nodeId,
    subnets: nd.subnets,
  }
}

function onPeerLeave(): void {
  hoveredPeerIdx.value = -1
  hoverCard.value = null
}

function onIndexEnter(idx: PlacedIndex, i: number): void {
  hoveredIndex.value = i
  hoveredPeerIdx.value = -1
  hoveredSelf.value = false
  hoverCard.value = {
    title: idx.title,
    typeLabel: 'Index 寻址与 NAT 穿透协调节点',
    badge: 'Index',
    badgeColor: 'indigo',
    nodeId: idx.nodeId,
    extra: `地址：${idx.addr}`,
  }
}

function onSelfEnter(): void {
  hoveredSelf.value = true
  hoveredPeerIdx.value = -1
  hoveredIndex.value = -1
  hoverCard.value = {
    title: props.selfName || '本机节点',
    typeLabel: '当前本机（MyNet 客户端）',
    badge: '本机',
    badgeColor: 'positive',
    vip: props.selfIp || '—',
    ...(props.tunIface ? { extra: `虚拟网卡：${props.tunIface}` } : {}),
  }
}

function clearHover(): void {
  hoveredPeerIdx.value = -1
  hoveredIndex.value = -1
  hoveredSelf.value = false
  hoverCard.value = null
}
</script>

<style scoped>
.topo-canvas {
  position: relative;
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 14px;
  overflow: hidden;
}
.topo-edge {
  transition: stroke-opacity 0.2s ease, stroke-width 0.2s ease;
}
.dock-tile {
  cursor: pointer;
  transition: transform 0.26s cubic-bezier(0.34, 1.56, 0.64, 1);
  will-change: transform;
}
.dock-tile.dock-hover {
  transform: translateY(-8px) scale(1.22);
}
.dock-tile.dock-neighbor {
  transform: translateY(-3px) scale(1.08);
}
.dock-tile.dock-far-neighbor {
  transform: translateY(-1px) scale(1.03);
}
.legend-line {
  display: inline-block;
  width: 16px;
  height: 0;
  border-top-width: 2px;
  margin-right: 4px;
  vertical-align: middle;
}
.hover-popover {
  position: absolute;
  top: 12px;
  right: 12px;
  min-width: 220px;
  max-width: 290px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(148, 163, 184, 0.32);
  box-shadow: 0 10px 26px rgba(15, 23, 42, 0.14);
  color: #0f172a;
  pointer-events: none;
}
.body--dark .hover-popover {
  background: rgba(15, 23, 42, 0.94);
  border-color: rgba(148, 163, 184, 0.28);
  color: #e2e8f0;
}
.fade-pop-enter-active,
.fade-pop-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}
.fade-pop-enter-from,
.fade-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
.icon-legend {
  padding: 6px 12px;
  border-radius: 10px;
  background: rgba(148, 163, 184, 0.08);
  border: 1px solid rgba(148, 163, 184, 0.18);
}
.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: #475569;
}
.body--dark .legend-item {
  color: #cbd5e1;
}
.legend-sub-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: #2563eb;
  color: #ffffff;
  font-size: 9px;
  font-weight: 700;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
</style>
