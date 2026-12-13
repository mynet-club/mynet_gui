<template>
  <div class="local-onboarding">
    <div class="row items-center q-mb-md">
      <div class="text-h5">配置向导</div>
      <q-space />
      <q-btn flat dense label="关闭" to="/local/home" />
    </div>

    <!-- 步骤条 -->
    <q-stepper v-model="step" animated flat class="q-mb-md">
      <q-step :name="1" title="接入方式" icon="settings" :done="step > 1" />
      <q-step :name="2" title="登录" icon="person" :done="step > 2" :caption="logged ? '已登录' : ''" />
      <q-step :name="3" title="设备配置" icon="lan" :done="step > 3" />
      <q-step :name="4" title="接入本机" icon="link" :done="step > 4" />
      <q-step :name="5" title="完成" icon="check" />
    </q-stepper>

    <q-banner v-if="msg" dense class="q-mb-md" :class="msgOk ? 'bg-positive' : 'bg-negative'" style="color:#fff">
      {{ msg }}
    </q-banner>

    <!-- 1. 模式 -->
    <MynetConfigCard v-if="step === 1" title="这台设备要如何加入网络？">
      <div class="row q-col-gutter-md">
        <div class="col-12 col-md-6">
          <q-btn class="full-width choice-btn" size="lg" color="primary" outline @click="chooseOnline">
            <div class="text-left q-pa-sm">
              <div class="text-weight-bold">MyNet 云端</div>
              <div class="text-caption">加入组织，自动匹配或创建本机设备</div>
            </div>
          </q-btn>
        </div>
        <div class="col-12 col-md-6">
          <q-btn class="full-width choice-btn" size="lg" outline color="primary" @click="chooseLocal">
            <div class="text-left q-pa-sm">
              <div class="text-weight-bold">自主管理模式</div>
              <div class="text-caption">自己维护网络配置和启动方式</div>
            </div>
          </q-btn>
        </div>
      </div>
    </MynetConfigCard>

    <!-- 2. 登录 -->
    <MynetConfigCard v-else-if="step === 2" title="登录 MyNet 账号">
      <MynetFieldRow label="Gateway（只读）">
        <q-input :model-value="gateway" dense outlined readonly />
      </MynetFieldRow>
      <MynetFieldRow label="邮箱">
        <q-input v-model="email" type="email" dense outlined autocomplete="username" />
      </MynetFieldRow>
      <MynetFieldRow label="密码">
        <q-input v-model="password" type="password" dense outlined autocomplete="current-password" @keyup.enter="onLogin" /><!-- GUARD-OK A1 误报：autocomplete 是表单属性，非凭据 -->
      </MynetFieldRow>
      <div class="row q-gutter-sm">
        <q-btn color="primary" label="登录" :loading="busy" :disable="!email || !password" @click="onLogin" />
        <q-btn flat label="稍后再说" to="/local/home" />
        <q-btn v-if="logged" flat label="已登录，下一步" @click="enterDeviceStep" />
      </div>
      <p class="text-caption text-grey-7 q-mt-sm">登录经本机服务 → gateway → 云端，无需填写 API 地址。</p>
    </MynetConfigCard>

    <!-- 3. 智能识别本机 / 新设备引导 -->
    <div v-else-if="step === 3">
      <!-- 探测中 -->
      <MynetConfigCard v-if="resolving" title="正在识别本机配置…" :subtitle="`已登录 ${email || '云端账号'}`">
        <div class="row items-center q-gutter-sm q-pa-md">
          <q-spinner color="primary" size="24px" />
          <span class="text-body2">正在与云端核对这台设备的历史配置，请稍候…</span>
        </div>
      </MynetConfigCard>

      <!-- 同机命中：自动恢复状态条 -->
      <MynetConfigCard
        v-else-if="matchedNode && !forceManualSelect"
        title="已识别到本机原有配置"
        :subtitle="`已登录 ${email || '云端账号'}`"
      >
        <q-banner rounded class="bg-blue-1 text-dark q-mb-md">
          <div class="row items-center justify-between q-gutter-sm">
            <div class="text-body2">
              已识别到本机原有节点「<b>{{ matchedNode.node_name || matchedNode.node_id }}</b>」（<span class="mono">{{ matchedNode.node_ip || matchedNode.node_id }}</span>），正在自动恢复配置并重新接入…
            </div>
            <q-btn flat dense color="primary" label="不是这台设备？重新选择" @click="switchToManualNewMachine" />
          </div>
        </q-banner>
        <div class="row q-gutter-sm">
          <q-btn color="primary" label="立即恢复并接入" :loading="busy" @click="restoreMatchedNode" />
          <q-btn flat label="上一步" :disable="busy" @click="step = 2" />
        </div>
      </MynetConfigCard>

      <!-- 纯新用户（云端 0 节点） -->
      <MynetConfigCard
        v-else-if="isPureNewUser"
        :title="separateFrom ? '创建独立设备并分配新的 IP' : '欢迎使用，为这台设备起个名字吧'"
        :subtitle="`已登录 ${email || '云端账号'}`"
      >
        <p class="text-body2 text-grey-8 q-mb-md">
          系统将自动为你准备网络资源与默认配置，完成后即可接入。
        </p>
        <MynetFieldRow label="设备名称">
          <q-input
            v-model="newNodeName"
            dense
            outlined
            placeholder="起个方便识别的名字，如 办公室电脑"
            @keyup.enter="onAutoCreateAndConnect"
          />
        </MynetFieldRow>
        <div class="row q-gutter-sm q-mt-md">
          <q-btn
            color="primary"
            label="一键创建并接入"
            :loading="busy"
            :disable="!newNodeName.trim()"
            @click="onAutoCreateAndConnect"
          />
          <q-btn outline color="primary" label="重新检测" :loading="resolving" @click="resolveMachine" />
          <q-btn flat label="上一步" :disable="busy" @click="step = 2" />
        </div>
      </MynetConfigCard>

      <!-- 新机器主引导页（云端未找到本机记录，且账号下已有节点） -->
      <div v-else class="q-gutter-md">
        <MynetConfigCard
          title="检测到这可能是一台新设备"
          :subtitle="`已登录 ${email || '云端账号'}`"
        >
          <p class="text-body2 text-grey-8 q-mb-md">
            云端没有找到这台设备的历史配置。你可以为它创建一个全新的节点，也可以选择已有节点，将原配置迁移并恢复到本机。
          </p>

          <!-- 选项 A：创建新节点（推荐） -->
          <div class="option-panel option-panel--primary q-mb-md">
            <div class="row items-center justify-between q-mb-xs">
              <div class="text-subtitle1 text-weight-bold">创建新节点并自动接入</div>
              <q-badge color="primary" label="推荐" />
            </div>
            <div class="text-caption text-grey-7 q-mb-md">
              自动分配连续虚拟 IP 与默认网络配置，无需手动设置。
            </div>
            <div class="row items-center q-col-gutter-sm">
              <div class="col-12 col-sm-8">
                <q-input
                  v-model="newNodeName"
                  dense
                  outlined
                  label="设备名称"
                  placeholder="起个方便识别的名字，如 办公室电脑"
                  @keyup.enter="onAutoCreateAndConnect"
                />
              </div>
              <div class="col-12 col-sm-4">
                <q-btn
                  class="full-width"
                  color="primary"
                  label="创建并接入"
                  :loading="busy"
                  :disable="!newNodeName.trim()"
                  @click="onAutoCreateAndConnect"
                />
              </div>
            </div>
          </div>

          <!-- 选项 B：从云端已有节点恢复 / 迁移 -->
          <div class="option-panel">
            <div class="row items-center justify-between q-mb-xs">
              <div>
                <div class="text-subtitle1 text-weight-bold">从云端已有节点恢复配置</div>
                <div class="text-caption text-grey-7">
                  适合换新电脑、重装系统或认领提前建好的节点，原有 IP 与路由规则会自动保留。
                </div>
              </div>
              <q-btn flat dense color="primary" icon="refresh" label="刷新列表" :loading="resolving" @click="resolveMachine" />
            </div>

            <!-- 置顶分组：待认领的预创建节点 -->
            <div v-if="unboundNodes.length" class="q-mt-md">
              <div class="group-title q-mb-xs">待认领的预创建节点</div>
              <div v-for="n in unboundNodes" :key="n.node_id" class="node-row q-mb-sm">
                <div class="col">
                  <b>{{ n.node_name || n.node_id }}</b>
                  <div class="text-caption mono text-grey-7">{{ n.node_ip || n.node_id }}</div>
                </div>
                <q-badge color="amber-8" text-color="white" label="待绑定" />
                <q-btn
                  dense
                  color="primary"
                  outline
                  label="部署到本机"
                  class="q-ml-sm"
                  :loading="busy"
                  @click="onBindPrecreated(n)"
                />
              </div>
            </div>

            <!-- 次级分组：已有设备（换机迁移） -->
            <div v-if="boundNodes.length" class="q-mt-md">
              <div class="group-title q-mb-xs">已有设备（换机迁移）</div>
              <div v-for="n in boundNodes" :key="n.node_id" class="node-row q-mb-sm">
                <div class="col">
                  <b>{{ n.node_name || n.node_id }}</b>
                  <div class="text-caption mono text-grey-7">
                    {{ n.node_ip || n.node_id }}
                    <span v-if="n.os_name"> · {{ n.os_name }}</span>
                  </div>
                </div>
                <q-badge :color="n.online ? 'positive' : 'grey-6'">{{ n.online ? '在线' : '离线' }}</q-badge>
                <q-btn
                  dense
                  color="grey-8"
                  outline
                  label="迁移到本机"
                  class="q-ml-sm"
                  :loading="busy"
                  @click="openMigrationConfirm(n)"
                />
              </div>
            </div>
          </div>

          <div class="row q-gutter-sm q-mt-md">
            <q-btn flat label="上一步" :disable="busy" @click="step = 2" />
          </div>
        </MynetConfigCard>
      </div>
    </div>

    <!-- 4. 接入本机 -->
    <MynetConfigCard v-else-if="step === 4" title="接入本机">
      <p class="text-body2">
        自动准备本机密钥、同步公钥、加载配置并启动连接。已有密钥会保留；失败后可重试。
      </p>
      <div v-if="connectSteps.length" class="q-mb-md">
        <div v-for="(s, i) in connectSteps" :key="i" class="row items-center q-mb-xs">
          <q-icon :name="s.state === 'done' ? 'check_circle' : s.state === 'failed' ? 'cancel' : 'hourglass_empty'"
            :color="s.state === 'done' ? 'positive' : s.state === 'failed' ? 'negative' : 'grey'" class="q-mr-sm" />
          <span>{{ s.name }}</span>
          <q-space />
          <span class="text-caption">{{ s.state === 'done' ? '已完成' : s.state === 'failed' ? '未完成' : '处理中' }}</span>
        </div>
      </div>
      <div class="row q-gutter-sm">
        <q-btn color="primary" :label="connectFailed ? '重试接入' : '接入本机'" :loading="busy" @click="onConnect" />
        <q-btn v-if="localMode" outline color="primary" label="应用并启动" :loading="busy" @click="onLocalStart" />
        <q-btn flat label="上一步" :disable="busy" @click="step = 3" />
      </div>
    </MynetConfigCard>

    <!-- 5. 完成 -->
    <MynetConfigCard v-else title="配置已准备">
      <p class="text-body2">{{ doneText }}</p>
      <div class="row q-gutter-sm">
        <q-btn color="primary" label="启动网络" :loading="busy" @click="onStart" />
        <q-btn outline color="primary" label="稍后启动" to="/local/home" />
        <q-btn flat label="查看概览" to="/local/home" />
      </div>
    </MynetConfigCard>

    <!-- 迁移确认弹窗（离线 / 在线） -->
    <q-dialog v-model="migrateDialogOpen" persistent>
      <q-card style="min-width: 380px; max-width: 480px">
        <q-card-section>
          <div class="text-h6">
            {{
              migrateTarget?.online
                ? `「${migrateTarget?.node_name || migrateTarget?.node_id}」当前正在其他设备上在线`
                : `确认将「${migrateTarget?.node_name || migrateTarget?.node_id}」迁移到本机？`
            }}
          </div>
        </q-card-section>
        <q-card-section class="q-pt-none text-body2">
          <template v-if="migrateTarget?.online">
            如果继续迁移，原设备上的连接将被断开并下线，本机将重新生成密钥并接管该节点的虚拟 IP（{{ migrateTarget?.node_ip || migrateTarget?.node_id }}）。
          </template>
          <template v-else>
            迁移后，本机将接管该节点的虚拟 IP（{{ migrateTarget?.node_ip || migrateTarget?.node_id }}）和原有路由配置，原设备将不再使用此配置。
          </template>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="取消" :disable="busy" v-close-popup />
          <q-btn
            :color="migrateTarget?.online ? 'negative' : 'primary'"
            :label="migrateTarget?.online ? '确认接管并下线旧设备' : '确认迁移并接入'"
            :loading="busy"
            @click="confirmMigration"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <!-- 同机在线冲突弹窗（疑似克隆机） -->
    <q-dialog v-model="cloneConflictOpen" persistent>
      <q-card style="min-width: 380px; max-width: 480px">
        <q-card-section>
          <div class="text-h6">检测到同配置设备正在在线运行</div>
        </q-card-section>
        <q-card-section class="q-pt-none text-body2">
          云端记录「{{ matchedNode?.node_name || matchedNode?.node_id }}」（{{ matchedNode?.node_ip || matchedNode?.node_id }}）当前处于在线状态，这可能是虚拟机克隆或硬件信息重复导致的。建议为本机创建新节点，以免踢掉在线设备。
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="仍要接管原节点" :loading="busy" @click="takeoverConflictNode" />
          <q-btn color="primary" label="创建新节点（推荐）" :disable="busy" @click="chooseCreateFromConflict" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useExperienceStore } from '../../stores/experience'
import { localHttp, LocalApiError } from '../../services/local/localApi'
import { useLocalCommand } from '../../composables/useLocalCommand'
import MynetConfigCard from '../../components/mynet/MynetConfigCard.vue'
import MynetFieldRow from '../../components/mynet/MynetFieldRow.vue'

interface MachineCandidateNode {
  node_id: string
  node_name: string
  node_ip: string | null
  vpn_type: string[]
  online: boolean
  has_key: boolean
  machine_bound: boolean
  os_name: string | null
}

const store = useExperienceStore()
const step = ref(1)
const busy = ref(false)
const resolving = ref(false)
const msg = ref('')
const msgOk = ref(true)
const email = ref('')
const password = ref('')
const logged = ref(false)
const localMode = ref(false)
const gateway = ref('wss://gw.mynet.club/v1/node/connect')

const resolvedTenantId = ref('')
const matchedNode = ref<MachineCandidateNode | null>(null)
const forceManualSelect = ref(false)
const unboundNodes = ref<MachineCandidateNode[]>([])
const boundNodes = ref<MachineCandidateNode[]>([])
const newNodeName = ref('')

const migrateDialogOpen = ref(false)
const migrateTarget = ref<MachineCandidateNode | null>(null)
const cloneConflictOpen = ref(false)
const resolvedMachine = ref('')
const separateFrom = ref('')

const connectSteps = ref<{ name: string; state: string }[]>([])
const connectFailed = ref(false)
const cmd = useLocalCommand()

const isPureNewUser = computed(
  () => !matchedNode.value && unboundNodes.value.length === 0 && boundNodes.value.length === 0
)

const doneText = computed(() =>
  connectFailed.value
    ? '接入尚未完成。已完成步骤与本机身份会保留，可重试或稍后从首页启动。'
    : '现在可以启动网络，也可以稍后从首页启动。'
)

function toast(ok: boolean, text: string) {
  msgOk.value = ok
  msg.value = text
}

function normalizeCandidate(raw: Record<string, unknown>): MachineCandidateNode {
  return {
    node_id: String(raw.node_id ?? ''),
    node_name: raw.node_name ? String(raw.node_name) : '',
    node_ip: raw.node_ip ? String(raw.node_ip) : null,
    vpn_type: Array.isArray(raw.vpn_type) ? raw.vpn_type.map(String) : [],
    online: raw.online === true,
    has_key: raw.has_key === true,
    machine_bound: raw.machine_bound === true,
    os_name: raw.os_name ? String(raw.os_name) : null
  }
}

async function refreshSession() {
  try {
    const r = await localHttp.get('/wizard/state')
    const d = (r.data as { data?: { logged_in?: boolean; user_email?: string } })?.data
    logged.value = !!d?.logged_in
    if (d?.user_email && !email.value) {
      email.value = d.user_email
    }
  } catch { /* optional */ }
}

function chooseOnline() {
  localMode.value = false
  step.value = 2
}

async function chooseLocal() {
  localMode.value = true
  busy.value = true
  try {
    await localHttp.post('/config/mode', { mode: 'local' })
    toast(true, '已切换到自主管理模式')
    step.value = 4
  } catch (e) {
    toast(false, e instanceof Error ? e.message : String(e))
  } finally {
    busy.value = false
  }
}

async function enterDeviceStep() {
  step.value = 3
  await resolveMachine()
}

async function onLogin() {
  busy.value = true
  const trimmedEmail = email.value.trim()
  const rawPassword = password.value
  try {
    await localHttp.post('/wizard/login', {
      email: trimmedEmail,
      password: rawPassword
    })
    password.value = ''
    try {
      const { useAuthStore } = await import('../../stores/auth')
      await useAuthStore().login(
        { email: trimmedEmail, password: rawPassword },
        { skipLocalSync: true }
      )
    } catch {
      /* 本机向导登录已成功，云端侧同步失败不阻断向导 */
    }
    toast(true, '登录成功')
    logged.value = true
    step.value = 3
    await store.refreshAll()
    await resolveMachine()
  } catch (e) {
    toast(false, e instanceof LocalApiError ? e.message : String(e))
  } finally {
    busy.value = false
  }
}

async function resolveMachine() {
  resolving.value = true
  separateFrom.value = resolvedMachine.value = ''
  unboundNodes.value = []
  boundNodes.value = []
  forceManualSelect.value = false
  matchedNode.value = null
  cloneConflictOpen.value = false
  try {
    const res = await localHttp.post('/wizard/resolve-machine', {}, { timeout: 60000 })
    const data = (res.data as { data?: Record<string, unknown> })?.data || {}
    resolvedMachine.value = String(data.machine_id || '')
    if (data.tenant_id) {
      resolvedTenantId.value = String(data.tenant_id)
    }
    const suggested = String(data.suggested_node_name || data.hostname || '').trim()
    if (suggested && !newNodeName.value) {
      newNodeName.value = suggested
    }

    if (data.matched === true && data.node && typeof data.node === 'object') {
      matchedNode.value = normalizeCandidate(data.node as Record<string, unknown>)
      if (data.online_conflict === true) {
        cloneConflictOpen.value = true
      } else {
        // 同机恢复：默认自动激活并接入
        await restoreMatchedNode()
      }
      return
    }

    const candidates = (data.candidates as {
      unbound_precreated?: Record<string, unknown>[]
      bound_devices?: Record<string, unknown>[]
    }) || {}
    unboundNodes.value = (candidates.unbound_precreated || []).map(normalizeCandidate).filter((n) => n.node_id)
    boundNodes.value = (candidates.bound_devices || []).map(normalizeCandidate).filter((n) => n.node_id)
  } catch (e) {
    if (e instanceof LocalApiError && e.needLogin) {
      step.value = 2
      toast(false, '登录已失效，请重新登录')
    } else {
      toast(false, e instanceof Error ? e.message : '设备识别失败')
    }
  } finally {
    resolving.value = false
  }
}

async function activateAndConnect(nodeId: string, tenantOverride?: string) {
  const { readLocalTenantId } = await import('../../services/local/localApi')
  const tenant = tenantOverride || resolvedTenantId.value || (await readLocalTenantId()) || ''
  if (!tenant) {
    throw new Error('未能获取当前网络区（tenant），请重新登录')
  }
  await localHttp.post('/config/active', {
    tenant,
    node: nodeId,
    setup_only: true
  }, { timeout: 60000 })
  await refreshSession()
  step.value = 4
  await onConnect()
}

async function restoreMatchedNode() {
  if (!matchedNode.value) return
  busy.value = true
  try {
    toast(true, `已识别本机节点「${matchedNode.value.node_name || matchedNode.value.node_id}」，正在恢复配置…`)
    await activateAndConnect(matchedNode.value.node_id)
  } catch (e) {
    toast(false, e instanceof Error ? e.message : String(e))
  } finally {
    busy.value = false
  }
}

function switchToManualNewMachine() {
  separateFrom.value = resolvedMachine.value
  forceManualSelect.value = true
  matchedNode.value = null
}

function chooseCreateFromConflict() {
  separateFrom.value = resolvedMachine.value
  cloneConflictOpen.value = false
  forceManualSelect.value = true
  matchedNode.value = null
}

async function takeoverConflictNode() {
  cloneConflictOpen.value = false
  await restoreMatchedNode()
}

async function onBindPrecreated(node: MachineCandidateNode) {
  busy.value = true
  try {
    const res = await localHttp.post('/wizard/bind-machine', {
      node_id: node.node_id,
      force: false
    }, { timeout: 60000 })
    const data = (res.data as { data?: { tenant_id?: string } })?.data
    toast(true, `已将节点「${node.node_name || node.node_id}」绑定到本机`)
    await activateAndConnect(node.node_id, data?.tenant_id)
  } catch (e) {
    toast(false, e instanceof Error ? e.message : String(e))
  } finally {
    busy.value = false
  }
}

function openMigrationConfirm(node: MachineCandidateNode) {
  migrateTarget.value = node
  migrateDialogOpen.value = true
}

async function confirmMigration() {
  if (!migrateTarget.value) return
  const target = migrateTarget.value
  busy.value = true
  try {
    const res = await localHttp.post('/wizard/bind-machine', {
      node_id: target.node_id,
      force: true
    }, { timeout: 60000 })
    const data = (res.data as { data?: { tenant_id?: string } })?.data
    migrateDialogOpen.value = false
    toast(true, `已将节点「${target.node_name || target.node_id}」迁移到本机`)
    await activateAndConnect(target.node_id, data?.tenant_id)
  } catch (e) {
    toast(false, e instanceof Error ? e.message : String(e))
  } finally {
    busy.value = false
  }
}

async function onAutoCreateAndConnect() {
  const name = newNodeName.value.trim()
  if (!name || busy.value) return
  busy.value = true
  try {
    const res = await localHttp.post('/wizard/auto-create', {
      node_name: name,
      ...(separateFrom.value ? { separate_from: separateFrom.value } : {}),
      vpn_type: 'gnb'
    }, { timeout: 60000 })
    const data = (res.data as { data?: { tenant_id?: string; node?: { node_id?: string | number; node_ip?: string } } })?.data
    const nodeId = String(data?.node?.node_id ?? '')
    if (!nodeId) {
      throw new Error('云端未返回新建节点 ID')
    }
    separateFrom.value = ''
    const vipText = data?.node?.node_ip ? `（${data.node.node_ip}）` : ''
    toast(true, `节点「${name}」${vipText}已创建，正在接入本机…`)
    await activateAndConnect(nodeId, data?.tenant_id)
  } catch (e) {
    toast(false, e instanceof LocalApiError ? e.message : (e instanceof Error ? e.message : String(e)))
  } finally {
    busy.value = false
  }
}

async function onConnect() {
  busy.value = true
  connectFailed.value = false
  connectSteps.value = [
    { name: '准备本机密钥', state: 'pending' },
    { name: '同步公钥', state: 'pending' },
    { name: '加载云端配置', state: 'pending' },
    { name: '启动连接', state: 'pending' }
  ]
  try {
    const res = await localHttp.post('/config/connect', {}, { timeout: 180000 })
    const body = res.data as { success?: boolean; message?: string; steps?: { name?: string; state?: string }[] }
    if (Array.isArray(body.steps) && body.steps.length) {
      connectSteps.value = body.steps.map((s) => ({
        name: s.name || '',
        state: s.state || 'done'
      }))
    } else {
      connectSteps.value = connectSteps.value.map((s) => ({ ...s, state: 'done' }))
    }
    if (body.success !== false) {
      toast(true, body.message || '连接已启动')
      step.value = 5
    } else {
      connectFailed.value = true
      toast(false, body.message || '接入尚未完成')
    }
  } catch (e) {
    connectFailed.value = true
    connectSteps.value = connectSteps.value.map((s, i) =>
      i === connectSteps.value.length - 1 ? { ...s, state: 'failed' } : { ...s, state: i === 0 ? 'done' : s.state }
    )
    toast(false, e instanceof LocalApiError ? e.message : String(e))
  } finally {
    busy.value = false
  }
}

async function onLocalStart() {
  busy.value = true
  try {
    await localHttp.post('/config/apply', { start: true }, { timeout: 90000 })
    toast(true, '本机网络已启动')
    step.value = 5
  } catch (e) {
    toast(false, e instanceof Error ? e.message : String(e))
  } finally {
    busy.value = false
  }
}

function onStart() {
  cmd.run(['service', 'start', 'gnb'], '启动网络', 60000).then((ok) => {
    if (ok) {
      toast(true, '网络已启动')
      location.href = '/gui/local/home'
    } else {
      toast(false, cmd.message.value)
    }
  })
}

onMounted(async () => {
  await refreshSession()
  await store.refreshAll().catch(() => undefined)
  if (logged.value) {
    step.value = 3
    await resolveMachine()
  }
})
</script>

<style scoped>
.choice-btn {
  min-height: 88px;
  justify-content: flex-start;
}
.option-panel {
  padding: 16px;
  border: 1px solid var(--line, var(--color-border, #e5e7eb));
  border-radius: 10px;
}
.option-panel--primary {
  border-color: var(--q-primary, #1976d2);
  background: rgba(25, 118, 210, 0.03);
}
.group-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-secondary, #6b7280);
}
.node-row {
  display: flex;
  align-items: center;
  padding: 10px 12px;
  border: 1px solid var(--line, var(--color-border, #e5e7eb));
  border-radius: 8px;
}
</style>
