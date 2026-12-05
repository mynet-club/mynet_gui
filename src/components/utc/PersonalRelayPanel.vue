<template>
  <q-card flat bordered class="q-mt-md">
    <q-card-section class="row items-start justify-between q-pb-sm">
      <div>
        <div class="row items-center q-gutter-sm">
          <div class="text-subtitle1 text-weight-semibold">我的中转贡献（个人 UTC 加密中转）</div>
          <q-badge color="teal-7" label="仅转发密文 · 非代理" />
          <q-badge outline color="primary" label="全平台支持" />
        </div>
        <div class="text-caption text-grey-7 q-mt-xs">
          仅做 MyNet 节点间端到端密文转发，流量绝不从本机宽带访问公网网站，无出口合规风险。自己与好友 0 计费；公开共享按
          cost_tier 非 1:1 折算（当前 {{ ratioPercent }}%）发放官方 BGP 加速额度。
        </div>
      </div>
      <q-btn
        unelevated
        dense
        no-caps
        color="primary"
        icon="add_circle_outline"
        label="新增个人中转"
        class="q-px-md"
        @click="openWizard"
      />
    </q-card-section>

    <q-card-section v-if="error" class="q-pt-none">
      <q-banner dense rounded class="bg-red-1 text-red-9">{{ error }}</q-banner>
    </q-card-section>

    <q-card-section v-if="loading && items.length === 0" class="text-grey-7">
      正在加载个人中转节点…
    </q-card-section>

    <q-card-section v-else-if="items.length === 0" class="text-grey-7">
      尚未贡献个人中转节点。支持 Linux / OpenWrt / macOS / Windows 设备，通过公网 IPv6 直连或 IPv4 端口映射即可参与。
    </q-card-section>

    <q-card-section v-else class="q-pt-none q-gutter-sm">
      <div class="row items-center q-gutter-md q-mb-sm text-caption text-grey-8">
        <span>累计公开转发：<strong>{{ formatBytes(summary.total_raw_bytes) }}</strong></span>
        <span>折算激励额度：<strong>{{ formatBytes(summary.total_credited_bytes) }}</strong></span>
      </div>

      <q-list bordered separator class="rounded-borders">
        <q-item v-for="item in items" :key="item.edge_id">
          <q-item-section>
            <q-item-label class="row items-center q-gutter-xs">
              <span class="text-weight-medium">{{ item.node_name || `节点 #${item.node_id}` }}</span>
              <q-badge :color="item.enabled ? 'positive' : 'grey-6'" :label="item.enabled ? '已启用' : '已暂停'" />
              <q-badge outline color="primary" :label="visibilityLabel(item.visibility)" />
              <q-badge
                outline
                :color="item.billing_mode === 'free' ? 'teal-7' : 'amber-9'"
                :label="item.billing_mode === 'free' ? '0 计费' : `折算 ${Math.round(item.credit_ratio * 100)}%`"
              />
            </q-item-label>
            <q-item-label caption class="mono q-mt-xs">
              {{ item.endpoint }} · 限速 {{ item.bandwidth_mbps }} Mbps（不封顶流量）· 并发上限 {{ item.max_pairs }} 对
            </q-item-label>
            <q-item-label v-if="item.desktop_public_hint && item.visibility === 'public'" caption class="text-amber-9">
              {{ item.desktop_public_hint }}
            </q-item-label>
          </q-item-section>

          <q-item-section side>
            <div class="row items-center q-gutter-xs">
              <q-toggle
                :model-value="item.enabled"
                dense
                color="primary"
                :disable="busyEdgeId === item.edge_id"
                @update:model-value="(val) => toggleRelay(item, val)"
              />
              <q-btn
                flat
                dense
                no-caps
                color="negative"
                label="下线"
                :loading="busyEdgeId === item.edge_id"
                @click="revokeRelay(item)"
              />
            </div>
          </q-item-section>
        </q-item>
      </q-list>
    </q-card-section>

    <!-- 三步开通向导 -->
    <q-dialog v-model="wizardOpen" persistent>
      <q-card style="min-width: 520px; max-width: 94vw">
        <q-card-section class="row items-center justify-between">
          <div class="text-subtitle1 text-weight-semibold">开通个人 UTC 加密中转</div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>

        <q-card-section class="q-pt-none q-gutter-md">
          <q-banner dense rounded class="bg-teal-1 text-teal-10 text-caption">
            仅转发端到端密文，绝不从您的宽带访问任何公网网站。支持单账号多物理空间（家/父母家/办公室）同时上线。
          </q-banner>

          <div class="text-caption text-weight-semibold text-grey-8">1. 选择设备与接入方式</div>
          <div class="row q-col-gutter-sm">
            <div class="col-12 col-sm-6">
              <q-input v-model.number="form.nodeId" type="number" dense outlined label="节点 ID (node_id)" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="form.spki" dense outlined label="SPKI SHA-256 (64 hex)" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input
                v-model="form.ipv6Endpoint"
                dense
                outlined
                label="IPv6 直连地址（如 [240e:...]:19447）"
                hint="OpenWrt 将自动维护 fw4 放行 19447/tcp"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-input
                v-model="form.ipv4Endpoint"
                dense
                outlined
                label="IPv4 端口映射/DDNS（如 host:19447）"
                hint="可与 IPv6 同时填写组成双栈"
              />
            </div>
          </div>

          <div class="row items-center q-gutter-sm">
            <q-btn
              outline
              dense
              no-caps
              color="primary"
              icon="network_check"
              label="2. 一键连通性测试（必填）"
              :loading="probing"
              @click="runProbe"
            />
            <span v-if="probeResult" class="text-caption" :class="probeResult.passed ? 'text-positive' : 'text-negative'">
              {{ probeResult.passed ? '已通过，可提交入池' : '未通过，至少一族需验通 TCP + TLS + SPKI Pin' }}
            </span>
          </div>

          <div v-if="probeResult" class="q-pa-sm bg-grey-1 rounded-borders text-caption q-gutter-xs">
            <div v-if="probeResult.ipv6">
              IPv6：<strong>{{ probeResult.ipv6.ok ? '通过' : '失败' }}</strong>
              （TCP {{ probeResult.ipv6.tcp_ms ?? '—' }} ms / TLS {{ probeResult.ipv6.tls_ms ?? '—' }} ms / Pin
              {{ probeResult.ipv6.pin_match ? '匹配' : '不匹配' }}
              <span v-if="probeResult.ipv6.error">· {{ probeResult.ipv6.error }}</span>）
            </div>
            <div v-if="probeResult.ipv4">
              IPv4：<strong>{{ probeResult.ipv4.ok ? '通过' : '失败' }}</strong>
              （TCP {{ probeResult.ipv4.tcp_ms ?? '—' }} ms / TLS {{ probeResult.ipv4.tls_ms ?? '—' }} ms / Pin
              {{ probeResult.ipv4.pin_match ? '匹配' : '不匹配' }}
              <span v-if="probeResult.ipv4.error">· {{ probeResult.ipv4.error }}</span>）
            </div>
          </div>

          <div class="text-caption text-weight-semibold text-grey-8">3. 开放范围与上行限速保护</div>
          <q-btn-toggle
            v-model="form.visibility"
            spread
            no-caps
            unelevated
            toggle-color="primary"
            color="grey-2"
            text-color="grey-9"
            :options="[
              { label: '仅自己（0 计费）', value: 'private' },
              { label: '自己 + 好友（0 计费）', value: 'friends' },
              { label: `公开共享（折算 ${ratioPercent}%）`, value: 'public' }
            ]"
          />

          <div v-if="form.visibility === 'public'" class="text-caption text-amber-9">
            公开共享建议用于长期在线设备（如 OpenWrt 路由器、Linux 服务器或 24h 开机的 Mac mini）；同公网出口仅允许 1 台公开中转。
          </div>

          <div>
            <div class="row justify-between text-caption q-mb-xs">
              <span>上行带宽限速上限（不按流量封顶，保护宿主自用网络）</span>
              <strong>{{ form.bandwidthMbps }} Mbps</strong>
            </div>
            <q-slider v-model="form.bandwidthMbps" :min="1" :max="100" :step="1" color="primary" />
          </div>

          <div v-if="conflictSelfEdgeId" class="q-pa-sm bg-amber-1 text-amber-10 rounded-borders text-caption">
            当前公网出口已有您名下的公开中转（Edge #{{ conflictSelfEdgeId }}）。可点击下方按钮一键切换为当前设备（旧设备将自动转为「仅自己」）。
          </div>

          <div v-if="wizardError" class="text-negative text-caption">{{ wizardError }}</div>
        </q-card-section>

        <q-card-actions align="right">
          <q-btn flat no-caps label="取消" v-close-popup />
          <q-btn
            v-if="conflictSelfEdgeId"
            unelevated
            no-caps
            color="amber-9"
            label="一键切换为此设备"
            :loading="enrolling"
            @click="submitEnroll(conflictSelfEdgeId)"
          />
          <q-btn
            unelevated
            no-caps
            color="primary"
            label="确认入池"
            :disable="!probeResult?.passed || !probeResult?.probe_token"
            :loading="enrolling"
            @click="submitEnroll(null)"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-card>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { describeUtcError } from '../../services/utc/utcService'
import {
  personalRelayService,
  type PersonalRelayItem,
  type PersonalRelayProbeResponse,
  type PersonalRelayVisibility
} from '../../services/utc/personalRelayService'
import { formatBytes } from '../../utils/utcFormat'

const loading = ref(false)
const error = ref('')
const items = ref<PersonalRelayItem[]>([])
const busyEdgeId = ref<number | null>(null)
const defaultRatio = ref(0.25)
const summary = ref({ total_raw_bytes: 0, total_credited_bytes: 0 })

const ratioPercent = computed(() => Math.round(defaultRatio.value * 100))

const wizardOpen = ref(false)
const probing = ref(false)
const enrolling = ref(false)
const wizardError = ref('')
const conflictSelfEdgeId = ref<number | null>(null)
const probeResult = ref<PersonalRelayProbeResponse | null>(null)

const form = ref({
  nodeId: 0,
  spki: '',
  ipv6Endpoint: '',
  ipv4Endpoint: '',
  visibility: 'private' as PersonalRelayVisibility,
  bandwidthMbps: 15,
  maxPairs: 8
})

function visibilityLabel(v: PersonalRelayVisibility): string {
  if (v === 'public') return '公开共享'
  if (v === 'friends') return '自己 + 好友'
  return '仅自己'
}

function openWizard(): void {
  wizardError.value = ''
  conflictSelfEdgeId.value = null
  probeResult.value = null
  form.value = {
    nodeId: 0,
    spki: '',
    ipv6Endpoint: '',
    ipv4Endpoint: '',
    visibility: 'private',
    bandwidthMbps: 15,
    maxPairs: 8
  }
  wizardOpen.value = true
}

async function runProbe(): Promise<void> {
  wizardError.value = ''
  conflictSelfEdgeId.value = null
  probeResult.value = null
  if (!form.value.nodeId || form.value.nodeId <= 0) {
    wizardError.value = '请填写有效的节点 ID'
    return
  }
  const spki = form.value.spki.trim().toLowerCase()
  if (!/^[a-f0-9]{64}$/.test(spki)) {
    wizardError.value = 'SPKI SHA-256 必须是 64 位十六进制'
    return
  }
  if (!form.value.ipv6Endpoint.trim() && !form.value.ipv4Endpoint.trim()) {
    wizardError.value = '请至少填写 IPv6 直连地址或 IPv4 映射地址之一'
    return
  }
  probing.value = true
  try {
    probeResult.value = await personalRelayService.probe({
      node_id: form.value.nodeId,
      ipv6_endpoint: form.value.ipv6Endpoint.trim() || undefined,
      ipv4_endpoint: form.value.ipv4Endpoint.trim() || undefined,
      spki_sha256: spki
    })
  } catch (e) {
    wizardError.value = describeUtcError(e)
  } finally {
    probing.value = false
  }
}

async function submitEnroll(replaceEdgeId: number | null): Promise<void> {
  if (!probeResult.value?.passed || !probeResult.value.probe_token) return
  wizardError.value = ''
  enrolling.value = true
  try {
    await personalRelayService.enroll({
      node_id: form.value.nodeId,
      probe_token: probeResult.value.probe_token,
      visibility: form.value.visibility,
      bandwidth_mbps: form.value.bandwidthMbps,
      max_pairs: form.value.maxPairs,
      replace_existing_edge_id: replaceEdgeId
    })
    wizardOpen.value = false
    await load()
  } catch (e: unknown) {
    const err = e as { response?: { data?: { error_code?: string; errors?: { conflict_edge_id?: number } } } }
    if (err?.response?.data?.error_code === 'EXIT_CONFLICT_SELF') {
      conflictSelfEdgeId.value = err.response.data.errors?.conflict_edge_id ?? null
    }
    wizardError.value = describeUtcError(e)
  } finally {
    enrolling.value = false
  }
}

async function toggleRelay(item: PersonalRelayItem, enabled: boolean): Promise<void> {
  busyEdgeId.value = item.edge_id
  error.value = ''
  try {
    await personalRelayService.update(item.edge_id, { enabled })
    await load()
  } catch (e) {
    error.value = describeUtcError(e)
  } finally {
    busyEdgeId.value = null
  }
}

async function revokeRelay(item: PersonalRelayItem): Promise<void> {
  busyEdgeId.value = item.edge_id
  error.value = ''
  try {
    await personalRelayService.revoke(item.edge_id)
    await load()
  } catch (e) {
    error.value = describeUtcError(e)
  } finally {
    busyEdgeId.value = null
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const res = await personalRelayService.list()
    items.value = res.items
    defaultRatio.value = res.defaults.public_credit_ratio
    summary.value = res.incentive_summary
  } catch (e) {
    error.value = describeUtcError(e)
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<style scoped lang="scss">
.mono {
  font-family: var(--cloud-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
}
</style>
