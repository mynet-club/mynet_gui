<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell">
      <AppPageHeader
        :title="$t('zoneServices.navigation.publicServices')"
        :subtitle="$t('zoneServices.navigation.publicServicesDescription')"
      >
        <template #actions>
          <router-link to="/cloud/services" class="ui-btn ui-btn--ghost ui-btn--sm">
            <q-icon name="arrow_back" size="15px" />
            <span>服务与出口</span>
          </router-link>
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
        </template>
      </AppPageHeader>

      <ResponsiveCardGrid
        :items="publicServices"
        :loading="loading"
        variant="standard"
        spacing="normal"
        :empty-icon="'public'"
        :empty-title="$t('zoneServices.empty.publicServices')"
        :empty-description="$t('zoneServices.empty.publicServicesDesc')"
      >
        <template #default="{ item }">
          <ServiceCard
            :service="item"
            category="public"
            @connect="handleConnect"
            @details="handleDetails"
          />
        </template>
      </ResponsiveCardGrid>

      <q-dialog v-model="showDetailsDialog">
        <div class="svc-detail-modal">
          <div class="svc-detail-modal__head">
            <h2 class="svc-detail-modal__title">{{ $t('zoneServices.serviceCard.details') }}</h2>
            <button type="button" class="ui-btn ui-btn--ghost svc-detail-modal__close" @click="showDetailsDialog = false">
              <q-icon name="close" size="18px" />
            </button>
          </div>
          <div v-if="selectedService" class="svc-detail-modal__body">
            <div class="svc-detail-modal__kv">
              <span>{{ $t('zoneServices.form.serviceName') }}</span>
              <strong>{{ selectedService.service_name }}</strong>
            </div>
            <div class="svc-detail-modal__kv">
              <span>{{ $t('zoneServices.form.serviceType') }}</span>
              <strong>{{ selectedService.service_type }}</strong>
            </div>
            <div class="svc-detail-modal__kv">
              <span>{{ $t('zoneServices.form.serviceAddress') }}</span>
              <strong class="ui-mono">{{ formatServiceAddress(selectedService) }}</strong>
            </div>
            <div class="svc-detail-modal__kv">
              <span>{{ $t('zoneServices.form.serviceProtocol') }}</span>
              <strong>{{ selectedService.service_protocol.toUpperCase() }}</strong>
            </div>
            <div v-if="selectedService.service_description" class="svc-detail-modal__kv">
              <span>{{ $t('zoneServices.form.serviceDescription') }}</span>
              <strong>{{ selectedService.service_description }}</strong>
            </div>
          </div>
          <div class="svc-detail-modal__foot">
            <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" @click="showDetailsDialog = false">
              {{ $t('common.close') }}
            </button>
          </div>
        </div>
      </q-dialog>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuasar } from 'quasar'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import ResponsiveCardGrid from '../../components/common/ResponsiveCardGrid.vue'
import ServiceCard from '../../components/zone/ServiceCard.vue'
import { useZoneServices } from '../../composables/useZoneServices'
import type { ZoneService } from '../../types/zoneService'

const { t } = useI18n()
const $q = useQuasar()
const { loading, publicServices, loadAllServices } = useZoneServices()

const showDetailsDialog = ref(false)
const selectedService = ref<ZoneService | null>(null)

onMounted(async () => {
  await handleRefresh()
})

const handleRefresh = async () => {
  await loadAllServices()
}

const handleConnect = async (service: ZoneService) => {
  $q.notify({
    type: 'info',
    message: t('zoneServices.messages.connectAttempt', { name: service.service_name }),
    position: 'top'
  })
}

const handleDetails = (service: ZoneService) => {
  selectedService.value = service
  showDetailsDialog.value = true
}

const formatServiceAddress = (service: ZoneService) => {
  const { service_address, service_port, service_protocol } = service
  if (!service_address) return 'N/A'
  if (service_address.startsWith('http://') || service_address.startsWith('https://')) return service_address
  return `${service_protocol}://${service_address}:${service_port}`
}
</script>

<style scoped lang="scss">
.cloud-page-pad {
  padding: 20px 24px 32px;
}

.svc-detail-modal {
  width: 500px;
  max-width: calc(100vw - 32px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  overflow: hidden;
}

.svc-detail-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.svc-detail-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.svc-detail-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.svc-detail-modal__body {
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.svc-detail-modal__kv {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;

  span { color: var(--ui-text-muted); }
  strong { color: var(--ui-text-primary); font-weight: 600; text-align: right; }
}

.svc-detail-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
}
</style>
