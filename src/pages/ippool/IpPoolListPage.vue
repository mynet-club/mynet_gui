<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell ip-pool-page">
      <AppPageHeader
        title="IP 资源与配额"
        subtitle="管理当前网络区的虚拟 IP 地址池、配额使用情况与自动分配规则"
        :badge="`${statistics.allocated_pools} / ${statistics.user_quota || 3} 资源包`"
        badge-tone="brand"
      >
        <template #actions>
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
          <button
            type="button"
            class="ui-btn ui-btn--primary ui-btn--sm"
            :disabled="gate.blocked"
            :title="gate.blocked ? gate.reason : ''"
            @click="showCreateDialog = true"
          >
            <q-icon name="add" size="16px" />
            <span>{{ $t('ippools.createPool') }}</span>
          </button>
        </template>
      </AppPageHeader>

      <CapabilityGateBanner
        :state="statistics"
        upgrade-label="申请扩容资源包"
        class="q-mb-md"
        @upgrade="handleUpgradeHint"
      />

      <div class="ip-pool-content">
        <IPPoolManager :hideToolbar="true" />
      </div>

      <IPPoolCreateDialog
        v-model="showCreateDialog"
        :existing-pools="pools"
        @created="handlePoolCreated"
      />
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useQuasar } from 'quasar'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import CapabilityGateBanner from '../../components/common/CapabilityGateBanner.vue'
import IPPoolManager from '../../components/ippool/IPPoolManager.vue'
import IPPoolCreateDialog from '../../components/ippool/IPPoolCreateDialog.vue'
import { useIPPools } from '../../composables'
import { resolveCapabilityGate } from '../../utils/capabilityGate'

const $q = useQuasar()
const { pools, statistics, loading, fetchPools, fetchStatistics } = useIPPools()

const showCreateDialog = ref(false)
const gate = computed(() => resolveCapabilityGate(statistics.value))

const handleRefresh = async () => {
  await Promise.all([fetchPools(), fetchStatistics()])
}

const handlePoolCreated = async () => {
  showCreateDialog.value = false
  await handleRefresh()
}

const handleUpgradeHint = () => {
  $q.notify({
    type: 'info',
    message: 'IP 资源包扩容方案即将开放，当前可联系网络区管理员提升配额。',
    timeout: 3500
  })
}

onMounted(() => {
  void fetchStatistics()
})
</script>

<style lang="scss" scoped>
.cloud-page-pad {
  padding: 20px 24px 32px;
}
</style>
