<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell invitations-page">
      <AppPageHeader
        :title="$t('social.invitations.title')"
        :subtitle="$t('social.subtitle')"
      >
        <template #actions>
          <div class="ui-segmented" role="tablist">
            <button
              type="button"
              role="tab"
              data-tip-target="invite-friend-btn"
              :class="{ 'is-active': activeTab === 'search' }"
              @click="activeTab = 'search'"
            >
              {{ $t('social.search.title') }}
            </button>
            <button
              type="button"
              role="tab"
              :class="{ 'is-active': activeTab === 'invitations' }"
              @click="activeTab = 'invitations'"
            >
              {{ $t('social.invitations.title') }}
            </button>
          </div>
          <router-link to="/cloud/social/friends" class="ui-btn ui-btn--outline ui-btn--sm">
            <q-icon name="arrow_back" size="15px" />
            <span>{{ $t('navigation.social.friends') }}</span>
          </router-link>
        </template>
      </AppPageHeader>

      <!-- Tab 1: 搜索用户 -->
      <section v-show="activeTab === 'search'" class="ui-card inv-card">
        <div class="ui-table-toolbar">
          <div class="inv-search-row">
            <input
              v-model="searchQuery"
              type="text"
              class="inv-input"
              :placeholder="$t('social.search.placeholder')"
              @keyup.enter="handleSearch"
            />
            <button
              type="button"
              class="ui-btn ui-btn--primary ui-btn--sm"
              :disabled="!searchQuery.trim() || searchLoading"
              @click="handleSearch"
            >
              <q-spinner v-if="searchLoading" size="13px" color="white" />
              <span>{{ $t('common.search') }}</span>
            </button>
          </div>
        </div>

        <div v-if="searchLoading" class="inv-center">
          <q-spinner color="primary" size="26px" />
        </div>

        <div v-else-if="searchResults.length === 0" class="inv-center inv-muted">
          {{ searchQuery.trim() ? $t('social.search.noResults') : $t('social.search.title') }}
        </div>

        <div v-else class="inv-table-wrap">
          <table class="ui-table">
            <thead>
              <tr>
                <th>用户</th>
                <th>网络区</th>
                <th>设备数 / 共同好友</th>
                <th>最近活跃</th>
                <th class="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="user in searchResults" :key="user.user_id">
                <td class="inv-strong">{{ user.name }}</td>
                <td class="inv-muted">{{ user.zone_name || '—' }}</td>
                <td class="ui-mono inv-muted">
                  {{ user.node_count }} / {{ (user as any).mutual_friends || 0 }}
                </td>
                <td class="ui-mono inv-muted">{{ formatDate(user.last_active) }}</td>
                <td class="col-actions">
                  <span v-if="user.is_friend" class="ui-pill ui-pill--ok">{{ $t('social.search.friend') }}</span>
                  <span v-else-if="user.has_pending_request" class="ui-pill ui-pill--warn">{{ $t('social.search.requested') }}</span>
                  <button
                    v-else
                    type="button"
                    class="ui-btn ui-btn--primary ui-btn--sm"
                    :disabled="loading"
                    @click="sendFriendRequest(user.user_id, user.name)"
                  >
                    {{ $t('social.search.addFriend') }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Tab 2: 邀请码管理 -->
      <div v-show="activeTab === 'invitations'">
        <AppNoticeBanner
          v-if="!currentTenant"
          tone="warn"
          :message="$t('social.invitations.noZone')"
        />

        <AppSettingGroup
          :title="$t('social.invitations.myCodeTitle')"
          :description="$t('social.invitations.myCodeHint')"
        >
          <template v-if="myCode">
            <AppSettingRow label="我的邀请码" :hint="`${usageLimitText} · ${myCode.expires_at ? $t('social.invitations.expiresAt') + ': ' + formatDate(myCode.expires_at) : $t('social.invitations.expiresNever')}`">
              <div class="inv-code-row">
                <span class="inv-code ui-mono">{{ myCode.code }}</span>
                <span class="ui-pill" :class="codeStatusClass">{{ codeStatusText }}</span>
              </div>
              <template #action>
                <button
                  type="button"
                  class="ui-btn ui-btn--primary ui-btn--sm"
                  @click="copyText(myCode.code, 'social.invitations.codeCopied')"
                >
                  {{ $t('social.invitations.copyCode') }}
                </button>
                <button
                  type="button"
                  class="ui-btn ui-btn--outline ui-btn--sm"
                  @click="copyText(inviteLink(myCode.code), 'social.invitations.linkCopied')"
                >
                  {{ $t('social.invitations.copyInviteLink') }}
                </button>
              </template>
            </AppSettingRow>
          </template>
          <AppSettingRow v-else label="我的邀请码" :hint="$t('social.invitations.noCodeYet')">
            <span class="inv-muted">暂未获取到邀请码</span>
            <template #action>
              <button
                type="button"
                class="ui-btn ui-btn--outline ui-btn--sm"
                :disabled="inviteLoading || !currentTenant"
                @click="fetchMyCode"
              >
                {{ $t('social.invitations.refreshCode') }}
              </button>
            </template>
          </AppSettingRow>

          <AppSettingRow :label="$t('social.invitations.joinTitle')" :hint="$t('social.invitations.joinHint')">
            <input
              v-model="joinCode"
              type="text"
              class="inv-input ui-mono"
              :placeholder="$t('social.invitations.joinPlaceholder')"
              @keyup.enter="handleJoin"
            />
            <template #action>
              <button
                type="button"
                class="ui-btn ui-btn--primary ui-btn--sm"
                :disabled="!joinCode.trim() || joining"
                @click="handleJoin"
              >
                <q-spinner v-if="joining" size="13px" color="white" />
                <span>{{ $t('social.invitations.joinButton') }}</span>
              </button>
            </template>
          </AppSettingRow>
        </AppSettingGroup>

        <section class="ui-card inv-card">
          <div class="ui-table-toolbar">
            <div class="inv-strong">{{ $t('social.invitations.usagesTitle') }}</div>
            <button
              type="button"
              class="ui-btn ui-btn--outline ui-btn--sm"
              :disabled="inviteLoading || !currentTenant"
              @click="fetchUsages(usagePage)"
            >
              {{ $t('common.refresh') }}
            </button>
          </div>

          <div v-if="usages.length > 0" class="inv-table-wrap">
            <table class="ui-table">
              <thead>
                <tr>
                  <th>受邀用户</th>
                  <th>注册渠道</th>
                  <th>使用时间</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="usage in usages" :key="usage.usage_id">
                  <td class="inv-strong">{{ usage.invitee?.name || $t('social.invitations.unknownUser') }}</td>
                  <td class="inv-muted">{{ channelText(usage.channel) }}</td>
                  <td class="ui-mono inv-muted">{{ formatDate(usage.used_at) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="inv-center inv-muted">{{ $t('social.invitations.noUsages') }}</div>

          <div v-if="usageLastPage > 1" class="inv-foot">
            <button
              type="button"
              class="ui-btn ui-btn--outline ui-btn--sm"
              :disabled="usagePage <= 1"
              @click="fetchUsages(usagePage - 1)"
            >
              {{ $t('social.invitations.prevPage') }}
            </button>
            <span class="ui-mono inv-muted">{{ usagePage }} / {{ usageLastPage }}</span>
            <button
              type="button"
              class="ui-btn ui-btn--outline ui-btn--sm"
              :disabled="usagePage >= usageLastPage"
              @click="fetchUsages(usagePage + 1)"
            >
              {{ $t('social.invitations.nextPage') }}
            </button>
          </div>
        </section>
      </div>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { notifyError } from 'src/composables/useNotify'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuasar } from 'quasar'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppNoticeBanner from '../../components/ui/AppNoticeBanner.vue'
import AppSettingGroup from '../../components/ui/AppSettingGroup.vue'
import AppSettingRow from '../../components/ui/AppSettingRow.vue'
import { useSocial } from '../../composables/useSocial'
import { useInviteCode } from '../../composables/useInviteCode'
import { useAuthStore } from '../../stores/auth'

const { t } = useI18n()
const $q = useQuasar()
const auth = useAuthStore()

const {
  searchResults,
  searchLoading,
  loading,
  searchUsers,
  sendFriendRequest: sendRequest
} = useSocial()

const {
  myCode,
  usages,
  usagePage,
  usageLastPage,
  loading: inviteLoading,
  joining,
  usageLimitText,
  isUsedUp,
  isExpired,
  fetchMyCode,
  fetchUsages,
  join,
  inviteLink
} = useInviteCode()

const activeTab = ref<'search' | 'invitations'>('invitations')
const searchQuery = ref('')
const joinCode = ref('')
const currentTenant = computed(() => auth.currentTenant)

const codeStatus = computed(() => {
  if (isUsedUp.value) return 'usedUp'
  if (isExpired.value) return 'expired'
  return 'active'
})
const codeStatusText = computed(() => t(`social.invitations.${codeStatus.value}`))
const codeStatusClass = computed(() => {
  if (codeStatus.value === 'active') return 'ui-pill--ok'
  if (codeStatus.value === 'usedUp') return 'ui-pill--warn'
  return 'ui-pill--err'
})

const handleSearch = async () => {
  if (searchQuery.value.trim()) {
    await searchUsers(searchQuery.value.trim())
  }
}

const sendFriendRequest = async (userId: string, userName: string) => {
  await sendRequest(userId, userName)
}

const handleJoin = async () => {
  if (await join(joinCode.value)) {
    joinCode.value = ''
  }
}

const CHANNEL_KEYS: Record<string, string> = {
  email: 'social.invitations.channelEmail',
  sms: 'social.invitations.channelSms',
  join: 'social.invitations.channelJoin'
}

const channelText = (channel: string | null) => {
  if (!channel) return t('social.invitations.channelUnknown')
  const key = CHANNEL_KEYS[channel]
  return key ? t(key) : channel
}

const copyText = (text: string, successKey: string) => {
  navigator.clipboard.writeText(text).then(() => {
    $q.notify({ type: 'positive', message: t(successKey), position: 'top' })
  }).catch(() => {
    notifyError(t('social.invitations.copyFailed'))
  })
}

const formatDate = (dateString: string) => new Date(dateString).toLocaleString()

onMounted(async () => {
  if (!auth.currentTenant) {
    await auth.restoreCurrentTenant().catch(() => null)
  }
  await Promise.all([fetchMyCode(), fetchUsages(1)])
})
</script>

<style lang="scss" scoped>
.cloud-page-pad {
  padding: 20px 24px 32px;
}

.inv-card {
  overflow: hidden;
}

.inv-search-row {
  display: flex;
  gap: 8px;
  width: 100%;
  max-width: 460px;
}

.inv-input {
  flex: 1;
  max-width: 340px;
  height: 34px;
  padding: 0 11px;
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

.inv-code-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.inv-code {
  font-size: 18px;
  font-weight: 700;
  color: var(--ui-text-primary);
  letter-spacing: 0.04em;
}

.inv-table-wrap {
  overflow-x: auto;
}

.inv-center {
  padding: 36px 20px;
  text-align: center;
}

.inv-strong {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.inv-muted {
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.inv-foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
}
</style>
