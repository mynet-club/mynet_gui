<template>
  <button class="update-entry" type="button" @click="open">
    <q-icon name="system_update_alt" size="18px" />检查更新
    <span class="channel">{{ agent?.channel || desktopChannel }}</span>
  </button>
  <q-dialog v-model="visible" :persistent="installing">
    <q-card class="update-panel">
      <q-card-section class="row items-center">
        <div class="text-h6">检查更新</div>
        <q-space />
        <q-btn v-close-popup flat round dense icon="close" aria-label="关闭" :disable="installing" />
      </q-card-section>
      <q-separator />
      <q-card-section v-if="invoke">
        <div class="row items-center q-gutter-sm">
          <strong>MyNet Desktop</strong><span>{{ desktop?.current_version }}</span>
          <q-badge outline color="primary">{{ desktopChannel }}</q-badge>
        </div>
        <p role="status">{{ desktopMessage }}</p>
        <q-btn v-if="desktop?.ready_to_restart || desktop?.installer_url" unelevated color="primary"
          :disable="checking || installing" :label="desktop.installer_url ? '在浏览器下载新版安装包' : '安装并重启 Desktop'" @click="installDesktop" />
      </q-card-section>
      <q-separator v-if="invoke" />
      <q-card-section>
        <div class="row items-center q-gutter-sm">
          <strong>MyNet Agent</strong><span>{{ agent?.current_version }}</span>
          <q-badge v-if="agent" outline color="primary">{{ agent.channel }}</q-badge>
        </div>
        <p role="status">{{ agentMessage }}</p>
        <template v-if="target && !installing">
          <div class="text-caption q-mb-sm">更新会重启本机服务，网络连接可能短暂中断。</div>
          <q-btn unelevated color="primary" :disable="checking" label="更新 Agent" @click="installAgent" />
        </template>
        <q-linear-progress v-if="installing" indeterminate />
      </q-card-section>
      <q-separator />
      <q-card-actions align="right">
        <q-btn flat color="primary" :loading="checking" :disable="installing" icon="refresh" label="重新检查" @click="check" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { localHttp } from '../../services/local/localApi'

interface Agent { current_version: string; channel: string; available_version?: string; last_result: string; last_error?: string; pending_rollback: boolean; pinned_version?: string }
interface Desktop { current_version: string; phase: string; available_version?: string; ready_to_restart: boolean; installer_url?: string; last_error?: string }
const invoke = (window as Window & { __TAURI__?: { core: { invoke: (command: string) => Promise<Desktop> } } }).__TAURI__?.core.invoke
const desktopChannel = invoke ? 'beta' : ''
const visible = ref(false)
const checking = ref(false)
const installing = ref(false)
const agent = ref<Agent>()
const desktop = ref<Desktop>()
const target = ref('')
const agentMessage = ref('')
const desktopMessage = ref('')
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
function errorText(e: unknown) {
  const body = (e as { response?: { data?: { message?: string; error?: string; data?: Agent } } })?.response?.data
  return body?.data?.last_error || body?.message || body?.error || (e instanceof Error ? e.message : String(e))
}
async function serviceStatus(): Promise<Agent> {
  return (await localHttp.get('/upgrade/status', { timeout: 4000 })).data.data
}
async function checkAgent() {
  agentMessage.value = '正在检查服务版本…'
  target.value = ''
  try {
    agent.value = await serviceStatus()
    if (agent.value.pending_rollback) { agentMessage.value = '上次更新仍待确认，请稍后再检查。'; return }
    if (agent.value.pinned_version) { agentMessage.value = '已锁定版本，暂停更新。'; return }
    const { data } = await localHttp.post('/upgrade/check?component=agent', {}, { timeout: 75000 })
    const result: Agent = data.data
    agent.value = result
    if (result.last_result === 'update_available') target.value = result.available_version || ''
    agentMessage.value = target.value ? '发现新版本 ' + target.value : '当前渠道暂无可用更新'
  } catch (e) { agentMessage.value = '检查失败 · ' + errorText(e) }
}
async function checkDesktop() {
  if (!invoke) return
  desktopMessage.value = '正在检查桌面端版本…'
  try {
    desktop.value = await invoke('get_desktop_update_status')
    let status = await invoke('check_desktop_update')
    for (let i = 0; ['checking', 'downloading'].includes(status.phase) && i < 60; i++) {
      await delay(1000)
      status = await invoke('get_desktop_update_status')
    }
    desktop.value = status
    desktopMessage.value = status.last_error || (status.ready_to_restart || status.installer_url
      ? '发现新版本 ' + status.available_version : status.phase === 'up_to_date' ? '已是最新版本' : '正在后台检查，请稍后重试')
  } catch (e) { desktopMessage.value = '检查失败 · ' + errorText(e) }
}
async function check() {
  if (checking.value || installing.value) return
  checking.value = true
  try { await Promise.all([checkAgent(), checkDesktop()]) } finally { checking.value = false }
}
function open() { visible.value = true; void check() }
async function installDesktop() {
  try { await invoke?.('install_desktop_update') } catch (e) { desktopMessage.value = errorText(e) }
}
async function installAgent() {
  if (!target.value || installing.value) return
  installing.value = true
  agentMessage.value = '正在下载并验证安装包…'
  try {
    const { data } = await localHttp.post('/upgrade/run', { component: 'agent', channel: agent.value?.channel }, { timeout: 900000 })
    target.value = ''
    if (data.data.last_result !== 'agent_queued') { agentMessage.value = '当前没有可安装的更新'; return }
    agentMessage.value = '服务正在重启，等待版本确认…'
    for (let i = 0; i < 65; i++) {
      await delay(2000)
      let status: Agent
      try { status = await serviceStatus() } catch { continue }
      agent.value = status
      if (status.pending_rollback) continue
      if (status.last_result === 'committed') {
        agentMessage.value = '更新完成，正在重新载入…'
        window.location.reload()
        return
      }
      if (['rolled_back', 'apply_failed'].includes(status.last_result)) {
        agentMessage.value = (status.last_result === 'rolled_back' ? '已恢复原版本。' : '更新失败。') + (status.last_error || '')
        return
      }
    }
    agentMessage.value = '尚未确认更新结果，请稍后重新检查。'
  } catch (e) { agentMessage.value = '更新未确认 · ' + errorText(e) }
  finally { installing.value = false }
}
</script>

<style scoped>
.update-entry { display:flex; align-items:center; gap:10px; width:100%; padding:9px 14px; border:0; border-radius:8px; background:transparent; color:inherit; font:inherit; cursor:pointer; }
.update-entry:hover { background:rgba(59,130,246,.09); color:#2563eb; }
.channel { margin-left:auto; font-size:11px; text-transform:uppercase; letter-spacing:.04em; opacity:.75; }
.update-panel { width:430px; max-width:92vw; border-radius:16px; }
.update-panel p { margin:8px 0; font-size:13px; opacity:.8; overflow-wrap:anywhere; }
</style>
