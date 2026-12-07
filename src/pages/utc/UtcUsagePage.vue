<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell utc-usage-page">
      <AppPageHeader
        title="加速用量"
        subtitle="按 transport / pair 查询额度、已用、预留与签名用量摘要"
      >
        <template #actions>
          <router-link to="/cloud/utc/nodes" class="ui-btn ui-btn--ghost ui-btn--sm">
            <q-icon name="arrow_back" size="15px" />
            <span>网络加速与服务</span>
          </router-link>
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="loading"
            @click="load"
          >
            <q-spinner v-if="loading" size="13px" />
            <q-icon v-else name="refresh" size="15px" />
            <span>刷新</span>
          </button>
        </template>
      </AppPageHeader>

      <UtcSourceNotice :scope="scope" :source="source" />

      <AppNoticeBanner v-if="error" tone="err" :message="error">
        <template #actions>
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="load">重试</button>
        </template>
      </AppNoticeBanner>

      <template v-else>
        <!-- 4 张中性 KPI 卡 -->
        <div class="usage-kpis">
          <div class="ui-card usage-kpi">
            <div class="usage-kpi__label">额度合计</div>
            <div class="usage-kpi__val ui-mono">{{ formatBytes(totals.quota_bytes) }}</div>
          </div>
          <div class="ui-card usage-kpi">
            <div class="usage-kpi__label">已用</div>
            <div class="usage-kpi__val ui-mono">{{ formatBytes(totals.used_bytes) }}</div>
            <div class="usage-muted">预留 {{ formatBytes(totals.reserved_bytes) }} · 不确定 {{ formatBytes(totals.uncertain_bytes) }}</div>
          </div>
          <div class="ui-card usage-kpi">
            <div class="usage-kpi__label">剩余可用</div>
            <div class="usage-kpi__val ui-mono">{{ formatBytes(totals.remaining_bytes) }}</div>
          </div>
          <div class="ui-card usage-kpi">
            <div class="usage-kpi__label">overage</div>
            <div class="usage-kpi__val ui-mono">{{ formatBytes(totals.overage_bytes) }}</div>
            <div class="usage-muted">软额度耗尽后的单列用量</div>
          </div>
        </div>

        <!-- 分通道用量明细表 -->
        <section class="ui-card usage-card">
          <div class="ui-table-toolbar">
            <div class="usage-filters">
              <input v-model="transportId" type="text" class="usage-input ui-mono" placeholder="transport_id" />
              <input v-model.number="pairId" type="number" min="1" class="usage-input usage-input--sm ui-mono" placeholder="pair_id" />
              <select v-model="side" class="usage-select">
                <option :value="null">全部 side</option>
                <option :value="0">A (0)</option>
                <option :value="1">B (1)</option>
              </select>
              <select v-model="direction" class="usage-select">
                <option :value="null">全部方向</option>
                <option value="ingress">ingress</option>
                <option value="egress">egress</option>
                <option value="both">both</option>
              </select>
            </div>
            <div class="usage-actions">
              <button type="button" class="ui-btn ui-btn--ghost ui-btn--sm" @click="reset">重置</button>
              <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" :disabled="loading" @click="load">查询</button>
            </div>
          </div>

          <div class="usage-table-wrap">
            <table class="ui-table">
              <thead>
                <tr>
                  <th>transport</th>
                  <th>pair</th>
                  <th>side</th>
                  <th>方向</th>
                  <th style="min-width: 200px">已用 / 额度</th>
                  <th>剩余</th>
                  <th>quota slice</th>
                  <th>更新时间</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in items" :key="row.rowKey">
                  <td class="ui-mono">{{ row.transport_id }}</td>
                  <td class="ui-mono">{{ row.pair_id }}</td>
                  <td>{{ sideLabel(row.side) }}</td>
                  <td>{{ row.direction }}</td>
                  <td>
                    <div class="usage-prog">
                      <q-linear-progress
                        :value="usagePercent(row.used_bytes, row.quota_bytes) / 100"
                        :color="row.used_bytes > row.quota_bytes ? 'warning' : 'primary'"
                        track-color="grey-3"
                        rounded
                        size="5px"
                        class="col"
                      />
                      <span class="ui-mono usage-muted">{{ usagePercent(row.used_bytes, row.quota_bytes) }}%</span>
                    </div>
                    <div class="ui-mono usage-muted">
                      {{ formatBytes(row.used_bytes) }} / {{ formatBytes(row.quota_bytes) }}
                    </div>
                  </td>
                  <td class="ui-mono">{{ formatBytes(remainingOf(row)) }}</td>
                  <td class="ui-mono usage-muted">{{ row.quota_slice_id || '—' }}</td>
                  <td class="ui-mono usage-muted">{{ formatUtcTime(row.updated_at) }}</td>
                </tr>
                <tr v-if="items.length === 0">
                  <td colspan="8" class="usage-empty">没有匹配的用量记录</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 签名用量摘要表 -->
        <section class="ui-card usage-card">
          <div class="ui-table-toolbar">
            <div>
              <div class="usage-title">签名用量摘要</div>
              <div class="usage-muted">
                billable {{ formatBytes(summaryTotals.billable) }} · A {{ formatBytes(summaryTotals.endpoint_a) }} · B {{ formatBytes(summaryTotals.endpoint_b) }} · 锚 {{ formatBytes(summaryTotals.anchor) }}
              </div>
            </div>
            <div class="usage-filters">
              <input v-model.number="summaryPairId" type="number" min="0" class="usage-input usage-input--sm ui-mono" placeholder="pair_id" />
              <select v-model="summaryDirection" class="usage-select">
                <option :value="null">全部方向</option>
                <option value="AB">AB</option>
                <option value="BA">BA</option>
              </select>
              <select v-model="summaryState" class="usage-select">
                <option :value="null">全部状态</option>
                <option value="reconciled">已对账</option>
                <option value="unproven">未证实</option>
                <option value="disputed">有争议</option>
              </select>
              <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" :disabled="summaryLoading" @click="loadSummaries">
                查询摘要
              </button>
            </div>
          </div>

          <div v-if="summaryError" class="q-pa-md">
            <AppNoticeBanner tone="err" :message="summaryError" />
          </div>

          <div v-else class="usage-table-wrap">
            <table class="ui-table">
              <thead>
                <tr>
                  <th>transport</th>
                  <th>pair / gen</th>
                  <th>方向</th>
                  <th>对账状态</th>
                  <th>billable</th>
                  <th>端点 A</th>
                  <th>端点 B</th>
                  <th>独立锚</th>
                  <th>窗口结束</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in summaryItems" :key="row.summary_sha256">
                  <td class="ui-mono">{{ row.transport_id }}</td>
                  <td class="ui-mono">{{ row.pair_id }} / {{ row.pair_gen }}</td>
                  <td>{{ row.direction }}</td>
                  <td>
                    <span class="ui-pill" :class="summaryStatePill(row.state)">
                      {{ summaryStateLabel(row.state) }}
                    </span>
                  </td>
                  <td class="ui-mono">{{ formatBytes(row.billable) }}</td>
                  <td class="ui-mono">{{ formatBytes(row.endpoint_a) }}</td>
                  <td class="ui-mono">{{ formatBytes(row.endpoint_b) }}</td>
                  <td class="ui-mono">{{ formatBytes(row.anchor) }}</td>
                  <td class="ui-mono usage-muted">{{ formatWindow(row.window_end) }}</td>
                </tr>
                <tr v-if="summaryItems.length === 0">
                  <td colspan="9" class="usage-empty">没有已投递的签名用量摘要</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppNoticeBanner from '../../components/ui/AppNoticeBanner.vue'
import UtcSourceNotice from '../../components/utc/UtcSourceNotice.vue'
import { describeUtcError, utcService } from '../../services/utc/utcService'
import type {
  UtcDataSource,
  UtcUsageRecord,
  UtcUsageSummaryItem,
  UtcUsageSummaryTotals,
  UtcUsageTotals
} from '../../types/utc'
import { formatBytes, formatUtcTime, sideLabel, usagePercent } from '../../utils/utcFormat'

type UsageRow = UtcUsageRecord & { rowKey: string }

const loading = ref(false)
const error = ref('')
const items = ref<UsageRow[]>([])
const scope = ref('')
const source = ref<UtcDataSource | null>(null)
const totals = ref<UtcUsageTotals>({
  quota_bytes: 0,
  used_bytes: 0,
  reserved_bytes: 0,
  uncertain_bytes: 0,
  remaining_bytes: 0,
  overage_bytes: 0
})

const transportId = ref('')
const pairId = ref<number | null>(null)
const side = ref<number | null>(null)
const direction = ref<string | null>(null)

const summaryLoading = ref(false)
const summaryError = ref('')
const summaryItems = ref<UtcUsageSummaryItem[]>([])
const summaryTotals = ref<UtcUsageSummaryTotals>({
  billable: 0,
  endpoint_a: 0,
  endpoint_b: 0,
  anchor: 0
})
const summaryPairId = ref<number | null>(null)
const summaryDirection = ref<string | null>(null)
const summaryState = ref<string | null>(null)

function summaryStateLabel(state: string): string {
  if (state === 'reconciled') return '已对账'
  if (state === 'unproven') return '未证实'
  if (state === 'disputed') return '有争议'
  return state
}

function summaryStatePill(state: string): string {
  if (state === 'reconciled') return 'ui-pill--ok'
  if (state === 'unproven') return 'ui-pill--warn'
  if (state === 'disputed') return 'ui-pill--err'
  return 'ui-pill--muted'
}

function formatWindow(value: number): string {
  return value > 0 ? formatUtcTime(new Date(value).toISOString()) : '-'
}

function remainingOf(row: UtcUsageRecord): number {
  return Math.max(0, row.quota_bytes - row.used_bytes - row.reserved_bytes - row.uncertain_bytes)
}

function validPairId(): number | undefined {
  return typeof pairId.value === 'number' && pairId.value > 0 ? pairId.value : undefined
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const data = await utcService.listUsage({
      transport_id: transportId.value.trim() || undefined,
      pair_id: validPairId(),
      side: side.value ?? undefined,
      direction: direction.value ?? undefined
    })
    scope.value = data.scope
    source.value = data.data_source
    totals.value = data.totals
    items.value = data.items.map((row) => ({
      ...row,
      rowKey: `${row.transport_id}:${row.pair_id}:${row.side}:${row.direction}:${row.quota_slice_id || ''}`
    }))
  } catch (e) {
    error.value = describeUtcError(e)
  } finally {
    loading.value = false
  }
}

async function loadSummaries(): Promise<void> {
  summaryLoading.value = true
  summaryError.value = ''
  try {
    const data = await utcService.listUsageSummaries({
      pair_id: typeof summaryPairId.value === 'number' && summaryPairId.value >= 0 ? summaryPairId.value : undefined,
      direction: summaryDirection.value ?? undefined,
      state: summaryState.value ?? undefined
    })
    summaryItems.value = data.items
    summaryTotals.value = data.totals
  } catch (e) {
    summaryError.value = describeUtcError(e)
  } finally {
    summaryLoading.value = false
  }
}

function reset(): void {
  transportId.value = ''
  pairId.value = null
  side.value = null
  direction.value = null
  void load()
}

onMounted(() => {
  void load()
  void loadSummaries()
})
</script>

<style lang="scss" scoped>
.cloud-page-pad {
  padding: 20px 24px 32px;
}

.usage-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 16px;
}

.usage-kpi {
  margin-bottom: 0;
  padding: 15px 16px;
}

.usage-kpi__label {
  font-size: 12px;
  font-weight: 600;
  color: var(--ui-text-muted);
}

.usage-kpi__val {
  margin-top: 6px;
  font-size: 20px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.usage-card {
  overflow: hidden;
}

.usage-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.usage-filters,
.usage-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.usage-input,
.usage-select {
  height: 30px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-bg-surface);
  color: var(--ui-text-primary);
  font-size: 12.5px;
  outline: none;

  &:focus {
    border-color: var(--ui-accent);
  }
}

.usage-input {
  width: 140px;

  &--sm {
    width: 96px;
  }
}

.usage-table-wrap {
  overflow-x: auto;
}

.usage-prog {
  display: flex;
  align-items: center;
  gap: 8px;
}

.usage-muted {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.usage-empty {
  text-align: center !important;
  color: var(--ui-text-muted);
  padding: 28px 16px !important;
}

@media (max-width: 820px) {
  .usage-kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
