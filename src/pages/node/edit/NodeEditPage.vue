<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell node-edit-page">
      <AppPageHeader
        :title="node?.node_name || $t('nodes.edit.title')"
        :subtitle="node ? `设备 ID：${node.node_id}` : $t('common.loading')"
        :badge="node ? getStatusText(node.node_status ?? node.status ?? 'inactive') : ''"
        :badge-tone="node ? getStatusTone(node.node_status ?? node.status ?? 'inactive') : 'muted'"
        :badge-dot="Boolean(node)"
      >
        <template #actions>
          <div class="ui-segmented" role="tablist">
            <button type="button" role="tab" :class="{ 'is-active': activeTab === 'basic' }" @click="activeTab = 'basic'">
              {{ $t('nodes.edit.tabs.basic') }}
            </button>
            <button type="button" role="tab" :class="{ 'is-active': activeTab === 'network' }" @click="activeTab = 'network'">
              {{ $t('nodes.edit.tabs.network') }}
            </button>
            <button type="button" role="tab" :class="{ 'is-active': activeTab === 'config' }" @click="activeTab = 'config'">
              {{ $t('nodes.edit.tabs.config') }}
            </button>
            <button type="button" role="tab" :class="{ 'is-active': activeTab === 'keys' }" @click="activeTab = 'keys'">
              {{ $t('nodes.edit.tabs.keys') }}
            </button>
          </div>
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="saving || refreshing || loading"
            @click="refreshAll"
          >
            <q-spinner v-if="refreshing || loading" size="13px" />
            <q-icon v-else name="refresh" size="15px" />
            <span>{{ $t('common.refresh') }}</span>
          </button>
          <button
            type="button"
            class="ui-btn ui-btn--ghost ui-btn--sm"
            :disabled="saving"
            @click="goBack"
          >
            <q-icon name="arrow_back" size="15px" />
            <span>{{ $t('common.back') }}</span>
          </button>
        </template>
      </AppPageHeader>

      <!-- 直接平铺渲染编辑子页，消除外层 q-card + q-tabs + q-tab-panels 的多层嵌套 -->
      <router-view v-slot="{ Component }">
        <component :is="Component" />
      </router-view>

      <AppConfirmDialog
        v-model="showLeaveConfirm"
        :title="$t('nodes.edit.confirmLeave')"
        :message="$t('nodes.edit.unsavedChangesMessage')"
        confirm-text="离开页面"
        :danger="true"
        @confirm="confirmLeave"
      />
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch, provide } from 'vue'
import debug from 'src/utils/debug'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useNode, useNotify } from '../../../composables'
import { NodeStatus } from '../../../types/node'
import AppPageHeader from '../../../components/ui/AppPageHeader.vue'
import AppConfirmDialog from '../../../components/ui/AppConfirmDialog.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { success: notifySuccess, error: notifyError } = useNotify()

const nodeId = computed(() => route.params.id as string)
const { node, loading, saving, loadNode, updateNode, hasError } = useNode()

const activeTab = ref<'basic' | 'network' | 'config' | 'keys'>('basic')
const hasChanges = ref(false)
const refreshing = ref(false)
const refreshVersion = ref(0)
const showLeaveConfirm = ref(false)

const getStatusTone = (status: NodeStatus | string | number): 'ok' | 'warn' | 'err' | 'muted' => {
  if (status === 2 || status === 'online' || status === 'active') return 'ok'
  if (status === 1 || status === -1 || status === 'pending' || status === 'unconfigured') return 'warn'
  if (status === 0 || status === 'inactive') return 'err'
  return 'muted'
}

const getStatusText = (status: NodeStatus | string | number) => {
  if (typeof status === 'number') {
    switch (status) {
      case 2: return t('nodes.status.online')
      case 1: return t('nodes.status.enabled')
      case 0: return t('nodes.status.disabled')
      case -1: return t('nodes.status.unconfigured')
      case 99: return t('nodes.status.maintenance')
      default: return t('common.unknown')
    }
  }
  switch (status) {
    case 'online': return t('nodes.status.online')
    case 'active': return t('nodes.status.enabled')
    case 'inactive': return t('nodes.status.disabled')
    case 'pending': return t('nodes.status.pending')
    case 'unconfigured': return t('nodes.status.unconfigured')
    case 'maintenance': return t('nodes.status.maintenance')
    default: return t('common.unknown')
  }
}

const refreshAll = async () => {
  if (!nodeId.value || refreshing.value) return
  refreshing.value = true
  try {
    await loadNode(nodeId.value, true)
    refreshVersion.value += 1
    notifySuccess(t('nodes.dataRefreshed'))
  } catch (error) {
    debug.error('刷新节点数据失败:', error)
    notifyError(t('nodes.refreshFailed'))
  } finally {
    refreshing.value = false
  }
}

const goBack = () => {
  if (hasChanges.value) {
    showLeaveConfirm.value = true
  } else {
    void router.push(`/cloud/nodes/${nodeId.value}`)
  }
}

const confirmLeave = () => {
  showLeaveConfirm.value = false
  void router.push(`/cloud/nodes/${nodeId.value}`)
}

watch(
  () => route.name,
  (newName) => {
    if (typeof newName === 'string') {
      if (newName.includes('basic')) activeTab.value = 'basic'
      else if (newName.includes('network')) activeTab.value = 'network'
      else if (newName.includes('config')) activeTab.value = 'config'
      else if (newName.includes('keys')) activeTab.value = 'keys'
    }
  },
  { immediate: true }
)

watch(activeTab, (newTab) => {
  const tabRoutes = {
    basic: 'node-edit-basic',
    network: 'node-edit-network',
    config: 'node-edit-config',
    keys: 'node-edit-keys'
  }
  const targetRoute = tabRoutes[newTab]
  if (targetRoute && route.name !== targetRoute) {
    void router.push({ name: targetRoute, params: { id: nodeId.value } })
  }
})

onMounted(async () => {
  if (nodeId.value) {
    await loadNode(nodeId.value)
  }
})

provide('nodeData', {
  node,
  loading,
  saving,
  loadNode,
  updateNode,
  hasError,
  refreshVersion
})
</script>

<style scoped lang="scss">
.cloud-page-pad {
  padding: 20px 24px 32px;
}
</style>
