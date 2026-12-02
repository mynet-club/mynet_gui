<template>
  <div class="node-card-content">
    <!-- 顶部：名称 + 状态（浅灰背景）-->
    <div class="card-header">
      <div class="node-name">
        <q-icon :name="sceneIcon" size="22px" :color="sceneColor" class="q-mr-xs" />
        <span>{{ displayName }}</span>
      </div>
      <div class="status-hover-wrap" @click.stop>
        <StatusDisplay
          :status="nodeStatus"
          :show-detail="false"
          variant="chip"
        />
        <q-tooltip anchor="top middle" self="bottom middle" :offset="[0, 6]">
          <div class="status-tooltip">
            <div v-if="lastHeartbeatRelative">
              最后心跳：{{ lastHeartbeatRelative }}（{{ lastHeartbeatExact }}）
            </div>
            <div v-else>暂无心跳记录</div>
            <div v-if="latency">最近探测延迟：{{ latency }}</div>
          </div>
        </q-tooltip>
      </div>
    </div>

    <!-- 中间：三类 IP + 设备架构/系统 + 运行时版本（白色背景）-->
    <div class="card-body">
      <!-- 1. VPN IP (node_ip) -->
      <div class="info-line">
        <q-icon name="vpn_key" size="18px" color="primary" />
        <span class="info-tag">虚拟网</span>
        <span class="info-value">{{ node.vpn_ip || node.node_ip || '-' }}</span>
        <span v-if="node.auto_mesh === false" class="meta-badge isolated-badge">
          按需触达
          <q-tooltip>已关闭全网自动互通，仅连接显式路由指定的对端</q-tooltip>
        </span>
        <span v-if="connectionType" class="meta-badge">{{ connectionType }}</span>
      </div>

      <!-- 2. 公网 IP (public_ip / endpoint) -->
      <div class="info-line">
        <q-icon name="public" size="18px" color="secondary" />
        <span class="info-tag">公网</span>
        <span class="info-value" :class="{ 'is-muted': wanIpDisplay === '-' }">{{ wanIpDisplay }}</span>
        <span v-if="latency" class="meta-badge latency-badge">{{ latency }}</span>
      </div>

      <!-- 3. 局域网 IP (lan_ip / local_ips) -->
      <div class="info-line">
        <q-icon name="lan" size="18px" color="teal" />
        <span class="info-tag">局域网</span>
        <span class="info-value" :class="{ 'is-muted': !lanIpPrimary }">
          {{ lanIpPrimary || '-' }}
        </span>
        <span v-if="lanIpExtraCount > 0" class="meta-badge">
          +{{ lanIpExtraCount }}
          <q-tooltip>{{ lanIpList.join(', ') }}</q-tooltip>
        </span>
      </div>

      <!-- 4. 设备与系统信息（系统 + 架构 + 规格）-->
      <div v-if="systemSummary || architecture || hardwareSpec" class="info-line info-line-meta">
        <q-icon name="memory" size="18px" color="blue-grey-6" />
        <div class="meta-chips">
          <span v-if="systemSummary" class="meta-badge">{{ systemSummary }}</span>
          <span v-if="architecture" class="meta-badge">{{ architecture }}</span>
          <span v-if="hardwareSpec" class="meta-badge">{{ hardwareSpec }}</span>
        </div>
        <q-tooltip v-if="deviceTooltipLines.length > 0">
          <div class="status-tooltip">
            <div v-for="(line, idx) in deviceTooltipLines" :key="idx">{{ line }}</div>
          </div>
        </q-tooltip>
      </div>

      <!-- 5. 运行时版本（mynetd 版本+commit / gnb 版本）-->
      <div v-if="mynetdVersionDisplay || gnbVersionDisplay" class="info-line info-line-meta">
        <q-icon name="deployed_code" size="18px" color="indigo-5" />
        <div class="meta-chips">
          <span v-if="mynetdVersionDisplay" class="meta-badge version-badge">
            mynetd {{ mynetdVersionDisplay }}
            <q-tooltip v-if="mynetdVersionTooltip">{{ mynetdVersionTooltip }}</q-tooltip>
          </span>
          <span v-if="gnbVersionDisplay" class="meta-badge version-badge">
            {{ gnbVersionDisplay }}
            <q-tooltip v-if="node.gnb_version">{{ node.gnb_version }}</q-tooltip>
          </span>
        </div>
      </div>
    </div>

    <!-- 底部：节点ID + 操作（浅灰背景）-->
    <div class="card-footer">
      <div class="node-id-section" @click.stop="copyNodeId">
        <q-icon name="router" size="18px" color="grey-6" />
        <span class="node-id">ID: {{ displayNodeId }}</span>
        <q-tooltip>点击复制 ID</q-tooltip>
      </div>

      <!-- 操作按钮 -->
      <div class="actions-wrapper">
        <q-btn
          flat
          dense
          round
          color="primary"
          icon="more_horiz"
          size="sm"
          @click.stop
        >
          <q-menu anchor="top right" self="bottom right">
            <q-list dense style="min-width: 140px">
              <q-item clickable v-close-popup @click.stop="$emit('edit', node)">
                <q-item-section avatar>
                  <q-icon name="edit" size="20px" />
                </q-item-section>
                <q-item-section>编辑</q-item-section>
              </q-item>

              <q-separator v-if="!isUnconfigured" />

              <!-- 状态切换 -->
              <template v-if="!isUnconfigured">
                <q-item
                  v-if="isOnline || isEnabled"
                  clickable
                  v-close-popup
                  @click.stop="$emit('disable', node)"
                >
                  <q-item-section avatar>
                    <q-icon name="power_off" color="negative" size="20px" />
                  </q-item-section>
                  <q-item-section>禁用</q-item-section>
                </q-item>

                <q-item
                  v-else
                  clickable
                  v-close-popup
                  @click.stop="$emit('enable', node)"
                >
                  <q-item-section avatar>
                    <q-icon name="power_settings_new" color="positive" size="20px" />
                  </q-item-section>
                  <q-item-section>启用</q-item-section>
                </q-item>

                <q-separator />

                <!-- 节点操作 -->
                <q-item clickable v-close-popup @click.stop="$emit('start', node)">
                  <q-item-section avatar>
                    <q-icon name="play_arrow" color="positive" size="20px" />
                  </q-item-section>
                  <q-item-section>启动</q-item-section>
                </q-item>

                <q-item clickable v-close-popup @click.stop="$emit('stop', node)">
                  <q-item-section avatar>
                    <q-icon name="stop" color="negative" size="20px" />
                  </q-item-section>
                  <q-item-section>停止</q-item-section>
                </q-item>

                <q-item clickable v-close-popup @click.stop="$emit('restart', node)">
                  <q-item-section avatar>
                    <q-icon name="refresh" color="orange" size="20px" />
                  </q-item-section>
                  <q-item-section>重启</q-item-section>
                </q-item>
              </template>

              <q-separator />

              <q-item clickable v-close-popup @click.stop="$emit('delete', node)">
                <q-item-section avatar>
                  <q-icon name="delete" color="negative" size="20px" />
                </q-item-section>
                <q-item-section class="text-negative">删除</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { normalizeVpnType } from 'src/utils/vpnType'
import { computed } from 'vue'
import { formatDistanceToNow } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import type { Node } from '../../types/node'
import { NODE_STATUS } from '../../types/node'
import StatusDisplay from '../common/StatusDisplay.vue'
import { parseSceneInfo, getSceneIcon, getSceneColor } from '../../utils/sceneParser'

interface Props {
  node: Node
}

interface Emits {
  (e: 'connect', node: Node): void
  (e: 'enable', node: Node): void
  (e: 'disable', node: Node): void
  (e: 'configure', node: Node): void
  (e: 'view-details', node: Node): void
  (e: 'edit', node: Node): void
  (e: 'start', node: Node): void
  (e: 'stop', node: Node): void
  (e: 'restart', node: Node): void
  (e: 'delete', node: Node): void
}

const props = defineProps<Props>()
defineEmits<Emits>()

// 获取节点状态（兼容多种字段名）
const nodeStatus = computed(() => {
  return props.node.node_status ?? props.node.status ?? NODE_STATUS.UNCONFIGURED
})

const isOnline = computed(() => nodeStatus.value === NODE_STATUS.ONLINE)
const isEnabled = computed(() => nodeStatus.value === NODE_STATUS.ENABLED)
const isUnconfigured = computed(() => nodeStatus.value === NODE_STATUS.UNCONFIGURED)

// 解析场景信息
const sceneInfo = computed(() => parseSceneInfo(props.node.node_name))
const sceneIcon = computed(() => getSceneIcon(sceneInfo.value))
const sceneColor = computed(() => getSceneColor(sceneInfo.value))

const displayName = computed(() => {
  if (sceneInfo.value.location) {
    return sceneInfo.value.location
  }
  return props.node.node_name
})

// 最后心跳时间（用于在线标悬浮提示）
const lastHeartbeatDate = computed<Date | null>(() => {
  const raw = props.node.last_heartbeat_at || props.node.last_seen || props.node.stats?.last_seen
  if (!raw) return null
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? null : d
})

const lastHeartbeatRelative = computed(() => {
  if (!lastHeartbeatDate.value) return ''
  try {
    return formatDistanceToNow(lastHeartbeatDate.value, { addSuffix: true, locale: zhCN })
  } catch {
    return ''
  }
})

const lastHeartbeatExact = computed(() => {
  if (!lastHeartbeatDate.value) return ''
  return lastHeartbeatDate.value.toLocaleString('zh-CN', { hour12: false })
})

// WAN / 公网 IP 显示
const wanIpDisplay = computed(() => {
  if (props.node.endpoint) {
    return props.node.endpoint
  }
  if (props.node.endpoint_ip) {
    return props.node.endpoint_port
      ? `${props.node.endpoint_ip}:${props.node.endpoint_port}`
      : props.node.endpoint_ip
  }
  if (props.node.public_ip) {
    return props.node.public_ip
  }
  if (props.node.wan_ip) {
    return props.node.wan_ip
  }
  return '-'
})

// 解析局域网 IP 列表（兼容数组、JSON 字符串、双重编码 JSON 字符串、逗号分隔字符串）
function parseIpList(raw?: string[] | string): string[] {
  if (!raw) return []
  if (Array.isArray(raw)) {
    return raw.map(v => String(v).trim()).filter(Boolean)
  }
  let cur: unknown = raw
  for (let i = 0; i < 2 && typeof cur === 'string'; i++) {
    const s = cur.trim()
    if (!s) return []
    if (s.startsWith('[') || s.startsWith('"')) {
      try {
        cur = JSON.parse(s)
        continue
      } catch {
        break
      }
    }
    return s.split(',').map(v => v.trim()).filter(Boolean)
  }
  return Array.isArray(cur) ? cur.map(v => String(v).trim()).filter(Boolean) : []
}

const lanIpList = computed<string[]>(() => {
  const merged = [...parseIpList(props.node.local_ips), ...parseIpList(props.node.lan_ips)]
  return Array.from(new Set(merged))
})

const lanIpPrimary = computed(() => lanIpList.value[0] || '')
const lanIpExtraCount = computed(() => Math.max(0, lanIpList.value.length - 1))

// 延迟信息
const latency = computed(() => {
  const val = props.node.stats?.latency ?? props.node.latency
  if (val !== undefined && val !== null && Number(val) > 0) {
    return `${val} ms`
  }
  return null
})

// 系统信息（OS 名称 + 精简版本）
const systemSummary = computed(() => {
  const name = props.node.os_name?.trim()
  const ver = props.node.os_version?.trim()
  if (!name) {
    return sceneInfo.value.device ? sceneInfo.value.device : null
  }
  const shortName = name.split(/[\s/]/)[0] || name
  if (ver && !shortName.includes(ver)) {
    return `${shortName} ${ver}`
  }
  return shortName
})

// 架构信息
const architecture = computed(() => {
  return props.node.system_arch || props.node.cpu_arch || props.node.architecture || null
})

// 硬件规格（核心 + 内存）
const hardwareSpec = computed(() => {
  const parts: string[] = []
  if (props.node.cpu_cores && props.node.cpu_cores > 0) {
    parts.push(`${props.node.cpu_cores}C`)
  }
  if (props.node.memory_total_mb && props.node.memory_total_mb > 0) {
    const gb = props.node.memory_total_mb >= 1024
      ? `${(props.node.memory_total_mb / 1024).toFixed(props.node.memory_total_mb >= 4096 ? 0 : 1)}G`
      : `${props.node.memory_total_mb}M`
    parts.push(gb)
  }
  return parts.length > 0 ? parts.join(' / ') : null
})

// 设备详情悬浮提示
const deviceTooltipLines = computed<string[]>(() => {
  const lines: string[] = []
  if (props.node.os_name) {
    lines.push(`系统：${props.node.os_name}${props.node.os_version ? ' ' + props.node.os_version : ''}`)
  }
  if (props.node.kernel_version) {
    lines.push(`内核：${props.node.kernel_version}`)
  }
  if (architecture.value) {
    lines.push(`架构：${architecture.value}`)
  }
  if (props.node.cpu_model) {
    lines.push(`CPU：${props.node.cpu_model}`)
  }
  if (hardwareSpec.value) {
    lines.push(`规格：${hardwareSpec.value}`)
  }
  return lines
})

// mynetd 版本 + commit
const mynetdVersionDisplay = computed(() => {
  const ver = (props.node.mynetd_version || props.node.node_app_version || '').trim()
  const commit = (props.node.mynetd_commit || '').trim()
  if (!ver && !commit) return null
  const shortCommit = commit && commit !== 'unknown' ? commit.slice(0, 7) : ''
  if (ver && shortCommit && !ver.includes(shortCommit)) {
    return `${ver} (${shortCommit})`
  }
  return ver || shortCommit
})

const mynetdVersionTooltip = computed(() => {
  const parts: string[] = []
  if (props.node.mynetd_version) parts.push(`版本：${props.node.mynetd_version}`)
  if (props.node.mynetd_commit) parts.push(`Commit：${props.node.mynetd_commit}`)
  return parts.join(' · ')
})

// gnb 版本精简显示（如 "GNB version Dev 1.6.8 ..." -> "GNB 1.6.8"）
const gnbVersionDisplay = computed(() => {
  const raw = (props.node.gnb_version || '').trim()
  if (!raw) return null
  const m = raw.match(/GNB\s+version\s+(?:Dev\s+)?([0-9][^\s,;]*)/i)
  if (m && m[1]) {
    return `GNB ${m[1]}`
  }
  return raw.length > 24 ? `${raw.slice(0, 24)}…` : raw
})

// 连接方式
const connectionType = computed(() => {
  const vt = normalizeVpnType(props.node.vpn_type)
  if (vt) {
    return vt
  }
  if (props.node.direct_connection) {
    return '直连 IPv4'
  }
  if (props.node.ipv6_enabled) {
    return 'IPv6'
  }
  return null
})

// 显示的节点 ID
const displayNodeId = computed(() => {
  return props.node.node_id?.toString() || props.node.id?.toString() || '-'
})

// 复制节点 ID
const copyNodeId = async () => {
  const id = displayNodeId.value
  if (id && id !== '-') {
    try {
      await navigator.clipboard.writeText(id)
    } catch (err) {
      console.error('复制失败:', err)
    }
  }
}
</script>

<style lang="scss" scoped>
@import '../../styles/design-tokens.scss';

.node-card-content {
  padding: 0;
  display: flex;
  flex-direction: column;
}

// ===== 顶部：名称 + 状态（浅灰背景）=====
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: $spacing-base - 2px $spacing-base;
  background: var(--color-bg-secondary);
  border-bottom: $border-width solid var(--color-border);
}

.node-name {
  display: flex;
  align-items: center;
  font-size: $font-size-lg;
  font-weight: $font-weight-semibold;
  color: var(--color-text-primary);
  gap: $spacing-sm;
}

.status-hover-wrap {
  display: inline-flex;
  align-items: center;
  cursor: default;
}

.status-tooltip {
  font-size: 12px;
  line-height: 1.5;
}

// ===== 中间：IP / 设备 / 版本区（白色背景）=====
.card-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: $spacing-base;
  background: var(--color-bg-tertiary);
}

.info-line {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  font-size: $font-size-base;
  min-height: 22px;

  .q-icon {
    flex-shrink: 0;
  }
}

.info-line-meta {
  align-items: flex-start;
  padding-top: 2px;
}

.info-tag {
  flex-shrink: 0;
  width: 40px;
  font-size: $font-size-xs;
  color: var(--color-text-tertiary);
}

.info-value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: 'SF Mono', 'Monaco', 'Cascadia Code', 'Consolas', monospace;
  font-size: $font-size-base;
  font-weight: $font-weight-medium;
  color: var(--color-text-primary);
  letter-spacing: 0.2px;

  &.is-muted {
    color: var(--color-text-tertiary);
  }
}

.meta-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  flex: 1;
  min-width: 0;
}

.meta-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  background: var(--color-bg-primary);
  border-radius: $radius-base;
  font-size: $font-size-xs;
  font-weight: $font-weight-medium;
  color: var(--color-text-secondary);
  white-space: nowrap;
}

.version-badge {
  font-family: 'SF Mono', 'Monaco', 'Cascadia Code', 'Consolas', monospace;
}

.latency-badge {
  color: var(--color-primary);
}

// ===== 底部：ID + 操作（浅灰背景）=====
.card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: $spacing-base - 4px $spacing-base;
  background: var(--color-bg-secondary);
  border-top: $border-width solid var(--color-border);
}

.node-id-section {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: $radius-base;
  transition: background-color 0.2s ease;

  &:hover {
    background: var(--color-bg-primary);
  }

  .node-id {
    font-size: $font-size-xs;
    font-weight: $font-weight-medium;
    color: var(--color-text-secondary);
    user-select: none;
    font-family: 'SF Mono', 'Monaco', 'Cascadia Code', 'Consolas', monospace;
  }
}

.actions-wrapper {
  display: flex;
  align-items: center;
}
</style>
