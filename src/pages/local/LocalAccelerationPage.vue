<template>
  <div class="local-acceleration">
    <!-- 第 0 层：统一页头 -->
    <AppPageHeader
      title="AI 加速"
      subtitle="按域名规则将指定流量经优选加速设备转发，并支持 DNS 接管与本地三名单叠加。"
      :badge="!draft.enabled ? '已关闭' : !store.acceleration?.runtime?.active ? '未就绪' : '运行中'"
      :badge-tone="draft.enabled && store.acceleration?.runtime?.active ? 'ok' : 'muted'"
      :badge-dot="true"
    >
      <template #actions>
        <button
          type="button"
          class="ui-btn ui-btn--outline"
          :disabled="refreshingAll"
          @click="onRefreshAll"
        >
          <q-icon name="refresh" size="16px" :class="{ 'spin-anim': refreshingAll }" />
          <span>刷新状态</span>
        </button>
      </template>
    </AppPageHeader>

    <!-- 统一通知条 -->
    <AppNoticeBanner
      v-if="errorMsg"
      tone="err"
      :message="errorMsg"
      dismissible
      @dismiss="errorMsg = ''"
    />
    <AppNoticeBanner
      v-else-if="accelBlockedReason"
      tone="warn"
      :message="accelBlockedReason"
    />
    <AppNoticeBanner
      v-else-if="!draft.enabled"
      tone="info"
      message="加速当前已关闭。开启后可分别设置全局模式和 DNS 接管。"
    />
    <AppNoticeBanner
      v-else-if="draft.global_mode && !store.acceleration?.runtime?.active"
      tone="warn"
      :message="store.acceleration?.runtime?.state === 'global_error' ? '全局模式应用失败，请检查防火墙权限和路由。IPv6 阻断未确认。' : '全局模式尚未确认生效，请刷新状态检查 IPv6 阻断与加速设备路由。'"
    />
    <AppNoticeBanner
      v-else-if="!draft.dns_enabled && !draft.global_mode"
      tone="warn"
      message="AI 加速已开启，但 DNS 接管未开启：当前仅按加速设备/路由转发，不做域名分流。"
    />

    <MynetAsyncState :state="store.uiState" :error="store.error" @retry="onRefreshAll">
      <!-- 第 1 层（形态 A）：顶部通栏状态主控条 -->
      <section class="ui-card ui-hero-strip">
        <div class="ui-hero-strip__left">
          <div
            class="ui-hero-icon"
            :class="draft.enabled ? 'ui-hero-icon--ok' : 'ui-hero-icon--muted'"
          >
            <q-icon name="public" size="22px" />
          </div>
          <div>
            <div class="ui-hero-title">
              <span>{{ !draft.enabled ? 'AI 加速已暂停' : !store.acceleration?.runtime?.active ? '已开启，等待生效' : draft.global_mode ? '全局模式 · IPv4' : 'AI 加速已生效' }}</span>
              <span
                v-if="draft.enabled && exitNodeLine"
                class="ui-pill"
                :class="exitPillTone"
              >
                {{ exitNodeLine }}
              </span>
            </div>
            <div class="ui-hero-meta">
              <span>{{ primaryExitOption ? `主加速设备 ${primaryExitOption.label}` : '尚未选择加速设备' }}</span>
              <span v-if="exitNodeDetail">· {{ exitNodeDetail }}</span>
              <span>· 云端 {{ cloudDomains.length }} 条 + 本机 {{ localDomainTotal }} 条</span>
            </div>
          </div>
        </div>

        <div class="ui-hero-strip__right">
          <div class="hero-toggle-item">
            <span class="hero-toggle-label">AI 加速</span>
            <q-toggle
              v-model="draft.enabled"
              class="ui-accent-toggle"
              dense
              :disable="store.applying || (!draft.enabled && !!accelBlockedReason)"
              @update:model-value="onToggleEnabled"
            />
          </div>
          <div class="hero-toggle-item">
            <span class="hero-toggle-label">DNS 接管</span>
            <q-toggle
              v-model="draft.dns_enabled"
              class="ui-accent-toggle"
              dense
              :disable="store.applying || !draft.enabled || !cloudLoggedIn"
              @update:model-value="onToggleDns"
            />
          </div>
        </div>
      </section>

      <!-- 第 1 层（形态 B）：分组设置卡（3 条平级 SettingRow，零套娃） -->
      <AppSettingGroup
        title="转发与规则配置"
        description="点击右侧按钮在独立浮层中完成配置，保存后立即下发至本机 AI 加速。"
      >
        <AppSettingRow v-if="store.isDesktop" label="全局模式"
          hint="除本机直连网段、常用私网、传输端点和直连 IP 外，所有 IPv4 流量均走所选加速设备。启用期间阻断 IPv6 网络流量，关闭后解除阻断。">
          <div class="row-sub">
            {{ draft.global_mode ? '全局模式优先于域名和 IP 名单，关闭后恢复原分流。' :
              !cloudLoggedIn ? '请先登录云端账号。' : !primaryExitOption ? '请先选择加速设备。' : !draft.enabled ? '请先开启 AI 加速。' : '当前按名单分流。' }}
          </div>
          <template #action>
            <q-toggle v-model="draft.global_mode" aria-label="全局模式" class="ui-accent-toggle"
              :disable="store.applying || (!draft.global_mode && (!primaryExitOption || !draft.enabled || !!accelBlockedReason))"
              @update:model-value="onToggleGlobal" />
          </template>
        </AppSettingRow>
        <!-- Row 1：加速设备 -->
        <AppSettingRow
          label="加速设备"
          hint="按优先级选择主加速设备与兜底设备"
        >
          <div class="row-primary">
            <template v-if="primaryExitOption">
              <span>{{ primaryExitOption.name }}</span>
              <span v-if="primaryExitOption.ip" class="ui-mono row-muted">{{ primaryExitOption.ip }}</span>
              <span v-if="exitNodeLine" class="ui-pill" :class="exitPillTone">{{ exitNodeLine }}</span>
              <span v-if="backupExitOptions.length > 0" class="ui-pill ui-pill--muted">
                +{{ backupExitOptions.length }} 个兜底
              </span>
            </template>
            <span v-else class="row-muted">尚未选择加速设备</span>
          </div>
          <div class="row-sub">
            <template v-if="backupExitOptions.length > 0">
              兜底顺序：{{ backupExitOptions.map((o) => o.name).join(' → ') }}
            </template>
            <template v-else>
              {{ exitNodeDetail || '建议至少配置 1 个兜底加速设备，主设备不可用时自动切换' }}
            </template>
          </div>
          <template #action>
            <button
              type="button"
              class="ui-btn ui-btn--outline ui-btn--sm"
              :disabled="!draft.enabled || store.applying || !cloudLoggedIn"
              @click="exitPickerOpen = true"
            >
              选择加速设备
            </button>
          </template>
        </AppSettingRow>

        <!-- Row 2：DNS 优先级 -->
        <AppSettingRow
          label="DNS 优先级"
          hint="四源解析链顺序与自定义上游 IP"
        >
          <div class="row-primary">
            <span>{{ activeDns }}</span>
            <span class="ui-pill" :class="draft.dns_enabled ? 'ui-pill--ok' : 'ui-pill--muted'">
              {{ draft.dns_enabled ? '已接管' : '未接管' }}
            </span>
          </div>
          <div class="row-sub ui-mono">
            上游：{{ dnsUpstreams.join(' → ') || '跟随解析链默认上游' }}
          </div>
          <template #action>
            <button
              type="button"
              class="ui-btn ui-btn--outline ui-btn--sm"
              :disabled="store.applying"
              @click="openDnsDrawer"
            >
              配置 DNS
            </button>
          </template>
        </AppSettingRow>

        <!-- Row 3：域名清单 -->
        <AppSettingRow
          label="域名清单"
          hint="云端预定义基线 + 本机三名单叠加"
        >
          <div class="row-primary">
            <span>云端 {{ cloudDomains.length }} 条 · 本机 {{ localDomainTotal }} 条</span>
            <span class="ui-pill" :class="blockEnabled ? 'ui-pill--brand' : 'ui-pill--muted'">
              {{ blockEnabled ? '拦截已开' : '拦截未开' }}
            </span>
          </div>
          <div class="row-sub">
            加速 {{ localAccelCount }} 条 · 直连 {{ localDirectCount }} 条 · 拦截 {{ localBlockedCount }} 条（优先级：拦截 &gt; 直连 &gt; 加速）
          </div>
          <template #action>
            <button
              type="button"
              class="ui-btn ui-btn--outline ui-btn--sm"
              :disabled="store.applying"
              @click="openDomainsModal"
            >
              管理清单
            </button>
          </template>
        </AppSettingRow>
      </AppSettingGroup>
    </MynetAsyncState>

    <!-- 第 2 层：加速设备选择器 Modal -->
    <AppPickerDialog
      v-model="exitPickerOpen"
      title="选择加速设备"
      subtitle="可多选，按点击顺序作为加速设备优先级：第 1 个为主加速设备，其余自动作为兜底。"
      :options="exitPickerOptions"
      :selected="exitMulti"
      :multiple="true"
      :loading="savingExits"
      search-placeholder="按节点名称或 IP 快速筛选…"
      confirm-text="应用加速设备"
      @confirm="onConfirmExits"
    />

    <!-- 第 2 层：DNS 优先级右侧 460px 配置抽屉 -->
    <AppSideDrawer
      v-model="dnsDrawerOpen"
      title="配置 DNS 优先级"
      subtitle="四源优先级即解析顺序，有值的源才参与解析。"
      :width="460"
    >
      <div class="dns-chain-list">
        <div v-for="(src, idx) in dnsRows" :key="src.id" class="dns-chain-item">
          <span class="dns-chain-idx ui-mono">{{ idx + 1 }}</span>
          <div class="dns-chain-main">
            <div class="dns-chain-label">{{ src.label }}</div>
            <div class="dns-chain-addr ui-mono">{{ src.address }}</div>
          </div>
          <span class="ui-pill" :class="src.hasValue ? 'ui-pill--ok' : 'ui-pill--muted'">
            {{ src.hasValue ? '生效' : '未配置' }}
          </span>
        </div>
      </div>

      <div class="drawer-field">
        <label class="drawer-field__label">custom 源 DNS IP（逗号或换行分隔，留空不参与）</label>
        <q-input
          v-model="dnsDraftText"
          type="textarea"
          dense
          outlined
          rows="4"
          spellcheck="false"
          placeholder="1.1.1.1&#10;8.8.8.8"
          :disable="savingDns"
        />
      </div>

      <div class="drawer-note">
        <strong>当前生效上游：</strong>
        <span class="ui-mono">{{ dnsUpstreams.join(' → ') || '—' }}</span>
      </div>

      <template #footer>
        <span class="drawer-foot-hint">保存后立即热更新 DNS 解析链</span>
        <div class="drawer-foot-actions">
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="savingDns"
            @click="dnsDrawerOpen = false"
          >
            取消
          </button>
          <button
            type="button"
            class="ui-btn ui-btn--primary ui-btn--sm"
            :disabled="savingDns"
            @click="onSaveDnsDrawer"
          >
            <q-spinner v-if="savingDns" size="14px" color="white" />
            <span>保存并生效</span>
          </button>
        </div>
      </template>
    </AppSideDrawer>

    <!-- 第 2 层：域名清单管理 Modal -->
    <q-dialog v-model="domainsModalOpen">
      <div class="domains-modal">
        <div class="domains-modal__head">
          <div>
            <h2 class="domains-modal__title">管理域名清单</h2>
            <div class="domains-modal__sub">
              {{ domainExpertMode
                ? '云端预定义只读生效，本机三名单按「拦截 > 直连 > 加速」叠加。'
                : '按服务商一键管理国外 AI 与开发工具加速，已默认由云端清单覆盖（不含敏感站点）。' }}
            </div>
          </div>
          <div class="domains-modal__head-actions">
            <q-toggle
              v-model="domainExpertMode"
              class="ui-accent-toggle domains-modal__expert-toggle"
              dense
              label="专家模式"
              :disable="savingDomains"
            />
            <button
              type="button"
              class="ui-btn ui-btn--ghost domains-modal__close"
              aria-label="关闭"
              @click="domainsModalOpen = false"
            >
              <q-icon name="close" size="18px" />
            </button>
          </div>
        </div>

        <div class="domains-modal__bar">
          <div class="ui-segmented">
            <button
              type="button"
              :class="{ 'is-active': domainTab === 'presets' }"
              @click="domainTab = 'presets'"
            >
              AI 与开发加速（{{ enabledPresetCount }}/{{ AI_DOMAIN_PRESETS.length }}）
            </button>
            <template v-if="domainExpertMode">
              <button
                type="button"
                :class="{ 'is-active': domainTab === 'accel' }"
                @click="domainTab = 'accel'"
              >
                加速名单（{{ localAccelCount }}）
              </button>
              <button
                type="button"
                :class="{ 'is-active': domainTab === 'direct' }"
                @click="domainTab = 'direct'"
              >
                直连名单（{{ localDirectCount }}）
              </button>
              <button
                type="button"
                :class="{ 'is-active': domainTab === 'block' }"
                @click="domainTab = 'block'"
              >
                拦截名单（{{ localBlockedCount }}）
              </button>
            </template>
          </div>

          <button
            v-if="domainTab === 'presets' || domainTab === 'accel'"
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="refreshingDomains"
            @click="onRefreshDomains"
          >
            <q-spinner v-if="refreshingDomains" size="13px" />
            <span>刷新云端清单</span>
          </button>
        </div>

        <div class="domains-modal__body">
          <!-- 默认 Tab：AI 与开发加速 -->
          <div v-if="domainTab === 'presets'" class="presets-pane">
            <div class="presets-toolbar">
              <div class="presets-cats">
                <button
                  type="button"
                  class="presets-cat-btn"
                  :class="{ 'is-active': presetCategory === 'all' }"
                  @click="presetCategory = 'all'"
                >
                  全部（{{ AI_DOMAIN_PRESETS.length }}）
                </button>
                <button
                  v-for="cat in AI_PRESET_CATEGORIES"
                  :key="cat.id"
                  type="button"
                  class="presets-cat-btn"
                  :class="{ 'is-active': presetCategory === cat.id }"
                  @click="presetCategory = cat.id"
                >
                  {{ cat.label }}
                </button>
              </div>
              <q-input
                v-model="presetSearch"
                dense
                outlined
                clearable
                placeholder="筛选服务商或域名…"
                class="presets-search"
              />
            </div>

            <div v-if="filteredPresets.length" class="presets-grid">
              <div
                v-for="preset in filteredPresets"
                :key="preset.id"
                class="preset-card"
                :class="{ 'is-enabled': presetEnabledMap[preset.id] }"
              >
                <div class="preset-card__info">
                  <div class="preset-card__title-row">
                    <span class="preset-card__name">{{ preset.name }}</span>
                    <span
                      class="ui-pill"
                      :class="(presetCoverageMap[preset.id]?.covered ?? 0) >= preset.domains.length ? 'ui-pill--ok' : 'ui-pill--muted'"
                    >
                      {{ (presetCoverageMap[preset.id]?.covered ?? 0) >= preset.domains.length
                        ? `云端已覆盖 · ${preset.domains.length} 域`
                        : `云端 ${presetCoverageMap[preset.id]?.covered ?? 0}/${preset.domains.length} 域` }}
                    </span>
                  </div>
                  <div class="preset-card__sub ui-mono">{{ preset.subtitle }}</div>
                </div>
                <q-toggle
                  :model-value="!!presetEnabledMap[preset.id]"
                  class="ui-accent-toggle"
                  dense
                  :disable="savingDomains"
                  @update:model-value="(v) => onTogglePreset(preset, !!v)"
                />
              </div>
            </div>
            <div v-else class="presets-empty">未找到匹配的 AI 或开发工具服务。</div>
          </div>

          <!-- 加速名单（专家模式） -->
          <div v-else-if="domainTab === 'accel'" class="domains-grid">
            <div class="domains-col">
              <div class="domains-col__label">本机自定义加速（每行一个域名或 IPv4/CIDR）</div>
              <q-input
                v-model="customDomainsText"
                type="textarea"
                dense
                outlined
                rows="10"
                spellcheck="false"
                placeholder="openai.com&#10;github.com"
                :disable="savingDomains"
              />
            </div>
            <div class="domains-col">
              <div class="domains-col__label">云端预定义（只读备查 · {{ cloudDomains.length }} 条）</div>
              <q-input
                v-model="cloudSearch"
                dense
                outlined
                clearable
                placeholder="搜索云端加速域名…"
                class="q-mb-sm"
              />
              <q-input
                :model-value="cloudBoxText"
                type="textarea"
                dense
                outlined
                rows="8"
                readonly
              />
            </div>
          </div>

          <!-- 直连名单 -->
          <div v-else-if="domainTab === 'direct'" class="domains-grid">
            <div class="domains-col">
              <div class="domains-col__label">本机强制直连（每行一个域名或 IPv4/CIDR，优先级高于加速）</div>
              <q-input
                v-model="customDirectText"
                type="textarea"
                dense
                outlined
                rows="10"
                spellcheck="false"
                placeholder="deepseek.com&#10;internal.corp"
                :disable="savingDomains"
              />
            </div>
            <div class="domains-col">
              <div class="domains-col__label">云端直连基线（只读 · {{ cloudDirect.length }} 条）</div>
              <q-input
                v-model="cloudDirectSearch"
                dense
                outlined
                clearable
                placeholder="搜索云端直连域名…"
                class="q-mb-sm"
              />
              <q-input
                :model-value="cloudDirectBox"
                type="textarea"
                dense
                outlined
                rows="8"
                readonly
              />
            </div>
          </div>

          <!-- 拦截名单 -->
          <div v-else class="domains-grid">
            <div class="domains-col">
              <div class="domains-col__head">
                <span class="domains-col__label">本机拦截（优先级最高）</span>
                <q-toggle
                  v-model="blockEnabled"
                  class="ui-accent-toggle"
                  dense
                  label="启用拦截"
                  :disable="savingDomains"
                />
              </div>
              <q-input
                v-model="blockedText"
                type="textarea"
                dense
                outlined
                rows="10"
                spellcheck="false"
                placeholder="ads.example.com"
                :disable="savingDomains"
              />
            </div>
            <div class="domains-col">
              <div class="domains-col__label">云端拦截基线（{{ blockedCount }} 条）</div>
              <div class="drawer-note">
                <div><strong>运行状态：</strong>{{ adblockLabel }}</div>
                <div class="q-mt-xs">云端广告与恶意域名基线自动更新；本机拦截叠加在其之上，优先级高于直连与加速。</div>
              </div>
            </div>
          </div>
        </div>

        <div class="domains-modal__foot">
          <span class="drawer-foot-hint">
            {{ domainTab === 'presets'
              ? `已开启 ${enabledPresetCount} / ${AI_DOMAIN_PRESETS.length} 项服务 · 保存后立即同步并生效`
              : '保存后立即同步本机规则并重载 AI 加速' }}
          </span>
          <div class="drawer-foot-actions">
            <button
              type="button"
              class="ui-btn ui-btn--outline ui-btn--sm"
              :disabled="savingDomains"
              @click="domainsModalOpen = false"
            >
              取消
            </button>
            <button
              type="button"
              class="ui-btn ui-btn--primary ui-btn--sm"
              :disabled="savingDomains"
              @click="onSaveDomainsModal"
            >
              <q-spinner v-if="savingDomains" size="14px" color="white" />
              <span>{{ domainTab === 'presets' ? '保存并生效' : '保存当前名单' }}</span>
            </button>
          </div>
        </div>
      </div>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { notifyError } from 'src/composables/useNotify'
import { errorMessage as displayError } from 'src/utils/feedback'
import { useAccelerationSync } from '../../stores/useAccelerationSync'
import { computed, onMounted, ref, watch } from 'vue'
import { LocalStorage, useQuasar } from 'quasar'
import { useAuthStore } from '../../stores/auth'
import {
  accelerationDeviceService,
  ACCEL_CHECKING_REASON,
  ACCEL_LOGIN_REQUIRED_REASON,
  resolveAuthoritativeAccelerationState,
  validateSelectedAccelerationDevices,
  type AccelerationDevice,
} from '../../services/acceleration/accelerationDeviceService'
import { mapAccelerationDevices, type ExitDeviceOption } from './proxyExits'
import { formatExitNodeDetail, formatExitNodeLine, exitNodeTone } from '../../utils/exitProbe'
import {
  AI_DOMAIN_PRESETS,
  AI_PRESET_CATEGORIES,
  isPresetEnabled,
  presetCloudCoverage,
  togglePresetDomains,
  type AiDomainPreset,
  type AiPresetCategoryId
} from '../../utils/aiDomainPresets'
import { mergeDomainsAndIps, splitDomainsAndIps } from '../../utils/ruleEntries'
import { useExperienceStore } from '../../stores/experience'
import { localApi, localGatewayApi } from '../../services/local/localApi'
import type { AccelerationConfig } from '../../types/local'
import MynetAsyncState from '../../components/mynet/MynetAsyncState.vue'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppSettingGroup from '../../components/ui/AppSettingGroup.vue'
import AppSettingRow from '../../components/ui/AppSettingRow.vue'
import AppNoticeBanner from '../../components/ui/AppNoticeBanner.vue'
import AppPickerDialog, { type PickerOption } from '../../components/ui/AppPickerDialog.vue'
import AppSideDrawer from '../../components/ui/AppSideDrawer.vue'

const DOMAIN_EXPERT_MODE_KEY = 'mynet_domain_expert_mode'

const $q = useQuasar()
const store = useExperienceStore()

const refreshingAll = ref(false)
const refreshingDomains = ref(false)
const savingExits = ref(false)
const savingDns = ref(false)
const savingDomains = ref(false)
const errorMsg = ref('')

// 第 2 层浮层开关
const exitPickerOpen = ref(false)
const dnsDrawerOpen = ref(false)
const domainsModalOpen = ref(false)

const exitMulti = ref<string[]>([])
const auth = useAuthStore()
const cloudLoggedIn = computed(() => Boolean(auth.isAuthenticated))
const localId = computed(() => String(store.nodeStatus.node_id || ''))
const authoritativeDevices = ref<AccelerationDevice[]>([])
const accelerationCapabilityBlocked = ref<string | null>('正在校验云端 AI 加速权限...')
const accelBlockedReason = computed<string | null>(() => {
  if (!cloudLoggedIn.value) return '请先登录云端账号后再开启 AI 加速'
  return accelerationCapabilityBlocked.value
})
const exitScope = computed(() => [localId.value, auth.isAuthenticated, auth.user?.user_id,
  auth.currentTenant?.tenant_id] as const)

async function loadAuthoritativeAccelerationDevices() {
  if (!auth.isAuthenticated) {
    authoritativeDevices.value = []
    accelerationCapabilityBlocked.value = '请先登录云端账号后再开启 AI 加速'
    return
  }
  if (accelerationCapabilityBlocked.value === null && authoritativeDevices.value.length === 0) {
    accelerationCapabilityBlocked.value = '正在校验云端 AI 加速权限...'
  }
  try {
    const payload = await accelerationDeviceService.listDevices({
      consumerNodeId: localId.value || undefined,
      includeOffline: true,
    })
    const resolved = resolveAuthoritativeAccelerationState(payload, true, false)
    authoritativeDevices.value = resolved.devices
    accelerationCapabilityBlocked.value = resolved.blockedReason
  } catch {
    const resolved = resolveAuthoritativeAccelerationState(null, true, true)
    authoritativeDevices.value = resolved.devices
    accelerationCapabilityBlocked.value = resolved.blockedReason
  }
}

watch([exitPickerOpen, exitScope], ([open, scope], [, previousScope], invalidate) => {
  const [, signedIn] = scope
  if (scope !== previousScope) {
    authoritativeDevices.value = []
    accelerationCapabilityBlocked.value = signedIn
      ? '正在校验云端 AI 加速权限...'
      : '请先登录云端账号后再开启 AI 加速'
  }
  if (!signedIn) {
    authoritativeDevices.value = []
    accelerationCapabilityBlocked.value = '请先登录云端账号后再开启 AI 加速'
    return
  }
  if (!open && authoritativeDevices.value.length > 0 && accelerationCapabilityBlocked.value === null) return
  let active = true
  invalidate(() => { active = false })
  accelerationDeviceService.listDevices({
    consumerNodeId: localId.value || undefined,
    includeOffline: true,
  }).then(payload => {
    if (!active) return
    const resolved = resolveAuthoritativeAccelerationState(payload, true, false)
    authoritativeDevices.value = resolved.devices
    accelerationCapabilityBlocked.value = resolved.blockedReason
  }).catch(() => {
    if (!active) return
    const resolved = resolveAuthoritativeAccelerationState(null, true, true)
    authoritativeDevices.value = resolved.devices
    accelerationCapabilityBlocked.value = resolved.blockedReason
  })
}, { immediate: true })
const cloudDomains = ref<string[]>([])
const cloudSearch = ref('')
const domainExpertMode = ref<boolean>(LocalStorage.getItem<boolean>(DOMAIN_EXPERT_MODE_KEY) ?? false)
const domainTab = ref<'presets' | 'accel' | 'direct' | 'block'>('presets')
const presetCategory = ref<'all' | AiPresetCategoryId>('all')
const presetSearch = ref('')
const blockedText = ref('')
const cloudDirect = ref<string[]>([])
const cloudDirectSearch = ref('')
const blockedCount = ref(0)
const blockEnabled = ref(true)
const adblockLabel = ref('仅 DNS hook 运行时生效')

const emptyDraft = (): AccelerationConfig & { custom_dns?: string[] } => ({
  enabled: false,
  dns_enabled: false,
  dns_sources: ['custom', 'tenant', 'peer', 'clean_public'],
  custom_dns: [],
  custom_domains: [],
  exit_peer: ''
})
const draft = ref(emptyDraft())

const customDomainsText = ref('')
const customDirectText = ref('')
const customIps = ref<string[]>([])
const customDirectIps = ref<string[]>([])
const customDnsText = ref('')
const dnsDraftText = ref('')
const dnsUpstreams = ref<string[]>([])

const SOURCE_META: Record<string, { label: string; valueHint: string }> = {
  custom: { label: '自定义 custom', valueHint: '下方填写 DNS IP' },
  tenant: { label: '网络区 tenant', valueHint: '租户/平台 DNS' },
  peer: { label: '对端 peer', valueHint: '加速设备 VIP / 隧道 DNS' },
  clean_public: { label: '公共兜底 clean_public', valueHint: '1.1.1.1 · 8.8.8.8' }
}

function parseLines(raw: string): string[] {
  return raw.split('\n').map((s) => s.trim()).filter(Boolean)
}

function parseIps(raw: string): string[] {
  return raw.split(/[\n,\s]+/).map((s) => s.trim()).filter(Boolean)
}

const localAccelCount = computed(() => parseLines(customDomainsText.value).length)
const localDirectCount = computed(() => parseLines(customDirectText.value).length)
const localBlockedCount = computed(() => parseLines(blockedText.value).length)
const localDomainTotal = computed(() =>
  localAccelCount.value + localDirectCount.value + localBlockedCount.value
)

const dnsRows = computed(() => {
  const customVals = parseIps(dnsDrawerOpen.value ? dnsDraftText.value : customDnsText.value)
  return (draft.value.dns_sources || []).map((id) => {
    const meta = SOURCE_META[id] || { label: id, valueHint: '' }
    let address = ''
    let hasValue = false
    if (id === 'custom') {
      address = customVals.join(', ') || '未配置（不参与）'
      hasValue = customVals.length > 0
    } else if (id === 'clean_public') {
      address = '1.1.1.1 · 8.8.8.8'
      hasValue = true
    } else if (id === 'peer') {
      address = dnsUpstreams.value.find((u) => u.startsWith('10.')) || meta.valueHint
      hasValue = !!address && address !== meta.valueHint
    } else {
      address = meta.valueHint
      hasValue = true
    }
    return { id, label: meta.label, address, hasValue }
  })
})

const activeDns = computed(() => {
  const first = dnsRows.value.find((r) => r.hasValue)
  return first ? first.label : '未配置'
})

const exitProbe = computed(() => store.acceleration?.runtime?.exit_probe || null)
const exitNodeLine = computed(() => formatExitNodeLine(exitProbe.value))
const exitNodeDetail = computed(() => formatExitNodeDetail(exitProbe.value))
const exitPillTone = computed(() => {
  const t = exitNodeTone(exitProbe.value)
  if (t === 'ok') return 'ui-pill--ok'
  if (t === 'error') return 'ui-pill--err'
  if (t === 'warn') return 'ui-pill--warn'
  return 'ui-pill--muted'
})

const exitEntries = computed<ExitDeviceOption[]>(() => {
  const allSelected = [...exitMulti.value, ...(draft.value.exit_peer ? [draft.value.exit_peer] : [])]
  return mapAccelerationDevices(authoritativeDevices.value, allSelected, store.nodeNames)
})

const exitPickerOptions = computed<PickerOption[]>(() =>
  exitEntries.value.map((e) => ({
    value: e.value,
    label: e.name,
    meta: e.selectable
      ? (e.meta || e.ip || `设备 ID ${e.value}`)
      : [e.meta || e.ip || `设备 ID ${e.value}`, e.unavailableReason || '当前不可选'].filter(Boolean).join(' · '),
    badge: e.selectable ? e.accessSourceLabel : (e.unavailableReason || '不可用'),
    badgeTone: e.selectable ? 'ok' : 'warn',
    disabled: !e.selectable,
  }))
)

const primaryExitOption = computed<ExitDeviceOption | null>(() => {
  const id = exitMulti.value[0] || draft.value.exit_peer
  if (!id) return null
  return exitEntries.value.find((e) => e.value === id) || mapAccelerationDevices([], [id], store.nodeNames)[0] || null
})

const backupExitOptions = computed<ExitDeviceOption[]>(() =>
  exitMulti.value.slice(1).map((id) =>
    exitEntries.value.find((e) => e.value === id) || mapAccelerationDevices([], [id], store.nodeNames)[0]!
  )
)

const cloudBoxText = computed(() => {
  const q = cloudSearch.value.trim().toLowerCase()
  if (!q) return cloudDomains.value.join('\n')
  return cloudDomains.value.filter((d) => d.toLowerCase().includes(q)).join('\n')
})

const cloudDirectBox = computed(() => {
  const q = cloudDirectSearch.value.trim().toLowerCase()
  if (!q) return cloudDirect.value.join('\n')
  return cloudDirect.value.filter((d) => d.toLowerCase().includes(q)).join('\n')
})

const customDirectList = computed(() => splitDomainsAndIps(parseLines(customDirectText.value)).domains)

const presetEnabledMap = computed<Record<string, boolean>>(() => {
  const map: Record<string, boolean> = {}
  const accel = draft.value.custom_domains
  const direct = customDirectList.value
  for (const preset of AI_DOMAIN_PRESETS) {
    map[preset.id] = isPresetEnabled(preset, cloudDomains.value, accel, direct)
  }
  return map
})

const presetCoverageMap = computed<Record<string, { covered: number; total: number }>>(() => {
  const map: Record<string, { covered: number; total: number }> = {}
  for (const preset of AI_DOMAIN_PRESETS) {
    map[preset.id] = presetCloudCoverage(preset, cloudDomains.value)
  }
  return map
})

const enabledPresetCount = computed(() =>
  AI_DOMAIN_PRESETS.filter((p) => presetEnabledMap.value[p.id]).length
)

const filteredPresets = computed(() => {
  const q = presetSearch.value.trim().toLowerCase()
  return AI_DOMAIN_PRESETS.filter((p) => {
    if (presetCategory.value !== 'all' && p.category !== presetCategory.value) return false
    if (!q) return true
    return (
      p.name.toLowerCase().includes(q) ||
      p.subtitle.toLowerCase().includes(q) ||
      p.domains.some((d) => d.toLowerCase().includes(q))
    )
  })
})

function onTogglePreset(preset: AiDomainPreset, enable: boolean) {
  const accelSplit = splitDomainsAndIps(parseLines(customDomainsText.value))
  const directSplit = splitDomainsAndIps(parseLines(customDirectText.value))
  const next = togglePresetDomains(
    preset,
    enable,
    cloudDomains.value,
    accelSplit.domains,
    directSplit.domains
  )
  customDomainsText.value = mergeDomainsAndIps(next.customAccel, accelSplit.ips).join('\n')
  customDirectText.value = mergeDomainsAndIps(next.customDirect, directSplit.ips).join('\n')
}

watch(domainExpertMode, (enabled) => {
  LocalStorage.set(DOMAIN_EXPERT_MODE_KEY, enabled)
  if (!enabled && domainTab.value !== 'presets') {
    domainTab.value = 'presets'
  }
})

watch(customDomainsText, (text) => {
  const { domains, ips } = splitDomainsAndIps(parseLines(text))
  draft.value.custom_domains = domains
  customIps.value = ips
})

function notify(message: string, type: 'positive' | 'warning' | 'negative' = 'positive') {
  if (type === 'negative') return notifyError(message)
  $q.notify({ type, message, timeout: 2200, position: 'bottom' })
}

function resetDraftFromStore() {
  const acc = store.acceleration as {
    enabled?: boolean
    global_mode?: boolean
    dns_enabled?: boolean
    exit_peer?: string
    dns_sources?: string[]
    custom_dns?: string[]
    custom_domains?: string[]
  } | null
  draft.value = {
    enabled: acc?.enabled ?? false,
    global_mode: !!acc?.global_mode,
    dns_enabled: acc?.dns_enabled ?? false,
    dns_sources: (acc?.dns_sources && acc.dns_sources.length ? acc.dns_sources : ['custom', 'tenant', 'peer', 'clean_public']) as string[],
    custom_dns: [...(acc?.custom_dns || draft.value.custom_dns || [])],
    custom_domains: acc?.custom_domains || [],
    exit_peer: acc?.exit_peer || draft.value.exit_peer || ''
  }
  if (!exitMulti.value.length && draft.value.exit_peer) {
    exitMulti.value = [draft.value.exit_peer]
  }
  customDomainsText.value = mergeDomainsAndIps(draft.value.custom_domains, customIps.value).join('\n')
  customDnsText.value = (draft.value.custom_dns || []).join('\n')
}

async function loadPluginProxyData(exitsOnly = false) {
  try {
    const d = await store.readSetting('proxy', () => localGatewayApi.getPluginProxy()) as {
      effective?: { policy?: { exits?: { node_id?: string; enabled?: boolean; order?: number }[] } }
      local?: {
        policy?: {
          exits?: { node_id?: string; enabled?: boolean; order?: number }[]
          domain_rules?: {
            custom_direct?: string[]
            custom_ips?: string[]
            custom_direct_ips?: string[]
          }
        }
      }
      plugin_exits?: { node_id?: string; enabled?: boolean; order?: number }[]
    }
    if (!exitsOnly) {
      const dr = d.local?.policy?.domain_rules
      customIps.value = dr?.custom_ips || []
      customDirectIps.value = dr?.custom_direct_ips || []
      customDirectText.value = mergeDomainsAndIps(dr?.custom_direct || [], customDirectIps.value).join('\n')
    } else if (exitPickerOpen.value || savingExits.value) return
    const source = (d.local?.policy?.exits?.length && d.local.policy.exits)
      || (d.effective?.policy?.exits?.length && d.effective.policy.exits)
      || d.plugin_exits
      || []
    const exits = source
      .filter((e) => e.enabled !== false && e.node_id)
      .slice()
      .sort((a, b) => (a.order || 0) - (b.order || 0))
    if (exits.length) {
      exitMulti.value = exits.map((e) => String(e.node_id))
      draft.value.exit_peer = String(exits[0]!.node_id)
    }
  } catch {
    /* 保留当前状态 */
  }
}

async function savePluginProxyPatch(opts: {
  customDirect?: string[]
  customIps?: string[]
  customDirectIps?: string[]
  exits?: string[]
}) {
  const d = await localGatewayApi.getPluginProxy() as {
    local?: { policy?: Record<string, unknown> }
  }
  const policy = { ...(d.local?.policy || {}) }
  if (
    opts.customDirect !== undefined ||
    opts.customIps !== undefined ||
    opts.customDirectIps !== undefined
  ) {
    const dr = { ...((policy.domain_rules as Record<string, unknown>) || {}) }
    if (opts.customDirect !== undefined) dr.custom_direct = opts.customDirect
    if (opts.customIps !== undefined) dr.custom_ips = opts.customIps
    if (opts.customDirectIps !== undefined) dr.custom_direct_ips = opts.customDirectIps
    policy.domain_rules = dr
  }
  if (opts.exits !== undefined) {
    policy.exits = opts.exits.map((id, i) => ({ node_id: id, enabled: true, weight: 10, order: i + 1 }))
  }
  await localGatewayApi.postPluginProxy(policy)
  store.invalidateSettings()
}

async function loadDomainsData() {
  try {
    const res = await store.readSetting('domains', () => localApi.getDomains())
    cloudDomains.value = res.cloud_domains ?? []
    blockedText.value = (res.custom_blocked || []).join('\n')
    blockEnabled.value = res.blocked_enabled !== false
    cloudDirect.value = res.cloud_direct || []
    blockedCount.value = res.blocked_count || 0
  } catch {
    cloudDomains.value = []
  }
}

async function loadDnsConfig() {
  try {
    const r = await store.readSetting('dns', () => localGatewayApi.runCommand(['proxy', 'dns-hook', 'dns', 'status', '--json'], 10000))
    const d = JSON.parse(r.stdout || '{}') as { upstreams?: string[] }
    dnsUpstreams.value = d.upstreams || []
  } catch {
    dnsUpstreams.value = []
  }
}

async function loadAdblock() {
  try {
    const r = await store.readSetting('adblock', () => localGatewayApi.runCommand(['proxy', 'dns-hook', 'ad-block', 'status'], 15000))
    const t = r.stdout || ''
    const on = /enabled=true|已启用/.test(t)
    const m = t.match(/domains=(\d+)/)
    adblockLabel.value = on
      ? `已启用${m ? ' · ' + m[1] + ' 条规则' : ''}`
      : '已关闭 · 仅 DNS hook 运行时生效'
  } catch {
    adblockLabel.value = '无法读取域名拦截状态'
  }
}

async function onRefreshAll() {
  refreshingAll.value = true
  errorMsg.value = ''
  try {
    await Promise.allSettled([
      store.refreshAll(),
      loadAuthoritativeAccelerationDevices(),
      loadPluginProxyData(),
      loadDnsConfig(),
      loadDomainsData(),
      loadAdblock()
    ])
    resetDraftFromStore()
  } finally {
    refreshingAll.value = false
  }
}

function currentSelectedExitIds(): string[] {
  if (exitMulti.value.length > 0) return exitMulti.value
  return draft.value.exit_peer ? [draft.value.exit_peer] : []
}

function validateBeforeEnable(requireExit: boolean): string | null {
  if (accelBlockedReason.value) return accelBlockedReason.value
  const ids = currentSelectedExitIds()
  if (requireExit && ids.length === 0) return '请先选择可用的加速设备'
  if (ids.length === 0) return null
  return validateSelectedAccelerationDevices(ids, authoritativeDevices.value, accelBlockedReason.value)
}

async function onToggleGlobal(v: boolean) {
  errorMsg.value = ''
  if (v) {
    const err = validateBeforeEnable(true)
    if (err) {
      errorMsg.value = err
      resetDraftFromStore()
      return
    }
  }
  draft.value.global_mode = v
  try {
    await store.applyAcceleration(draft.value)
    notify('已保存，PC 加速会话将在下一次刷新时更新路由。')
  } catch (e) {
    errorMsg.value = displayError(e)
    resetDraftFromStore()
  }
}

async function onToggleEnabled(v: boolean | number | null) {
  errorMsg.value = ''
  const nextEnabled = !!v
  if (nextEnabled) {
    const err = validateBeforeEnable(false)
    if (err) {
      errorMsg.value = err
      resetDraftFromStore()
      return
    }
  }
  draft.value.enabled = nextEnabled
  if (nextEnabled && !draft.value.global_mode) draft.value.dns_enabled = true
  if (!draft.value.enabled) { draft.value.dns_enabled = false; draft.value.global_mode = false }
  try {
    await store.applyAcceleration(draft.value)
    try { await savePluginProxyPatch({ exits: exitMulti.value }) } catch { /* 不挡总开关 */ }
    notify(draft.value.enabled ? 'AI 加速已开启' : 'AI 加速已关闭')
  } catch (e) {
    errorMsg.value = displayError(e)
    resetDraftFromStore()
  }
}

async function onToggleDns(v: boolean | number | null) {
  errorMsg.value = ''
  if (v) {
    const err = validateBeforeEnable(false)
    if (err) {
      errorMsg.value = err
      resetDraftFromStore()
      return
    }
  }
  if (v && !draft.value.enabled) draft.value.enabled = true
  draft.value.dns_enabled = !!v
  try {
    await store.applyAcceleration(draft.value)
    notify(draft.value.dns_enabled ? 'DNS 接管已开启' : 'DNS 接管已关闭')
  } catch (e) {
    errorMsg.value = displayError(e)
    resetDraftFromStore()
  }
}

async function onConfirmExits(nextIds: string[]) {
  errorMsg.value = ''
  const validationErr = validateSelectedAccelerationDevices(nextIds, authoritativeDevices.value, accelBlockedReason.value)
  if (validationErr) {
    errorMsg.value = validationErr
    return
  }
  savingExits.value = true
  try {
    exitMulti.value = nextIds
    draft.value.exit_peer = nextIds[0] || ''
    await store.applyAcceleration(draft.value)
    await savePluginProxyPatch({ exits: nextIds })
    exitPickerOpen.value = false
    notify('加速设备优先级已应用生效')
  } catch (e) {
    errorMsg.value = `更新加速设备失败：${displayError(e)}`
  } finally {
    savingExits.value = false
  }
}

function openDnsDrawer() {
  dnsDraftText.value = customDnsText.value
  dnsDrawerOpen.value = true
}

async function onSaveDnsDrawer() {
  savingDns.value = true
  errorMsg.value = ''
  try {
    customDnsText.value = dnsDraftText.value
    draft.value.custom_dns = parseIps(dnsDraftText.value)
    await store.applyAcceleration(draft.value)
    await loadDnsConfig()
    dnsDrawerOpen.value = false
    notify('DNS 优先级配置已保存生效')
  } catch (e) {
    errorMsg.value = `保存 DNS 配置失败：${displayError(e)}`
  } finally {
    savingDns.value = false
  }
}

function openDomainsModal() {
  if (!domainExpertMode.value) {
    domainTab.value = 'presets'
  }
  domainsModalOpen.value = true
}

async function onRefreshDomains() {
  refreshingDomains.value = true
  try {
    const res = await localApi.refreshDomains()
    store.invalidateSettings()
    cloudDomains.value = res.cloud_domains ?? []
    notify('云端加速清单已刷新')
  } catch (e) {
    errorMsg.value = displayError(e)
  } finally {
    refreshingDomains.value = false
  }
}

async function onSaveDomainsModal() {
  savingDomains.value = true
  errorMsg.value = ''
  try {
    if (domainTab.value === 'presets') {
      const accelSplit = splitDomainsAndIps(parseLines(customDomainsText.value))
      const directSplit = splitDomainsAndIps(parseLines(customDirectText.value))
      draft.value.custom_domains = accelSplit.domains
      customIps.value = accelSplit.ips
      customDirectIps.value = directSplit.ips
      await savePluginProxyPatch({
        customIps: accelSplit.ips,
        customDirect: directSplit.domains,
        customDirectIps: directSplit.ips
      })
      await store.applyAcceleration(draft.value)
      notify('AI 与开发加速设置已保存生效')
    } else if (domainTab.value === 'block') {
      await localApi.putBlocked(parseLines(blockedText.value), blockEnabled.value)
      store.invalidateSettings()
      await loadAdblock()
      notify('拦截名单已保存生效')
    } else if (domainTab.value === 'direct') {
      const directSplit = splitDomainsAndIps(parseLines(customDirectText.value))
      customDirectIps.value = directSplit.ips
      await savePluginProxyPatch({
        customDirect: directSplit.domains,
        customDirectIps: directSplit.ips
      })
      if (draft.value.enabled) {
        await store.applyAcceleration(draft.value)
      }
      notify('直连名单已保存生效')
    } else {
      const accelSplit = splitDomainsAndIps(parseLines(customDomainsText.value))
      draft.value.custom_domains = accelSplit.domains
      customIps.value = accelSplit.ips
      await savePluginProxyPatch({ customIps: accelSplit.ips })
      await store.applyAcceleration(draft.value)
      notify('加速名单已保存生效')
    }
    domainsModalOpen.value = false
  } catch (e) {
    errorMsg.value = `保存域名清单失败：${displayError(e)}`
  } finally {
    savingDomains.value = false
  }
}

useAccelerationSync(() => {
  if (!store.applying && !refreshingAll.value) store.refreshAcceleration(false)
})
watch(() => store.acceleration, (acc, previous) => {
  if (!acc || store.applying || refreshingAll.value) return
  draft.value.enabled = acc.enabled
  draft.value.dns_enabled = !!acc.dns_enabled
  draft.value.global_mode = !!acc.global_mode
  if (!domainsModalOpen.value && !savingDomains.value &&
      JSON.stringify(acc.custom_domains) !== JSON.stringify(previous?.custom_domains)) {
    customDomainsText.value = mergeDomainsAndIps(acc.custom_domains || [], customIps.value).join('\n')
  }
  if (previous && !exitPickerOpen.value && !savingExits.value && acc.exit_peer !== previous.exit_peer) {
    draft.value.exit_peer = acc.exit_peer || ''
    exitMulti.value = acc.exit_peer ? [acc.exit_peer] : []
    loadPluginProxyData(true)
  }
})

onMounted(() => {
  Promise.allSettled([store.refreshAll(false), loadPluginProxyData()]).then(() => resetDraftFromStore())
  loadAdblock()
  loadDnsConfig()
  loadDomainsData()
})
</script>

<style lang="scss" scoped>
.hero-toggle-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.hero-toggle-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--ui-text-secondary);
}

.row-primary {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ui-text-primary);
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.row-muted {
  font-weight: 500;
  color: var(--ui-text-muted);
}

.row-sub {
  margin-top: 3px;
  font-size: 12px;
  color: var(--ui-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dns-chain-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 18px;
}

.dns-chain-item {
  display: grid;
  grid-template-columns: 24px 1fr auto;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
}

.dns-chain-idx {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  font-size: 11.5px;
  font-weight: 700;
  color: var(--ui-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.dns-chain-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.dns-chain-addr {
  font-size: 11.5px;
  color: var(--ui-text-muted);
  margin-top: 2px;
}

.drawer-field {
  margin-bottom: 14px;
}

.drawer-field__label {
  display: block;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-secondary);
  margin-bottom: 6px;
}

.drawer-note {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--ui-text-secondary);
}

.drawer-foot-hint {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.drawer-foot-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.domains-modal {
  width: 720px;
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 56px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.domains-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.domains-modal__head-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.domains-modal__expert-toggle {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-secondary);
}

.domains-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.domains-modal__sub {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.domains-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.presets-pane {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.presets-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.presets-cats {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.presets-cat-btn {
  height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  color: var(--ui-text-secondary);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover {
    border-color: var(--ui-border-strong);
    color: var(--ui-text-primary);
  }

  &.is-active {
    background: var(--ui-brand-local-soft, #d9f5f0);
    border-color: var(--ui-brand-local-border, #99dfd3);
    color: var(--ui-brand-local, #0f766e);
  }
}

.presets-search {
  width: 200px;
  max-width: 100%;
}

.presets-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 640px) {
  .presets-grid {
    grid-template-columns: 1fr;
  }
}

.preset-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 11px 13px;
  border-radius: 10px;
  border: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  transition: border-color 0.15s ease, background-color 0.15s ease;

  &.is-enabled {
    border-color: var(--ui-brand-local-border, #99dfd3);
    background: var(--ui-bg-surface);
  }
}

.preset-card__info {
  min-width: 0;
  flex: 1;
}

.preset-card__title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.preset-card__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.preset-card__sub {
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--ui-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.presets-empty {
  padding: 28px 16px;
  text-align: center;
  font-size: 13px;
  color: var(--ui-text-muted);
}

.domains-modal__bar {
  padding: 12px 20px;
  border-bottom: 1px solid var(--ui-border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.domains-modal__body {
  padding: 16px 20px;
  overflow-y: auto;
  flex: 1;
}

.domains-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.domains-col {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.domains-col__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.domains-col__label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-secondary);
  margin-bottom: 6px;
}

.domains-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.spin-anim {
  animation: uiSpin 0.9s linear infinite;
}

@keyframes uiSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>
