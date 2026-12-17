<template>
  <button class="update-entry" type="button" @click="open">
    <q-icon name="system_update_alt" size="18px" />检查更新
    <span v-if="view.hasComponentUpdates || view.hasAgentUpdate || view.hasDesktopUpdate" class="update-pill">有更新</span>
    <span v-else-if="view.channel" class="channel">{{ view.channel }}</span>
  </button>
  <q-dialog v-model="visible" :persistent="installing">
    <q-card class="update-panel">
      <q-card-section class="row items-center">
        <div class="text-h6">检查更新</div>
        <q-badge v-if="view.channel" outline color="primary" class="q-ml-sm">
          {{ view.channel }}
        </q-badge>
        <q-badge v-if="view.canInstall" color="primary" class="q-ml-sm">
          有更新
        </q-badge>
        <q-space />
        <q-btn v-close-popup flat round dense icon="close" aria-label="关闭" :disable="installing" />
      </q-card-section>
      <q-separator />

      <q-card-section v-if="invoke">
        <p role="status">{{ view.statusMessage }}</p>
        <div v-if="view.warningMessage && !installing" class="text-caption q-mb-sm">
          {{ view.warningMessage }}
        </div>
        <q-btn
          v-if="view.canInstall"
          unelevated
          color="primary"
          :label="view.actionLabel"
          @click="installUnified"
        />
        <q-linear-progress v-if="installing" indeterminate class="q-mt-sm" />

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
        <div class="row items-center q-gutter-sm">
          <strong>MyNet Agent</strong><span>{{ agent?.current_version }}</span>
          <q-badge v-if="view.channel" outline color="primary">{{ view.channel }}</q-badge>
        </div>
        <p role="status">{{ view.statusMessage }}</p>
        <template v-if="view.canInstall">
          <div v-if="view.warningMessage && !installing" class="text-caption q-mb-sm">{{ view.warningMessage }}</div>
          <q-btn unelevated color="primary" :disable="checking" :label="view.actionLabel" @click="installAgentOnly" />
        </template>
        <q-linear-progress v-if="installing" indeterminate class="q-mt-sm" />

        <details v-if="view.components.length > 1" class="component-versions" :open="view.hasComponentUpdates">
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
  buildUnifiedUpdateView,
  orchestrateUnifiedUpdate,
  type AgentUpgradeStatus,
  type DesktopUpgradeStatus,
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
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const view = computed(() =>
  buildUnifiedUpdateView({
    isDesktop: Boolean(invoke),
    agent: agent.value,
    desktop: desktop.value,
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

async function check() {
  if (checking.value || installing.value) return
  checking.value = true
  try {
    await reportDesktopHello()
    await Promise.all([checkAgent(), checkDesktop()])
  } finally { checking.value = false }
}

function open() { visible.value = true; check() }

async function runAgentUpgrade(): Promise<{ ok: boolean; message: string }> {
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

async function installAgentOnly() {
  if (!view.value.canInstall || installing.value) return
  installing.value = true
  try {
    const res = await runAgentUpgrade()
    if (res.ok) window.location.reload()
  } finally { installing.value = false }
}

async function installUnified() {
  if (installing.value || !view.value.canInstall) return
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
.component-expected { margin-left:4px; color:#1d4ed8; font-weight:600; }
</style>
