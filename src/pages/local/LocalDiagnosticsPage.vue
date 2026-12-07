<template>
  <div class="ui-page-shell local-diag">
    <AppPageHeader
      title="故障诊断"
      subtitle="执行健康检查、配置一致性校验、运行事实核查与受控修复动作"
      :badge="lastRun ? `最近运行 ${lastRun}` : ''"
      badge-tone="muted"
    >
      <template #actions>
        <button
          type="button"
          class="ui-btn ui-btn--primary ui-btn--sm"
          @click="aiOpen = true"
        >
          <q-icon name="smart_toy" size="15px" />
          <span>AI 排障</span>
        </button>
        <button
          type="button"
          class="ui-btn ui-btn--outline ui-btn--sm"
          :disabled="busy"
          @click="runAll"
        >
          <q-spinner v-if="busy" size="13px" />
          <q-icon v-else name="refresh" size="15px" />
          <span>全部重跑</span>
        </button>
      </template>
    </AppPageHeader>

    <section class="ui-card local-diag__card">
      <div class="ui-table-toolbar">
        <div class="ui-segmented" role="tablist">
          <button type="button" role="tab" :class="{ 'is-active': tab === 'check' }" @click="tab = 'check'">
            健康检查
          </button>
          <button type="button" role="tab" :class="{ 'is-active': tab === 'parity' }" @click="tab = 'parity'">
            一致性
          </button>
          <button type="button" role="tab" :class="{ 'is-active': tab === 'facts' }" @click="tab = 'facts'">
            运行事实
          </button>
          <button type="button" role="tab" :class="{ 'is-active': tab === 'raw' }" @click="tab = 'raw'">
            原始状态 / 导出
          </button>
          <button type="button" role="tab" :class="{ 'is-active': tab === 'repair' }" @click="tab = 'repair'">
            修复动作
          </button>
        </div>

        <div class="local-diag__tool-actions">
          <button
            v-if="tab === 'check'"
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="checking"
            @click="runCheck"
          >
            <q-spinner v-if="checking" size="13px" />
            <span>运行检查</span>
          </button>
          <button
            v-else-if="tab === 'parity'"
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="checkingParity"
            @click="runParity"
          >
            <q-spinner v-if="checkingParity" size="13px" />
            <span>检查一致性</span>
          </button>
          <template v-else-if="tab === 'raw'">
            <router-link to="/local/logs" class="ui-btn ui-btn--ghost ui-btn--sm">
              查看运行日志
            </router-link>
            <button
              type="button"
              class="ui-btn ui-btn--outline ui-btn--sm"
              :disabled="exporting"
              @click="onExport"
            >
              <q-spinner v-if="exporting" size="13px" />
              <span>导出 system.json</span>
            </button>
          </template>
        </div>
      </div>

      <!-- Tab 1: 健康检查 -->
      <div v-if="tab === 'check'" class="local-diag__pad">
        <div class="local-diag__hint">mynet check：检查配置完整性、隧道驱动状态与内核路由是否一致</div>
        <pre v-if="checkOut" class="local-diag__raw ui-mono">{{ checkOut }}</pre>
        <div v-else class="local-diag__empty">
          <div class="local-diag__empty-title">尚未运行健康检查</div>
          <button type="button" class="ui-btn ui-btn--primary ui-btn--sm q-mt-sm" :disabled="checking" @click="runCheck">
            立即运行检查
          </button>
        </div>
      </div>

      <!-- Tab 2: 一致性 -->
      <div v-else-if="tab === 'parity'">
        <template v-if="parity">
          <div class="local-diag__parity-summary">
            <div class="local-diag__parity-head">
              <span class="ui-pill" :class="parity.ok ? 'ui-pill--ok' : 'ui-pill--err'">
                {{ parity.ok ? '配置一致' : '存在不一致' }}
              </span>
              <span v-if="parity.node_conf" class="ui-mono local-diag__muted">{{ parity.node_conf }}</span>
            </div>
            <div v-if="parity.hint || parity.error" class="local-diag__muted q-mt-xs">
              {{ parity.error || parity.hint }}
            </div>
            <div v-if="parity.critical_miss?.length" class="local-diag__err-text q-mt-xs">
              严重项：{{ parity.critical_miss.join('、') }}
            </div>
            <div v-if="parity.warnings?.length" class="local-diag__warn-text q-mt-xs">
              警告项：{{ parity.warnings.join('、') }}
            </div>
          </div>

          <div class="local-diag__table-wrap">
            <table class="ui-table">
              <thead>
                <tr>
                  <th>配置项</th>
                  <th>本机值 (local)</th>
                  <th>约定值 (remote)</th>
                  <th>来源 / 提示</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="it in parity.items" :key="it.key">
                  <td class="ui-mono local-diag__strong">{{ it.key }}</td>
                  <td class="ui-mono">{{ it.local || '—' }}</td>
                  <td class="ui-mono">{{ it.remote || '—' }}</td>
                  <td class="local-diag__muted">{{ it.hint || it.source || '—' }}</td>
                  <td>
                    <span
                      class="ui-pill"
                      :class="it.match ? 'ui-pill--ok' : it.critical ? 'ui-pill--err' : 'ui-pill--warn'"
                    >
                      {{ it.match ? '一致' : it.critical ? '严重不一致' : '不一致' }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <div v-else-if="parityOut" class="local-diag__pad">
          <pre class="local-diag__raw ui-mono">{{ parityOut }}</pre>
        </div>
        <div v-else class="local-diag__empty">
          <div class="local-diag__empty-title">尚未运行一致性检查</div>
          <div class="local-diag__muted q-mt-xs">比对本机 node.conf 与云端/对端约定是否一致</div>
          <button
            type="button"
            class="ui-btn ui-btn--primary ui-btn--sm q-mt-sm"
            :disabled="checkingParity"
            @click="runParity"
          >
            检查 parity
          </button>
        </div>
      </div>

      <!-- Tab 3: 运行事实 -->
      <div v-else-if="tab === 'facts'">
        <AppSettingRow label="连接状态">
          <span class="local-diag__strong">{{ status.state || '—' }}</span>
        </AppSettingRow>
        <AppSettingRow label="状态摘要">
          <span>{{ status.one_line || status.detail || '—' }}</span>
        </AppSettingRow>
        <AppSettingRow label="接口 / 虚拟 IP">
          <span class="ui-mono">{{ status.tun_iface || '—' }} · {{ status.overlay_ip || '—' }}</span>
        </AppSettingRow>
        <AppSettingRow label="驱动进程">
          <span class="ui-pill" :class="status.process_up ? 'ui-pill--ok' : 'ui-pill--muted'">
            {{ status.process_up ? '运行中' : '未运行' }}
          </span>
        </AppSettingRow>
        <AppSettingRow label="系统路由">
          <span class="ui-pill" :class="status.routes_ok ? 'ui-pill--ok' : 'ui-pill--warn'">
            {{ status.routes_ok ? '正常' : '未就绪' }}
          </span>
          <span class="local-diag__muted q-ml-sm">缺失 {{ (status.missing_routes || []).length }} 条</span>
        </AppSettingRow>
        <AppSettingRow label="对端可达">
          <span class="ui-mono">{{ status.peers_routed ?? 0 }} / {{ status.peers_total ?? 0 }}</span>
        </AppSettingRow>
      </div>

      <!-- Tab 4: 原始状态 / 导出 -->
      <div v-else-if="tab === 'raw'" class="local-diag__pad">
        <pre class="local-diag__raw ui-mono">{{ statusRaw }}</pre>
      </div>

      <!-- Tab 5: 修复动作（扁平表格，杜绝卡中套卡） -->
      <div v-else>
        <div class="local-diag__repair-note">
          仅允许执行预置目录内的受控修复命令（AI 不参与构造命令）；会改动本机状态的动作需勾选确认后执行。
        </div>
        <div class="local-diag__table-wrap">
          <table class="ui-table">
            <thead>
              <tr>
                <th>修复动作</th>
                <th>命令</th>
                <th>影响与级别</th>
                <th class="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="action in repairActions" :key="action.id">
                <td>
                  <div class="local-diag__strong">{{ action.title }}</div>
                  <div class="local-diag__muted">{{ action.description }}</div>
                </td>
                <td class="ui-mono local-diag__cmd">mynet {{ action.argv.join(' ') }}</td>
                <td>
                  <div class="local-diag__impact">
                    <span class="ui-pill" :class="action.mutating ? 'ui-pill--warn' : 'ui-pill--ok'">
                      {{ action.mutating ? '会改动本机' : '只读' }}
                    </span>
                    <span class="local-diag__muted">{{ action.impact }}</span>
                  </div>
                </td>
                <td class="col-actions">
                  <button
                    type="button"
                    class="ui-btn ui-btn--sm"
                    :class="action.mutating ? 'ui-btn--outline' : 'ui-btn--primary'"
                    @click="openRepair(action)"
                  >
                    {{ action.mutating ? '执行（需确认）' : '执行' }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- 修复动作确认弹窗 -->
    <q-dialog v-model="repairOpen">
      <div class="repair-modal">
        <div class="repair-modal__head">
          <div>
            <h2 class="repair-modal__title">{{ repairTarget?.title }}</h2>
            <div class="repair-modal__sub">{{ repairTarget?.description }}</div>
          </div>
          <button
            type="button"
            class="ui-btn ui-btn--ghost repair-modal__close"
            aria-label="关闭"
            @click="repairOpen = false"
          >
            <q-icon name="close" size="18px" />
          </button>
        </div>

        <div class="repair-modal__body">
          <div class="repair-modal__cmd ui-mono">mynet {{ repairTarget?.argv.join(' ') }}</div>
          <div class="repair-modal__impact">影响：{{ repairTarget?.impact }}</div>

          <q-checkbox
            v-if="repairTarget?.mutating"
            v-model="repairAcknowledged"
            dense
            label="我已了解影响，并确认现在执行"
          />

          <div v-if="repairResult" class="q-mt-md">
            <div class="local-diag__muted q-mb-xs">执行结果</div>
            <pre class="local-diag__raw ui-mono repair-modal__out">{{ repairResult }}</pre>
          </div>
          <div v-if="repairError" class="local-diag__err-text q-mt-sm">{{ repairError }}</div>
        </div>

        <div class="repair-modal__foot">
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="repairRunning"
            @click="repairOpen = false"
          >
            取消
          </button>
          <button
            type="button"
            class="ui-btn ui-btn--sm"
            :class="repairTarget?.mutating ? 'ui-btn--danger' : 'ui-btn--primary'"
            :disabled="repairRunning || (repairTarget?.mutating ? !repairAcknowledged : false)"
            @click="confirmRepair"
          >
            <q-spinner v-if="repairRunning" size="13px" color="white" />
            <span>{{ repairRunning ? '执行中…' : '确认执行' }}</span>
          </button>
        </div>
      </div>
    </q-dialog>

    <!-- 本地 AI 排障抽屉 -->
    <UserAiAssistant
      v-model="aiOpen"
      :title-override="t('ai.localTitle')"
      :subtitle-override="t('ai.localSubtitle')"
      :context-snapshot="aiSnapshot"
      :actions="actionOptions"
      action-markers
      @action-request="onActionRequest"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { localGatewayApi, LocalApiError } from '../../services/local/localApi'
import type { LocalNodeStatus } from '../../types/local'
import UserAiAssistant from '../../components/ai/UserAiAssistant.vue'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppSettingRow from '../../components/ui/AppSettingRow.vue'
import { buildLocalDiagnosticSnapshot } from '../../services/ai/localContext'
import {
  REPAIR_ACTIONS as repairActions,
  actionCatalogForPrompt,
  getRepairAction,
  runRepairAction,
  type RepairAction,
} from '../../services/local/repairActions'

const { t } = useI18n()

const aiOpen = ref(false)
const repairOpen = ref(false)
const repairRunning = ref(false)
const repairAcknowledged = ref(false)
const repairTarget = ref<RepairAction | null>(null)
const repairResult = ref('')
const repairError = ref('')

function openRepair(action: RepairAction): void {
  repairTarget.value = action
  repairAcknowledged.value = false
  repairResult.value = ''
  repairError.value = ''
  repairOpen.value = true
}

async function confirmRepair(): Promise<void> {
  const action = repairTarget.value
  if (!action) return
  repairRunning.value = true
  repairError.value = ''
  repairResult.value = ''
  try {
    const result = await runRepairAction(action.id, {
      confirmed: action.mutating ? repairAcknowledged.value : true,
    })
    repairResult.value = ((result.stdout || '') + (result.stderr ? `\n${result.stderr}` : '')).trim() || '执行完成'
    await loadStatus()
    await runCheck().catch(() => undefined)
  } catch (e) {
    repairError.value = e instanceof LocalApiError
      ? (e.stdout || e.stderr || e.message)
      : (e as Error).message
  } finally {
    repairRunning.value = false
  }
}

const aiSnapshot = computed(() => buildLocalDiagnosticSnapshot({
  scope: typeof statusObj.value.scope === 'string' ? statusObj.value.scope : null,
  state: typeof status.value.state === 'string' ? status.value.state : null,
  status: statusObj.value,
  parity: parity.value,
  checkOutput: checkOut.value,
  actionCatalog: actionCatalogForPrompt(),
}))

const actionOptions = repairActions.map((action) => ({ id: action.id, title: action.title }))

function onActionRequest(id: string): void {
  const action = getRepairAction(id)
  if (action) openRepair(action)
}

const tab = ref<'check' | 'parity' | 'facts' | 'raw' | 'repair'>('check')
const statusObj = ref<Record<string, unknown>>({})
const status = ref<LocalNodeStatus>({})
const checking = ref(false)
const checkingParity = ref(false)
const exporting = ref(false)
const busy = ref(false)
const checkOut = ref('')
const parityOut = ref('')

interface ParityItemView {
  key: string
  local: string
  remote?: string | undefined
  source?: string | undefined
  match: boolean
  critical: boolean
  hint?: string | undefined
}
interface ParityView {
  ok: boolean
  node_conf?: string | undefined
  items: ParityItemView[]
  critical_miss?: string[] | undefined
  warnings?: string[] | undefined
  hint?: string | undefined
  error?: string | undefined
}
const parity = ref<ParityView | null>(null)

function parseParity(stdout: string): ParityView | null {
  try {
    const o = JSON.parse(stdout) as ParityView
    if (o && typeof o === 'object' && Array.isArray(o.items)) return o
  } catch {
    /* 非 JSON：走原文兜底 */
  }
  return null
}
const lastRun = ref('')

const statusRaw = computed(() => {
  try {
    return JSON.stringify(statusObj.value, null, 2) || '—'
  } catch {
    return String(statusObj.value)
  }
})

function formatCmdOutput(stdout?: string, stderr?: string, fallbackLabel = '命令结束') {
  const out = ((stdout || '') + (stderr ? '\n' + (stderr) : '')).trim()
  if (!out) return fallbackLabel + '（无输出）'
  if (/^exit status \d+$/i.test(out)) return fallbackLabel + '（exit status ' + out.replace(/\D+/g, '') + '）'
  return out
}

function stamp() {
  lastRun.value = new Date().toLocaleTimeString('zh-CN', { hour12: false })
}

async function runCheck() {
  checking.value = true
  checkOut.value = ''
  try {
    const res = await localGatewayApi.runCommand(['check'], 60000)
    checkOut.value = formatCmdOutput(res.stdout, res.stderr, '检查未通过')
  } catch (e) {
    const err = e instanceof LocalApiError ? e : null
    checkOut.value = (err?.stdout || err?.stderr)
      ? formatCmdOutput(err.stdout, err.stderr, '检查未通过')
      : formatCmdOutput('', e instanceof Error ? e.message : String(e), '检查执行失败')
  } finally {
    checking.value = false
    stamp()
  }
}

async function runParity() {
  checkingParity.value = true
  parityOut.value = ''
  parity.value = null
  const settle = (stdout?: string | undefined, stderr?: string | undefined, errText?: string | undefined) => {
    const parsed = parseParity((stdout || '').trim())
    if (parsed) {
      parity.value = parsed
      return
    }
    parityOut.value = stdout || stderr
      ? formatCmdOutput(stdout, stderr, '存在不一致')
      : formatCmdOutput('', errText || '', '检查执行失败')
  }
  try {
    const r = await localGatewayApi.runCommand(['config', 'parity', '--json'], 20000)
    settle(r.stdout, r.stderr)
  } catch (e) {
    const err = e instanceof LocalApiError ? e : null
    settle(err?.stdout, err?.stderr, e instanceof Error ? e.message : String(e))
  } finally {
    checkingParity.value = false
    stamp()
  }
}

async function onExport() {
  exporting.value = true
  try {
    const { localHttp } = await import('../../services/local/localApi')
    const res = await localHttp.get('/system.json', { responseType: 'blob' })
    const url = URL.createObjectURL(res.data as Blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'mynet-diagnostics.json'
    a.click()
    URL.revokeObjectURL(url)
    stamp()
  } catch { /* 忽略导出失败 */ } finally {
    exporting.value = false
  }
}

async function runAll() {
  busy.value = true
  try {
    await runCheck()
    await runParity()
  } finally {
    busy.value = false
  }
}

async function loadStatus() {
  try {
    status.value = await localGatewayApi.getNodeStatus()
  } catch { /* optional */ }
  try {
    statusObj.value = await localGatewayApi.getStatus()
  } catch { /* optional */ }
}

onMounted(() => {
  void loadStatus()
  runCheck().catch(() => undefined)
})
</script>

<style lang="scss" scoped>
.local-diag__card {
  overflow: hidden;
}

.local-diag__tool-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.local-diag__pad {
  padding: 16px 20px;
}

.local-diag__hint {
  font-size: 12.5px;
  color: var(--ui-text-muted);
  margin-bottom: 12px;
}

.local-diag__raw {
  margin: 0;
  padding: 14px 16px;
  border-radius: 9px;
  border: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  color: var(--ui-text-primary);
  font-size: 12px;
  line-height: 1.55;
  overflow: auto;
  max-height: 56vh;
  white-space: pre-wrap;
  word-break: break-word;
}

.local-diag__empty {
  padding: 36px 20px;
  text-align: center;
}

.local-diag__empty-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.local-diag__parity-summary {
  padding: 14px 20px;
  border-bottom: 1px solid var(--ui-border-subtle);
}

.local-diag__parity-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.local-diag__table-wrap {
  overflow-x: auto;
}

.local-diag__strong {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.local-diag__muted {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.local-diag__err-text {
  font-size: 12.5px;
  color: var(--ui-err-text);
}

.local-diag__warn-text {
  font-size: 12.5px;
  color: var(--ui-warn-text);
}

.local-diag__repair-note {
  padding: 12px 20px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
  border-bottom: 1px solid var(--ui-border-subtle);
}

.local-diag__cmd {
  font-size: 12px;
  color: var(--ui-text-secondary);
}

.local-diag__impact {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.repair-modal {
  width: 480px;
  max-width: calc(100vw - 32px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  overflow: hidden;
}

.repair-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.repair-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.repair-modal__sub {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.repair-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.repair-modal__body {
  padding: 16px 20px;
}

.repair-modal__cmd {
  padding: 8px 11px;
  border-radius: 8px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
  font-size: 12px;
  color: var(--ui-text-primary);
  margin-bottom: 10px;
}

.repair-modal__impact {
  font-size: 13px;
  color: var(--ui-text-secondary);
  margin-bottom: 12px;
}

.repair-modal__out {
  max-height: 220px;
}

.repair-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
