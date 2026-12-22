<template>
  <div class="ui-page-shell local-settings">
    <AppPageHeader
      title="系统配置"
      subtitle="配置本机归属网关域名、设备运行形态与底层驱动只读参数"
    >
      <template #actions>
        <div class="ui-segmented" role="tablist">
          <button
            type="button"
            role="tab"
            :class="{ 'is-active': tab === 'node' }"
            @click="tab = 'node'"
          >
            网关与节点
          </button>
          <button
            type="button"
            role="tab"
            :class="{ 'is-active': tab === 'form' }"
            @click="tab = 'form'"
          >
            运行形态
          </button>
          <button
            type="button"
            role="tab"
            :class="{ 'is-active': tab === 'driver' }"
            @click="tab = 'driver'"
          >
            驱动配置
          </button>
        </div>
      </template>
    </AppPageHeader>

    <AppNoticeBanner
      v-if="cmd.message.value"
      :tone="cmd.ok.value ? 'ok' : 'err'"
      :message="cmd.message.value"
      :dismissible="true"
      @dismiss="cmd.message.value = ''"
    />

    <!-- 网关与节点 -->
    <template v-if="tab === 'node'">
      <AppNoticeBanner
        v-if="isGatewayLockedByEnv"
        tone="warn"
        message="当前网关由启动环境锁定，页面暂不可修改"
        :detail="`运行中的 mynetd 正由环境变量 MYNET_GATEWAYS（${gwConfig.host || gwConfig.gateway}）接管；移除该环境变量并重启服务后即可修改。`"
      />

      <AppSettingGroup
        title="网关域名"
        description="本机管理页运行在 127.0.0.1:8096，实际归属网络区由这里配置的网关二级域名决定"
      >
        <AppSettingRow
          label="网关域名"
          hint="直接填写域名（如 gw.mynet.club），程序自动补全 wss:// 与中继路径"
        >
          <div class="local-settings__gw-field">
            <input
              v-model="gatewayInput"
              type="text"
              class="local-settings__input ui-mono"
              placeholder="gw.mynet.club"
              :disabled="gwSaving || isGatewayLockedByEnv"
              @keyup.enter="onSaveGateway"
            />
            <div v-if="gwMsg" class="local-settings__gw-msg" :class="gwOk ? 'is-ok' : 'is-err'">
              {{ gwMsg }}
            </div>
          </div>
          <template #action>
            <button
              type="button"
              class="ui-btn ui-btn--ghost ui-btn--sm"
              :disabled="gwSaving || isGatewayLockedByEnv || normalizedInputHost === (gwConfig.default_host || 'gw.mynet.club')"
              @click="onResetDefaultGateway"
            >
              恢复默认
            </button>
            <button
              type="button"
              class="ui-btn ui-btn--sm"
              :class="isGatewayDirty && !isGatewayLockedByEnv ? 'ui-btn--primary' : 'ui-btn--outline'"
              :disabled="gwSaving || isGatewayLockedByEnv || !isGatewayDirty || !gatewayInput.trim()"
              @click="onSaveGateway"
            >
              <q-spinner v-if="gwSaving" size="13px" />
              <span>{{ gwJustSaved ? '已保存' : '保存网关' }}</span>
            </button>
          </template>
        </AppSettingRow>

        <GatewayProxyGuide :gateway-origin="proxyZone?.gateway_origin" :zone-name="proxyZone?.name" class="q-px-lg q-pb-md" />

        <AppSettingRow label="当前识别网络区">
          <span v-if="gwZoneLoading" class="local-settings__muted">识别中…</span>
          <span v-else-if="gwZoneLabel" class="ui-pill ui-pill--brand">{{ gwZoneLabel }}</span>
          <span v-else class="local-settings__muted">未识别（请检查网关域名或网络连接）</span>
        </AppSettingRow>

        <AppSettingRow label="完整网关地址">
          <span class="ui-mono local-settings__val">{{ gwConfig.gateway || '—' }}</span>
        </AppSettingRow>

        <AppSettingRow label="配置来源">
          <span class="local-settings__val">{{ gatewaySourceLabel }}</span>
        </AppSettingRow>
      </AppSettingGroup>

      <AppSettingGroup
        title="当前节点身份"
        description="切换节点或维护本机密钥请前往「节点配置」页"
      >
        <template #headerAction>
          <router-link to="/local/node" class="ui-btn ui-btn--outline ui-btn--sm">
            前往节点配置
          </router-link>
        </template>

        <AppSettingRow label="节点名称">
          <span class="local-settings__val">{{ identity.node_name || '—' }}</span>
        </AppSettingRow>
        <AppSettingRow label="节点 ID">
          <span class="ui-mono local-settings__val">{{ identity.node_id || '—' }}</span>
        </AppSettingRow>
        <AppSettingRow label="所属网络区">
          <span class="local-settings__val">{{ identity.tenant_name || '—' }}</span>
        </AppSettingRow>
        <AppSettingRow label="绑定账号">
          <span class="local-settings__val">{{ identity.user_email || '—' }}</span>
        </AppSettingRow>
      </AppSettingGroup>
    </template>

    <!-- 运行形态 -->
    <template v-else-if="tab === 'form'">
      <AppSettingGroup
        title="运行形态"
        description="PC 模式仅加速本机应用；GW 模式作为网关为下游设备提供分流"
      >
        <AppSettingRow
          label="目标形态"
          :hint="`当前生效：${currentForm === 'gw' ? 'GW（下游分流）' : 'PC（本机加速）'}`"
        >
          <div class="ui-segmented">
            <button
              type="button"
              :class="{ 'is-active': form === 'pc' }"
              :disabled="cmd.busy.value"
              @click="form = 'pc'"
            >
              PC · 本机加速
            </button>
            <button
              type="button"
              :class="{ 'is-active': form === 'gw' }"
              :disabled="cmd.busy.value"
              @click="form = 'gw'"
            >
              GW · 下游分流
            </button>
          </div>
          <template #action>
            <button
              type="button"
              class="ui-btn ui-btn--primary ui-btn--sm"
              :disabled="cmd.busy.value || !form || form === currentForm"
              @click="showFormConfirm = true"
            >
              切换形态
            </button>
          </template>
        </AppSettingRow>
      </AppSettingGroup>
    </template>

    <!-- 驱动配置（只读） -->
    <template v-else>
      <AppSettingGroup
        title="驱动配置（只读）"
        description="展示底层隧道驱动生效的配置文件原文"
      >
        <template #headerAction>
          <div class="ui-segmented">
            <button
              type="button"
              :class="{ 'is-active': drvTab === 'gnb' }"
              @click="drvTab = 'gnb'"
            >
              gnb
            </button>
            <button
              type="button"
              :class="{ 'is-active': drvTab === 'wireguard' }"
              @click="drvTab = 'wireguard'"
            >
              wireguard
            </button>
          </div>
        </template>

        <template v-if="drvTab === 'gnb'">
          <AppSettingRow label="驱动目录">
            <span class="ui-mono local-settings__val">{{ runtime.gnb_conf || '—' }}</span>
          </AppSettingRow>
          <AppSettingRow label="拓扑规模">
            <span class="local-settings__val">
              对端 {{ runtime.peer_count ?? '—' }} · 网段 {{ runtime.network_count ?? '—' }} · endpoint {{ runtime.endpoint_count ?? '—' }}
            </span>
            <template #action>
              <button
                type="button"
                class="ui-btn ui-btn--ghost ui-btn--sm"
                @click="expandDrv = !expandDrv"
              >
                {{ expandDrv ? '收起原文' : '展开全部' }}
              </button>
            </template>
          </AppSettingRow>
          <div class="local-settings__conf-list">
            <div class="local-settings__conf-item">
              <div class="local-settings__conf-name ui-mono">node.conf</div>
              <pre class="local-settings__raw ui-mono" :class="{ 'is-collapsed': !expandDrv }">{{ runtime.node_conf || '—' }}</pre>
            </div>
            <div class="local-settings__conf-item">
              <div class="local-settings__conf-name ui-mono">address.conf</div>
              <pre class="local-settings__raw ui-mono" :class="{ 'is-collapsed': !expandDrv }">{{ runtime.address_conf || '—' }}</pre>
            </div>
            <div class="local-settings__conf-item">
              <div class="local-settings__conf-name ui-mono">route.conf</div>
              <pre class="local-settings__raw ui-mono" :class="{ 'is-collapsed': !expandDrv }">{{ runtime.route_conf || '—' }}</pre>
            </div>
          </div>
        </template>

        <template v-else>
          <div v-if="runtime.wg_conf" class="local-settings__conf-list">
            <div class="local-settings__conf-item">
              <div class="local-settings__conf-name ui-mono">wg.conf</div>
              <pre class="local-settings__raw ui-mono">{{ runtime.wg_conf }}</pre>
            </div>
          </div>
          <div v-else class="local-settings__empty">
            当前未使用 WireGuard（驱动 {{ identity.driver || 'gnb' }}），无 wg.conf。
          </div>
        </template>
      </AppSettingGroup>
    </template>

    <AppConfirmDialog
      v-model="showFormConfirm"
      title="切换运行形态？"
      :message="`将切换到 ${form === 'pc' ? 'PC（本机加速）' : 'GW（下游分流）'}。切换会释放旧形态资源并重新应用配置。`"
      confirm-text="确认切换"
      :danger="false"
      :loading="cmd.busy.value"
      @confirm="confirmFormSwitch"
    />
  </div>
</template>

<script setup lang="ts">
import GatewayProxyGuide from 'src/components/mynet/GatewayProxyGuide.vue'
import { errorMessage } from '../../utils/feedback'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useExperienceStore } from '../../stores/experience'
import { useQuasar } from 'quasar'
import { localApi, localGatewayApi } from '../../services/local/localApi'
import { useLocalCommand } from '../../composables/useLocalCommand'
import type { ZoneContext } from '../../types'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppSettingGroup from '../../components/ui/AppSettingGroup.vue'
import AppSettingRow from '../../components/ui/AppSettingRow.vue'
import AppNoticeBanner from '../../components/ui/AppNoticeBanner.vue'
import AppConfirmDialog from '../../components/ui/AppConfirmDialog.vue'

const $q = useQuasar()
const cmd = useLocalCommand()
const runtime = ref<Record<string, string | number>>({})
const store = useExperienceStore()
const identity = computed(() => store.identityInfo)
const form = ref('pc')
const currentForm = ref('pc')
const tab = ref<'node' | 'form' | 'driver'>('node')
const drvTab = ref<'gnb' | 'wireguard'>('gnb')
const expandDrv = ref(false)
const showFormConfirm = ref(false)

const gwConfig = ref({
  gateway: '',
  host: '',
  gateways: [] as string[],
  source: '',
  env_override: false,
  default_host: 'gw.mynet.club'
})
const gatewayInput = ref('')
const gwSaving = ref(false)
const gwJustSaved = ref(false)
const gwMsg = ref('')
const gwOk = ref(true)
const gwZoneLoading = ref(false)
const proxyZone = ref<ZoneContext | null>(null)
const gwZoneLabel = ref('')
let savedTimer: number | undefined

function normalizeHost(raw: string): string {
  const trimmed = raw.trim().toLowerCase()
  if (!trimmed) return ''
  try {
    const withProto = trimmed.includes('://') ? trimmed : `wss://${trimmed}`
    return new URL(withProto).host
  } catch {
    return trimmed.replace(/^https?:\/\/|^wss?:\/\//, '').split('/')[0] || ''
  }
}

const isGatewayLockedByEnv = computed(() => Boolean(gwConfig.value.env_override))
const normalizedInputHost = computed(() => normalizeHost(gatewayInput.value))
const normalizedCurrentHost = computed(() => normalizeHost(gwConfig.value.host || gwConfig.value.gateway))
const isGatewayDirty = computed(() => {
  if (!normalizedInputHost.value) return false
  return normalizedInputHost.value !== normalizedCurrentHost.value
})

const gatewaySourceLabel = computed(() => {
  const src = gwConfig.value.source
  if (src === 'gateways.json') return '用户配置（gateways.json）'
  if (src === 'env') return '启动默认（MYNET_GATEWAYS）'
  if (src === 'agent.json') return '机器默认（agent.json）'
  return src || '—'
})

async function loadGatewayZoneContext() {
  proxyZone.value = null
  gwZoneLoading.value = true
  try {
    const { localHttp } = await import('../../services/local/localApi')
    const res = await localHttp.get('/wizard/zone-context')
    const ctx = ((res as any)?.data?.data ?? (res as any)?.data ?? res) as ZoneContext | undefined
    if (ctx?.resolved) {
      proxyZone.value = ctx
      const name = ctx.name || (ctx.is_default_gateway ? '默认网络区' : '网络区')
      gwZoneLabel.value = ctx.gateway_host ? `${name}（${ctx.gateway_host}）` : name
    } else {
      gwZoneLabel.value = ''
    }
  } catch {
    gwZoneLabel.value = ''
  } finally {
    gwZoneLoading.value = false
  }
}

async function loadGatewayConfig() {
  try {
    const data = await store.readSetting('gateway', () => localApi.getGatewayConfig())
    gwConfig.value = data
    gatewayInput.value = data.host || data.default_host || 'gw.mynet.club'
  } catch {
    /* ignore */
  }
  await loadGatewayZoneContext()
}

async function onSaveGateway() {
  const val = gatewayInput.value.trim()
  if (!val || gwSaving.value || isGatewayLockedByEnv.value || !isGatewayDirty.value) return
  gwSaving.value = true
  gwMsg.value = ''
  gwJustSaved.value = false
  try {
    const data = await localApi.putGatewayConfig(val)
    store.invalidateSettings()
    gwConfig.value = data
    gatewayInput.value = data.host || val
    gwOk.value = true
    gwMsg.value = '网关已保存，已有节点长连接需重启 mynetd 后切换'
    gwJustSaved.value = true
    if (savedTimer) window.clearTimeout(savedTimer)
    savedTimer = window.setTimeout(() => { gwJustSaved.value = false }, 2500)
    $q.notify({ type: 'positive', message: '网关已保存，已有节点长连接需重启 mynetd 后切换', timeout: 2200 })
    await loadGatewayZoneContext()
  } catch (e) {
    gwOk.value = false
    gwMsg.value = errorMessage(e)
  } finally {
    gwSaving.value = false
  }
}

async function onResetDefaultGateway() {
  if (isGatewayLockedByEnv.value) return
  gatewayInput.value = gwConfig.value.default_host || 'gw.mynet.club'
  await onSaveGateway()
}

async function loadRuntime() {
  try {
    const { localHttp } = await import('../../services/local/localApi')
    const d = await store.readSetting('runtimeConfig', async () => {
      const res = await localHttp.get('/config/runtime')
      return (res.data as { data?: Record<string, string | number> })?.data
    })
    if (d) runtime.value = d
  } catch {
    runtime.value = {}
  }
}

watch(() => identity.value.driver, driver => {
  drvTab.value = driver === 'wireguard' ? 'wireguard' : 'gnb'
}, { immediate: true })

async function loadForm() {
  try {
    const r = await store.readSetting('form', () => localGatewayApi.runCommand(['config', 'form', '--json'], 10000))
    const data = JSON.parse(r.stdout || '{}') as { mode?: string }
    currentForm.value = data.mode || 'pc'
    form.value = currentForm.value
  } catch { /* keep default */ }
}

async function confirmFormSwitch() {
  showFormConfirm.value = false
  await cmd.run(['config', 'form', form.value], '切换形态', 60000)
  await Promise.all([store.refreshAll(), loadForm()])
}

onMounted(() => {
  loadGatewayConfig()
  loadForm()
  loadRuntime()
})

onUnmounted(() => {
  if (savedTimer) window.clearTimeout(savedTimer)
})
</script>

<style lang="scss" scoped>
.local-settings__gw-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.local-settings__input {
  width: 100%;
  max-width: 360px;
  height: 34px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-bg-surface);
  color: var(--ui-text-primary);
  font-size: 13px;
  outline: none;

  &:focus {
    border-color: var(--ui-accent);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.local-settings__gw-msg {
  font-size: 12px;

  &.is-ok { color: var(--ui-ok-text); }
  &.is-err { color: var(--ui-err-text); }
}

.local-settings__val {
  font-size: 13.5px;
  color: var(--ui-text-primary);
  word-break: break-all;
}

.local-settings__muted {
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.local-settings__conf-list {
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.local-settings__conf-name {
  font-size: 12px;
  font-weight: 700;
  color: var(--ui-text-secondary);
  margin-bottom: 6px;
}

.local-settings__raw {
  margin: 0;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  color: var(--ui-text-primary);
  font-size: 12px;
  line-height: 1.5;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;

  &.is-collapsed {
    max-height: 160px;
  }
}

.local-settings__empty {
  padding: 24px 20px;
  font-size: 13px;
  color: var(--ui-text-muted);
}
</style>
