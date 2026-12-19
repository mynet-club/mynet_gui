<template>
  <button class="update-entry" type="button" @click="open">
    <q-icon name="system_update_alt" size="18px" />检查更新
    <span v-if="litePlan?.changes?.length || (invoke && (view.hasComponentUpdates || view.hasAgentUpdate || view.hasDesktopUpdate))" class="update-pill">有更新</span>
    <span v-else-if="litePlan?.channel || view.channel" class="channel">{{ litePlan?.channel || view.channel }}</span>
  </button>
  <q-dialog v-model="visible" :persistent="installing">
    <q-card class="update-panel">
      <q-card-section class="row items-center">
        <div class="text-h6">检查更新</div>
        <q-badge v-if="view.productVersion" outline color="grey-7" class="q-ml-sm">
          v{{ view.productVersion }}
        </q-badge>
        <q-badge v-if="litePlan?.channel || view.channel" outline color="primary" class="q-ml-sm">
          {{ litePlan?.channel || view.channel }}
        </q-badge>
        <q-badge v-if="(invoke && view.canInstall) || litePlan?.changes?.length" color="primary" class="q-ml-sm">
          有更新
        </q-badge>
        <q-space />
        <q-btn v-close-popup flat round dense icon="close" aria-label="关闭" :disable="installing" />
      </q-card-section>
      <q-separator />

      <q-card-section v-if="invoke">
        <p role="status">{{ view.statusMessage }}</p>
        <ul v-if="view.conflicts?.length || view.warnings?.length" class="q-pl-lg">
          <li v-for="(note, i) in [...(view.conflicts || []), ...(view.warnings || [])]" :key="i">{{ note }}</li>
        </ul>
        <p v-if="view.downloadSize && view.downloadSize > 0" class="text-caption">
          预计下载 {{ formatUpgradeSpace(view.downloadSize) }}
          <span v-if="view.restartServices?.length"> · 将重启 {{ view.restartServices.join('、') }}</span>
        </p>
        <div v-if="view.warningMessage && !installing" class="text-caption q-mb-sm">
          {{ view.warningMessage }}
        </div>
        <template v-if="view.canInstall && !installing">
          <q-btn
            v-if="!desktopConfirming"
            unelevated
            color="primary"
            :label="view.actionLabel"
            @click="desktopConfirming = true"
          />
          <div v-else class="row items-center q-gutter-sm q-mt-xs">
            <q-btn unelevated color="primary" label="确认执行更新" @click="installUnified" />
            <q-btn flat color="grey-7" label="取消" @click="desktopConfirming = false" />
          </div>
        </template>
        <q-linear-progress v-if="installing" indeterminate class="q-mt-sm" />
        <div v-if="liteCommand || liteCommandGuidance" class="q-mt-sm">
          <p>{{ liteCommandGuidance || '目标设备升级需要高权限确认，请在目标设备终端执行下方命令：' }}</p>
          <code v-if="liteCommand" class="upgrade-command">{{ liteCommand }}</code>
        </div>
        <div v-if="view.transactionMessage" class="q-mt-sm text-caption">
          <strong>最近状态：</strong>{{ view.transactionMessage }}
        </div>

        <details class="component-versions" :open="view.hasComponentUpdates">
          <summary>查看组件版本（只读 · {{ view.components.length }} 项）</summary>
          <div class="component-list">
            <div
              v-for="comp in view.components"
              :key="comp.key"
              class="component-row"
              :class="{ 'is-outdated': comp.required && comp.aligned === false }"
            >
              <div class="component-meta">
                <strong>{{ comp.name }}</strong>
                <span v-if="comp.statusText" class="component-state" :class="comp.aligned === false && comp.required ? 'pending' : 'ok'">
                  {{ comp.statusText }}
                </span>
              </div>
              <div class="component-ver">
                <span>{{ comp.version }}</span>
                <span v-if="comp.expectedVersion && comp.aligned === false && comp.required" class="component-expected">
                  → {{ comp.expectedVersion }}
                </span>
              </div>
            </div>
          </div>
        </details>
      </q-card-section>

      <q-card-section v-else>
        <q-btn-toggle
          v-model="liteSelection"
          flat dense
          :options="liteOptions"
          :disable="checking"
          @update:model-value="check"
        />
        <p v-if="checking" role="status">正在读取更新计划…</p>
        <template v-else-if="litePlan">
          <p role="status">{{ localUpgradeMessage(litePlan) }}</p>
          <ul v-if="litePlan.problems?.length || litePlan.warnings?.length" class="q-pl-lg">
            <li v-for="(note, i) in [...(litePlan.problems || []), ...(litePlan.warnings || [])]" :key="i">{{ note }}</li>
          </ul>
          <template v-if="litePlan.changes?.length">
            <div v-for="item in litePlan.changes" :key="item.package" class="component-row q-mb-xs">
              <strong>{{ item.package }}</strong>
              <span class="component-ver">{{ item.from || '未安装' }} → {{ item.to }}</span>
            </div>
            <p>下载 {{ formatUpgradeSpace(litePlan.download_size) }} · 峰值空间 {{ formatUpgradeSpace(litePlan.peak_space) }}</p>
            <p v-if="restartServices.length">将重启 {{ restartServices.join('、') }}，连接或相关功能可能短暂中断。</p>
            <p v-else>此计划未声明需要重启服务。</p>
          </template>
          <q-btn v-if="showConfirm && !liteCommand && !liteCommandGuidance" color="primary" unelevated label="确认并查看执行命令" @click="confirmLite" />
          <div v-if="liteCommand || liteCommandGuidance" class="q-mt-sm">
            <p>{{ liteCommandGuidance || '请在目标设备终端执行下方命令。执行器会复核计划和权限，计划过期请重新检查。' }}</p>
            <code v-if="liteCommand" class="upgrade-command">{{ liteCommand }}</code>
          </div>
        </template>
        <p v-else role="status">本机升级计划暂不可用。请在终端运行 <code>mynet update --plan</code> 查看，或检查当前 mynetd 版本。</p>
        <p v-if="liteMessage" role="status">{{ liteMessage }}</p>
        <div v-if="transaction" class="q-mt-md">
          <strong>最近的更新结果</strong>
          <p>{{ localTransactionMessage(transaction) }}<span v-if="transaction.reason"> · {{ transaction.reason }}</span></p>
        </div>
        <details v-if="view.components.length" class="component-versions" :open="view.hasComponentUpdates">
          <summary>查看组件版本（只读 · {{ view.components.length }} 项）</summary>
          <div class="component-list">
            <div
              v-for="comp in view.components"
              :key="comp.key"
              class="component-row"
              :class="{ 'is-outdated': comp.required && comp.aligned === false }"
            >
              <div class="component-meta">
                <strong>{{ comp.name }}</strong>
                <span v-if="comp.statusText" class="component-state" :class="comp.aligned === false && comp.required ? 'pending' : 'ok'">
                  {{ comp.statusText }}
                </span>
              </div>
              <div class="component-ver">
                <span>{{ comp.version }}</span>
                <span v-if="comp.expectedVersion && comp.aligned === false && comp.required" class="component-expected">
                  → {{ comp.expectedVersion }}
                </span>
              </div>
            </div>
          </div>
        </details>
      </q-card-section>

      <q-separator />
      <q-card-actions align="right">
        <q-btn flat color="primary" :loading="checking" :disable="installing" icon="refresh" label="重新检查" @click="check" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { localHttp } from '../../services/local/localApi'
import { syncPublicKb } from '../../services/ai/publicKbSync'
import {
  buildLocalUpgradeCommand,
  buildUnifiedUpdateView,
  buildV2RunPayload,
  matchesUpgradeRequest,
  canConfirmLocalUpgrade,
  formatUpgradeSpace,
  isLocalUpgradePlan,
  localTransactionMessage,
  localUpgradeMessage,
  orchestrateUnifiedUpdate,
  type AgentUpgradeStatus,
  type DesktopUpgradeStatus,
  type LocalUpgradePlan,
  type LocalUpgradeTransaction,
} from './updateEntryLogic'

const invoke = (window as Window & { __TAURI__?: { core: { invoke: (command: string) => Promise<DesktopUpgradeStatus> } } }).__TAURI__?.core.invoke
const visible = ref(false)
const checking = ref(false)
const installing = ref(false)
const agent = ref<AgentUpgradeStatus>()
const desktop = ref<DesktopUpgradeStatus>()
const target = ref('')
const agentMessage = ref('')
const desktopMessage = ref('')
const litePlan = ref<LocalUpgradePlan>()
const liteSelection = ref('all')
const liteOptions = [
  { label: '全部组件', value: 'all' },
  { label: '仅更新界面', value: 'mynet-gui' },
]
const transaction = ref<LocalUpgradeTransaction>()
const liteCommand = ref('')
const liteCommandGuidance = ref('')
const liteMessage = ref('')
const desktopConfirming = ref(false)
const showConfirm = computed(() => canConfirmLocalUpgrade(litePlan.value))
const restartServices = computed(() => [...new Set(litePlan.value?.changes?.flatMap(change => change.restart ?? []) ?? [])])
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const view = computed(() =>
  buildUnifiedUpdateView({
    isDesktop: Boolean(invoke),
    agent: agent.value,
    desktop: desktop.value,
    localPlan: litePlan.value,
    transaction: transaction.value,
    agentTarget: target.value,
    agentMessage: agentMessage.value,
    desktopMessage: desktopMessage.value,
    checking: checking.value,
    installing: installing.value,
  })
)

function errorText(e: unknown) {
  const body = (e as { response?: { data?: { message?: string; error?: string; data?: AgentUpgradeStatus } } })?.response?.data
  return body?.data?.last_error || body?.message || body?.error || (e instanceof Error ? e.message : String(e))
}

async function serviceStatus(): Promise<AgentUpgradeStatus> {
  return (await localHttp.get('/upgrade/status', { timeout: 4000 })).data.data
}

async function reportDesktopHello() {
  if (!invoke) return
  try {
    desktop.value = await invoke('send_desktop_client_hello')
  } catch {
    /* 旧版壳未注册 send_desktop_client_hello 时静默忽略 */
  }
}

async function checkAgent() {
  agentMessage.value = '正在检查更新…'
  target.value = ''
  try {
    agent.value = await serviceStatus()
    if (agent.value.pending_rollback) { agentMessage.value = '上次更新仍待确认，请稍后再检查。'; return }
    if (agent.value.pinned_version) { agentMessage.value = '已锁定版本，暂停更新。'; return }
    const { data } = await localHttp.post('/upgrade/check?component=all', {}, { timeout: 75000 })
    const result: AgentUpgradeStatus = data.data
    agent.value = result
    if (result.last_result === 'update_available') target.value = result.available_version || ''
    agentMessage.value = target.value ? '发现新版本 ' + target.value : '当前已是最新版本'
  } catch (e) { agentMessage.value = '检查失败 · ' + errorText(e) }
}

async function checkDesktop() {
  if (!invoke) return
  desktopMessage.value = '正在检查更新…'
  try {
    await reportDesktopHello()
    desktop.value = await invoke('get_desktop_update_status')
    let status = await invoke('check_desktop_update')
    for (let i = 0; ['checking', 'downloading'].includes(status.phase) && i < 60; i++) {
      await delay(1000)
      status = await invoke('get_desktop_update_status')
    }
    desktop.value = status
    desktopMessage.value = status.last_error || (status.ready_to_restart || status.installer_url
      ? '发现新版本 ' + status.available_version
      : status.phase === 'misaligned'
        ? '检测到组件有可用更新'
        : status.phase === 'up_to_date' ? '当前已是最新版本' : '正在后台检查，请稍后重试')
  } catch (e) { desktopMessage.value = '检查失败 · ' + errorText(e) }
}

// This view has no operator credential. Expose a plan-bound command only after
// confirmation and leave authorization to the existing local CLI.
function confirmLite() {
  if (!litePlan.value) return
  const requestID = `gui-${Date.now()}-${litePlan.value.plan_id.slice(0, 12)}`
  const built = buildLocalUpgradeCommand(litePlan.value, requestID)
  liteCommand.value = built.command
  liteCommandGuidance.value = built.guidance
  liteMessage.value = built.command ? '' : built.guidance
}

async function checkLite() {
  litePlan.value = undefined
  liteCommand.value = ''
  liteCommandGuidance.value = ''
  liteMessage.value = ''
  transaction.value = undefined
  const [planResponse, statusResponse] = await Promise.allSettled([
    localHttp.get('/upgrade/plan', {
      timeout: 75000,
      params: liteSelection.value === 'all' ? undefined : { package: liteSelection.value },
    }),
    localHttp.get('/upgrade/status', { timeout: 4000 }),
  ])
  if (planResponse.status === 'fulfilled' && planResponse.value.data?.success === true) {
    const candidate = planResponse.value.data.data
    const requested = liteSelection.value === 'all' ? '' : liteSelection.value
    if (isLocalUpgradePlan(candidate) && (candidate.requested_package ?? '') === requested) litePlan.value = candidate
  }
  if (statusResponse.status === 'fulfilled' && statusResponse.value.data?.success === true) {
    const status = statusResponse.value.data.data as LocalUpgradeTransaction | AgentUpgradeStatus | null
    if (status && 'phase' in status && status.phase) transaction.value = status
    if (status && 'current_version' in status) agent.value = status
  }
}

async function check() {
  if (checking.value || installing.value) return
  desktopConfirming.value = false
  checking.value = true
  try {
    if (invoke) await Promise.all([checkLite(), checkAgent(), checkDesktop()])
    else await checkLite()
  } finally { checking.value = false }
}

function open() { visible.value = true; check() }

async function runAgentUpgrade(): Promise<{ ok: boolean; message: string }> {
  if (isLocalUpgradePlan(litePlan.value)) {
    const requestID = `desktop-${Date.now()}-${litePlan.value.plan_id.slice(0, 12)}`
    const payload = buildV2RunPayload(litePlan.value, requestID)
    if (!payload) {
      agentMessage.value = '更新计划已过期或不可执行，请重新检查。'
      return { ok: false, message: agentMessage.value }
    }
    agentMessage.value = '正在提交更新计划…'
    try {
      const { data } = await localHttp.post('/upgrade/run', payload, { timeout: 900000 })
      const tx = data?.data as LocalUpgradeTransaction | undefined
      if (tx?.phase) {
        transaction.value = tx
        if (tx.phase === 'COMMITTED') {
          agentMessage.value = '更新完成，正在刷新…'
          await syncPublicKb({ force: true }).catch(() => undefined)
          await reportDesktopHello()
          return { ok: true, message: agentMessage.value }
        }
        if (['ROLLED_BACK', 'FAILED'].includes(tx.phase)) {
          agentMessage.value = `${localTransactionMessage(tx)}${tx.reason ? ` · ${tx.reason}` : ''}`
          return { ok: false, message: agentMessage.value }
        }
        agentMessage.value = '后台服务正在应用更新，等待确认…'
        for (let i = 0; i < 65; i++) {
          await delay(2000)
          let polled: LocalUpgradeTransaction | undefined
          try {
            const resp = await localHttp.get('/upgrade/status', { timeout: 4000 })
            polled = resp.data?.data as LocalUpgradeTransaction | undefined
          } catch { continue }
          if (!polled?.phase || !matchesUpgradeRequest(polled, payload)) continue
          transaction.value = polled
          if (polled.phase === 'COMMITTED') {
            agentMessage.value = '更新完成，正在刷新…'
            await syncPublicKb({ force: true }).catch(() => undefined)
            await reportDesktopHello()
            return { ok: true, message: agentMessage.value }
          }
          if (['ROLLED_BACK', 'FAILED'].includes(polled.phase)) {
            agentMessage.value = `${localTransactionMessage(polled)}${polled.reason ? ` · ${polled.reason}` : ''}`
            return { ok: false, message: agentMessage.value }
          }
        }
        agentMessage.value = '尚未确认更新结果，请稍后重新检查。'
        return { ok: false, message: agentMessage.value }
      }
      agentMessage.value = '更新请求已提交，请稍后重新检查。'
      return { ok: false, message: agentMessage.value }
    } catch (e) {
      const httpStatus = (e as { response?: { status?: number } })?.response?.status
      if (httpStatus === 403) {
        const built = buildLocalUpgradeCommand(litePlan.value, requestID)
        liteCommand.value = built.command
        liteCommandGuidance.value = built.guidance
        agentMessage.value = built.command ? '目标设备升级需要高权限确认，请按下方提示执行终端命令。' : built.guidance
        return { ok: false, message: agentMessage.value }
      }
      agentMessage.value = '更新未确认 · ' + errorText(e)
      return { ok: false, message: agentMessage.value }
    }
  }

  const component = target.value ? 'all' : view.value.hasComponentUpdates ? 'align' : ''
  if (!component) return { ok: true, message: '' }
  agentMessage.value = '正在下载并安装更新…'
  try {
    const { data } = await localHttp.post('/upgrade/run', { component, channel: agent.value?.channel }, { timeout: 900000 })
    const resStatus: AgentUpgradeStatus = data.data
    agent.value = resStatus
    target.value = ''

    if (resStatus.last_result === 'agent_queued') {
      agentMessage.value = '后台服务正在重启，等待更新确认…'
      for (let i = 0; i < 65; i++) {
        await delay(2000)
        let status: AgentUpgradeStatus
        try { status = await serviceStatus() } catch { continue }
        agent.value = status
        if (status.pending_rollback) continue
        if (status.last_result === 'committed') {
          agentMessage.value = '更新完成，正在刷新…'
          await syncPublicKb({ force: true }).catch(() => undefined)
          await reportDesktopHello()
          return { ok: true, message: agentMessage.value }
        }
        if (['rolled_back', 'apply_failed'].includes(status.last_result)) {
          agentMessage.value = (status.last_result === 'rolled_back' ? '已恢复原版本。' : '更新失败。') + (status.last_error || '')
          return { ok: false, message: agentMessage.value }
        }
      }
      agentMessage.value = '尚未确认更新结果，请稍后重新检查。'
      return { ok: false, message: agentMessage.value }
    }

    if (['committed', 'installed', 'up_to_date', 'silent_ok'].includes(resStatus.last_result)) {
      agentMessage.value = '组件更新完成，正在刷新…'
      await syncPublicKb({ force: true }).catch(() => undefined)
      await reportDesktopHello()
      agent.value = await serviceStatus().catch(() => resStatus)
      return { ok: true, message: agentMessage.value }
    }

    agentMessage.value = resStatus.last_error ? `更新失败 · ${resStatus.last_error}` : '当前没有可安装的更新'
    return { ok: false, message: agentMessage.value }
  } catch (e) {
    agentMessage.value = '更新未确认 · ' + errorText(e)
    return { ok: false, message: agentMessage.value }
  }
}

async function installUnified() {
  if (installing.value || !view.value.canInstall) return
  desktopConfirming.value = false
  installing.value = true
  try {
    const res = await orchestrateUnifiedUpdate({
      hasAgentUpdate: view.value.hasAgentUpdate,
      hasDesktopUpdate: view.value.hasDesktopUpdate,
      hasComponentUpdates: view.value.hasComponentUpdates,
      preferFullInstaller: Boolean(desktop.value?.installer_url),
      runAgentUpdate: runAgentUpgrade,
      runDesktopUpdate: async () => { await invoke?.('install_desktop_update') },
      refreshPublicKb: () => syncPublicKb({ force: true }),
      reloadPage: () => window.location.reload(),
    })
    if (!res.ok && res.message) desktopMessage.value = res.message
  } catch (e) {
    desktopMessage.value = errorText(e)
  } finally {
    installing.value = false
  }
}

onMounted(async () => {
  if (!invoke) return
  try {
    await reportDesktopHello()
    agent.value = await serviceStatus()
  } catch { /* ignore */ }
})
</script>

<style scoped>
.update-entry { display:flex; align-items:center; gap:10px; width:100%; padding:9px 14px; border:0; border-radius:8px; background:transparent; color:inherit; font:inherit; cursor:pointer; }
.update-entry:hover { background:rgba(59,130,246,.09); color:#2563eb; }
.channel { margin-left:auto; font-size:11px; text-transform:uppercase; letter-spacing:.04em; opacity:.75; }
.update-pill { margin-left:auto; padding:2px 7px; border-radius:999px; background:#dbeafe; color:#1d4ed8; font-size:11px; font-weight:600; }
.update-panel { width:460px; max-width:92vw; border-radius:16px; }
.update-panel p { margin:8px 0; font-size:13px; opacity:.85; overflow-wrap:anywhere; }
.component-versions { margin-top:14px; font-size:12.5px; opacity:.9; }
.component-versions summary { cursor:pointer; user-select:none; color:#64748b; }
.component-list { margin-top:8px; display:grid; gap:6px; padding:8px 10px; border-radius:8px; background:rgba(148,163,184,.1); }
.component-row { display:flex; justify-content:space-between; align-items:center; gap:12px; }
.component-row.is-outdated { color:#1d4ed8; }
.component-meta { display:flex; align-items:center; gap:6px; min-width:0; }
.component-state { font-size:11px; padding:1px 6px; border-radius:999px; }
.component-state.ok { background:rgba(34,197,94,.14); color:#15803d; }
.component-state.pending { background:rgba(59,130,246,.14); color:#1d4ed8; font-weight:600; }
.component-ver { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12px; text-align:right; }
.upgrade-command { display:block; white-space:pre-wrap; overflow-wrap:anywhere; user-select:all; }
.component-expected { margin-left:4px; color:#1d4ed8; font-weight:600; }
</style>
