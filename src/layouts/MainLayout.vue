<template>
  <q-layout view="lHh Lpr lFf" data-space="cloud" class="main-layout theme-transition">
    <!-- 顶部栏：左面包屑（多区用户才可点击切换）+ 右工具栏（仅状态/语言/主题/通知/账号，不含一级空间切换） -->
    <q-header class="soft-header soft-header--cloud">
      <q-toolbar class="shell-toolbar">
        <q-btn
          v-if="!leftDrawerOpen || $q.screen.lt.md"
          flat
          dense
          round
          size="sm"
          icon="menu"
          :aria-label="$t('common.navigation')"
          :aria-expanded="leftDrawerOpen"
          @click="toggleLeftDrawer"
          class="drawer-toggle-btn q-mr-xs"
        >
          <q-tooltip>展开侧边栏</q-tooltip>
        </q-btn>

        <!-- 面包屑导航（仅多网络区用户提供轻下拉切换，99% 单区用户零干扰） -->
        <nav class="shell-breadcrumbs ellipsis" aria-label="Breadcrumb">
          <template v-if="currentTenant?.name">
            <button
              v-if="hasMultipleTenants"
              type="button"
              class="crumb-zone-btn"
            >
              <span class="ellipsis">{{ currentTenant.name }}</span>
              <q-icon name="expand_more" size="15px" />
              <q-menu anchor="bottom left" self="top left" :offset="[0, 6]">
                <q-list dense style="min-width: 210px; padding: 6px;">
                  <q-item-label header class="text-caption text-weight-bold q-py-xs">
                    切换网络区
                  </q-item-label>
                  <q-item
                    v-for="tenant in availableTenants"
                    :key="tenant.tenant_id"
                    clickable
                    v-close-popup
                    :active="tenant.tenant_id === currentTenant?.tenant_id"
                    @click="handleSwitchTenant(tenant.tenant_id)"
                  >
                    <q-item-section>
                      <q-item-label class="ellipsis">{{ tenant.name }}</q-item-label>
                      <q-item-label caption class="ellipsis">
                        {{ tenant.gateway_domain || tenant.slug || `ID ${tenant.tenant_id}` }}
                      </q-item-label>
                    </q-item-section>
                    <q-item-section side v-if="tenant.tenant_id === currentTenant?.tenant_id">
                      <q-icon name="check" color="primary" size="16px" />
                    </q-item-section>
                  </q-item>
                </q-list>
              </q-menu>
            </button>
            <span
              v-else
              class="crumb-link ellipsis"
              @click="router.push('/cloud/nodes')"
            >
              {{ currentTenant.name }}
            </span>
            <q-icon name="chevron_right" size="15px" class="crumb-sep" />
          </template>
          <span class="crumb-current">{{ currentBreadcrumbLabel }}</span>
        </nav>

        <q-space />

        <!-- 右侧全局偏好与账号入口（唯一的用户信息/登出位置） -->
        <HeaderUtilityBar mode="cloud" />
      </q-toolbar>
    </q-header>

    <!-- 左侧高留白侧边栏（256px）：单 Logo → 一级空间切换 → 高频云端导航 → 底部仅帮助 -->
    <q-drawer
      v-model="leftDrawerOpen"
      show-if-above
      bordered
      class="sidebar-menu"
      :width="220"
      :breakpoint="1024"
    >
      <div class="sidebar-shell">
        <!-- 1. 唯一品牌 Logo + 折叠按钮 -->
        <div class="drawer-brand">
          <img :src="iconUrl" alt="MyNet" class="brand-logo" />
          <span class="brand-title">{{ $t('app.name') }}</span>
          <q-space />
          <q-btn
            flat
            dense
            round
            size="sm"
            icon="keyboard_double_arrow_left"
            class="collapse-btn"
            aria-label="收起侧边栏"
            @click="toggleLeftDrawer"
          >
            <q-tooltip>收起侧边栏</q-tooltip>
          </q-btn>
        </div>

        <!-- 2. 一级空间切换：本机设备 | 云端空间（位于导航树根节点，与右栏偏好设置严格分层） -->
        <div v-if="inLocalHost" class="mode-switcher-slot">
          <ModeSwitcher block />
        </div>

        <!-- 3. 云端三段式导航：概览 / 核心网络 / 协作与空间 -->
        <div class="sidebar-scroll">
          <div class="section-label">概览</div>
          <q-list dense class="sidebar-section">
            <q-item
              clickable
              to="/cloud/dashboard"
              :active="isPathActive('/cloud/dashboard')"
              class="sidebar-item"
            >
              <q-item-section avatar>
                <q-icon name="space_dashboard" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>控制中心</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>

          <div class="sidebar-divider" />

          <div class="section-label">核心网络</div>
          <q-list dense class="sidebar-section">
            <q-item
              clickable
              to="/cloud/nodes"
              :active="isPathActive('/cloud/nodes')"
              class="sidebar-item"
            >
              <q-item-section avatar>
                <q-icon name="devices" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>我的设备</q-item-label>
              </q-item-section>
              <q-item-section v-if="zoneWorkspaceStore.totalNodes > 0" side>
                <span
                  class="count-badge"
                  :class="{ 'count-badge--active': isPathActive('/cloud/nodes') }"
                >
                  {{ zoneWorkspaceStore.totalNodes }}
                </span>
              </q-item-section>
            </q-item>

            <q-item
              clickable
              to="/cloud/routes"
              :active="isPathActive('/cloud/routes')"
              class="sidebar-item"
            >
              <q-item-section avatar>
                <q-icon name="alt_route" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>连接与路由</q-item-label>
              </q-item-section>
              <q-item-section v-if="zoneWorkspaceStore.pendingRoutes > 0" side>
                <span class="count-badge count-badge--warn">
                  {{ zoneWorkspaceStore.pendingRoutes }}
                </span>
              </q-item-section>
            </q-item>

            <q-item
              clickable
              to="/cloud/utc/nodes"
              :active="isPathActive('/cloud/utc') || isPathActive('/cloud/services')"
              class="sidebar-item"
            >
              <q-item-section avatar>
                <q-icon name="speed" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>加速与服务</q-item-label>
              </q-item-section>
            </q-item>

            <q-item
              clickable
              to="/cloud/ip-resources"
              :active="isPathActive('/cloud/ip-resources')"
              class="sidebar-item"
            >
              <q-item-section avatar>
                <q-icon name="layers" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>IP 资源</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>

          <div class="sidebar-divider" />

          <div class="section-label">协作与空间</div>
          <q-list dense class="sidebar-section">
            <q-item
              clickable
              to="/cloud/social/friends"
              :active="isPathActive('/cloud/social')"
              class="sidebar-item"
            >
              <q-item-section avatar>
                <q-icon name="people_outline" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>好友与协作</q-item-label>
              </q-item-section>
              <q-item-section v-if="zoneWorkspaceStore.pendingFriends > 0" side>
                <span class="count-badge count-badge--warn">
                  {{ zoneWorkspaceStore.pendingFriends }}
                </span>
              </q-item-section>
            </q-item>

            <q-item
              clickable
              to="/cloud/tenants"
              :active="isPathActive('/cloud/tenants')"
              class="sidebar-item"
            >
              <q-item-section avatar>
                <q-icon name="tune" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>网络区设置</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
        </div>

        <!-- 4. 底部保留极致版视图与帮助文档 -->
        <div class="sidebar-footer">
          <q-list dense>
            <q-item clickable to="/lite" class="sidebar-item">
              <q-item-section avatar>
                <q-icon name="bolt" size="18px" />
              </q-item-section>
              <q-item-section>
                <q-item-label>极致版视图</q-item-label>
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

    <!-- Main Content -->
    <q-page-container>
      <router-view />
    </q-page-container>

    <!-- AI 助手悬浮入口 -->
    <q-btn
      v-if="user"
      class="ai-fab"
      round
      unelevated
      color="primary"
      icon="smart_toy"
      size="lg"
      :aria-label="$t('ai.title')"
      @click="showAi = true"
    >
      <q-tooltip anchor="top middle" self="bottom middle">{{ $t('ai.title') }}</q-tooltip>
    </q-btn>

    <ScopedByokAssistant :key="JSON.stringify([currentTenant?.tenant_id, user?.user_id])" v-model="showAi" />
  </q-layout>
</template>

<script setup lang="ts">
const iconUrl = (import.meta.env.BASE_URL || '/') + 'icons/icon.png'
import { ref, computed, onMounted, watch } from 'vue'
import debug from '../utils/debug'
import { useRoute, useRouter } from 'vue-router'
import { LocalStorage } from 'quasar'
import { useAuthStore } from '../stores/auth'
import { useZoneWorkspaceStore } from '../stores/zoneWorkspace'
import { useTenants } from '../composables/useTenants'
import { useAssistantDrawer } from '../services/ai/assistantSessionController'
import ScopedByokAssistant from '../components/ai/ScopedByokAssistant.vue'
import ModeSwitcher from '../components/common/ModeSwitcher.vue'
import HeaderUtilityBar from '../components/common/HeaderUtilityBar.vue'
import { isLocalMode } from '../config/localMode'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const zoneWorkspaceStore = useZoneWorkspaceStore()
const { currentTenant, availableTenants, switchTenant } = useTenants()
const inLocalHost = isLocalMode()

const leftDrawerOpen = ref(LocalStorage.getItem<boolean>('mynet_drawer_open') ?? true)
const showAi = useAssistantDrawer('cloud')

const user = computed(() => authStore.user)
const hasMultipleTenants = computed(() => availableTenants.value.length > 1)

const isPathActive = (prefix: string) =>
  route.path === prefix || route.path.startsWith(`${prefix}/`)

const currentBreadcrumbLabel = computed(() => {
  if (isPathActive('/cloud/nodes')) return '我的设备'
  if (isPathActive('/cloud/routes')) return '连接与路由'
  if (isPathActive('/cloud/utc') || isPathActive('/cloud/services')) return '加速与服务'
  if (isPathActive('/cloud/tenants')) return '网络区设置'
  if (isPathActive('/cloud/ip-resources')) return 'IP 资源'
  if (isPathActive('/cloud/social')) return '好友与协作'
  if (isPathActive('/cloud/dashboard')) return '控制中心'
  if (isPathActive('/cloud/profile')) return '个人资料'
  return String(route.meta?.title || '工作台')
})

const toggleLeftDrawer = () => {
  leftDrawerOpen.value = !leftDrawerOpen.value
}

async function handleSwitchTenant(tenantId: number) {
  if (currentTenant.value?.tenant_id === tenantId) return
  const switched = await switchTenant(tenantId)
  if (switched) {
    await zoneWorkspaceStore.refreshSummary(true)
  }
}

function openHelpDocs() {
  const base = import.meta.env.BASE_URL || '/'
  window.open(`${base}docs/help/`, '_blank', 'noopener')
}

onMounted(async () => {
  watch(leftDrawerOpen, (open) => LocalStorage.set('mynet_drawer_open', open))

  if (authStore.isAuthenticated) {
    try {
      await authStore.restoreCurrentTenant()
      await zoneWorkspaceStore.refreshSummary()
    } catch (error) {
      debug.error('🔧 [MainLayout] Failed to load tenants:', error)
    }
  }
})
</script>

<style lang="scss" scoped>
.main-layout {
  .soft-header {
    background: var(--cloud-surface, #ffffff);
    border-bottom: 1px solid var(--cloud-border, #e2e8f0);
    box-shadow: none;

    .shell-toolbar {
      min-height: 54px;
      padding: 0 20px;
      color: var(--cloud-text, #0f172a);
    }
  }

  .drawer-toggle-btn {
    width: 30px;
    height: 30px;
    color: var(--cloud-text-secondary, #475569) !important;
    border-radius: 8px !important;

    &:hover {
      background: var(--cloud-primary-soft, #eff6ff) !important;
      color: var(--cloud-primary, #2563eb) !important;
    }
  }

  .shell-breadcrumbs {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 13.5px;
    min-width: 0;
  }

  .crumb-zone-btn {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 3px 6px;
    margin-left: -6px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--cloud-text-muted, #64748b);
    font-size: 13.5px;
    cursor: pointer;
    max-width: 200px;

    &:hover {
      background: var(--cloud-surface-subtle, #f1f5f9);
      color: var(--cloud-text, #0f172a);
    }
  }

  .crumb-link {
    color: var(--cloud-text-muted, #64748b);
    cursor: pointer;
    max-width: 180px;
    transition: color 0.15s ease;

    &:hover {
      color: var(--cloud-text, #0f172a);
    }
  }

  .crumb-sep {
    color: var(--cloud-border-strong, #cbd5e1);
    flex-shrink: 0;
  }

  .crumb-current {
    color: var(--cloud-text, #0f172a);
    font-weight: 500;
  }

  .sidebar-menu,
  .sidebar-shell {
    background: var(--cloud-surface, #ffffff);
  }

  .sidebar-shell {
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  .drawer-brand {
    height: 54px;
    padding: 0 12px 0 16px;
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;

    .brand-logo {
      width: 28px;
      height: 28px;
      border-radius: 8px;
    }

    .brand-title {
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 0.2px;
      color: var(--cloud-text, #0f172a);
    }

    .collapse-btn {
      color: var(--cloud-text-muted, #64748b);

      &:hover {
        color: var(--cloud-text, #0f172a);
        background: var(--cloud-surface-subtle, #f8fafc);
      }
    }
  }

  .mode-switcher-slot {
    padding: 4px 12px 10px;
    border-bottom: 1px solid var(--cloud-border, #e2e8f0);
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
    color: var(--cloud-text-muted, #64748b);
    letter-spacing: 0.02em;
  }

  .sidebar-section {
    padding: 2px 10px;
  }

  .sidebar-divider {
    height: 1px;
    background: var(--cloud-border, #e2e8f0);
    margin: 8px 14px;
  }

  .sidebar-item {
    position: relative;
    border-radius: 9px;
    min-height: 36px;
    margin: 2px 0;
    padding: 0 10px;
    font-size: 13.5px;
    color: var(--ui-text-secondary, #475569);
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

    &.q-item--active,
    &.q-router-link--active {
      background: var(--ui-brand-cloud-soft, #dceafe);
      border-color: var(--ui-brand-cloud-border, #93c5fd);
      color: var(--ui-brand-cloud, #2563eb);
      font-weight: 600;

      &::before {
        content: '';
        position: absolute;
        left: 0;
        top: 7px;
        bottom: 7px;
        width: 3px;
        border-radius: 0 3px 3px 0;
        background: var(--ui-brand-cloud, #2563eb);
      }

      :deep(.q-item__section--avatar),
      .q-icon {
        color: var(--ui-brand-cloud, #2563eb);
      }
    }
  }

  .count-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 20px;
    padding: 0 6px;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 600;
    background: #f1f5f9;
    color: #475569;
    flex-shrink: 0;

    &--active {
      background: #dbeafe;
      color: #1d4ed8;
    }

    &--warn {
      background: #fef3c7;
      color: #b45309;
    }
  }

  .sidebar-footer {
    flex-shrink: 0;
    padding: 8px 10px 12px;
    border-top: 1px solid var(--cloud-border, #e2e8f0);
  }
}

.body--dark {
  .main-layout {
    .soft-header,
    .sidebar-shell,
    .sidebar-menu {
      background: #0f172a;
      border-color: #1e293b;
    }

    .count-badge {
      background: #1e293b;
      color: #94a3b8;

      &--active {
        background: rgba(59, 130, 246, 0.25);
        color: #93c5fd;
      }

      &--warn {
        background: rgba(245, 158, 11, 0.2);
        color: #fcd34d;
      }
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
