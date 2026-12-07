<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell friend-requests-page">
      <AppPageHeader
        :title="$t('social.friendRequests.title')"
        :subtitle="$t('social.subtitle')"
      >
        <template #actions>
          <div class="ui-segmented" role="tablist">
            <button
              type="button"
              role="tab"
              :class="{ 'is-active': requestType === 'received' }"
              @click="handleRequestTypeChange('received')"
            >
              {{ $t('social.friendRequests.received') }}
            </button>
            <button
              type="button"
              role="tab"
              :class="{ 'is-active': requestType === 'sent' }"
              @click="handleRequestTypeChange('sent')"
            >
              {{ $t('social.friendRequests.sent') }}
            </button>
          </div>
          <router-link to="/cloud/social/friends" class="ui-btn ui-btn--outline ui-btn--sm">
            <q-icon name="arrow_back" size="15px" />
            <span>{{ $t('navigation.social.friends') }}</span>
          </router-link>
        </template>
      </AppPageHeader>

      <section class="ui-card fr-card">
        <div v-if="loading && currentRequests.length === 0" class="fr-center">
          <q-spinner color="primary" size="26px" />
        </div>

        <div v-else-if="currentRequests.length === 0" class="fr-center">
          <div class="fr-empty-title">{{ $t('social.friendRequests.noRequests') }}</div>
        </div>

        <div v-else class="fr-table-wrap">
          <table class="ui-table">
            <thead>
              <tr>
                <th>{{ requestType === 'received' ? '申请人' : '对方用户' }}</th>
                <th>{{ $t('social.friendRequests.message') }}</th>
                <th>{{ $t('social.friendRequests.requestTime') }}</th>
                <th>状态</th>
                <th class="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="request in currentRequests" :key="request.request_id">
                <td class="fr-strong">
                  {{ requestType === 'received' ? request.from_user_name : request.to_user_name }}
                </td>
                <td class="fr-muted">
                  {{ (request as any).remarks || request.message || '—' }}
                </td>
                <td class="ui-mono fr-muted">{{ formatDate(request.created_at) }}</td>
                <td>
                  <span class="ui-pill" :class="statusPillClass(request.status)">
                    {{ $t(`social.friendRequests.status.${request.status}`) }}
                  </span>
                </td>
                <td class="col-actions">
                  <div class="fr-actions">
                    <template v-if="requestType === 'received' && request.status === 'pending'">
                      <button
                        type="button"
                        class="ui-btn ui-btn--primary ui-btn--sm"
                        :disabled="loading"
                        @click="acceptRequest(request)"
                      >
                        {{ $t('social.friendRequests.accept') }}
                      </button>
                      <button
                        type="button"
                        class="ui-btn ui-btn--danger-ghost ui-btn--sm"
                        :disabled="loading"
                        @click="rejectRequest(request)"
                      >
                        {{ $t('social.friendRequests.reject') }}
                      </button>
                    </template>
                    <button
                      v-else-if="requestType === 'sent' && request.status === 'pending'"
                      type="button"
                      class="ui-btn ui-btn--danger-ghost ui-btn--sm"
                      :disabled="loading"
                      @click="cancelRequest(request)"
                    >
                      {{ $t('social.friendRequests.cancel') }}
                    </button>
                    <span v-else class="fr-muted">—</span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import { useSocial } from '../../composables/useSocial'
import type { FriendRequest } from '../../types'

const {
  friendRequests,
  loading,
  fetchFriendRequests,
  acceptFriendRequest,
  rejectFriendRequest,
  cancelFriendRequest,
  handleRequestTypeChange: handleTypeChange
} = useSocial()

const requestType = ref<'received' | 'sent'>('received')
const currentRequests = computed(() => friendRequests.value)

const handleRequestTypeChange = (type: 'received' | 'sent') => {
  requestType.value = type
  handleTypeChange(type)
}

const acceptRequest = async (request: FriendRequest) => {
  await acceptFriendRequest(request.request_id.toString())
}

const rejectRequest = async (request: FriendRequest) => {
  await rejectFriendRequest(request.request_id.toString())
}

const cancelRequest = async (request: FriendRequest) => {
  await cancelFriendRequest(Number(request.request_id))
}

const statusPillClass = (status: string) => {
  if (status === 'accepted') return 'ui-pill--ok'
  if (status === 'pending') return 'ui-pill--warn'
  if (status === 'rejected') return 'ui-pill--err'
  return 'ui-pill--muted'
}

const formatDate = (dateString: string) => new Date(dateString).toLocaleDateString()

const handleVisibilityChange = () => {
  if (document.visibilityState === 'visible' && !loading.value) {
    void fetchFriendRequests(requestType.value)
  }
}

onMounted(() => {
  void fetchFriendRequests('received')
  document.addEventListener('visibilitychange', handleVisibilityChange)
})

onUnmounted(() => {
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
</script>

<style lang="scss" scoped>
.cloud-page-pad {
  padding: 20px 24px 32px;
}

.fr-card {
  overflow: hidden;
}

.fr-table-wrap {
  overflow-x: auto;
}

.fr-center {
  padding: 36px 20px;
  text-align: center;
}

.fr-empty-title {
  font-size: 14px;
  color: var(--ui-text-muted);
}

.fr-strong {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.fr-muted {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.fr-actions {
  display: inline-flex;
  gap: 6px;
}
</style>
