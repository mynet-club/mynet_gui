<template>
  <ZoneWorkspaceShell active-tab="acceleration">
    <template #headerActions>
      <q-btn
        dense
        no-caps
        class="btn-ghost"
        icon="refresh"
        :label="$t('common.refresh')"
        @click="handleRefresh"
        :loading="loading"
      />
      <q-btn
        unelevated
        dense
        no-caps
        color="primary"
        icon="add"
        :label="$t('zoneServices.addService')"
        class="q-px-md"
        @click="navigateToMyServices"
      />
    </template>

    <!-- 子视图切换：UTC 网络加速 | 服务与出口 -->
    <div class="sub-segment-bar q-mb-md">
      <button
        type="button"
        class="sub-segment-btn"
        @click="router.push('/cloud/utc/nodes')"
      >
        <q-icon name="speed" size="16px" />
        <span>UTC 网络加速</span>
      </button>
      <button type="button" class="sub-segment-btn sub-segment-btn--active">
        <q-icon name="apps" size="16px" />
        <span>服务与出口</span>
      </button>
    </div>

    <!-- 服务分类卡片 -->
    <div class="service-nav-grid">
      <div
        v-for="item in navigationItems"
        :key="item.id"
        class="service-nav-card"
        @click="item.action"
      >
        <div class="service-nav-card__head">
          <div class="service-nav-card__icon" :class="`service-nav-card__icon--${item.tone}`">
            <q-icon :name="item.icon" size="22px" />
          </div>
          <span class="service-count-pill" :class="`service-count-pill--${item.tone}`">
            {{ item.count }}
          </span>
        </div>

        <div class="service-nav-card__title">{{ item.title }}</div>
        <div class="service-nav-card__desc">{{ item.description }}</div>

        <div class="service-nav-card__foot">
          <span>{{ $t('common.enter') }}</span>
          <q-icon name="arrow_forward" size="16px" />
        </div>
      </div>
    </div>

    <PersonalProxyExitPanel />
  </ZoneWorkspaceShell>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import ZoneWorkspaceShell from '../../components/zone/ZoneWorkspaceShell.vue'
import PersonalProxyExitPanel from '../../components/services/PersonalProxyExitPanel.vue'
import { useZoneServices } from '../../composables/useZoneServices'

const router = useRouter()
const { t } = useI18n()

const {
  loading,
  publicServices,
  friendServices,
  myServices,
  loadAllServices
} = useZoneServices()

const navigationItems = computed(() => [
  {
    id: 'public',
    title: t('navigation.services.publicServices'),
    description: t('navigation.services.publicServicesDescription'),
    icon: 'public',
    tone: 'brand',
    count: publicServices.value.length,
    action: () => router.push('/cloud/services/public')
  },
  {
    id: 'friends',
    title: t('navigation.services.friendServices'),
    description: t('navigation.services.friendServicesDescription'),
    icon: 'group',
    tone: 'ok',
    count: friendServices.value.length,
    action: () => router.push('/cloud/services/friends')
  },
  {
    id: 'my',
    title: t('navigation.services.myServices'),
    description: t('navigation.services.myServicesDescription'),
    icon: 'person_add',
    tone: 'indigo',
    count: myServices.value.length,
    action: () => router.push('/cloud/services/my')
  }
])

onMounted(async () => {
  await handleRefresh()
})

const handleRefresh = async () => {
  await loadAllServices()
}

const navigateToMyServices = () => {
  router.push('/cloud/services/my')
}
</script>

<style scoped lang="scss">
.sub-segment-bar {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border-radius: 11px;
  background: var(--cloud-surface, #ffffff);
  border: 1px solid var(--cloud-border, #e2e8f0);
}

.sub-segment-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--cloud-text-secondary, #475569);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover {
    color: var(--cloud-text, #0f172a);
  }

  &--active {
    background: var(--cloud-primary-soft, #eff6ff);
    color: var(--cloud-primary, #2563eb);
    font-weight: 600;
  }
}

.service-nav-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.service-nav-card {
  display: flex;
  flex-direction: column;
  padding: 20px;
  background: var(--cloud-surface, #ffffff);
  border: 1px solid var(--cloud-border, #e2e8f0);
  border-radius: 14px;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.15s ease;

  &:hover {
    border-color: #93c5fd;
    box-shadow: 0 6px 18px rgba(37, 99, 235, 0.08);
    transform: translateY(-1px);
  }
}

.service-nav-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.service-nav-card__icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;

  &--brand { background: #eff6ff; color: #2563eb; }
  &--ok { background: #dcfce7; color: #16a34a; }
  &--indigo { background: #eef2ff; color: #4f46e5; }
}

.service-count-pill {
  min-width: 26px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;

  &--brand { background: #eff6ff; color: #1d4ed8; }
  &--ok { background: #dcfce7; color: #15803d; }
  &--indigo { background: #eef2ff; color: #4338ca; }
}

.service-nav-card__title {
  font-size: 15.5px;
  font-weight: 600;
  color: var(--cloud-text, #0f172a);
}

.service-nav-card__desc {
  font-size: 13px;
  line-height: 1.5;
  color: var(--cloud-text-muted, #64748b);
  margin-top: 6px;
  flex: 1;
}

.service-nav-card__foot {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 16px;
  font-size: 13px;
  font-weight: 600;
  color: var(--cloud-primary, #2563eb);
}

@media (max-width: 900px) {
  .service-nav-grid {
    grid-template-columns: 1fr;
  }
}

.body--dark {
  .sub-segment-btn--active {
    background: rgba(59, 130, 246, 0.2);
    color: #93c5fd;
  }

  .service-nav-card__icon--brand,
  .service-count-pill--brand {
    background: rgba(37, 99, 235, 0.2);
    color: #93c5fd;
  }

  .service-nav-card__icon--ok,
  .service-count-pill--ok {
    background: rgba(22, 163, 74, 0.2);
    color: #4ade80;
  }

  .service-nav-card__icon--indigo,
  .service-count-pill--indigo {
    background: rgba(79, 70, 229, 0.22);
    color: #a5b4fc;
  }
}
</style>
