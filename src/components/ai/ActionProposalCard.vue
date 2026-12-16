<template>
  <q-card flat bordered class="proposal-card q-mb-sm" :class="{ 'proposal-card--danger': isDanger }">
    <q-card-section class="q-pa-sm">
      <div class="row items-center no-wrap q-mb-xs">
        <q-icon
          :name="isDanger ? 'warning_amber' : 'verified_user'"
          size="18px"
          :color="isDanger ? 'negative' : 'primary'"
          class="q-mr-xs"
        />
        <div class="text-subtitle2 col">{{ card.title }}</div>
        <q-badge
          v-if="isDanger && card.status === 'pending'"
          color="negative"
          outline
          label="高危操作"
          class="q-mr-xs"
        />
        <q-badge
          :color="card.status === 'done' ? 'positive' : card.status === 'error' ? 'negative' : 'warning'"
          :label="statusLabels[card.status]"
        />
      </div>

      <div class="text-caption text-grey-7 q-mb-xs">{{ card.summary }}</div>

      <div v-for="row in card.paramsPreview" :key="row.label" class="param-row text-caption">
        <span class="text-grey-7">{{ row.label }}：</span>
        <span class="mono">{{ row.value }}</span>
      </div>

      <div v-if="card.impact" class="text-caption q-mt-xs" :class="isDanger ? 'text-negative' : 'text-orange-9'">
        影响：{{ card.impact }}
      </div>

      <q-checkbox
        v-if="card.mutating && (card.status === 'pending' || (!localOnly && card.status === 'error'))"
        v-model="checked"
        dense
        size="sm"
        class="q-mt-xs"
        :color="isDanger ? 'negative' : 'primary'"
        :label="isDanger ? '我已核对目标，了解变更影响并同意执行' : '我已核对参数与影响，确认执行'"
      />

      <div v-if="card.steps && card.steps.length > 0" class="proposal-steps q-mt-xs">
        <div v-for="(st, sIdx) in card.steps" :key="`${st.label}-${sIdx}`" class="proposal-step text-caption">
          <q-spinner v-if="st.status === 'running'" size="12px" color="primary" class="q-mr-xs" />
          <q-icon
            v-else-if="st.status === 'done'"
            name="check_circle"
            size="14px"
            color="positive"
            class="q-mr-xs"
          />
          <q-icon
            v-else-if="st.status === 'error'"
            name="cancel"
            size="14px"
            color="negative"
            class="q-mr-xs"
          />
          <q-icon
            v-else
            name="radio_button_unchecked"
            size="13px"
            color="grey-5"
            class="q-mr-xs"
          />
          <span :class="{ 'text-negative': st.status === 'error', 'text-grey-6': st.status === 'pending' }">
            {{ st.label }}
          </span>
          <span v-if="st.detail" class="text-grey-6 q-ml-xs mono">{{ st.detail }}</span>
        </div>
      </div>

      <div v-if="card.resultText" class="q-mt-xs">
        <pre class="raw mono compact">{{ card.resultText }}</pre>
      </div>
      <div v-if="card.errorText" class="text-negative text-caption q-mt-xs">{{ card.errorText }}</div>

      <div class="row justify-end q-mt-xs q-gutter-xs">
        <q-btn
          v-if="card.resultText"
          flat
          dense
          size="sm"
          icon="content_copy"
          label="复制结果"
          @click="copyResult"
        />
        <q-btn v-if="localOnly && card.status === 'pending' && card.payload.name === 'remote_upgrade'"
          flat dense label="修改目标" :disable="busy" @click="emit('editTarget')" />
        <q-btn v-if="localOnly && card.status === 'pending'" flat dense
          label="取消" :disable="busy" @click="emit('cancel')" />
        <q-btn
          v-if="card.status === 'pending' || card.status === 'running' || (!localOnly && card.status === 'error')"
          unelevated
          dense
          size="sm"
          :color="isDanger ? 'negative' : 'primary'"
          :loading="card.status === 'running'"
          :disable="busy || (card.mutating && !checked)"
          :label="isDanger ? '确认高危执行' : '确认执行'"
          @click="emit('execute', card, card.mutating ? checked : true)"
        />
      </div>
    </q-card-section>
  </q-card>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useQuasar } from 'quasar'
import { DANGER_PROPOSAL_KINDS, type ActionProposalCard } from '../../services/ai/actionProposals'

const props = defineProps<{
  card: ActionProposalCard
  busy?: boolean
  localOnly?: boolean
}>()

const emit = defineEmits<{
  cancel: []
  editTarget: []
  execute: [card: ActionProposalCard, confirmed: boolean]
}>()

const $q = useQuasar()
const checked = ref(false)
const statusLabels: Record<ActionProposalCard['status'], string> = {
  pending: '待确认', running: '执行中', done: '已执行', error: '失败',
  queued: '已排队，待核验', unknown: '结果未知', cancelled: '已取消',
}

const isDanger = computed(() => (
  props.card.riskLevel === 'danger' || DANGER_PROPOSAL_KINDS.has(props.card.kind)
))

async function copyResult(): Promise<void> {
  if (!props.card.resultText) return
  try {
    await navigator.clipboard.writeText(props.card.resultText)
    $q.notify({ type: 'positive', message: '已复制到剪贴板', timeout: 1500 })
  } catch {
    $q.notify({ type: 'warning', message: '复制失败，请手动选中复制', timeout: 1800 })
  }
}
</script>

<style scoped>
.proposal-card { background: #fff; border-radius: 8px; }
.proposal-card--danger { border-color: rgba(239, 68, 68, 0.55); background: rgba(254, 242, 242, 0.45); }
.body--dark .proposal-card { background: #0f172a; border-color: #334155; }
.body--dark .proposal-card--danger { border-color: rgba(248, 113, 113, 0.55); background: rgba(127, 29, 29, 0.22); }
.param-row { margin: 2px 0; }
.proposal-steps { padding: 6px 8px; border-radius: 6px; background: rgba(15, 23, 42, 0.035); border: 1px solid rgba(148, 163, 184, 0.25); display: flex; flex-direction: column; gap: 3px; }
.body--dark .proposal-steps { background: rgba(255, 255, 255, 0.04); border-color: rgba(148, 163, 184, 0.2); }
.proposal-step { display: flex; align-items: center; line-height: 1.45; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.raw { margin: 4px 0 0; padding: 8px; border-radius: 6px; background: #0f172a; color: #e2e8f0; overflow-x: auto; font-size: 12px; max-height: 220px; }
.body--dark .proposal-card .text-grey-7 { color:#cbd5e1 !important; }
.body--dark .proposal-card .text-negative { color:#fda4af !important; }
.body--dark .proposal-card :deep(.q-badge.bg-warning) { color:#332600; }
</style>
