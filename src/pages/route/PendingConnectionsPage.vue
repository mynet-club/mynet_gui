<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell">
      <AppPageHeader
        :title="$t('navigation.pendingConnections')"
        :subtitle="$t('routes.pendingConnections.subtitle')"
      >
        <template #actions>
          <div class="ui-segmented" role="tablist">
            <button
              type="button"
              role="tab"
              :class="{ 'is-active': currentType === 'incoming' }"
              @click="handleTypeChange('incoming')"
            >
              {{ $t('routes.pendingConnections.incoming') }}
            </button>
            <button
              type="button"
              role="tab"
              :class="{ 'is-active': currentType === 'outgoing' }"
              @click="handleTypeChange('outgoing')"
            >
              {{ $t('routes.pendingConnections.outgoing') }}
            </button>
          </div>
          <router-link to="/cloud/routes" class="ui-btn ui-btn--ghost ui-btn--sm">
            <q-icon name="arrow_back" size="15px" />
            <span>连接与路由</span>
          </router-link>
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="loading"
            @click="handleRefresh"
          >
            <q-spinner v-if="loading" size="13px" />
            <q-icon v-else name="refresh" size="15px" />
            <span>{{ $t('common.refresh') }}</span>
          </button>
        </template>
      </AppPageHeader>

      <section class="ui-card pc-card">
        <div v-if="loading && currentConnections.length === 0" class="pc-center">
          <q-spinner color="primary" size="26px" />
        </div>

        <div v-else-if="currentConnections.length === 0" class="pc-center pc-muted">
          {{ $t(`routes.pendingConnections.no${currentType === 'incoming' ? 'Incoming' : 'Outgoing'}Connections`) }}
        </div>

        <div v-else class="pc-table-wrap">
          <table class="ui-table">
            <thead>
              <tr>
                <th>{{ currentType === 'incoming' ? '发起好友 / 设备' : '目标好友 / 设备' }}</th>
                <th>{{ $t('routes.pendingConnections.vpnType') }}</th>
                <th>{{ $t('routes.pendingConnections.requestedAt') }}</th>
                <th>状态</th>
                <th class="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="connection in currentConnections" :key="connection.id">
                <td>
                  <div class="pc-strong">
                    {{ currentType === 'incoming' ? connection.source_user_name : connection.target_user_name }}
                    <span class="pc-muted">· {{ currentType === 'incoming' ? connection.source_node_name : connection.target_node_name }}</span>
                  </div>
                  <div v-if="connection.request_message" class="pc-muted">
                    附言：{{ connection.request_message }}
                  </div>
                </td>
                <td>
                  <span class="ui-pill ui-pill--brand">{{ (connection.vpn_type || 'gnb').toUpperCase() }}</span>
                </td>
                <td class="ui-mono pc-muted">{{ formatDate(connection.created_at) }}</td>
                <td>
                  <span class="ui-pill" :class="statusPillClass(connection.status)">
                    {{ $t(`routes.connectionStatus.${connection.status}`) }}
                  </span>
                </td>
                <td class="col-actions">
                  <div class="pc-actions">
                    <button
                      type="button"
                      class="ui-btn ui-btn--ghost ui-btn--sm"
                      @click="handleViewDetails(connection)"
                    >
                      {{ $t('routes.pendingConnections.viewDetails') }}
                    </button>
                    <template v-if="currentType === 'incoming' && connection.status === 'pending'">
                      <button
                        type="button"
                        class="ui-btn ui-btn--primary ui-btn--sm"
                        @click="handleApprove(connection.id)"
                      >
                        {{ $t('routes.pendingConnections.approve') }}
                      </button>
                      <button
                        type="button"
                        class="ui-btn ui-btn--danger-ghost ui-btn--sm"
                        @click="handleReject(connection.id)"
                      >
                        {{ $t('routes.pendingConnections.reject') }}
                      </button>
                    </template>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <q-dialog v-model="detailsDialog.show">
        <div class="pc-modal">
          <div class="pc-modal__head">
            <h2 class="pc-modal__title">{{ $t('routes.pendingConnections.connectionDetails') }}</h2>
            <button type="button" class="ui-btn ui-btn--ghost pc-modal__close" @click="detailsDialog.show = false">
              <q-icon name="close" size="18px" />
            </button>
          </div>
          <div v-if="detailsDialog.connection" class="pc-modal__body">
            <div class="pc-kv">
              <span>发起设备</span>
              <strong>{{ (detailsDialog.connection as any).source_node_name || `#${detailsDialog.connection.source_node_id}` }}</strong>
            </div>
            <div class="pc-kv">
              <span>目标设备</span>
              <strong>{{ (detailsDialog.connection as any).target_node_name || `#${detailsDialog.connection.target_node_id}` }}</strong>
            </div>
            <div class="pc-kv">
              <span>VPN 协议</span>
              <strong>{{ (detailsDialog.connection.vpn_type || 'gnb').toUpperCase() }}</strong>
            </div>
            <div class="pc-kv">
              <span>状态</span>
              <strong>{{ detailsDialog.connection.status }}</strong>
            </div>
            <div class="pc-kv">
              <span>申请时间</span>
              <strong class="ui-mono">{{ formatDate(detailsDialog.connection.created_at) }}</strong>
            </div>
            <div v-if="(detailsDialog.connection as any).request_message" class="pc-note">
              {{ (detailsDialog.connection as any).request_message }}
            </div>
          </div>
          <div class="pc-modal__foot">
            <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" @click="detailsDialog.show = false">
              关闭
            </button>
          </div>
        </div>
      </q-dialog>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoutes } from '../../composables/useRoutes'
import { useNotify } from '../../composables/useNotify'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import type { PendingConnection } from '../../types'

const { t } = useI18n()
const notify = useNotify()

const {
  loading,
  pendingConnections,
  outgoingConnections,
  fetchPendingConnections,
  approveConnection,
  rejectConnection,
  handleConnectionTypeChange
} = useRoutes()

const currentType = ref<'incoming' | 'outgoing'>('incoming')
const detailsDialog = ref({
  show: false,
  connection: null as PendingConnection | null
})

const currentConnections = computed(() =>
  currentType.value === 'incoming' ? pendingConnections.value : outgoingConnections.value
)

const handleTypeChange = (type: 'incoming' | 'outgoing') => {
  currentType.value = type
  handleConnectionTypeChange(type)
}

const handleApprove = async (connectionId: string | number) => {
  try {
    await approveConnection(connectionId)
    notify.success(t('routes.pendingConnections.approveSuccess'))
  } catch {
    notify.error(t('routes.pendingConnections.approveError'))
  }
}

const handleReject = async (connectionId: string | number) => {
  try {
    await rejectConnection(connectionId)
    notify.success(t('routes.pendingConnections.rejectSuccess'))
  } catch {
    notify.error(t('routes.pendingConnections.rejectError'))
  }
}

const handleViewDetails = (connection: PendingConnection) => {
  detailsDialog.value = { show: true, connection }
}

const handleRefresh = async () => {
  await fetchPendingConnections()
}

const statusPillClass = (status: string) => {
  if (status === 'approved') return 'ui-pill--ok'
  if (status === 'pending') return 'ui-pill--warn'
  if (status === 'rejected') return 'ui-pill--err'
  return 'ui-pill--muted'
}

const formatDate = (dateString: string) => new Date(dateString).toLocaleString()

const handleVisibilityChange = () => {
  if (document.visibilityState === 'visible' && !loading.value) {
    void fetchPendingConnections()
  }
}

onMounted(async () => {
  await fetchPendingConnections()
  document.addEventListener('visibilitychange', handleVisibilityChange)
})

onUnmounted(() => {
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
</script>

<style lang="scss" scoped>
.pc-card {
  overflow: hidden;
}

.pc-table-wrap {
  overflow-x: auto;
}

.pc-center {
  padding: 36px 20px;
  text-align: center;
}

.pc-strong {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.pc-muted {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.pc-actions {
  display: inline-flex;
  gap: 6px;
}

.pc-modal {
  width: 500px;
  max-width: calc(100vw - 32px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  overflow: hidden;
}

.pc-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.pc-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.pc-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.pc-modal__body {
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pc-kv {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;

  span { color: var(--ui-text-muted); }
  strong { color: var(--ui-text-primary); font-weight: 600; }
}

.pc-note {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--ui-text-secondary);
}

.pc-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
}
</style>
