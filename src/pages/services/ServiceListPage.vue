<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell cloud-services">
      <AppPageHeader
        title="网络加速与服务"
        subtitle="管理公开服务、好友共享服务、个人发布服务与域名加速出口"
      >
        <template #actions>
          <div class="ui-segmented" role="tablist">
            <button type="button" role="tab" @click="router.push('/cloud/utc/nodes')">
              UTC 网络加速
            </button>
            <button type="button" role="tab" class="is-active">
              服务与出口
            </button>
          </div>
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            :disabled="loading"
            @click="handleRefresh"
          >
            <q-spinner v-if="loading" size="13px" />
            <q-icon v-else name="refresh" size="15px" />
            <span>{{ $t('common.refresh') }}</span>
          </button>
          <button
            type="button"
            class="ui-btn ui-btn--primary ui-btn--sm"
            @click="navigateToMyServices"
          >
            <q-icon name="add" size="16px" />
            <span>{{ $t('zoneServices.addService') }}</span>
          </button>
        </template>
      </AppPageHeader>

      <div class="cloud-services__grid">
        <section
          v-for="item in navigationItems"
          :key="item.id"
          class="ui-card cloud-services__card"
          @click="item.action"
        >
          <div class="cloud-services__head">
            <div class="cloud-services__icon">
              <q-icon :name="item.icon" size="20px" />
            </div>
            <span class="ui-pill ui-pill--brand ui-mono">{{ item.count }}</span>
          </div>
          <div class="cloud-services__title">{{ item.title }}</div>
          <div class="cloud-services__desc">{{ item.description }}</div>
          <div class="cloud-services__foot">
            <span>{{ $t('common.enter') }}</span>
            <q-icon name="arrow_forward" size="15px" />
          </div>
        </section>
      </div>

      <PersonalProxyExitPanel />
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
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
    count: publicServices.value.length,
    action: () => router.push('/cloud/services/public')
  },
  {
    id: 'friends',
    title: t('navigation.services.friendServices'),
    description: t('navigation.services.friendServicesDescription'),
    icon: 'group',
    count: friendServices.value.length,
    action: () => router.push('/cloud/services/friends')
  },
  {
    id: 'my',
    title: t('navigation.services.myServices'),
    description: t('navigation.services.myServicesDescription'),
    icon: 'person_add',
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
.cloud-page-pad {
  padding: 20px 24px 32px;
}

.cloud-services__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 16px;
}

.cloud-services__card {
  margin-bottom: 0;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  cursor: pointer;
  transition: border-color 0.15s ease;

  &:hover {
    border-color: var(--ui-accent-border);
  }
}

.cloud-services__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.cloud-services__icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: var(--ui-accent-soft);
  color: var(--ui-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.cloud-services__title {
  font-size: 15px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.cloud-services__desc {
  margin-top: 6px;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--ui-text-muted);
  flex: 1;
}

.cloud-services__foot {
  margin-top: 14px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-accent);
}

@media (max-width: 900px) {
  .cloud-services__grid {
    grid-template-columns: 1fr;
  }
}
</style>
