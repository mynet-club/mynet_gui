<template>
  <q-layout view="lHh Lpr lFf" data-space="local" class="local-layout theme-transition">
    <!-- 顶部栏：与云端像素级一致（左面包屑 + 右全球偏好与唯一用户入口） -->
    <q-header class="shell-header shell-header--local">
      <q-toolbar class="shell-toolbar">
        <q-btn
          v-if="!left || $q.screen.lt.md"
          flat
          dense
          round
          size="sm"
          icon="menu"
          aria-label="展开侧边栏"
          class="drawer-toggle-btn q-mr-xs"
          @click="left = !left"
        >
          <q-tooltip>展开侧边栏</q-tooltip>
        </q-btn>

        <!-- 本机面包屑上下文 -->
        <nav class="shell-breadcrumbs ellipsis" aria-label="Breadcrumb">
          <span v-if="formLabel" class="form-badge">{{ formLabel }}</span>
          <span class="status-dot" :class="localStatusDotClass" :title="store.uiStateLabel.text" />
          <span
            v-if="session.node"
            class="crumb-link ellipsis"
            @click="router.push(store.isGateway ? '/local/overview' : '/local/home')"
          >
            {{ session.node }}
          </span>
          <q-icon v-if="session.node" name="chevron_right" size="15px" class="crumb-sep" />
          <span class="crumb-current">{{ currentBreadcrumbLabel }}</span>
        </nav>

        <q-space />

        <!-- 右侧全局偏好与账号入口（与云端完全一致） -->
        <HeaderUtilityBar
          mode="local"
          :refreshing="store.loading"
          @refresh="onRefresh"
          @open-login="loginOpen = true"
        />
      </q-toolbar>
    </q-header>

    <!-- 左侧高留白侧边栏（256px）：与云端完全同骨架（单 Logo → 一级空间切换 → 分组导航 → 底部帮助） -->
    <q-drawer
      v-model="left"
      show-if-above
      bordered
      :width="220"
      :breakpoint="1024"
      class="local-drawer"
    >
      <div class="sidebar-shell">
        <!-- 1. 唯一品牌 Logo + 折叠按钮 -->
        <div class="drawer-brand">
          <img :src="iconUrl" alt="MyNet" class="brand-logo" />
          <span class="brand-title">MyNet</span>
          <q-space />
          <q-btn
            flat
            dense
            round
            size="sm"
            icon="keyboard_double_arrow_left"
            class="collapse-btn"
            aria-label="收起侧边栏"
            @click="left = !left"
          >
            <q-tooltip>收起侧边栏</q-tooltip>
          </q-btn>
        </div>

        <!-- 2. 一级空间切换：本机设备 | 云端空间（与云端像素对齐，切换时零跳动） -->
        <div class="mode-switcher-slot">
          <ModeSwitcher block />
        </div>

        <!-- 3. 三级分组导航：本机管理 / 网络与路由 / 系统与诊断 -->
        <div class="sidebar-scroll">
          <div class="section-label">本机管理</div>
          <q-list dense class="sidebar-section">
            <q-item
              v-for="item in localNavItems"
              :key="item.to"
              clickable
              :to="item.to"
              exact
              active-class="sidebar-item--active"
              class="sidebar-item"
            >
              <q-item-section avatar>
                <q-icon :name="item.icon" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>{{ item.label }}</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>

          <div class="sidebar-divider" />

          <div class="section-label">网络与路由</div>
          <q-list dense class="sidebar-section">
            <q-item
              v-for="item in networkNavItems"
              :key="item.to"
              clickable
              :to="item.to"
              exact
              active-class="sidebar-item--active"
              class="sidebar-item"
            >
              <q-item-section avatar>
                <q-icon :name="item.icon" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>{{ item.label }}</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>

          <div class="sidebar-divider" />

          <div class="section-label">系统与诊断</div>
          <q-list dense class="sidebar-section">
            <q-item
              v-for="item in systemNavItems"
              :key="item.to"
              clickable
              :to="item.to"
              exact
              active-class="sidebar-item--active"
              class="sidebar-item"
            >
              <q-item-section avatar>
                <q-icon :name="item.icon" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>{{ item.label }}</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
        </div>

        <!-- 4. 底部保留极致版切换、配置向导与帮助文档 -->
        <div class="sidebar-footer">
          <UpdateEntry />
          <q-list dense>
            <q-item
              clickable
              to="/lite"
              class="sidebar-item"
            >
              <q-item-section avatar>
                <q-icon name="bolt" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>极致版视图</q-item-label>
              </q-item-section>
            </q-item>

            <q-item
              clickable
              to="/local/onboarding"
              active-class="sidebar-item--active"
              class="sidebar-item"
            >
              <q-item-section avatar>
                <q-icon name="auto_fix_high" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>配置向导</q-item-label>
              </q-item-section>
            </q-item>

            <q-item clickable class="sidebar-item" @click="openHelpDocs">
              <q-item-section avatar>
                <q-icon name="help_outline" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>帮助文档</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
        </div>
      </div>
    </q-drawer>

    <q-page-container class="local-page-container">
      <q-page class="local-page-pad">
        <div class="local-page-shell">
          <MynetStatusBanner
            v-if="banner"
            class="q-mb-md"
            :title="banner.title"
            :detail="banner.detail"
            :tone="banner.tone"
            :action-label="banner.actionLabel"
            @action="onBannerAction"
          />
          <div v-if="showNode && store.nodeStale" class="q-pa-sm" role="status">
            {{ store.nodeError ? '节点状态刷新失败，显示的数据可能已过期。' : '正在更新节点状态，当前显示上次记录。' }}
          </div>
          <router-view />
        </div>
      </q-page>
    </q-page-container>

    <MynetLoginDialog v-model="loginOpen" @success="onLoggedIn" />

    <!-- 本机客户端漂浮 AI 机器人 -->
    <q-btn
      class="ai-fab"
      round
      unelevated
      color="teal-8"
      icon="smart_toy"
      size="lg"
      aria-label="本机 AI 助手"
      @click="showLocalAi = true"
    >
      <q-tooltip anchor="top middle" self="bottom middle">本机 AI 助手（自选模型 / Key）</q-tooltip>
    </q-btn>

    <ScopedByokAssistant v-model="showLocalAi" />
  </q-layout>
</template>

<script setup lang="ts">
import UpdateEntry from '../components/mynet/UpdateEntry.vue'

const iconUrl = (import.meta.env.BASE_URL || '/') + 'icons/icon.png'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { LocalStorage, useQuasar } from 'quasar'
import { NODE_NAMES_KEY } from '../utils/nodeDisplay'
import { runtimeInterval } from '../stores/localRead'
import { useExperienceStore } from '../stores/experience'
import { AUTH_EXPIRED_EVENT } from '../utils/tokenManager'
import { useAssistantDrawer } from '../services/ai/assistantSessionController'
import MynetStatusBanner from '../components/mynet/MynetStatusBanner.vue'
import MynetLoginDialog from '../components/mynet/MynetLoginDialog.vue'
import ScopedByokAssistant from '../components/ai/ScopedByokAssistant.vue'
import ModeSwitcher from '../components/common/ModeSwitcher.vue'
import HeaderUtilityBar from '../components/common/HeaderUtilityBar.vue'

const $q = useQuasar()
const route = useRoute()
const router = useRouter()
const store = useExperienceStore()

const left = ref(LocalStorage.getItem<boolean>('mynet_drawer_open') ?? true)
const loginOpen = ref(false)
const showLocalAi = useAssistantDrawer('byo')

watch(left, (open) => LocalStorage.set('mynet_drawer_open', open))

const formLabel = computed(() => (store.isGateway ? 'GW' : 'PC'))

const session = computed(() => {
  const w = store.experience?.wizard as Record<string, unknown> | undefined
  const node =
    store.identityName ||
    String(w?.node_name || '') ||
    String((store.experience?.node as { node_name?: string } | undefined)?.node_name || '') ||
    ''
  return {
    zone: String(w?.tenant_name || ''),
    user: String(w?.user_email || ''),
    node
  }
})

const localStatusDotClass = computed(() => {
  const tone = store.uiStateLabel?.tone
  if (tone === 'ok') return 'dot--ok'
  if (tone === 'warn') return 'dot--warn'
  if (tone === 'error') return 'dot--err'
  return 'dot--muted'
})

const currentBreadcrumbLabel = computed(() => {
  return String(route.meta?.title || (store.isGateway ? '网关总览' : '本机状态'))
})

const localNavItems = computed(() => {
  if (store.isGateway) {
    return [
      { to: '/local/overview', label: '网关总览', icon: 'space_dashboard' },
      { to: '/local/peers', label: '节点与对端', icon: 'lan' }
    ]
  }
  return [
    { to: '/local/home', label: '本机状态', icon: 'home' },
    { to: '/local/node', label: '节点配置', icon: 'hub' }
  ]
})

const networkNavItems = computed(() => {
  if (store.isGateway) {
    return [
      { to: '/local/network', label: '节点路由', icon: 'alt_route' },
      { to: '/local/acceleration/proxy', label: '域名加速', icon: 'public' },
      { to: '/local/acceleration/utc', label: 'TCP 加速', icon: 'bolt' },
      { to: '/local/split', label: '分流与 DNS', icon: 'call_split' },
      { to: '/local/exit', label: '出口与 ACL', icon: 'policy' },
      { to: '/local/services', label: '服务与插件', icon: 'apps' }
    ]
  }
  return [
    { to: '/local/network', label: '节点路由', icon: 'alt_route' },
    { to: '/local/acceleration/proxy', label: '域名加速', icon: 'public' },
    { to: '/local/acceleration/utc', label: 'TCP 加速', icon: 'bolt' }
  ]
})

const systemNavItems = computed(() => [
  { to: '/local/settings', label: '系统配置', icon: 'tune' },
  { to: '/local/diagnostics', label: '故障诊断', icon: 'troubleshoot' },
  { to: '/local/logs', label: '运行日志', icon: 'article' }
])

const banner = computed(() => {
  const s = store.uiState
  if (s === 'needs_login') {
    return {
      title: '需要登录',
      detail: '本机会话已失效，请重新登录以同步云端配置。',
      tone: 'warn' as const,
      actionLabel: '去登录'
    }
  }
  if (s === 'needs_install') {
    return {
      title: '本机能力未就绪',
      detail: '请完成安装或修复后继续。',
      tone: 'warn' as const,
      actionLabel: '去处理'
    }
  }
  if (s === 'needs_configuration') {
    return {
      title: '需要完成节点配置',
      detail: '已登录，但本机节点尚未接入。',
      tone: 'warn' as const,
      actionLabel: '去配置'
    }
  }
  if (s === 'error' && store.error) {
    return {
      title: store.error.message,
      detail: store.error.reasonCode ? `reason_code: ${store.error.reasonCode}` : '',
      tone: 'error' as const,
      actionLabel: store.error.retryable ? '重试' : undefined
    }
  }
  if (s === 'degraded') {
    return {
      title: '降级运行',
      detail: '部分能力不可用，页面仍可操作。',
      tone: 'warn' as const,
      actionLabel: '查看详情'
    }
  }
  return null
})

function openHelpDocs() {
  const base = import.meta.env.BASE_URL || '/'
  window.open(`${base}docs/help/`, '_blank', 'noopener')
}

function onLoggedIn() {
  void refreshView()
}

async function onRefresh() {
  await Promise.all([refreshView(true), store.refreshNames().catch(() => undefined)])
}

function onBannerAction() {
  const s = store.uiState
  if (s === 'needs_login') {
    loginOpen.value = true
    return
  }
  if (s === 'needs_configuration' || s === 'needs_install') {
    router.push('/local/onboarding').catch(() => undefined)
    return
  }
  if (s === 'degraded') {
    router.push('/local/diagnostics').catch(() => undefined)
    return
  }
  if (s === 'error' && store.error?.retryable) {
    store.refreshAll().catch(() => undefined)
    return
  }
  store.refreshAll().catch(() => undefined)
}

const showNode = computed(() => [
  'home', 'node-local', 'overview', 'peers', 'network', 'acceleration-proxy', 'acceleration-utc'
].includes(String(route.name)))

async function refreshView(force = false) {
  await store.refreshAll(force)
  if (showNode.value && !store.nodeReady) await store.refreshNode(false)
}

function backgroundRefresh() {
  if (document.hidden || store.applying || loginOpen.value || store.loading) return
  if (showNode.value) void store.refreshNode(false)
}

watch(() => route.path, backgroundRefresh)
let refreshTimer: number
function onStorage(event: StorageEvent) {
  if (event.key === NODE_NAMES_KEY || event.key === null) store.syncNames()
}

function onAuthExpired() {
  store.resetSession()
  loginOpen.value = true
}

onMounted(() => {
  void refreshView()
  refreshTimer = window.setInterval(backgroundRefresh, runtimeInterval)
  document.addEventListener('visibilitychange', backgroundRefresh)
  window.addEventListener('storage', onStorage)
  window.addEventListener(AUTH_EXPIRED_EVENT, onAuthExpired)
})

onUnmounted(() => {
  window.clearInterval(refreshTimer)
  document.removeEventListener('visibilitychange', backgroundRefresh)
  window.removeEventListener('storage', onStorage)
  window.removeEventListener(AUTH_EXPIRED_EVENT, onAuthExpired)
})
</script>

<style lang="scss" scoped>
.local-layout {
  .shell-header {
    background: #ffffff;
    color: #0f172a;
    border-bottom: 1px solid #e2e8f0;
    box-shadow: none;
  }

  .shell-toolbar {
    min-height: 54px;
    padding: 0 20px;
  }

  .drawer-toggle-btn {
    width: 30px;
    height: 30px;
    color: #475569;
    border-radius: 8px;

    &:hover {
      background: #f0fdfa;
      color: #0f766e;
    }
  }

  .shell-breadcrumbs {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13.5px;
    min-width: 0;
  }

  .form-badge {
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 6px;
    border-radius: 6px;
    background: #f0fdfa;
    border: 1px solid #ccfbf1;
    color: #0f766e;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.3px;
    flex-shrink: 0;
  }

  .status-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;

    &.dot--ok { background: #16a34a; }
    &.dot--warn { background: #f59e0b; }
    &.dot--err { background: #dc2626; }
    &.dot--muted { background: #cbd5e1; }
  }

  .crumb-link {
    color: #64748b;
    max-width: 180px;
    cursor: pointer;
    transition: color 0.15s ease;

    &:hover {
      color: #0f172a;
    }
  }

  .crumb-sep {
    color: #cbd5e1;
    flex-shrink: 0;
  }

  .crumb-current {
    color: #0f172a;
    font-weight: 500;
  }

  :deep(.local-drawer) {
    background: #ffffff;
    border-right-color: #e2e8f0;
  }

  .sidebar-shell {
    height: 100%;
    display: flex;
    flex-direction: column;
    background: #ffffff;
  }

  .drawer-brand {
    height: 54px;
    padding: 0 12px 0 16px;
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
  }

  .brand-logo {
    width: 28px;
    height: 28px;
    border-radius: 8px;
  }

  .brand-title {
    font-size: 16px;
    font-weight: 700;
    letter-spacing: 0.2px;
    color: #0f172a;
  }

  .collapse-btn {
    color: #64748b;

    &:hover {
      color: #0f172a;
      background: #f8fafc;
    }
  }

  .mode-switcher-slot {
    padding: 4px 12px 10px;
    border-bottom: 1px solid #e2e8f0;
    margin-bottom: 6px;
  }

  .sidebar-scroll {
    flex: 1;
    overflow-y: auto;
    padding-bottom: 12px;
  }

  .section-label {
    padding: 10px 16px 4px;
    font-size: 11.5px;
    font-weight: 600;
    color: #64748b;
    letter-spacing: 0.02em;
  }

  .sidebar-section {
    padding: 2px 10px;
  }

  .sidebar-divider {
    height: 1px;
    background: #e2e8f0;
    margin: 8px 14px;
  }

  .sidebar-item {
    position: relative;
    border-radius: 9px;
    min-height: 36px;
    margin: 2px 0;
    padding: 0 10px;
    color: var(--ui-text-secondary, #475569);
    font-size: 13.5px;
    border: 1px solid transparent;
    transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;

    :deep(.q-item__section--avatar) {
      min-width: 30px;
      color: var(--ui-text-muted, #64748b);
    }

    &:hover {
      background: var(--ui-bg-subtle, #f1f5f9);
      color: var(--ui-text-primary, #0f172a);
    }

    &.sidebar-item--active {
      background: var(--ui-brand-local-soft, #d9f5f0);
      border-color: var(--ui-brand-local-border, #99dfd3);
      color: var(--ui-brand-local, #0f766e);
      font-weight: 600;

      &::before {
        content: '';
        position: absolute;
        left: 0;
        top: 7px;
        bottom: 7px;
        width: 3px;
        border-radius: 0 3px 3px 0;
        background: var(--ui-brand-local, #0f766e);
      }

      :deep(.q-item__section--avatar),
      :deep(.q-icon) {
        color: var(--ui-brand-local, #0f766e);
      }
    }
  }



  .sidebar-footer {
    flex-shrink: 0;
    padding: 8px 10px 12px;
    border-top: 1px solid #e2e8f0;
  }

  .local-page-container {
    background: var(--ui-bg-canvas, #f8fafc);
  }
}

.local-page-pad {
  padding: 20px 24px 32px;
}

.local-page-shell {
  max-width: var(--ui-content-max, 1200px);
  margin: 0 auto;
  width: 100%;
}

@media (max-width: 900px) {
  .local-page-pad {
    padding: 14px 14px 24px;
  }
}

.body--dark {
  .local-layout {
    .shell-header {
      background: #0f172a;
      color: #f8fafc;
      border-bottom-color: #1e293b;
    }

    .form-badge {
      background: rgba(20, 184, 166, 0.16);
      border-color: rgba(20, 184, 166, 0.28);
      color: #5eead4;
    }

    .crumb-current,
    .brand-title {
      color: #f8fafc;
    }

    .crumb-link:hover {
      color: #f8fafc;
    }

    :deep(.local-drawer),
    .sidebar-shell {
      background: #0f172a;
      border-right-color: #1e293b;
    }

    .mode-switcher-slot,
    .sidebar-footer {
      border-color: #1e293b;
    }

    .sidebar-divider {
      background: #1e293b;
    }

    .sidebar-item {
      color: #cbd5e1;

      &:hover {
        background: #1e293b;
        color: #f8fafc;
      }

      &.sidebar-item--active {
        background: rgba(20, 184, 166, 0.16);
        color: #5eead4;

        :deep(.q-item__section--avatar),
        :deep(.q-icon) {
          color: #5eead4;
        }
      }
    }

    .local-page-container {
      background: #020617;
    }
  }
}

.ai-fab {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 3000;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.22);
  transition: transform 0.15s ease, box-shadow 0.15s ease;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 12px 28px rgba(15, 23, 42, 0.28);
  }
}

@media (max-width: 599px) {
  .ai-fab {
    right: 16px;
    bottom: 16px;
  }
}
</style>
