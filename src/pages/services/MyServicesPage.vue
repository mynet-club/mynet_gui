<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell">
      <AppPageHeader
        :title="$t('zoneServices.navigation.myServices')"
        :subtitle="$t('zoneServices.navigation.myServicesDescription')"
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
          <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" @click="handleAddService">
            <q-icon name="add" size="16px" />
            <span>{{ $t('zoneServices.addService') }}</span>
          </button>
        </template>
      </AppPageHeader>

      <ResponsiveCardGrid
        :items="myServices"
        :loading="loading"
        variant="standard"
        spacing="normal"
        :empty-icon="'person_add'"
        :empty-title="$t('zoneServices.empty.myServices')"
        :empty-description="$t('zoneServices.empty.myServicesDesc')"
      >
        <template #default="{ item }">
          <ServiceCard
            :service="item"
            category="my"
            @edit="handleEdit"
            @delete="askDelete"
            @share="handleShare"
          />
        </template>
        <template #emptyAction>
          <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" @click="handleAddService">
            {{ $t('zoneServices.addFirstService') }}
          </button>
        </template>
      </ResponsiveCardGrid>

      <ServiceEditDialog
        v-model="showServiceDialog"
        v-bind="editingService ? { service: editingService } : {}"
        @success="handleServiceSuccess"
      />

      <q-dialog v-model="showShareDialog">
        <div class="share-modal">
          <div class="share-modal__head">
            <div>
              <h2 class="share-modal__title">{{ $t('zoneServices.shareService') }}</h2>
              <div class="share-modal__sub">{{ $t('zoneServices.shareServiceDesc') }}</div>
            </div>
            <button type="button" class="ui-btn ui-btn--ghost share-modal__close" @click="showShareDialog = false">
              <q-icon name="close" size="18px" />
            </button>
          </div>
          <div class="share-modal__body">
            <textarea
              v-model="shareMessage"
              rows="3"
              class="share-modal__textarea"
              :placeholder="$t('zoneServices.shareMessagePlaceholder')"
            />
          </div>
          <div class="share-modal__foot">
            <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="showShareDialog = false">
              {{ $t('common.cancel') }}
            </button>
            <button
              type="button"
              class="ui-btn ui-btn--primary ui-btn--sm"
              :disabled="loading"
              @click="confirmShare"
            >
              <q-spinner v-if="loading" size="13px" color="white" />
              <span>{{ $t('zoneServices.confirmShare') }}</span>
            </button>
          </div>
        </div>
      </q-dialog>

      <AppConfirmDialog
        v-model="showDeleteConfirm"
        :title="$t('zoneServices.confirmDelete')"
        :message="pendingDeleteService ? $t('zoneServices.confirmDeleteMessage', { name: pendingDeleteService.service_name }) : ''"
        confirm-text="确认删除"
        :danger="true"
        :loading="deleting"
        @confirm="confirmDelete"
      />
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuasar } from 'quasar'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppConfirmDialog from '../../components/ui/AppConfirmDialog.vue'
import ResponsiveCardGrid from '../../components/common/ResponsiveCardGrid.vue'
import ServiceCard from '../../components/zone/ServiceCard.vue'
import ServiceEditDialog from '../../components/zone/ServiceEditDialog.vue'
import { useZoneServices } from '../../composables/useZoneServices'
import type { ZoneService } from '../../types/zoneService'

const { t } = useI18n()
const $q = useQuasar()
const { loading, myServices, loadMyServices, deleteService, shareService } = useZoneServices()

const showServiceDialog = ref(false)
const showShareDialog = ref(false)
const showDeleteConfirm = ref(false)
const deleting = ref(false)
const editingService = ref<ZoneService | null>(null)
const sharingService = ref<ZoneService | null>(null)
const pendingDeleteService = ref<ZoneService | null>(null)
const shareMessage = ref('')

onMounted(async () => {
  await handleRefresh()
})

const handleRefresh = async () => {
  await loadMyServices()
}

const handleAddService = () => {
  editingService.value = null
  showServiceDialog.value = true
}

const handleEdit = (service: ZoneService) => {
  editingService.value = service
  showServiceDialog.value = true
}

const askDelete = (service: ZoneService) => {
  pendingDeleteService.value = service
  showDeleteConfirm.value = true
}

const confirmDelete = async () => {
  if (!pendingDeleteService.value) return
  deleting.value = true
  try {
    const success = await deleteService(parseInt(pendingDeleteService.value.service_id))
    if (success) {
      showDeleteConfirm.value = false
      pendingDeleteService.value = null
      $q.notify({
        type: 'positive',
        message: t('zoneServices.messages.deleteSuccess'),
        position: 'top'
      })
      await handleRefresh()
    }
  } catch {
    $q.notify({
      type: 'negative',
      message: t('zoneServices.errors.deleteFailed'),
      position: 'top'
    })
  } finally {
    deleting.value = false
  }
}

const handleShare = (service: ZoneService) => {
  sharingService.value = service
  shareMessage.value = ''
  showShareDialog.value = true
}

const confirmShare = async () => {
  if (!sharingService.value) return
  try {
    const success = await shareService(sharingService.value.id, 1, shareMessage.value)
    if (success) {
      $q.notify({
        type: 'positive',
        message: t('zoneServices.messages.shareSuccess'),
        position: 'top'
      })
      showShareDialog.value = false
    }
  } catch {
    $q.notify({
      type: 'negative',
      message: t('zoneServices.errors.shareFailed'),
      position: 'top'
    })
  }
}

const handleServiceSuccess = async () => {
  editingService.value = null
  await handleRefresh()
}
</script>

<style scoped lang="scss">
.cloud-page-pad {
  padding: 20px 24px 32px;
}

.share-modal {
  width: 480px;
  max-width: calc(100vw - 32px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  overflow: hidden;
}

.share-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.share-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.share-modal__sub {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.share-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.share-modal__body {
  padding: 16px 20px;
}

.share-modal__textarea {
  width: 100%;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-bg-surface);
  color: var(--ui-text-primary);
  font-size: 13px;
  outline: none;

  &:focus {
    border-color: var(--ui-accent);
  }
}

.share-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
