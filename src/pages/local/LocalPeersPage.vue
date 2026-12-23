<template>
  <div class="local-peers">
    <div class="text-h5 q-mb-md">节点与对端</div>
    <MynetAsyncState :state="uiState" :error="err" @retry="store.refreshNode()">
      <MynetConfigCard
        title="对端列表"
        subtitle="连接状态反映本机与目标设备之间的实际组网链路，与路由安装状态独立展示"
      >
        <q-table
          flat
          dense
          row-key="row_key"
          :rows="rows"
          :columns="cols"
          :pagination="{ rowsPerPage: 12 }"
        >
          <template #body-cell-connection="props">
            <q-td :props="props">
              <q-badge :color="props.row.connectionColor">
                {{ props.row.connectionLabel }}
                <q-tooltip v-if="props.row.connectionTooltip">
                  {{ props.row.connectionTooltip }}
                </q-tooltip>
              </q-badge>
            </q-td>
          </template>
          <template #body-cell-route="props">
            <q-td :props="props">
              <q-badge :color="props.row.routeColor" outline>
                {{ props.row.routeLabel }}
              </q-badge>
            </q-td>
          </template>
        </q-table>
      </MynetConfigCard>
    </MynetAsyncState>
  </div>
</template>

<script setup lang="ts">
import { useExperienceStore } from '../../stores/experience'
import { computed } from 'vue'
import { peerDisplayName } from '../../utils/nodeDisplay'
import {
  CONNECTION_STATUS_META,
  resolveSnapshotConnectionPresence
} from '../../utils/nodePresence'
import type { UiState } from '../../types/local'
import MynetAsyncState from '../../components/mynet/MynetAsyncState.vue'
import MynetConfigCard from '../../components/mynet/MynetConfigCard.vue'

const store = useExperienceStore()
const status = computed(() => store.nodeStatus)
const nodeNames = computed(() => store.nodeNames)
const err = computed(() => store.nodeError)

const uiState = computed<UiState>(() => {
  if (!store.nodeReady) return err.value ? 'error' : 'loading'
  return 'ready'
})

const rows = computed(() => {
  const localNodeId = String(status.value.node_id || '')
  const snapObservedAt = typeof status.value.observed_at === 'number' ? status.value.observed_at : null
  const freshnessSec = typeof status.value.link_freshness_sec === 'number' ? status.value.link_freshness_sec : undefined

  return (status.value.peers || []).map((p, idx) => {
    const rawId = String(p.node_id || '')
    const shortId = rawId ? (rawId.length > 12 ? rawId.slice(0, 8) + '…' : rawId) : '—'

    if (p.is_self) {
      return {
        row_key: rawId || `self-${idx}`,
        node_id: shortId,
        name: peerDisplayName(p, nodeNames.value),
        overlay: p.overlay || '—',
        connectionLabel: '本机',
        connectionColor: 'primary',
        connectionTooltip: '当前观察者本机节点',
        latency: '—',
        routeLabel: '本机',
        routeColor: 'primary'
      }
    }

    const cp = resolveSnapshotConnectionPresence({
      localNodeId,
      localState: status.value.state,
      localProcessUp: status.value.process_up,
      peer: p,
      snapshotObservedAt: snapObservedAt,
      freshnessSec
    })
    const meta = CONNECTION_STATUS_META[cp.connectionStatus]
    const colorMap: Record<typeof meta.color, string> = {
      green: 'positive',
      blue: 'info',
      yellow: 'warning',
      gray: 'grey-6',
      neutral: 'grey-5'
    }
    const confirmedHint = cp.lastConfirmedAt
      ? `（最后确认：${new Date(cp.lastConfirmedAt * 1000).toLocaleTimeString()}）`
      : ''

    return {
      row_key: rawId || `peer-${idx}`,
      node_id: shortId,
      name: peerDisplayName(p, nodeNames.value),
      overlay: p.overlay || '—',
      connectionLabel: meta.label,
      connectionColor: colorMap[meta.color],
      connectionTooltip: `${meta.tooltip}${confirmedHint}`,
      latency: cp.latencyMs != null ? `${cp.latencyMs} ms` : '—',
      routeLabel: cp.routed === true ? '已装路由' : cp.routed === false ? '缺路由' : '未知',
      routeColor: cp.routed === true ? 'positive' : cp.routed === false ? 'warning' : 'grey-6'
    }
  })
})

const cols = [
  { name: 'name', label: '节点', field: 'name', align: 'left' as const },
  { name: 'node_id', label: 'ID', field: 'node_id', align: 'left' as const },
  { name: 'overlay', label: '虚拟 IP', field: 'overlay', align: 'left' as const },
  { name: 'connection', label: '连接状态', field: 'connectionLabel', align: 'left' as const },
  { name: 'latency', label: '延迟', field: 'latency', align: 'right' as const },
  { name: 'route', label: '路由状态', field: 'routeLabel', align: 'left' as const }
]
</script>
