<template>
  <button class="update-entry" type="button" @click="open">
    <q-icon name="system_update_alt" size="18px" />检查更新
    <span v-if="badge" class="update-pill">{{ badge }}</span>
    <span v-else-if="view.channel" class="channel">{{ view.channel }}</span>
  </button>
  <q-dialog v-model="visible" :persistent="installing">
    <q-card class="update-panel">
      <q-card-section class="row items-center">
        <div class="text-h6">更新中心</div>
        <q-space />
        <q-btn v-close-popup flat round dense icon="close" aria-label="关闭" :disable="installing" />
      </q-card-section>
      <q-separator />

      <q-card-section>
        <div class="row items-center q-gutter-sm">
          <strong class="text-subtitle1 text-weight-bold">{{ edition }}</strong>
          <span v-if="view.productVersion">v{{ view.productVersion }}</span>
          <q-badge v-if="view.channel" outline>{{ view.channel }}</q-badge>
        </div>
        <p role="status">{{ executionMessage || view.statusMessage }}</p>
        <q-linear-progress v-if="installing && transaction?.phase === 'DOWNLOADING' && transaction.total_bytes"
          :value="(transaction.downloaded_bytes || 0) / transaction.total_bytes" class="q-my-sm" />
        <q-linear-progress v-else-if="checking || installing" indeterminate class="q-my-sm" />
        <q-btn v-if="selection !== 'all'" flat dense color="primary" icon="arrow_back"
          :disable="checking || installing" label="返回全部组件" @click="selectPackage('all')" />
        <template v-if="!checking">
          <p v-for="note in [...(view.conflicts || []), ...(view.warnings || [])]" :key="note">{{ note }}</p>
          <p v-if="view.transactionMessage" class="text-caption">最近状态 · {{ view.transactionMessage }}</p>
          <div v-if="view.hasComponentUpdates && !fullInstaller" class="changes">
            <div v-for="item in plan?.changes" :key="item.package" class="component-row">
              <strong>{{ formatComponentLabel(componentKey(item.package)) }}</strong>
              <span class="component-ver">{{ item.from || '未安装' }} → {{ item.to }}</span>
              <q-btn v-if="canSelect" flat dense color="primary" label="单独更新"
                :aria-label="'单独更新 ' + item.package" @click="selectPackage(item.package)" />
            </div>
            <p v-if="view.downloadSize">下载 {{ formatUpgradeSpace(view.downloadSize) }}
              <span v-if="plan?.peak_space"> · 峰值空间 {{ formatUpgradeSpace(plan.peak_space) }}</span>
            </p>
            <p v-if="view.restartServices?.length">将重启 {{ view.restartServices.join('、') }}</p>
          </div>
          <p v-if="view.warningMessage">{{ view.warningMessage }}</p>
          <details v-if="view.components.length" class="component-versions" :open="!view.canInstall">
            <summary>组件版本 · {{ view.components.length }} 项</summary>
            <section v-for="group in groups" :key="group.title" class="component-list">
              <strong class="group-title">{{ group.title }}</strong>
              <div v-for="row in group.rows" :key="row.key" class="component-row">
                <span>{{ row.name }}</span>
                <span class="component-ver">{{ row.version }}</span>
                <span v-if="row.statusText" class="component-state" :class="{ok: row.statusText === '最新', pending: row.aligned === false}">
                  {{ row.statusText }}
                </span>
              </div>
            </section>
          </details>
          <div v-if="localBrowser && desktopConfirming && view.canInstall" class="q-mt-md">
            <p>在本机管理员终端运行 <code>mynet update authorize</code>，输入 10 分钟内有效的更新授权码。</p>
            <q-input v-model.trim="grant" dense outlined type="password" autocomplete="off" label="本机更新授权码" />
          </div>
          <div v-if="cliCommand || cliCommandGuidance" class="q-mt-sm">
            <p>{{ cliCommandGuidance || '请在目标设备终端执行下方命令，计划过期请重新检查。' }}</p>
            <code v-if="cliCommand" class="upgrade-command">{{ cliCommand }}</code>
          </div>
        </template>
      </q-card-section>
      <q-separator />
      <q-card-actions align="right">
        <q-btn v-if="!desktopConfirming" flat :loading="checking" :disable="installing" label="重新检查" @click="check()" />
        <template v-if="view.canInstall && !executionMessage && !cliCommand && !cliCommandGuidance">
          <q-btn v-if="!invoke && (!localBrowser || desktopConfirming)" flat label="查看终端命令" @click="confirmLite" />
          <q-btn v-if="(invoke || localBrowser) && !desktopConfirming" color="primary" unelevated :label="view.actionLabel" @click="invoke && plan && !fullInstaller ? installUnified() : desktopConfirming = true" />
          <template v-if="desktopConfirming">
            <q-btn flat label="取消" @click="desktopConfirming = false" />
            <q-btn color="primary" unelevated :disable="localBrowser && !grant" :label="'确认' + view.actionLabel" @click="installUnified" />
          </template>
        </template>
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { localHttp } from '../../services/local/localApi'
import { syncPublicKb } from '../../services/ai/publicKbSync'
import {
  buildLocalUpgradeCommand,
  buildUnifiedUpdateView,
  buildV2RunPayload,
  matchesUpgradeRequest,
  componentKey, formatComponentLabel, groupComponents,
  formatUpgradeSpace,
  isLocalUpgradePlan,
  localTransactionMessage,

  orchestrateUnifiedUpdate,
  type AgentUpgradeStatus,
  type DesktopUpgradeStatus,
  type LocalUpgradePlan,
  type LocalUpgradeTransaction,
} from './updateEntryLogic'

const invoke = (window as Window & { __TAURI__?: { core: { invoke: (command: string) => Promise<DesktopUpgradeStatus> } } }).__TAURI__?.core.invoke
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const grant = ref('')
const localBrowser = !invoke && window.location?.protocol === 'http:' &&
  ['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname) &&
  new URL(localHttp.defaults.baseURL || '/', window.location.href).origin === window.location.origin
const visible = ref(false)
const checking = ref(false)
const installing = ref(false)
const agent = ref<AgentUpgradeStatus>()
const desktop = ref<DesktopUpgradeStatus>()
const target = ref('')
const agentMessage = ref('')
const desktopMessage = ref('')
const plan = ref<LocalUpgradePlan>()
const selection = ref('all')
const planError = ref('')
const executionMessage = ref('')
const now = ref(Date.now())
watch(plan, (plan, _, cleanup) => {
  now.value = Date.now()
  if (!plan?.changes?.length) return
  const delayMs = Date.parse(plan.expires_at) - now.value
  if (delayMs <= 0 || !Number.isFinite(delayMs)) return
  const timer = setTimeout(() => {
    now.value = Date.now()
    desktopConfirming.value = false
    cliCommand.value = ''
    cliCommandGuidance.value = ''
  }, delayMs + 1)
  cleanup(() => clearTimeout(timer))
})
const transaction = ref<LocalUpgradeTransaction>()
const cliCommand = ref('')
const cliCommandGuidance = ref('')
const desktopConfirming = ref(false)
const groups = computed(() => groupComponents(view.value.components))
const fullInstaller = computed(() => view.value.hasDesktopUpdate && !!desktop.value?.installer_url)
const canSelect = computed(() => plan.value?.strategy === 'components' && !desktopConfirming.value &&
  selection.value === 'all' && (plan.value.changes?.length ?? 0) > 1)
const edition = computed(() => {
  const product = agent.value?.agent_product
  if (invoke || product === 'mynet' || view.value.components.some(c => c.key === 'desktop_shell')) return 'MyNet Desktop'
  if (product === 'mynet-lite' || view.value.components.some(c => c.key === 'tray')) return 'MyNet Lite'
  return product === 'mynet-cli' || plan.value?.target_os === 'openwrt' ? 'MyNet CLI' : 'MyNet'
})
const badge = computed(() => {
  if (checking.value) return visible.value ? '检查中' : ''
  if (installing.value) return '更新中'
  if (executionMessage.value || !view.value.canInstall || selection.value !== 'all') return ''
  if (view.value.hasDesktopUpdate) return desktop.value?.ready_to_restart ? '待重启' : '新版本'
  if (plan.value?.strategy === 'repair') return '需要修复'
  return plan.value?.changes?.length ? '有更新 · ' + plan.value.changes.length : '有更新'
})

const view = computed(() =>
  buildUnifiedUpdateView({
    isDesktop: Boolean(invoke),
    planError: planError.value,
    now: now.value,
    agent: agent.value,
    desktop: desktop.value,
    localPlan: plan.value,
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
    let status = await invoke('check_desktop_update')
    for (let i = 0; ['checking', 'downloading'].includes(status.phase) && i < 60; i++) {
      await delay(1000)
      status = await invoke('get_desktop_update_status')
    }
    desktop.value = status
    if (status.last_error || ['checking', 'downloading', 'failed'].includes(status.phase)) {
      desktopMessage.value = '检查失败 · ' + (status.last_error || '桌面更新尚未确认，请稍后重试')
    } else desktopMessage.value = ''
  } catch (e) { desktop.value = undefined; desktopMessage.value = '检查失败 · ' + errorText(e) }
}

// This view has no operator credential. Expose a plan-bound command only after
// confirmation and leave authorization to the existing local CLI.
function confirmLite() {
  desktopConfirming.value = false
  if (!plan.value) return
  const requestID = `gui-${Date.now()}-${plan.value.plan_id.slice(0, 12)}`
  const built = buildLocalUpgradeCommand(plan.value, requestID)
  cliCommand.value = built.command
  cliCommandGuidance.value = built.guidance
}

async function checkPlan() {
  plan.value = undefined
  cliCommand.value = ''
  cliCommandGuidance.value = ''
  planError.value = ''
  transaction.value = undefined
  const [planResponse, statusResponse] = await Promise.allSettled([
    localHttp.get('/upgrade/plan', {
      timeout: 75000,
      params: selection.value === 'all' ? undefined : { package: selection.value },
    }),
    localHttp.get('/upgrade/status', { timeout: 4000 }),
  ])
  if (planResponse.status === 'fulfilled' && planResponse.value.data?.success === true) {
    const candidate = planResponse.value.data.data
    const requested = selection.value === 'all' ? '' : selection.value
    if (isLocalUpgradePlan(candidate) && (candidate.requested_package ?? '') === requested) plan.value = candidate
  }
  if (statusResponse.status === 'fulfilled') {
    const status = statusResponse.value.data?.data
    if (status?.phase) transaction.value = status
    if (status?.current_version) agent.value = status
  }
  if (plan.value && !agent.value) planError.value = '无法读取当前安装状态，请重新检查。'
  if (!plan.value) {
    const code = planResponse.status === 'rejected' ? planResponse.reason?.response?.status : undefined
    if (invoke && [404, 501].includes(code) && selection.value === 'all') await checkAgent()
    else planError.value = '无法获取更新计划，请重新检查。'
  }
}

async function check(background = false): Promise<void> {
  if (checking.value || installing.value) return
  desktopConfirming.value = false
  executionMessage.value = ''
  checking.value = true
  target.value = ''
  agent.value = undefined
  desktop.value = undefined
  agentMessage.value = ''
  desktopMessage.value = ''
  try {
    if (invoke && selection.value === 'all') await reportDesktopHello()
    await Promise.all([checkPlan(), !background && selection.value === 'all' && checkDesktop()])
    if (background && visible.value) await checkDesktop()
  } finally {
    checking.value = false
    if (!visible.value && selection.value !== 'all') selectPackage('all')
  }
}

function selectPackage(pkg: string) {
  selection.value = pkg
  return check()
}
function open() {
  visible.value = true
  if (!checking.value) selectPackage('all')
}

const trackingKey = 'mynet.pending-update'
let disposed = false
async function trackUpdate(payload: NonNullable<ReturnType<typeof buildV2RunPayload>>) {
  agentMessage.value = '后台服务正在应用更新，等待确认…'
  for (let i = 0; i < 1800 && !disposed; i++) {
    await delay(2000)
    let polled: LocalUpgradeTransaction | undefined
    try {
      const resp = await localHttp.get('/upgrade/status', { timeout: 4000 })
      polled = resp.data?.data as LocalUpgradeTransaction | undefined
    } catch { continue }
    if (!polled?.phase || !matchesUpgradeRequest(polled, payload)) {
      if (i >= 60 && polled?.phase) break
      continue
    }
    transaction.value = polled
    agentMessage.value = localTransactionMessage(polled)
    if (['COMMITTED', 'ROLLED_BACK', 'FAILED'].includes(polled.phase)) sessionStorage.removeItem(trackingKey)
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
  if (!disposed) sessionStorage.removeItem(trackingKey)
  agentMessage.value = '尚未确认更新结果，请稍后重新检查。'
  return { ok: false, message: agentMessage.value }
}

async function runAgentUpgrade(): Promise<{ ok: boolean; message: string }> {
  if (isLocalUpgradePlan(plan.value)) {
    const requestID = `desktop-${Date.now()}-${plan.value.plan_id.slice(0, 12)}`
    const payload = buildV2RunPayload(plan.value, requestID)
    if (!payload) {
      agentMessage.value = '更新计划已过期或不可执行，请重新检查。'
      return { ok: false, message: agentMessage.value }
    }
    agentMessage.value = '正在提交更新计划…'
    try {
      const { data } = await localHttp.post('/upgrade/run', payload, {
        timeout: 900000,
        headers: localBrowser ? { 'X-MyNet-Upgrade-Grant': grant.value } : { 'X-MyNet-Desktop-Confirm': '1' },
      })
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
        sessionStorage.setItem(trackingKey, JSON.stringify(payload))
        return await trackUpdate(payload)
      }
      agentMessage.value = '更新请求已提交，请稍后重新检查。'
      return { ok: false, message: agentMessage.value }
    } catch (e) {
      const httpStatus = (e as { response?: { status?: number } })?.response?.status
      if (httpStatus === 403 && localBrowser) {
        grant.value = ''
        return { ok: false, message: '授权无效、已过期或服务不支持。请重新检查后授权，或使用终端命令。' }
      }
      if (httpStatus === 403) {
        agentMessage.value = '未获得本机确认，或更新计划已变化。请重新检查后重试。'
        return { ok: false, message: agentMessage.value }
      }
      agentMessage.value = '更新未确认 · ' + errorText(e)
      return { ok: false, message: agentMessage.value }
    }
  }

  const component = target.value ? 'all' : ''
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
      if (!disposed) sessionStorage.removeItem(trackingKey)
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
  // Capture the confirmed route before the busy state disables all actions.
  const confirmed = view.value
  if (installing.value || !confirmed.canInstall) return
  desktopConfirming.value = false
  installing.value = true
  try {
    const res = await orchestrateUnifiedUpdate({
      hasAgentUpdate: confirmed.hasAgentUpdate,
      hasDesktopUpdate: confirmed.hasDesktopUpdate,
      hasComponentUpdates: confirmed.hasComponentUpdates,
      preferFullInstaller: Boolean(desktop.value?.installer_url),
      runAgentUpdate: runAgentUpgrade,
      runDesktopUpdate: async () => { await invoke?.('install_desktop_update') },
      refreshPublicKb: () => syncPublicKb({ force: true }),
      reloadPage: () => window.location.reload(),
    })
    executionMessage.value = res.message
  } catch (e) {
    executionMessage.value = errorText(e)
  } finally {
    installing.value = false
  }
}

function openAssistantPlan(event: Event) {
  const pkg = (event as CustomEvent).detail
  if (installing.value || (pkg !== 'gnb' && pkg !== 'all')) return
  visible.value = true
  if (checking.value) {
    const stop = watch(checking, busy => {
      if (busy) return
      stop()
      if (visible.value && !installing.value) selectPackage(pkg)
    })
  } else selectPackage(pkg)
}
onMounted(() => {
  window.addEventListener('mynet:assistant-update', openAssistantPlan)
  const pending = sessionStorage.getItem(trackingKey)
  if (pending) {
    installing.value = true
    visible.value = true
    trackUpdate(JSON.parse(pending)).then(result => {
      executionMessage.value = result.message
      if (result.ok) window.location.reload()
    }).finally(() => { installing.value = false })
    return
  }
  if (invoke) check(true).catch(e => { planError.value = errorText(e) })
})
onBeforeUnmount(() => {
  disposed = true
  window.removeEventListener('mynet:assistant-update', openAssistantPlan)
})

watch(visible, open => {
  if (!open) grant.value = ''
  if (!open && selection.value !== 'all' && !checking.value) selectPackage('all')
})
</script>

<style scoped>
.update-entry { display:flex; align-items:center; gap:10px; width:100%; padding:9px 14px; border:0; border-radius:8px; background:transparent; color:inherit; font:inherit; cursor:pointer; }
.update-entry:hover { background:rgba(59,130,246,.09); color:#2563eb; }
.channel { margin-left:auto; font-size:11px; text-transform:uppercase; letter-spacing:.04em; opacity:.75; }
.update-pill { margin-left:auto; padding:2px 7px; border-radius:999px; background:#dbeafe; color:#1d4ed8; font-size:11px; font-weight:600; }
.update-panel { width:520px; max-width:92vw; border-radius:16px; }
.update-panel p { margin:8px 0; font-size:13px; opacity:.85; overflow-wrap:anywhere; }
.component-versions { margin-top:14px; font-size:12.5px; opacity:.9; }
.component-versions summary { cursor:pointer; user-select:none; color:#64748b; }
.component-list { margin-top:8px; display:grid; gap:6px; padding:8px 10px; border-radius:8px; background:rgba(148,163,184,.1); }
.group-title { color:#64748b; font-size:12px; }
.changes { padding:12px; background:rgba(59,130,246,.08); border-radius:10px; }
.component-row { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; }
.component-row.is-outdated { color:#1d4ed8; }
.component-meta { display:flex; align-items:center; gap:6px; min-width:0; }
.component-state { font-size:11px; padding:1px 6px; border-radius:999px; }
.component-state.ok { background:rgba(34,197,94,.14); color:#15803d; }
.component-state.pending { background:rgba(59,130,246,.14); color:#1d4ed8; font-weight:600; }
.component-ver { margin-left:auto; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12px; text-align:right; }
.upgrade-command { display:block; white-space:pre-wrap; overflow-wrap:anywhere; user-select:all; }
.component-expected { margin-left:4px; color:#1d4ed8; font-weight:600; }
</style>
