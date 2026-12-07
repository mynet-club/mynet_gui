<template>
  <div class="ui-page-shell local-home">
    <AppPageHeader
      title="本机状态"
      subtitle="查看本机隧道连接状态、虚拟 IP 与核心网络能力摘要"
      :badge="driverLabel"
      badge-tone="brand"
    />

    <AppNoticeBanner
      v-if="cmd.message.value"
      :tone="cmd.ok.value ? 'ok' : 'err'"
      :message="cmd.message.value"
      :dismissible="true"
      @dismiss="cmd.message.value = ''"
    />

    <!-- 第一层：连接主控条（Hero Status Strip） -->
    <section class="ui-card ui-hero-strip local-home__hero">
      <div class="ui-hero-strip__left">
        <div class="ui-hero-icon" :class="heroIconClass">
          <q-icon :name="running ? 'wifi_tethering' : 'portable_wifi_off'" size="22px" />
        </div>
        <div class="local-home__hero-text">
          <div class="ui-hero-title">
            <span>{{ headline }}</span>
            <span class="ui-pill" :class="statePillClass">
              <span class="ui-dot" :class="stateDotClass" />
              {{ nodeState }}
            </span>
          </div>
          <div class="ui-hero-meta">
            <span>{{ displayName }}</span>
            <template v-if="status.overlay_ip">
              <span>·</span>
              <button
                type="button"
                class="local-home__ip-btn ui-mono"
                title="点击复制虚拟 IP"
                @click="copyOverlayIp"
              >
                <span>{{ status.overlay_ip }}</span>
                <q-icon :name="ipCopied ? 'check' : 'content_copy'" size="12px" />
              </button>
            </template>
            <template v-if="sessionZone !== '—'">
              <span>·</span>
              <span>{{ sessionZone }}</span>
            </template>
            <template v-if="uptimeText !== '—'">
              <span>·</span>
              <span>已运行 {{ uptimeText }}</span>
            </template>
          </div>
          <div
            v-if="showHeroDetail"
            class="local-home__hero-detail"
            :class="stateTone === 'error' ? 'is-err' : 'is-warn'"
          >
            {{ detail }}
          </div>
        </div>
      </div>

      <div class="ui-hero-strip__right local-home__hero-actions">
        <button
          v-if="showStart"
          type="button"
          class="ui-btn ui-btn--primary"
          :disabled="cmd.busy.value"
          @click="onStart"
        >
          <q-spinner v-if="cmd.busy.value" size="14px" color="white" />
          <q-icon v-else name="play_arrow" size="17px" />
          <span>启动连接</span>
        </button>
        <button
          v-if="showStop"
          type="button"
          class="ui-btn ui-btn--danger-ghost"
          :disabled="cmd.busy.value"
          @click="showStopConfirm = true"
        >
          <q-icon name="stop" size="16px" />
          <span>停止连接</span>
        </button>
        <button
          v-if="showStop"
          type="button"
          class="ui-btn ui-btn--outline"
          :disabled="cmd.busy.value"
          @click="showRestartConfirm = true"
        >
          <q-icon name="refresh" size="16px" />
          <span>重启</span>
        </button>
        <button
          v-if="showFix"
          type="button"
          class="ui-btn ui-btn--outline"
          :disabled="cmd.busy.value"
          @click="onFixRoutes"
        >
          <q-icon name="build" size="15px" />
          <span>修复路由</span>
        </button>
        <router-link
          v-if="showWizard"
          to="/local/onboarding"
          class="ui-btn ui-btn--primary"
        >
          <q-icon name="auto_fix_high" size="15px" />
          <span>配置向导</span>
        </router-link>
      </div>
    </section>

    <!-- 第二层：4 张能力与状态概览卡（2x2 平铺布局） -->
    <div class="local-home__grid">
      <section class="ui-card local-home__cap">
        <div class="local-home__cap-body">
          <div class="local-home__cap-head">
            <div class="local-home__cap-title-wrap">
              <q-icon name="public" size="18px" class="local-home__cap-icon" />
              <span class="local-home__cap-title">域名加速</span>
            </div>
            <span class="ui-pill" :class="pillClassFor(accelTone)">{{ accelLabel }}</span>
          </div>
          <div class="local-home__cap-primary">{{ accelExitName }}</div>
          <div class="local-home__cap-sub">{{ accelDetail }}</div>
        </div>
        <div class="local-home__cap-foot">
          <router-link to="/local/acceleration/proxy" class="local-home__cap-link">
            <span>配置域名加速</span>
            <q-icon name="chevron_right" size="16px" />
          </router-link>
        </div>
      </section>

      <section class="ui-card local-home__cap">
        <div class="local-home__cap-body">
          <div class="local-home__cap-head">
            <div class="local-home__cap-title-wrap">
              <q-icon name="alt_route" size="18px" class="local-home__cap-icon" />
              <span class="local-home__cap-title">互通与流量</span>
            </div>
            <span class="ui-pill" :class="status.routes_ok ? 'ui-pill--ok' : 'ui-pill--warn'">
              {{ status.routes_ok ? '路由正常' : '路由未就绪' }}
            </span>
          </div>
          <div class="local-home__metrics">
            <div>
              <div class="local-home__metric-label">对端可达</div>
              <div class="local-home__metric-val ui-mono">{{ peerSummary }}</div>
            </div>
            <div>
              <div class="local-home__metric-label">收 / 发流量</div>
              <div class="local-home__metric-val ui-mono">{{ traffic }}</div>
            </div>
          </div>
          <div class="local-home__cap-sub">
            {{ status.tun_iface ? `虚拟网卡 ${status.tun_iface}` : '虚拟网卡未分配' }}
          </div>
        </div>
        <div class="local-home__cap-foot">
          <router-link to="/local/network" class="local-home__cap-link">
            <span>查看节点路由</span>
            <q-icon name="chevron_right" size="16px" />
          </router-link>
        </div>
      </section>

      <section class="ui-card local-home__cap">
        <div class="local-home__cap-body">
          <div class="local-home__cap-head">
            <div class="local-home__cap-title-wrap">
              <q-icon name="hub" size="18px" class="local-home__cap-icon" />
              <span class="local-home__cap-title">个人加密中转</span>
            </div>
            <span class="ui-pill" :class="pillClassFor(relayCard.tone)">{{ relayCard.badge }}</span>
          </div>
          <div class="local-home__cap-primary">{{ relayCard.primary }}</div>
          <div class="local-home__cap-sub">{{ relayCard.sub }}</div>
        </div>
        <div class="local-home__cap-foot">
          <router-link to="/cloud/utc/nodes" class="local-home__cap-link">
            <span>管理加密中转</span>
            <q-icon name="chevron_right" size="16px" />
          </router-link>
        </div>
      </section>

      <section class="ui-card local-home__cap">
        <div class="local-home__cap-body">
          <div class="local-home__cap-head">
            <div class="local-home__cap-title-wrap">
              <q-icon name="smart_toy" size="18px" class="local-home__cap-icon" />
              <span class="local-home__cap-title">智能助手配置</span>
            </div>
            <span class="ui-pill" :class="byokConfigured ? 'ui-pill--ok' : 'ui-pill--muted'">
              <span class="ui-dot" :class="byokConfigured ? 'ui-dot--ok' : 'ui-dot--muted'" />
              {{ byokConfigured ? '已配置' : '未配置' }}
            </span>
          </div>
          <div class="local-home__cap-primary">
            {{ byokConfigured ? byokModelText : '未配置本机 AI 模型' }}
          </div>
          <div class="local-home__cap-sub">
            <template v-if="byokConfigured">
              累计消耗 <strong class="ui-mono">{{ formatTokenCount(byokUsage.totalTokens) }}</strong> Tokens
              <template v-if="byokUsage.requests > 0">
                （{{ byokUsage.requests }} 次对话）
              </template>
              · 重新配置将清零统计
            </template>
            <template v-else>
              API Key 仅保存在本机浏览器，配置后即可使用本机 AI 助手并统计 Token 用量
            </template>
          </div>
        </div>
        <div class="local-home__cap-foot">
          <button type="button" class="local-home__cap-btn" @click="byokConfigOpen = true">
            <span>{{ byokConfigured ? '重新配置' : '去配置' }}</span>
            <q-icon name="chevron_right" size="16px" />
          </button>
        </div>
      </section>
    </div>

    <ByokConfigDialog v-model="byokConfigOpen" @saved="refreshByokState" />

    <AppConfirmDialog
      v-model="showStopConfirm"
      title="停止网络连接？"
      message="停止后本机将无法访问 MyNet 网络，直到再次启动连接。"
      confirm-text="确认停止"
      :danger="true"
      :loading="cmd.busy.value"
      @confirm="confirmStop"
    />

    <AppConfirmDialog
      v-model="showRestartConfirm"
      title="重启网络连接？"
      message="连接会短暂中断，正在使用这台设备的会话可能需要重连。"
      confirm-text="确认重启"
      :danger="false"
      :loading="cmd.busy.value"
      @confirm="confirmRestart"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useQuasar } from 'quasar'
import { formatExitNodeDetail, formatExitNodeLine } from '../../utils/exitProbe'
import { useExperienceStore } from '../../stores/experience'
import { localGatewayApi, LocalApiError } from '../../services/local/localApi'
import { useLocalCommand } from '../../composables/useLocalCommand'
import { tokenManager } from '../../utils/tokenManager'
import {
  personalRelayService,
  type PersonalRelayItem,
  type PersonalRelayVisibility,
} from '../../services/utc/personalRelayService'
import type { LocalNodeStatus, LocalPeer } from '../../types/local'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppNoticeBanner from '../../components/ui/AppNoticeBanner.vue'
import AppConfirmDialog from '../../components/ui/AppConfirmDialog.vue'
import ByokConfigDialog from '../../components/ai/ByokConfigDialog.vue'
import {
  BYOK_UPDATED_EVENT,
  formatTokenCount,
  getProviderPreset,
  isByokConfigured,
  loadByokConfig,
  loadByokTokenUsage,
} from '../../services/ai/byokChat'

const store = useExperienceStore()
const $q = useQuasar()
const cmd = useLocalCommand()

const status = ref<LocalNodeStatus>({})
const identityName = ref('')
const personalRelays = ref<PersonalRelayItem[]>([])
const relayLoaded = ref(false)
const ipCopied = ref(false)
const showStopConfirm = ref(false)
const showRestartConfirm = ref(false)
const byokConfigOpen = ref(false)
const byokConfig = ref(loadByokConfig())
const byokUsage = ref(loadByokTokenUsage())
let copyTimer: ReturnType<typeof setTimeout> | null = null

const byokConfigured = computed(() => isByokConfigured(byokConfig.value))
const byokModelText = computed(() => {
  const preset = getProviderPreset(byokConfig.value.provider)
  return `${preset.label} · ${byokConfig.value.model}`
})

function refreshByokState() {
  byokConfig.value = loadByokConfig()
  byokUsage.value = loadByokTokenUsage()
}

const nodeState = computed(() => String(status.value.state || store.experience?.node?.state || '—'))
const running = computed(() => nodeState.value === 'RUNNING' || status.value.tun_up === true)
const showStart = computed(() => !running.value && nodeState.value !== 'UNAVAILABLE')
const showStop = computed(() => running.value)
const showFix = computed(() => nodeState.value === 'DEGRADED' || status.value.routes_ok === false)
const showWizard = computed(() => {
  const s = store.experience?.state
  return s === 'NEEDS_LOGIN' || s === 'NEEDS_CONFIGURATION' || s === 'NEEDS_INSTALL'
})

const headline = computed(() => {
  const map: Record<string, string> = {
    RUNNING: '已连接',
    DEGRADED: '降级运行',
    FAILED: '连接异常',
    INSTALLED: '已安装',
    CONFIGURED: '已配置',
    UNINSTALLED: '未安装',
    STOPPED: '已停止',
  }
  return map[nodeState.value] || nodeState.value
})

const detail = computed(() => status.value.one_line || status.value.detail || '')
const stateTone = computed<'ok' | 'warn' | 'error' | 'default'>(() => {
  if (nodeState.value === 'RUNNING') return 'ok'
  if (nodeState.value === 'DEGRADED') return 'warn'
  if (nodeState.value === 'FAILED') return 'error'
  return 'default'
})
const showHeroDetail = computed(
  () => detail.value !== '' && (stateTone.value === 'warn' || stateTone.value === 'error'),
)

const heroIconClass = computed(() => {
  if (stateTone.value === 'ok') return 'ui-hero-icon--ok'
  if (stateTone.value === 'warn' || stateTone.value === 'error') return 'ui-hero-icon--muted'
  return 'ui-hero-icon--brand'
})

const statePillClass = computed(() => pillClassFor(stateTone.value))
const stateDotClass = computed(() => {
  if (stateTone.value === 'ok') return 'ui-dot--ok'
  if (stateTone.value === 'warn') return 'ui-dot--warn'
  if (stateTone.value === 'error') return 'ui-dot--err'
  return 'ui-dot--muted'
})

function pillClassFor(tone: 'ok' | 'warn' | 'error' | 'default'): string {
  if (tone === 'ok') return 'ui-pill--ok'
  if (tone === 'warn') return 'ui-pill--warn'
  if (tone === 'error') return 'ui-pill--err'
  return 'ui-pill--muted'
}

const accelView = computed(() => {
  const a = store.acceleration
  const life = a?.lifecycle
  const msg = a?.message || ''
  const exitName = formatExitNodeLine(a?.runtime?.exit_probe) || a?.exit_label || a?.exit_peer || ''
  const exitDetail = formatExitNodeDetail(a?.runtime?.exit_probe)
  if (life === 'degraded') {
    return {
      label: '已中断',
      tone: 'warn' as const,
      exit: exitName || '出口连接异常',
      detail: msg || 'DNS 已被外部更改',
    }
  }
  if (life === 'active') {
    return {
      label: '运行中',
      tone: 'ok' as const,
      exit: exitName || '已启用加速出口',
      detail: msg || exitDetail || '本机 DNS 加速生效中',
    }
  }
  if (life === 'waiting_tunnel') {
    return {
      label: '已暂停',
      tone: 'warn' as const,
      exit: exitName || '等待隧道恢复',
      detail: msg || '等待隧道连接建立',
    }
  }
  return {
    label: '未开启',
    tone: 'default' as const,
    exit: exitName || '未选择出口',
    detail: msg || '开启后可按规则经指定出口节点加速访问',
  }
})
const accelLabel = computed(() => accelView.value.label)
const accelTone = computed(() => accelView.value.tone)
const accelExitName = computed(() => accelView.value.exit)
const accelDetail = computed(() => accelView.value.detail)

const peers = computed<LocalPeer[]>(() => status.value.peers || [])
const peerSummary = computed(() => {
  const total = status.value.peers_total
  const routed = status.value.peers_routed
  if (typeof total === 'number' && total >= 0) {
    return `${routed ?? 0} / ${total}`
  }
  const list = peers.value.filter((p) => !p.is_self && p.node_id)
  const ok = list.filter((p) => p.routed).length
  return list.length ? `${ok} / ${list.length}` : '0'
})

const traffic = computed(() => {
  const fmt = (n?: number) => {
    if (!n) return '0 B'
    if (n > 1 << 20) return (n / (1 << 20)).toFixed(1) + ' MB'
    if (n > 1 << 10) return (n / (1 << 10)).toFixed(1) + ' KB'
    return n + ' B'
  }
  return `${fmt(status.value.rx_bytes)} / ${fmt(status.value.tx_bytes)}`
})

const VISIBILITY_LABEL: Record<PersonalRelayVisibility, string> = {
  private: '仅自己',
  friends: '自己 + 好友',
  public: '公开共享',
}

const relayCard = computed(() => {
  const myNodeId = status.value.node_id ? String(status.value.node_id) : ''
  const mine = myNodeId
    ? personalRelays.value.find((item) => item.node_id !== null && String(item.node_id) === myNodeId)
    : undefined

  if (mine) {
    const scopeText = VISIBILITY_LABEL[mine.visibility] || mine.visibility
    if (mine.enabled) {
      return {
        badge: '运行中',
        tone: 'ok' as const,
        primary: `${scopeText} · 上限 ${mine.bandwidth_mbps} Mbps`,
        sub: mine.visibility === 'public'
          ? '已加入公共池，仅转发密文并按折算系数累积激励'
          : '仅转发端到端密文，绝不从本机访问公网网站',
      }
    }
    return {
      badge: '已暂停',
      tone: 'warn' as const,
      primary: `${scopeText} · 已暂停`,
      sub: '可前往网络加速页随时重新启用本机加密中转',
    }
  }

  const activeOthers = personalRelays.value.filter((item) => item.enabled).length
  if (relayLoaded.value && activeOthers > 0) {
    return {
      badge: '本机未开启',
      tone: 'default' as const,
      primary: `账号下已有 ${activeOthers} 台在线中转`,
      sub: '本机亦可开启加密中转，仅转发密文，无出口合规风险',
    }
  }

  return {
    badge: '未开启',
    tone: 'default' as const,
    primary: '未加入中转池',
    sub: '仅做节点间端到端密文转发，公开共享可赚取加速额度',
  }
})

const displayName = computed(() => {
  const w = store.experience?.wizard as { node_name?: string } | undefined
  return w?.node_name || identityName.value || '未命名节点'
})

const driverLabel = computed(() => {
  const d = String((status.value as { driver?: string }).driver || 'gnb')
  return d === 'wireguard' ? 'WireGuard' : 'OpenGNB'
})

const uptimeText = computed(() => {
  const n = store.experience?.node as Record<string, unknown> | undefined
  const s = Number(n?.uptime_sec || 0)
  if (!s) return '—'
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h} 小时 ${m} 分` : `${m} 分`
})

const sessionZone = computed(() => {
  const w = store.experience?.wizard as Record<string, unknown> | undefined
  return String(w?.tenant_name || '—')
})

const drv = computed(() => (status.value.driver === 'wireguard' ? 'wireguard' : 'gnb'))

async function copyOverlayIp() {
  const ip = status.value.overlay_ip
  if (!ip) return
  try {
    await navigator.clipboard.writeText(ip)
    ipCopied.value = true
    $q.notify({ type: 'positive', message: `已复制虚拟 IP：${ip}`, timeout: 1500 })
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      ipCopied.value = false
      copyTimer = null
    }, 1800)
  } catch {
    $q.notify({ type: 'warning', message: '复制失败，请手动复制', timeout: 1500 })
  }
}

async function loadPersonalRelays() {
  if (!tokenManager.getAccessToken()) return
  try {
    const res = await personalRelayService.list()
    personalRelays.value = res.items || []
    relayLoaded.value = true
  } catch {
    // 离线或未登录时静默保持默认态
  }
}

async function load() {
  try {
    const { localHttp } = await import('../../services/local/localApi')
    const idn = await localHttp.get('/config/identity')
    identityName.value = String((idn.data as { data?: { node_name?: string } })?.data?.node_name || '')
  } catch { /* optional */ }
  try {
    status.value = await localGatewayApi.getNodeStatus()
  } catch (e) {
    if (e instanceof LocalApiError) store.error = e
  }
  store.refreshAcceleration().catch(() => undefined)
  loadPersonalRelays().catch(() => undefined)
}

async function afterAction() {
  await load()
  store.refreshExperience().catch(() => undefined)
}

function onStart() {
  cmd.run(['service', 'start', drv.value], '启动').then(afterAction)
}

async function confirmStop() {
  showStopConfirm.value = false
  await cmd.run(['service', 'stop', drv.value], '停止')
  await afterAction()
}

async function confirmRestart() {
  showRestartConfirm.value = false
  await cmd.run(['service', 'restart', drv.value], '重启')
  await afterAction()
}

function onFixRoutes() {
  cmd.run(['apply', '--auto'], '修复路由').then(afterAction)
}

onMounted(() => {
  store.refreshAll().catch(() => undefined)
  void load()
  refreshByokState()
  window.addEventListener(BYOK_UPDATED_EVENT, refreshByokState)
})

onBeforeUnmount(() => {
  if (copyTimer) clearTimeout(copyTimer)
  window.removeEventListener(BYOK_UPDATED_EVENT, refreshByokState)
})
</script>

<style lang="scss" scoped>
.local-home__hero-text {
  min-width: 0;
}

.local-home__ip-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 7px;
  border-radius: 6px;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-bg-canvas);
  color: var(--ui-text-primary);
  font-size: 12px;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;

  &:hover {
    border-color: var(--ui-accent);
    background: var(--ui-accent-soft);
    color: var(--ui-accent);
  }
}

.local-home__hero-detail {
  margin-top: 5px;
  font-size: 12.5px;

  &.is-warn { color: var(--ui-warn-text); }
  &.is-err { color: var(--ui-err-text); }
}

.local-home__hero-actions {
  gap: 8px;
}

.local-home__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.local-home__cap {
  margin-bottom: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  overflow: hidden;
}

.local-home__cap-body {
  padding: 16px 18px;
}

.local-home__cap-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.local-home__cap-title-wrap {
  display: flex;
  align-items: center;
  gap: 7px;
}

.local-home__cap-icon {
  color: var(--ui-accent);
}

.local-home__cap-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.local-home__cap-primary {
  margin-top: 14px;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--ui-text-primary);
}

.local-home__cap-sub {
  margin-top: 6px;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--ui-text-muted);
}

.local-home__metrics {
  margin-top: 14px;
  display: flex;
  gap: 20px;
}

.local-home__metric-label {
  font-size: 11.5px;
  color: var(--ui-text-muted);
}

.local-home__metric-val {
  margin-top: 2px;
  font-size: 15px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.local-home__cap-foot {
  padding: 10px 18px;
  border-top: 1px solid var(--ui-border-subtle);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
}

.local-home__cap-link,
.local-home__cap-btn {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0;
  border: none;
  background: transparent;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-accent);
  text-decoration: none;
  cursor: pointer;

  &:hover {
    color: var(--ui-accent-hover);
  }
}

@media (max-width: 820px) {
  .local-home__grid {
    grid-template-columns: 1fr;
  }
}
</style>
