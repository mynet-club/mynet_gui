<template>
  <div class="local-split">
    <div class="text-h5 q-mb-md">分流与 DNS</div>
    <MynetAsyncState :state="uiState" :error="err" @retry="load">
      <div class="row q-col-gutter-md">
        <div class="col-12 col-md-6">
          <MynetConfigCard title="分流策略">
            <MynetFieldRow label="启用"><q-toggle v-model="draft.enabled" :disable="busy" /></MynetFieldRow>
            <MynetFieldRow label="仅本机生效">
              <q-toggle v-model="draft.local_only" :disable="busy" />
            </MynetFieldRow>
            <MynetFieldRow label="角色">
              <q-select v-model="draft.role" :options="roleOptions" dense outlined emit-value map-options :disable="busy" />
            </MynetFieldRow>
            <MynetFieldRow label="区域">
              <q-select v-model="draft.region" :options="regionOptions" dense outlined emit-value map-options :disable="busy" />
            </MynetFieldRow>
            <MynetFieldRow label="策略">
              <q-select v-model="draft.policy" :options="policyOptions" dense outlined emit-value map-options :disable="busy" />
            </MynetFieldRow>
            <MynetFieldRow label="解算结果" help="由后端矩阵解算">
              <div class="mono text-body2">source={{ proxy?.split?.list_source || '—' }} · mode={{ proxy?.split?.match_mode || '—' }}</div>
            </MynetFieldRow>
          </MynetConfigCard>
        </div>

        <div class="col-12 col-md-6">
          <MynetConfigCard
            v-if="experience.isGateway"
            title="网关 DNS 接管"
            subtitle="默认开启接管并按智能分流解析，开箱即用"
          >
            <MynetFieldRow label="当前解析链路">
              <div class="mono text-body2">{{ gwDnsChainSummary }}</div>
            </MynetFieldRow>
            <MynetFieldRow label="接管模式">
              <q-select
                v-model="gwDnsDraft.mode"
                :options="gwDnsModeOptions"
                dense
                outlined
                emit-value
                map-options
                :disable="busy"
              />
            </MynetFieldRow>
            <template v-if="gwDnsDraft.mode === 'takeover'">
              <MynetFieldRow label="上游分发模式">
                <q-select
                  v-model="gwDnsDraft.upstream_mode"
                  :options="gwDnsUpstreamModeOptions"
                  dense
                  outlined
                  emit-value
                  map-options
                  :disable="busy"
                />
              </MynetFieldRow>
              <MynetFieldRow v-if="gwDnsDraft.upstream_mode === 'all'" label="统一上游" help="逗号或换行分隔，例如 127.0.0.1:6553">
                <q-input v-model="gwUnifiedUpstreamsText" dense outlined placeholder="127.0.0.1:6553, 1.1.1.1" :disable="busy" />
              </MynetFieldRow>
            </template>
            <q-expansion-item dense label="高级 DNS 与隧道选项" class="q-mt-sm">
              <div class="q-pt-sm">
                <template v-if="gwDnsDraft.mode === 'takeover'">
                  <MynetFieldRow v-if="gwDnsDraft.upstream_mode !== 'all'" label="直连上游" help="留空则使用内置国内 DNS">
                    <q-input v-model="gwDirectUpstreamsText" dense outlined placeholder="223.5.5.5, 119.29.29.29" :disable="busy" />
                  </MynetFieldRow>
                  <MynetFieldRow v-if="gwDnsDraft.upstream_mode !== 'all'" label="干净上游" help="留空则使用内置干净 DNS">
                    <q-input v-model="gwCleanUpstreamsText" dense outlined placeholder="1.1.1.1, 8.8.8.8" :disable="busy" />
                  </MynetFieldRow>
                  <MynetFieldRow label="转发监听地址">
                    <q-input v-model="gwDnsDraft.listen_addr" dense outlined placeholder="127.0.0.1:1953" :disable="busy" />
                  </MynetFieldRow>
                </template>
                <MynetFieldRow label="平台 DNS">
                  <q-input v-model="platformDns" dense outlined :disable="busy" />
                </MynetFieldRow>
                <MynetFieldRow label="隧道 DNS">
                  <q-input v-model="tunnelServer" dense outlined :disable="busy" />
                </MynetFieldRow>
                <MynetFieldRow label="加速设备 DNS">
                  <q-input v-model="exitDns" dense outlined :disable="busy" />
                </MynetFieldRow>
                <MynetFieldRow label="DoH 模式">
                  <q-select v-model="dohMode" :options="dohOptions" dense outlined emit-value map-options :disable="busy" />
                </MynetFieldRow>
                <MynetFieldRow label="全隧道">
                  <q-toggle v-model="fullTunnel" :disable="busy" />
                </MynetFieldRow>
                <MynetFieldRow label="国际 DNS 走隧道">
                  <q-toggle v-model="foreignDns" :disable="busy" />
                </MynetFieldRow>
                <MynetFieldRow label="上游策略">
                  <q-select v-model="upstreamProxied" :options="upstreamOptions" dense outlined emit-value map-options :disable="busy" />
                </MynetFieldRow>
              </div>
            </q-expansion-item>
          </MynetConfigCard>

          <MynetConfigCard v-else title="DNS / 隧道">
            <MynetFieldRow label="平台 DNS">
              <q-input v-model="platformDns" dense outlined :disable="busy" />
            </MynetFieldRow>
            <MynetFieldRow label="隧道 DNS">
              <q-input v-model="tunnelServer" dense outlined :disable="busy" />
            </MynetFieldRow>
            <MynetFieldRow label="加速设备 DNS">
              <q-input v-model="exitDns" dense outlined :disable="busy" />
            </MynetFieldRow>
            <MynetFieldRow label="DoH 模式">
              <q-select v-model="dohMode" :options="dohOptions" dense outlined emit-value map-options :disable="busy" />
            </MynetFieldRow>
            <MynetFieldRow label="全隧道">
              <q-toggle v-model="fullTunnel" :disable="busy" />
            </MynetFieldRow>
            <MynetFieldRow label="国际 DNS 走隧道">
              <q-toggle v-model="foreignDns" :disable="busy" />
            </MynetFieldRow>
            <MynetFieldRow label="上游策略">
              <q-select v-model="upstreamProxied" :options="upstreamOptions" dense outlined emit-value map-options :disable="busy" />
            </MynetFieldRow>
          </MynetConfigCard>
        </div>
      </div>

      <div class="row q-col-gutter-md q-mt-md">
        <div class="col-12 col-md-6">
          <MynetConfigCard title="强制代理域名" :subtitle="`基础 ${baseProxied.length} · 自定义 ${customProxiedCount}`">
            <q-input v-model="customProxiedText" type="textarea" dense outlined rows="5" placeholder="每行一个域名，如 example.com" :disable="busy" />
          </MynetConfigCard>
        </div>
        <div class="col-12 col-md-6">
          <MynetConfigCard title="强制直连域名" :subtitle="`基础 ${baseDirect.length} · 自定义 ${customDirectCount} · 优先于代理与智能分流`">
            <q-input v-model="customDirectText" type="textarea" dense outlined rows="5" placeholder="每行一个域名，移除后自动回归智能分流" :disable="busy" />
          </MynetConfigCard>
        </div>
      </div>

      <div class="row q-col-gutter-md q-mt-md">
        <div class="col-12 col-md-4">
          <MynetConfigCard title="强制代理 IP / CIDR" :subtitle="`基础 ${baseProxyIps.length} · 自定义 ${customProxyIpsCount}`">
            <q-input v-model="customProxyIpsText" type="textarea" dense outlined rows="5" placeholder="每行一个 IPv4 或 CIDR，如 1.1.1.1/32" :disable="busy" />
          </MynetConfigCard>
        </div>
        <div class="col-12 col-md-4">
          <MynetConfigCard title="强制直连 IP / CIDR" :subtitle="`自定义 ${customDirectIpsCount} · 最高优先级`">
            <q-input v-model="customDirectIpsText" type="textarea" dense outlined rows="5" placeholder="每行一个 IPv4 或 CIDR，如 203.0.113.10/32" :disable="busy" />
          </MynetConfigCard>
        </div>
        <div class="col-12 col-md-4">
          <MynetConfigCard title="clean 列表" subtitle="这些域名 DNS 走隧道/干净上游">
            <q-input v-model="upstreamCleanText" type="textarea" dense outlined rows="5" :disable="busy" />
          </MynetConfigCard>
        </div>
      </div>

      <div class="row items-center q-mt-md q-gutter-sm">
        <q-btn outline color="primary" label="即时刷新" :disable="busy" @click="load(true)" />
        <q-btn outline color="primary" label="从云端拉取" :loading="pulling" :disable="busy" @click="onPull" />
        <q-space />
        <div v-if="anyDirty" class="text-caption text-warning">有未保存更改</div>
        <q-btn flat label="重置" :disable="busy || !anyDirty" @click="resetDraft" />
        <q-btn color="primary" label="保存并生效" :loading="submitting" :disable="busy || !anyDirty" @click="save" />
      </div>
      <q-banner v-if="msg" dense class="q-mt-sm" :class="msgOk ? 'bg-positive' : 'bg-negative'" style="color:#fff">{{ msg }}</q-banner>
      <template v-if="showSourcePlan">
        <SourceAclEditor
          v-if="experience.feature('source_acl')"
          :value="data.source_acl"
          :active="!!data.local?.policy?.enabled && data.local.policy.role !== 'server'"
          :conflict="!!proxy.full_tunnel || proxy.doh_mode === 'tunnel'"
          :busy="submitting || loading || pulling || anyDirty"
          @editing="sourceEditing = $event"
          @saved="data.source_acl = $event"
        />
        <p v-else class="q-mt-md text-caption">来源控制需要支持此功能的 MyNet 网关和 nftables。</p>
        <SourceAclPlan class="q-mt-md" />
      </template>
    </MynetAsyncState>
  </div>
</template>

<script setup lang="ts">
import SourceAclEditor from './SourceAclEditor.vue'
import SourceAclPlan from './SourceAclPlan.vue'
import { useExperienceStore } from '../../stores/experience'
import { errorMessage } from '../../utils/feedback'
import { computed, onMounted, ref, watch } from 'vue'
import { localGatewayApi, LocalApiError } from '../../services/local/localApi'
import type {
  GatewayDNSConfigView,
  GatewayDNSStatusResponse,
  PluginProxyStatus,
  ProxyPolicyView,
  UiState
} from '../../types/local'
import MynetAsyncState from '../../components/mynet/MynetAsyncState.vue'
import MynetConfigCard from '../../components/mynet/MynetConfigCard.vue'
import MynetFieldRow from '../../components/mynet/MynetFieldRow.vue'

const experience = useExperienceStore()
const showSourcePlan = computed(() => experience.isGateway &&
  experience.feature('proxy_policy') &&
  /^(linux|openwrt)(\/|$)/i.test(experience.capabilities?.platform ?? ''))

const data = ref<PluginProxyStatus>({})
const gwDnsStatus = ref<GatewayDNSStatusResponse>({})
const err = ref<LocalApiError | null>(null)
const loading = ref(false)
const submitting = ref(false)
const sourceEditing = ref(false)
const busy = computed(() => submitting.value || sourceEditing.value)
const pulling = ref(false)
const msg = ref('')
const msgOk = ref(true)

const uiState = computed<UiState>(() => {
  if (loading.value && !data.value.effective && !data.value.local) return 'loading'
  if (err.value && !data.value.effective && !data.value.local) return 'error'
  return 'ready'
})

const proxy = computed<ProxyPolicyView>(() => data.value.effective?.policy || data.value.local?.policy || {})

const draft = ref<ProxyPolicyView>({
  enabled: false,
  local_only: true,
  role: 'client',
  region: 'domestic',
  policy: 'whitelist',
  domain_rules: {
    platform_dns: '',
    tunnel_server: '',
    exit_dns: '',
    upstream_clean: [],
    custom_domains: [],
    custom_direct: [],
    custom_ips: [],
    custom_direct_ips: [],
    upstream_proxied: 'fast'
  },
  doh_mode: 'allow',
  full_tunnel: false,
  foreign_dns_route: false
})
const savedJson = ref('')
const dirty = computed(() => JSON.stringify(draft.value) !== savedJson.value)

const gwDnsDraft = ref<GatewayDNSConfigView>({
  mode: 'takeover',
  listen_addr: '127.0.0.1:1953',
  upstream_mode: 'smart',
  direct_upstreams: [],
  clean_upstreams: [],
  unified_upstreams: []
})
const savedGwDnsJson = ref('')
const gwDnsDirty = computed(() =>
  experience.isGateway && savedGwDnsJson.value !== '' && JSON.stringify(gwDnsDraft.value) !== savedGwDnsJson.value
)
const anyDirty = computed(() => dirty.value || gwDnsDirty.value)

const gwDnsChainSummary = computed(() => gwDnsStatus.value.chain?.summary || '—')

const customProxiedText = ref('')
const customDirectText = ref('')
const customProxyIpsText = ref('')
const customDirectIpsText = ref('')
const upstreamCleanText = ref('')

const gwDirectUpstreamsText = ref('')
const gwCleanUpstreamsText = ref('')
const gwUnifiedUpstreamsText = ref('')

function splitList(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

const platformDns = computed({
  get: () => draft.value.domain_rules?.platform_dns || '',
  set: (v: string) => { draft.value.domain_rules = { ...(draft.value.domain_rules || {}), platform_dns: v } }
})
const tunnelServer = computed({
  get: () => draft.value.domain_rules?.tunnel_server || '',
  set: (v: string) => { draft.value.domain_rules = { ...(draft.value.domain_rules || {}), tunnel_server: v } }
})
const exitDns = computed({
  get: () => draft.value.domain_rules?.exit_dns || '',
  set: (v: string) => { draft.value.domain_rules = { ...(draft.value.domain_rules || {}), exit_dns: v } }
})
const dohMode = computed({
  get: () => draft.value.doh_mode || 'allow',
  set: (v: 'allow' | 'block' | 'tunnel') => { draft.value.doh_mode = v }
})
const fullTunnel = computed({
  get: () => !!draft.value.full_tunnel,
  set: (v: boolean) => { draft.value.full_tunnel = v }
})
const foreignDns = computed({
  get: () => !!draft.value.foreign_dns_route,
  set: (v: boolean) => { draft.value.foreign_dns_route = v }
})
const upstreamProxied = computed({
  get: () => draft.value.domain_rules?.upstream_proxied || 'fast',
  set: (v: string) => { draft.value.domain_rules = { ...(draft.value.domain_rules || {}), upstream_proxied: v } }
})

watch(customProxiedText, (t) => {
  draft.value.domain_rules = {
    ...(draft.value.domain_rules || {}),
    custom_domains: t.split('\n').map((s) => s.trim()).filter(Boolean)
  }
})
watch(customDirectText, (t) => {
  draft.value.domain_rules = {
    ...(draft.value.domain_rules || {}),
    custom_direct: t.split('\n').map((s) => s.trim()).filter(Boolean)
  }
})
watch(customProxyIpsText, (t) => {
  draft.value.domain_rules = {
    ...(draft.value.domain_rules || {}),
    custom_ips: t.split('\n').map((s) => s.trim()).filter(Boolean)
  }
})
watch(customDirectIpsText, (t) => {
  draft.value.domain_rules = {
    ...(draft.value.domain_rules || {}),
    custom_direct_ips: t.split('\n').map((s) => s.trim()).filter(Boolean)
  }
})
watch(upstreamCleanText, (t) => {
  draft.value.domain_rules = {
    ...(draft.value.domain_rules || {}),
    upstream_clean: t.split('\n').map((s) => s.trim()).filter(Boolean)
  }
})

watch(gwDirectUpstreamsText, (t) => {
  gwDnsDraft.value = { ...gwDnsDraft.value, direct_upstreams: splitList(t) }
})
watch(gwCleanUpstreamsText, (t) => {
  gwDnsDraft.value = { ...gwDnsDraft.value, clean_upstreams: splitList(t) }
})
watch(gwUnifiedUpstreamsText, (t) => {
  gwDnsDraft.value = { ...gwDnsDraft.value, unified_upstreams: splitList(t) }
})

const roleOptions = [
  { label: '仅客户端', value: 'client' },
  { label: '仅加速设备', value: 'server' },
  { label: '双向', value: 'both' }
]
const regionOptions = [
  { label: '国内', value: 'domestic' },
  { label: '国际', value: 'international' }
]
const policyOptions = [
  { label: '白名单', value: 'whitelist' },
  { label: '黑名单', value: 'blacklist' }
]
const dohOptions = [
  { label: '允许', value: 'allow' },
  { label: '阻断', value: 'block' },
  { label: '走隧道', value: 'tunnel' }
]
const upstreamOptions = [
  { label: 'fast', value: 'fast' },
  { label: 'clean', value: 'clean' },
  { label: 'balanced', value: 'balanced' }
]
const gwDnsModeOptions = [
  { label: '不接管（透传现有 dnsmasq 上游）', value: 'passthrough' },
  { label: '接管（dnsmasq -> mynet[1953]）', value: 'takeover' }
]
const gwDnsUpstreamModeOptions = [
  { label: '智能分流（直连上游 + 干净上游）', value: 'smart' },
  { label: '全部统一上游', value: 'all' }
]

const baseProxied = computed(() => proxy.value.domain_rules?.proxied || [])
const customProxiedCount = computed(() => draft.value.domain_rules?.custom_domains?.length || 0)
const baseDirect = computed(() => proxy.value.domain_rules?.direct || [])
const customDirectCount = computed(() => draft.value.domain_rules?.custom_direct?.length || 0)
const baseProxyIps = computed(() => proxy.value.domain_rules?.proxy_ips || [])
const customProxyIpsCount = computed(() => draft.value.domain_rules?.custom_ips?.length || 0)
const customDirectIpsCount = computed(() => draft.value.domain_rules?.custom_direct_ips?.length || 0)

function resetDraft() {
  const p = showSourcePlan.value ? data.value.local?.policy ?? proxy.value : proxy.value
  draft.value = {
    ...(showSourcePlan.value ? p : {}),
    enabled: !!p.enabled,
    local_only: p.local_only ?? true,
    role: p.role || 'client',
    region: p.region || 'domestic',
    policy: p.policy || 'whitelist',
    domain_rules: {
      ...(showSourcePlan.value ? p.domain_rules : {}),
      platform_dns: p.domain_rules?.platform_dns || '',
      tunnel_server: p.domain_rules?.tunnel_server || '',
      exit_dns: p.domain_rules?.exit_dns || '',
      upstream_clean: [...(p.domain_rules?.upstream_clean || [])],
      custom_domains: [...(p.domain_rules?.custom_domains || [])],
      custom_direct: [...(p.domain_rules?.custom_direct || [])],
      proxied: [...(p.domain_rules?.proxied || [])],
      direct: [...(p.domain_rules?.direct || [])],
      proxy_ips: [...(p.domain_rules?.proxy_ips || [])],
      custom_ips: [...(p.domain_rules?.custom_ips || [])],
      custom_direct_ips: [...(p.domain_rules?.custom_direct_ips || [])],
      upstream_proxied: p.domain_rules?.upstream_proxied || 'fast'
    },
    doh_mode: p.doh_mode || 'allow',
    full_tunnel: !!p.full_tunnel,
    foreign_dns_route: !!p.foreign_dns_route
  }
  customProxiedText.value = draft.value.domain_rules?.custom_domains?.join('\n') || ''
  customDirectText.value = draft.value.domain_rules?.custom_direct?.join('\n') || ''
  customProxyIpsText.value = draft.value.domain_rules?.custom_ips?.join('\n') || ''
  customDirectIpsText.value = draft.value.domain_rules?.custom_direct_ips?.join('\n') || ''
  upstreamCleanText.value = draft.value.domain_rules?.upstream_clean?.join('\n') || ''
  savedJson.value = JSON.stringify(draft.value)

  const gwCfg = gwDnsStatus.value.config
  gwDnsDraft.value = {
    mode: gwCfg?.mode === 'passthrough' ? 'passthrough' : 'takeover',
    listen_addr: gwCfg?.listen_addr || '127.0.0.1:1953',
    upstream_mode: gwCfg?.upstream_mode === 'all' ? 'all' : 'smart',
    direct_upstreams: [...(gwCfg?.direct_upstreams || [])],
    clean_upstreams: [...(gwCfg?.clean_upstreams || [])],
    unified_upstreams: [...(gwCfg?.unified_upstreams || [])]
  }
  gwDirectUpstreamsText.value = (gwDnsDraft.value.direct_upstreams || []).join(', ')
  gwCleanUpstreamsText.value = (gwDnsDraft.value.clean_upstreams || []).join(', ')
  gwUnifiedUpstreamsText.value = (gwDnsDraft.value.unified_upstreams || []).join(', ')
  savedGwDnsJson.value = JSON.stringify(gwDnsDraft.value)
}

async function load(force = false) {
  loading.value = true
  err.value = null
  try {
    const [proxyRes, gwRes] = await Promise.all([
      experience.readSetting('proxy', () => localGatewayApi.getPluginProxy(), force),
      experience.isGateway
        ? localGatewayApi.getProxyGatewayDns().catch(() => ({} as GatewayDNSStatusResponse))
        : Promise.resolve({} as GatewayDNSStatusResponse)
    ])
    data.value = proxyRes
    gwDnsStatus.value = gwRes || {}
    resetDraft()
  } catch (e) {
    err.value = e instanceof LocalApiError ? e : new LocalApiError({ success: false, message: errorMessage(e) })
  } finally {
    loading.value = false
  }
}

async function onPull() {
  pulling.value = true
  msg.value = ''
  try {
    await localGatewayApi.runCommand(['config', 'pull', '--json'], 90000)
    await Promise.all([experience.refreshAll(), load(true)])
    msgOk.value = true
    msg.value = '已从云端刷新'
  } catch (e) {
    msgOk.value = false
    msg.value = errorMessage(e)
  } finally {
    pulling.value = false
  }
}

async function save() {
  submitting.value = true
  msg.value = ''
  try {
    if (gwDnsDirty.value) {
      gwDnsStatus.value = await localGatewayApi.postProxyGatewayDns({ ...gwDnsDraft.value })
    }
    if (dirty.value) {
      const payload = { ...draft.value }
      if (payload.region !== proxy.value.region || payload.policy !== proxy.value.policy) delete payload.split
      await localGatewayApi.postPluginProxy(payload)
    }
    msgOk.value = true
    msg.value = '已保存并生效'
    experience.invalidateSettings()
    await Promise.all([experience.refreshAcceleration(), load(true)])
  } catch (e) {
    msgOk.value = false
    msg.value = errorMessage(e)
  } finally {
    submitting.value = false
  }
}

onMounted(() => load())
</script>
