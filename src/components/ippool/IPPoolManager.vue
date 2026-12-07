<template>
  <div class="ip-pool-manager">
    <!-- 4 张中性平铺 KPI 卡 -->
    <div class="ip-pool__kpis">
      <div class="ui-card ip-pool__kpi">
        <div class="ip-pool__kpi-label">{{ $t('ippools.createdPools') }}</div>
        <div class="ip-pool__kpi-val ui-mono">{{ createdCount }}</div>
        <div class="ip-pool__muted">配额上限 {{ userQuota }} 个</div>
      </div>

      <div class="ui-card ip-pool__kpi">
        <div class="ip-pool__kpi-label">{{ $t('ippools.availablePools') }}</div>
        <div class="ip-pool__kpi-val ui-mono">{{ availablePoolCount }}</div>
        <div class="ip-pool__muted">当前还可新建资源包</div>
      </div>

      <div class="ui-card ip-pool__kpi">
        <div class="ip-pool__kpi-label">{{ $t('ippools.totalIPs') }}</div>
        <div class="ip-pool__kpi-val ui-mono">{{ statistics.total_ips || 0 }}</div>
        <div class="ip-pool__muted">已分配 {{ statistics.allocated_ips || 0 }} 个 IP</div>
      </div>

      <div class="ui-card ip-pool__kpi">
        <div class="ip-pool__kpi-label">{{ $t('ippools.poolUsageRate') }}</div>
        <div class="ip-pool__kpi-val ui-mono">{{ Math.round(statistics.usage_percentage || 0) }}%</div>
        <q-linear-progress
          :value="(statistics.usage_percentage || 0) / 100"
          rounded
          size="5px"
          color="primary"
          track-color="grey-3"
          class="q-mt-xs"
        />
      </div>
    </div>

    <!-- 单层平铺表格（微底表头 + 严格左对齐 + 仅操作列靠右） -->
    <section class="ui-card ip-pool__card">
      <div class="ui-table-toolbar">
        <div>
          <div class="ip-pool__title">IP 资源包列表</div>
          <div class="ip-pool__muted">{{ $t('ippools.totalIPPoolsCount', { count: pools.length }) }}</div>
        </div>
        <div v-if="!hideToolbar" class="ip-pool__toolbar-actions">
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" :disabled="loading" @click="refreshData">
            {{ $t('common.refresh') }}
          </button>
          <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" @click="showCreateDialog = true">
            {{ $t('ippools.createPool') }}
          </button>
        </div>
      </div>

      <div v-if="loading && pools.length === 0" class="ip-pool__center">
        <q-spinner color="primary" size="26px" />
      </div>

      <div v-else-if="pools.length === 0" class="ip-pool__center">
        <div class="ip-pool__empty-title">{{ $t('ippools.noPools') }}</div>
        <div class="ip-pool__muted q-mt-xs">{{ $t('ippools.noPoolsHint') }}</div>
      </div>

      <div v-else class="ip-pool__table-wrap">
        <table class="ui-table">
          <thead>
            <tr>
              <th>资源包名称</th>
              <th>IP 范围</th>
              <th>已用 / 总数</th>
              <th style="width: 180px">使用率</th>
              <th class="col-actions">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="pool in pools" :key="pool.sequence_number || pool.id">
              <td>
                <div class="ip-pool__strong">{{ pool.name || $t('ippools.unnamedPool') }}</div>
                <div class="ip-pool__muted ui-mono">序列号 #{{ pool.sequence_number || pool.id }}</div>
              </td>
              <td class="ui-mono">
                {{ pool.ip_range?.start || pool.ip_start }} - {{ pool.ip_range?.end || pool.ip_end }}
              </td>
              <td class="ui-mono">
                {{ pool.used_ips || 0 }} / {{ pool.total_ips || pool.ip_count || 0 }}
                <span class="ip-pool__muted">（剩 {{ pool.available_ips || (pool.total_ips || pool.ip_count || 0) - (pool.used_ips || 0) }}）</span>
              </td>
              <td>
                <div class="ip-pool__progress">
                  <q-linear-progress
                    :value="getUsagePercent(pool) / 100"
                    rounded
                    size="5px"
                    :color="getUsagePercent(pool) >= 80 ? 'negative' : getUsagePercent(pool) >= 60 ? 'warning' : 'primary'"
                    track-color="grey-3"
                    class="col"
                  />
                  <span class="ui-mono ip-pool__muted">{{ getUsagePercent(pool) }}%</span>
                </div>
              </td>
              <td class="col-actions">
                <button
                  type="button"
                  class="ui-btn ui-btn--danger-ghost ui-btn--sm"
                  @click="askDeletePool(pool)"
                >
                  {{ $t('ippools.delete') }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <IPPoolCreateDialog
      v-model="showCreateDialog"
      :existing-pools="pools"
      @created="handlePoolsCreated"
    />

    <AppConfirmDialog
      v-model="showDeleteConfirm"
      :title="$t('ippools.deleteConfirmTitle')"
      :message="pendingDeletePool ? $t('ippools.deleteConfirmMessage', { name: pendingDeletePool.name || `IP池 ${pendingDeletePool.sequence_number || pendingDeletePool.id}` }) : ''"
      confirm-text="确认删除"
      :danger="true"
      :loading="deleting"
      @confirm="confirmDeletePool"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import debug from 'src/utils/debug'
import { useIPPools } from '../../composables/useIPPools'
import IPPoolCreateDialog from './IPPoolCreateDialog.vue'
import AppConfirmDialog from '../ui/AppConfirmDialog.vue'
import type { IPPool } from '../../types/ippool'

withDefaults(defineProps<{ hideToolbar?: boolean }>(), {
  hideToolbar: false
})

const {
  pools,
  statistics,
  loading,
  fetchPools,
  fetchStatistics,
  deletePool: deletePoolAction
} = useIPPools()

const showCreateDialog = ref(false)
const showDeleteConfirm = ref(false)
const pendingDeletePool = ref<IPPool | null>(null)
const deleting = ref(false)

const userQuota = computed(() => statistics.value.user_quota || 3)
const createdCount = computed(() => statistics.value.total_pools || pools.value.length)
const availablePoolCount = computed(() => Math.max(0, userQuota.value - createdCount.value))

const getUsagePercent = (pool: IPPool): number => {
  const total = pool.total_ips || pool.ip_count || 0
  if (total === 0) return 0
  const used = pool.used_ips || 0
  return Math.round((used / total) * 100)
}

const handlePoolsCreated = (createdPools: IPPool[]) => {
  debug.log('IP pools created:', createdPools)
  refreshData()
}

const askDeletePool = (pool: IPPool) => {
  pendingDeletePool.value = pool
  showDeleteConfirm.value = true
}

const confirmDeletePool = async () => {
  if (!pendingDeletePool.value) return
  deleting.value = true
  try {
    await deletePoolAction(pendingDeletePool.value.sequence_number)
    showDeleteConfirm.value = false
    pendingDeletePool.value = null
    refreshData()
  } finally {
    deleting.value = false
  }
}

const refreshData = () => {
  void fetchPools()
  void fetchStatistics()
}

onMounted(async () => {
  await fetchPools()
  try {
    await fetchStatistics()
  } catch {
    // fallback to computed stats
  }
})
</script>

<style lang="scss" scoped>
.ip-pool__kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 16px;
}

.ip-pool__kpi {
  margin-bottom: 0;
  padding: 15px 16px;
}

.ip-pool__kpi-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--ui-text-muted);
}

.ip-pool__kpi-val {
  margin-top: 6px;
  font-size: 22px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.ip-pool__card {
  overflow: hidden;
}

.ip-pool__title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.ip-pool__toolbar-actions {
  display: flex;
  gap: 8px;
}

.ip-pool__table-wrap {
  overflow-x: auto;
}

.ip-pool__strong {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.ip-pool__muted {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.ip-pool__progress {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ip-pool__center {
  padding: 36px 20px;
  text-align: center;
}

.ip-pool__empty-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

@media (max-width: 820px) {
  .ip-pool__kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
