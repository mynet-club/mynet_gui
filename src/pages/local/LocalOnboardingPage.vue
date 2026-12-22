<template>
  <div class="local-onboarding">
    <div v-if="!embedded" class="row items-center q-mb-md">
      <div class="text-h5">配置向导</div>
      <q-space />
      <q-btn flat dense label="退出向导" :disable="busy" @click="goHome" />
    </div>

    <!-- 步骤条（登录统一走专属 /auth/login，本向导专注设备部署与接入） -->
    <q-stepper v-if="!embedded" v-model="step" animated flat class="q-mb-md">
      <q-step :name="3" title="设备配置" icon="lan" :done="step > 3" />
      <q-step :name="4" title="接入本机" icon="link" :done="step > 4" />
      <q-step :name="5" title="完成" icon="check" />
    </q-stepper>

    <q-banner v-if="msg" dense class="q-mb-md" :class="msgOk ? 'bg-positive' : 'bg-negative'" style="color:#fff">
      {{ msg }}
    </q-banner>

    <!-- 2. 会话失效/未登录时统一跳转专属登录页 -->
    <MynetConfigCard v-if="step === 2" title="请先登录 MyNet 账号">
      <p class="text-body2 text-grey-8 q-mb-md">
        当前尚未登录或登录会话已失效，请前往统一登录页完成登录后继续配置本机设备。
      </p>
      <div class="row q-gutter-sm">
        <q-btn color="primary" label="前往登录" @click="goToLogin" />
        <q-btn flat label="稍后再说" @click="goHome" />
      </div>
    </MynetConfigCard>

    <section v-else-if="embedded && step === 3" class="ex-glass ex-welcome">
      <div v-if="resolving">正在识别本机配置…</div>
      <template v-else-if="lookupFailed">
        <strong>暂时无法确认已有配置</strong>
        <button class="ex-btn primary" @click="resolveMachine">重新检测</button>
      </template>
      <template v-else>
        <div class="ex-box-head">
          <span class="ex-tag accent">{{ isPureNewUser ? '首次使用' : '新设备' }}</span>
          <span class="ex-hint">{{ email }}</span>
        </div>
        <div>
          <h1 class="ex-hero-title">{{ isPureNewUser ? '准备你的第一个配置' : '这台设备还没有绑定配置' }}</h1>
          <p v-if="isPureNewUser">一个配置对应一台设备。之后换电脑、换手机，组网 IP 和好友关系都会保留。</p>
          <p v-else>账号下已有 {{ allCandidateNodes.length }} 个配置。为这台设备新建一个，或接管一个已有配置。</p>
        </div>
        <div class="ex-box">
          <label for="liteDeviceName"><b>为这台设备新建配置</b> <span v-if="!isPureNewUser" class="ex-tag accent">推荐</span></label>
          <div class="ex-choice">
            <input id="liteDeviceName" v-model="newNodeName" class="ex-input" :disabled="busy" maxlength="64"
              placeholder="给这台设备起个名字" @keyup.enter="onAutoCreateAndConnect" />
            <button class="ex-btn primary" :disabled="busy || !newNodeName.trim()" @click="onAutoCreateAndConnect">
              {{ busy ? '正在准备配置…' : isPureNewUser ? '绑定到本机' : '新建并绑定' }}
            </button>
          </div>
        </div>
        <div v-if="isPureNewUser" class="ex-stack-sm">
          <div v-for="(label, i) in ['创建配置', '分配组网 IP', '生成加密密钥', '同步到云端']" :key="label">
            <span class="ex-tag accent">{{ i + 1 }}</span> {{ label }}
          </div>
        </div>
        <template v-else>
          <div>
            <b>或接管已有配置</b>
            <p>保留原组网 IP 与好友关系。最近 3 分钟内在线的配置受保护。</p>
          </div>
          <div class="ex-card ex-rows">
            <div v-for="n in allCandidateNodes" :key="n.node_id" class="ex-row-item">
              <div class="ex-row-main">
                <div class="ex-row-title"><span>{{ n.node_name || n.node_id }}</span></div>
                <div class="ex-row-sub">{{ [formatNodeIp(n.node_ip), n.os_name].filter(Boolean).join(' · ') }}</div>
              </div>
              <span v-if="n.online" class="ex-status s-online"><i />使用中</span>
              <button v-else class="ex-btn tonal ex-sm" :disabled="busy" @click="openDeploymentConfirm(n)">接管</button>
            </div>
          </div>
          <button class="ex-btn ghost" :disabled="busy" @click="goHome">暂不绑定，先看看</button>
        </template>
      </template>
    </section>

    <!-- 3. 智能识别本机 / 新设备引导 -->
    <div v-else-if="step === 3">
      <!-- 探测中 -->
      <MynetConfigCard v-if="resolving" title="正在识别本机配置…" :subtitle="`已登录 ${email || '云端账号'}`">
        <div class="row items-center q-gutter-sm q-pa-md">
          <q-spinner color="primary" size="24px" />
          <span class="text-body2">正在与云端核对这台设备的历史配置，请稍候…</span>
        </div>
      </MynetConfigCard>

      <MynetConfigCard v-else-if="lookupFailed" title="暂时无法确认已有节点">
        <q-btn color="primary" label="重新检测" @click="resolveMachine" />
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
        </div>
      </MynetConfigCard>

    </div>

    <!-- 4. 接入本机 -->
    <MynetConfigCard v-else-if="step === 4" title="接入本机">
      <p class="text-body2">
        自动准备本机身份、同步公钥、拉取配置并启动网络连接；已有密钥会保留，失败后可安全重试。
      </p>
      <div v-if="connecting || waitingOnline" class="row items-center q-gutter-sm q-mb-md">
        <q-spinner color="primary" size="20px" />
        <span class="text-body2">
          {{ waitingOnline ? '连接已启动，正在等待节点实际在线…' : '正在接入本机，请稍候…' }}
        </span>
      </div>
      <div v-if="connectSteps.length" class="q-mb-md">
        <div v-for="(s, i) in connectSteps" :key="s.id || i" class="row items-center q-mb-xs">
          <q-icon
            :name="s.state === 'done' ? 'check_circle' : s.state === 'failed' ? 'cancel' : 'hourglass_empty'"
            :color="s.state === 'done' ? 'positive' : s.state === 'failed' ? 'negative' : 'grey'"
            class="q-mr-sm"
          />
          <span>{{ s.name }}</span>
          <q-space />
          <span class="text-caption">
            {{ s.state === 'done' ? '已完成' : s.state === 'failed' ? '未完成' : '进行中' }}
          </span>
        </div>
      </div>
      <div v-if="connectStage && connectFailed" class="text-caption text-negative q-mb-sm">
        失败阶段：{{ connectStage }}
      </div>
      <div class="row q-gutter-sm">
        <q-btn
          v-if="onlineTimedOut || connectInProgress"
          color="primary"
          label="重新检查状态"
          :loading="waitingOnline"
          :disable="busy"
          @click="checkOnlineNow"
        />
        <q-btn
          :color="onlineTimedOut || connectInProgress ? 'grey-7' : 'primary'"
          :outline="onlineTimedOut || connectInProgress"
          :label="connectFailed || onlineTimedOut ? '重试接入' : '接入本机'"
          :loading="connecting"
          :disable="waitingOnline"
          @click="onConnect"
        />
        <q-btn flat label="上一步" :disable="busy || waitingOnline" @click="step = 3" />
      </div>
    </MynetConfigCard>

    <!-- 5. 完成（仅在真实检测到在线后进入） -->
    <MynetConfigCard v-else title="本机已接入网络">
      <p class="text-body2">{{ doneText }}</p>
      <div class="row q-gutter-sm">
        <q-btn color="primary" :label="embedded ? '进入设备面板' : '查看本机概览'" @click="finishOnboarding" />
      </div>
    </MynetConfigCard>

    <!-- 所有已有节点共用选择与确认流程，包括本机历史匹配。 -->
    <q-dialog
      :model-value="!embedded && showNodePickerModal"
      :persistent="busy"
      no-backdrop-dismiss
      @update:model-value="open => { if (!open && showNodePickerModal) goHome() }"
    >
      <q-card style="width: 720px; max-width: 92vw; max-height: 86vh; display: flex; flex-direction: column">
        <q-card-section class="row items-center q-pb-sm">
          <div>
            <div class="text-h6">选择本机要使用的节点，或创建新节点</div>
            <div class="text-caption text-grey-7">
              优先使用已有节点，保留原 IP 和路由。最近 3 分钟内仍在线的节点暂不可部署。
            </div>
          </div>
          <q-space />
          <q-btn flat dense label="退出向导" :disable="busy" @click="goHome" />
          <q-btn flat dense color="primary" label="重新检测" :disable="busy" @click="resolveMachine" />
          <q-badge color="primary" outline>{{ email || '已登录' }}</q-badge>
        </q-card-section>

        <q-separator />

        <q-card-section style="overflow-y: auto; flex: 1">
          <q-banner v-if="msg" dense rounded class="q-mb-md" :class="msgOk ? 'bg-positive' : 'bg-negative'" style="color:#fff">
            {{ msg }}
          </q-banner>

          <div class="row q-col-gutter-sm">
            <div v-for="n in allCandidateNodes" :key="n.node_id" class="col-12 col-sm-6">
              <div
                class="picker-card"
                :class="{ 'picker-card--disabled': n.online }"
              >
                <div class="row items-center no-wrap q-mb-xs">
                  <div class="text-subtitle2 ellipsis col">{{ n.node_name || n.node_id }}</div>
                  <q-badge :color="n.online ? 'positive' : 'grey-6'" class="q-ml-xs">
                    {{ n.online ? '在线' : n.unknown ? '状态未知' : '离线' }}
                  </q-badge>
                </div>
                <div class="text-caption mono text-grey-7 q-mb-sm">
                  {{ formatNodeIp(n.node_ip) || n.node_id }}
                  <span v-if="n.os_name"> · {{ n.os_name }}</span>
                  <span v-if="n.node_id === matchedNode?.node_id"> · 本机原节点</span>
                  <span v-else-if="!n.machine_bound"> · 待部署</span>
                </div>
                <q-btn
                  dense
                  unelevated
                  class="full-width"
                  :color="n.online ? 'grey-4' : 'primary'"
                  :text-color="n.online ? 'grey-7' : 'white'"
                  :disable="busy || n.online"
                  :label="n.online ? '当前在线 · 不可部署' : '部署到本机'"
                  @click="openDeploymentConfirm(n)"
                />
              </div>
            </div>
          </div>
        </q-card-section>

        <q-separator />

        <q-card-section class="q-pt-sm q-pb-md">
          <div class="text-caption text-grey-8 q-mb-xs">或者为这台设备创建全新节点：</div>
          <div class="row q-col-gutter-sm items-center">
            <div class="col-12 col-sm">
              <q-input
                v-model="newNodeName"
                dense
                outlined
                placeholder="输入新设备名称（如 办公室 Mac）"
                :disable="busy"
                @keyup.enter="onAutoCreateAndConnect"
              />
            </div>
            <div class="col-12 col-sm-auto">
              <q-btn
                color="primary"
                label="创建新节点并接入"
                :loading="busy"
                :disable="!newNodeName.trim()"
                @click="onAutoCreateAndConnect"
              />
            </div>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <!-- 迁移/部署二次确认弹窗（在线节点严禁部署） -->
    <q-dialog v-model="deploymentDialogOpen" persistent>
      <q-card style="min-width: 380px; max-width: 480px">
        <q-card-section>
          <div class="text-h6">
            {{
              deploymentTarget?.online
                ? `「${deploymentTarget?.node_name || deploymentTarget?.node_id}」当前在线，不可部署`
                : `确认将「${deploymentTarget?.node_name || deploymentTarget?.node_id}」部署到本机？`
            }}
          </div>
        </q-card-section>
        <q-card-section class="q-pt-none text-body2">
          <q-banner v-if="msg" dense rounded class="q-mb-md" :class="msgOk ? 'bg-positive' : 'bg-negative'" style="color:#fff">
            {{ msg }}
          </q-banner>
          <template v-if="deploymentTarget?.online">
            该节点最近 3 分钟内仍在线。请停止原设备连接后重新检测。
          </template>
          <template v-else>
            <div>
              部署后将保留原有 IP 和路由配置。若此节点曾用于其他设备，请确保原设备不再使用它。
            </div>
            <div class="q-mt-md q-pa-sm rounded-borders" style="background: rgba(15, 23, 42, 0.03); border: 1px solid rgba(15, 23, 42, 0.08)">
              <div class="text-caption text-weight-medium q-mb-xs">本机密钥处理方式</div>
              <q-option-group
                v-model="deployKeyMode"
                dense
                :disable="busy"
                :options="[
                  { label: '自动生成新密钥并同步到云端（推荐）', value: 'auto' },
                  { label: '我有该节点的旧私钥，导入恢复', value: 'import' }
                ]"
              />
              <div v-if="deployKeyMode === 'import'" class="q-mt-sm">
                <q-input
                  v-model="deployPrivateHex"
                  type="password"
                  dense
                  outlined
                  autofocus
                  bg-color="white"
                  class="deploy-key-input"
                  :disable="busy"
                  placeholder="粘贴备份的十六进制私钥"
                  autocomplete="off"
                /><!-- GUARD-OK A1 误报：autocomplete 是表单属性，非凭据 -->
                <div class="text-grey-6 q-mt-xs" style="font-size: 11px">
                  仅存本机，不上传云端。
                </div>
              </div>
            </div>
          </template>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="退出向导" :disable="busy" @click="goHome" />
          <q-btn flat label="返回重选" :disable="busy" @click="closeDeploymentDialog" />
          <q-btn
            v-if="!deploymentTarget?.online"
            color="primary"
            label="确认部署并接入"
            :loading="busy"
            :disable="deployKeyMode === 'import' && !deployPrivateHex.trim()"
            @click="confirmDeployment"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

  </div>
</template>

<script setup lang="ts">
import { AxiosError } from 'axios'
import { deploymentStatus } from './deploymentStatus'
import { errorMessage } from '../../utils/feedback'
import { activateDevice, bindDevice, checkDeviceOnline } from '../../services/local/deviceBinding'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../../stores/auth'
import { useExperienceStore } from '../../stores/experience'
import { localHttp, LocalApiError } from '../../services/local/localApi'
import MynetConfigCard from '../../components/mynet/MynetConfigCard.vue'
import MynetFieldRow from '../../components/mynet/MynetFieldRow.vue'

interface MachineCandidateNode {
  node_id: string
  node_name: string
  node_ip: string | null
  vpn_type: string[]
  online: boolean
  unknown: boolean
  has_key: boolean
  machine_bound: boolean
  os_name: string | null
}

interface ConnectStepView {
  id?: string | undefined
  name: string
  state: string
}

const props = withDefaults(defineProps<{ embedded?: boolean }>(), {
  embedded: false
})
const emit = defineEmits<{
  completed: []
  close: []
}>()

const router = useRouter()
const authStore = useAuthStore()
const store = useExperienceStore()
const step = ref(3)
const busy = ref(false)
const connecting = ref(false)
const waitingOnline = ref(false)
const onlineVerified = ref(false)
const onlineTimedOut = ref(false)
const connectInProgress = ref(false)
const connectStage = ref('')
const resolving = ref(props.embedded)
const msg = ref('')
const msgOk = ref(true)
const email = ref('')
const logged = ref(false)

const resolvedTenantId = ref('')
const matchedNode = ref<MachineCandidateNode | null>(null)
const lookupFailed = ref(false)
const unboundNodes = ref<MachineCandidateNode[]>([])
const boundNodes = ref<MachineCandidateNode[]>([])
const newNodeName = ref('')

const deploymentDialogOpen = ref(false)
const deploymentTarget = ref<MachineCandidateNode | null>(null)
const deployKeyMode = ref<'auto' | 'import'>('auto')
const deployPrivateHex = ref('')
const resolvedMachine = ref('')
const separateFrom = ref('')

const connectSteps = ref<ConnectStepView[]>([])
const connectFailed = ref(false)

let pollGeneration = 0
let expectedNodeId = ''
let unmounted = false
const lookup = new AbortController()

const isPureNewUser = computed(
  () => !resolving.value && !lookupFailed.value && !matchedNode.value && unboundNodes.value.length === 0 && boundNodes.value.length === 0
)

const allCandidateNodes = computed(() => {
  const nodes = [...unboundNodes.value, ...boundNodes.value]
  if (matchedNode.value) nodes.unshift(matchedNode.value)
  return nodes.sort((a, b) => Number(a.online) - Number(b.online))
})

const showNodePickerModal = computed(() =>
  step.value === 3 && !resolving.value && allCandidateNodes.value.length > 0 && !deploymentDialogOpen.value
)

function formatNodeIp(ip: string | null | undefined): string {
  if (!ip) return ''
  const s = String(ip).trim()
  if (/^\d+$/.test(s)) {
    const n = Number(s)
    if (n >= 0 && n <= 0xffffffff) {
      return `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`
    }
  }
  return s
}

function openDeploymentConfirm(node: MachineCandidateNode) {
  if (node.online) {
    toast(false, '该节点当前在线，不允许部署到本机')
    return
  }
  msg.value = ''
  deployKeyMode.value = 'auto'
  deployPrivateHex.value = ''
  deploymentTarget.value = node
  deploymentDialogOpen.value = true
}

function closeDeploymentDialog() {
  if (busy.value) return
  deploymentDialogOpen.value = false
  deployKeyMode.value = 'auto'
  deployPrivateHex.value = ''
}

const doneText = computed(() =>
  onlineVerified.value
    ? '本机节点已成功启动并检测到在线状态，可以直接使用。'
    : '本机配置已完成。'
)

function cancelPolling() {
  pollGeneration += 1
  waitingOnline.value = false
}

function resetAccountScopedState() {
  expectedNodeId = ''
  cancelPolling()
  resolvedTenantId.value = ''
  matchedNode.value = null
  lookupFailed.value = false
  unboundNodes.value = []
  boundNodes.value = []
  deploymentDialogOpen.value = false
  deploymentTarget.value = null
  resolvedMachine.value = ''
  separateFrom.value = ''
  connectSteps.value = []
  connectFailed.value = false
  connectStage.value = ''
  connectInProgress.value = false
  onlineVerified.value = false
  onlineTimedOut.value = false
}

function goHome() {
  if (busy.value || unmounted) return
  lookup.abort()
  deployPrivateHex.value = ''
  cancelPolling()
  if (props.embedded) {
    emit('close')
    return
  }
  router.replace('/local/home')
}

function finishOnboarding() {
  cancelPolling()
  if (props.embedded) {
    emit('completed')
    return
  }
  router.replace('/local/home')
}

function toast(ok: boolean, text: string) {
  msgOk.value = ok
  msg.value = text
}

function normalizeCandidate(raw: Record<string, unknown>): MachineCandidateNode {
  const status = deploymentStatus(raw)
  return {
    node_id: String(raw.node_id ?? ''),
    node_name: raw.node_name ? String(raw.node_name) : '',
    node_ip: raw.node_ip ? String(raw.node_ip) : null,
    vpn_type: Array.isArray(raw.vpn_type) ? raw.vpn_type.map(String) : [],
    online: status === 'online',
    unknown: status === 'unknown',
    has_key: raw.has_key === true,
    machine_bound: raw.machine_bound === true,
    os_name: raw.os_name ? String(raw.os_name) : null
  }
}

async function refreshSession() {
  try {
    const r = await localHttp.get('/wizard/state', { signal: lookup.signal })
    if (lookup.signal.aborted) return
    const d = (r.data as {
      data?: {
        logged_in?: boolean
        user_email?: string
        user_id?: string | number
        tenant_id?: string | number
      }
    })?.data
    logged.value = !!d?.logged_in
    authStore.syncFromLocalSession(d || { logged_in: false })
    if (d?.user_email && !email.value) {
      email.value = d.user_email
    }
  } catch { /* optional */ }
}

function goToLogin() {
  cancelPolling()
  const redirect = props.embedded ? '/lite' : '/local/onboarding'
  router.replace({ path: '/auth/login', query: { redirect } }).catch(() => undefined)
}

async function resolveMachine() {
  resolving.value = true
  separateFrom.value = resolvedMachine.value = resolvedTenantId.value = ''
  unboundNodes.value = []
  boundNodes.value = []
  lookupFailed.value = false
  msg.value = ''
  matchedNode.value = null
  try {
    const res = await localHttp.post('/wizard/resolve-machine', {}, { timeout: 60000, signal: lookup.signal })
    if (lookup.signal.aborted) return
    const data = (res.data as { data?: Record<string, unknown> })?.data || {}
    if (data.matched !== true && data.matched !== false) throw new Error('设备识别结果不完整')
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
      separateFrom.value = resolvedMachine.value
    }

    if (data.matched && !matchedNode.value?.node_id) throw new Error('本机历史节点信息不完整')
    const candidates = (data.candidates as {
      unbound_precreated?: Record<string, unknown>[]
      bound_devices?: Record<string, unknown>[]
    }) || {}
    if (!matchedNode.value && (!Array.isArray(candidates.unbound_precreated) || !Array.isArray(candidates.bound_devices))) {
      throw new Error('节点列表不完整')
    }
    unboundNodes.value = (candidates.unbound_precreated || []).map(normalizeCandidate).filter((n) => n.node_id)
    boundNodes.value = (candidates.bound_devices || []).map(normalizeCandidate).filter((n) => n.node_id)
  } catch (e) {
    if (lookup.signal.aborted) return
    // 云端 resolve-machine 暂不可用/返回 401/404/410 时，兜底拉取 /config/cloud 展示已有节点，
    // 绝不把接口失败误判成“账号下 0 个节点的新用户”。
    try {
      const cloudRes = await localHttp.get('/config/cloud', { timeout: 30000, signal: lookup.signal })
      if (lookup.signal.aborted) return
      const cloudData = (cloudRes.data as { data?: { nodes?: Record<string, unknown>[] } | Record<string, unknown>[] })?.data
      const arr = Array.isArray(cloudData)
        ? cloudData
        : Array.isArray(cloudData?.nodes)
          ? cloudData.nodes
          : []
      if (arr.length > 0) {
        const list = arr.map((raw) => {
          const id = String(raw.node_id ?? raw.id ?? '')
          const machineId = raw.machine_id ? String(raw.machine_id) : ''
          return normalizeCandidate({
            ...raw,
            node_id: id,
            node_name: raw.node_name ?? raw.name ?? '',
            node_ip: raw.virtual_ip ?? raw.node_ip ?? null,
            vpn_type: raw.vpn_type,
            has_key: raw.has_key === true,
            machine_bound: machineId !== '' || raw.machine_bound === true,
            os_name: raw.os_name ?? null
          })
        }).filter((n) => n.node_id)
        unboundNodes.value = list.filter((n) => !n.machine_bound)
        boundNodes.value = list.filter((n) => n.machine_bound)
        toast(false, '云端自动识别暂不可用，已为你列出账号下的已有节点，请选择部署或新建。')
        return
      }
    } catch {
      /* 兜底列表拉取也失败，按原错误提示 */
    }
    if (lookup.signal.aborted) return
    lookupFailed.value = true
    const isAuthErr =
      (e instanceof LocalApiError && e.needLogin) ||
      (e instanceof AxiosError && e.response?.status === 401)
    if (isAuthErr) {
      logged.value = false
      authStore.syncFromLocalSession({ logged_in: false })
      step.value = 2
      toast(false, '登录已失效，请重新登录')
    } else {
      toast(false, e instanceof Error ? e.message : '设备识别失败')
    }
  } finally {
    resolving.value = false
  }
}

async function activateAndConnect(nodeId: string, tenantOverride?: string, importedPrivateHex?: string) {
  await activateDevice(nodeId, tenantOverride || resolvedTenantId.value)
  if (importedPrivateHex) {
    await localHttp.post('/config/keys', {
      private_hex: importedPrivateHex,
      node_id: nodeId
    }, { timeout: 30000 })
  }
  await refreshSession()
  expectedNodeId = nodeId
  step.value = 4
  await onConnect()
}

function isDeploymentConflict(error: unknown) {
  const code = (error as { response?: { data?: { error_code?: string } } })?.response?.data?.error_code
  return code === 'NODE_ONLINE_DEPLOYMENT_BLOCKED' || code === 'NODE_ONLINE_MIGRATION_CONFIRM_REQUIRED'
}

async function confirmDeployment() {
  if (busy.value || !deploymentTarget.value || deploymentTarget.value.online) return
  const target = deploymentTarget.value
  const importedPrivateHex = deployKeyMode.value === 'import' ? deployPrivateHex.value.trim() : ''
  if (deployKeyMode.value === 'import' && !importedPrivateHex) {
    toast(false, '请先粘贴备份的旧私钥，或切换为自动生成新密钥')
    return
  }
  busy.value = true
  try {
    const tenant = await bindDevice(target.node_id,
      matchedNode.value?.online && target.node_id !== matchedNode.value.node_id ? resolvedMachine.value : undefined)
    deploymentDialogOpen.value = false
    deployPrivateHex.value = ''
    deployKeyMode.value = 'auto'
    separateFrom.value = ''
    toast(true, `已将节点「${target.node_name || target.node_id}」部署到本机`)
    await activateAndConnect(target.node_id, tenant, importedPrivateHex)
  } catch (e) {
    if (isDeploymentConflict(e)) {
      deploymentDialogOpen.value = false
      deployPrivateHex.value = ''
      deployKeyMode.value = 'auto'
      await resolveMachine()
      toast(false, '节点最近 3 分钟内仍在线，已停止部署。请停止原设备连接后重新检测。')
      return
    }
    toast(false, errorMessage(e))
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
    const data = (res.data as { data?: { tenant_id?: string; created?: boolean; node?: { node_id?: string | number; node_ip?: string } } })?.data
    const nodeId = String(data?.node?.node_id ?? '')
    if (!nodeId) {
      throw new Error('云端未返回新建节点 ID')
    }
    if (data?.created === false) {
      await resolveMachine()
      toast(false, '本机已有节点，请确认要部署的节点。')
      return
    }
    separateFrom.value = ''
    const vipText = data?.node?.node_ip ? `（${data.node.node_ip}）` : ''
    toast(true, `节点「${name}」${vipText}已创建，正在接入本机…`)
    await activateAndConnect(nodeId, data?.tenant_id)
  } catch (e) {
    if (isDeploymentConflict(e)) {
      await resolveMachine()
      toast(false, '已有节点最近 3 分钟内仍在线，不能重复部署。')
      return
    }
    toast(false, errorMessage(e))
  } finally {
    busy.value = false
  }
}

function parseConnectSteps(raw: unknown): ConnectStepView[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((s) => ({
      id: typeof s.id === 'string' ? s.id : undefined,
      name: String(s.name || s.id || ''),
      state: String(s.state || 'pending')
    }))
    .filter((s) => s.name !== '')
}

async function pollUntilOnline(maxAttempts = 10, intervalMs = 1500): Promise<boolean> {
  const gen = ++pollGeneration
  waitingOnline.value = true
  onlineTimedOut.value = false
  try {
    for (let i = 0; i < maxAttempts; i += 1) {
      if (unmounted || gen !== pollGeneration) return false
      const online = await checkDeviceOnline(expectedNodeId)
      if (unmounted || gen !== pollGeneration) return false
      if (online) {
        onlineVerified.value = true
        connectInProgress.value = false
        connectFailed.value = false
        toast(true, '目标节点已在本机运行')
        step.value = 5
        if (props.embedded) {
          emit('completed')
        }
        await store.refreshAll().catch(() => undefined)
        return true
      }
      if (i < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs))
      }
    }
    if (!unmounted && gen === pollGeneration) {
      onlineTimedOut.value = true
      toast(false, '连接已启动，但尚未检测到节点在线。请检查网络后重新检查状态或重试接入。')
    }
    return false
  } finally {
    if (gen === pollGeneration) {
      waitingOnline.value = false
    }
  }
}

async function checkOnlineNow() {
  if (waitingOnline.value || connecting.value) return
  msg.value = ''
  await pollUntilOnline(4, 1000)
}

async function onConnect() {
  if (connecting.value || waitingOnline.value) return
  cancelPolling()
  busy.value = true
  connecting.value = true
  connectFailed.value = false
  connectInProgress.value = false
  onlineVerified.value = false
  onlineTimedOut.value = false
  connectStage.value = ''
  connectSteps.value = []
  msg.value = ''
  try {
    const res = await localHttp.post('/config/connect', {}, { timeout: 180000 })
    const body = res.data as {
      success?: boolean
      stage?: string
      message?: string
      steps?: unknown
    }
    connectSteps.value = parseConnectSteps(body.steps)
    connectStage.value = body.stage || ''
    if (body.success !== false) {
      toast(true, body.message || '连接已启动，正在确认实际在线状态…')
      await pollUntilOnline()
    } else {
      connectFailed.value = true
      toast(false, body.message || '接入尚未完成')
    }
  } catch (e) {
    const axiosErr = e instanceof AxiosError ? e : null
    const status = axiosErr?.response?.status
    const body = (axiosErr?.response?.data ?? {}) as {
      code?: string
      need_login?: boolean
      stage?: string
      message?: string
      steps?: unknown
    }
    const parsedSteps = parseConnectSteps(body.steps)
    if (parsedSteps.length) {
      connectSteps.value = parsedSteps
    }
    connectStage.value = body.stage || ''

    if (status === 401 || body.code === 'need_login' || body.need_login === true) {
      logged.value = false
      authStore.syncFromLocalSession({ logged_in: false })
      step.value = 2
      toast(false, body.message || '登录已失效，请重新登录')
      return
    }

    // 409 operation_in_progress 或请求超时：先核对本机真实状态，避免盲目重复提交
    if (status === 409 || body.code === 'operation_in_progress' || axiosErr?.code === 'ECONNABORTED') {
      connectInProgress.value = true
      const alreadyOnline = await checkDeviceOnline(expectedNodeId)
      if (alreadyOnline) {
        onlineVerified.value = true
        connectInProgress.value = false
        toast(true, '检测到目标节点已在本机运行')
        step.value = 5
        if (props.embedded) {
          emit('completed')
        }
        await store.refreshAll().catch(() => undefined)
        return
      }
      toast(false, body.message || '接入操作正在进行或响应超时，请先检查本机状态后再决定是否重试。')
      return
    }

    connectFailed.value = true
    toast(false, body.message || errorMessage(e))
  } finally {
    connecting.value = false
    busy.value = false
  }
}

watch(
  () => [authStore.isAuthenticated, authStore.user?.email || ''] as const,
  ([isAuth, curEmail], [prevAuth, prevEmail]) => {
    if (prevAuth && !isAuth) {
      logged.value = false
      email.value = ''
      resetAccountScopedState()
      step.value = 2
      return
    }
    if (isAuth && prevEmail && curEmail && prevEmail !== curEmail) {
      email.value = curEmail
      resetAccountScopedState()
      if (step.value >= 3) {
        step.value = 3
        resolveMachine().catch(() => undefined)
      }
    }
  }
)

onMounted(async () => {
  await refreshSession()
  if (lookup.signal.aborted) return
  if (logged.value) {
    step.value = 3
    await resolveMachine()
  } else {
    step.value = 2
  }
})

onUnmounted(() => {
  unmounted = true
  lookup.abort()
  cancelPolling()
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
.picker-card {
  padding: 12px;
  border: 1px solid var(--line, var(--color-border, #e5e7eb));
  border-radius: 10px;
  background: var(--color-bg-card, #ffffff);
}
.picker-card--disabled {
  opacity: 0.72;
  background: var(--color-bg-subtle, #f8fafc);
}
.deploy-key-input :deep(.q-field__control:before) {
  border-color: #94a3b8;
}
.deploy-key-input :deep(.q-field__control:hover:before) {
  border-color: #475569;
}
</style>
