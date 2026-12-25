<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell cloud-friends">
      <AppPageHeader
        title="好友与协作"
        subtitle="管理当前网络区的好友关系，用于跨账号设备直连与服务共享"
        :badge="`${friends.length} 位好友`"
        badge-tone="brand"
      >
        <template #actions>
          <button
            type="button"
            class="ui-btn ui-btn--ghost ui-btn--sm"
            @click="showGuideDialog = true"
          >
            <q-icon name="help_outline" size="15px" />
            <span>使用引导</span>
          </button>
          <button
            type="button"
            class="ui-btn ui-btn--outline ui-btn--sm"
            @click="switchTab('add')"
          >
            <q-icon name="person_add" size="15px" />
            <span>添加 / 邀请</span>
          </button>
          <router-link to="/cloud/routes/create" class="ui-btn ui-btn--primary ui-btn--sm">
            <q-icon name="hub" size="15px" />
            <span>发起连接申请</span>
          </router-link>
        </template>
      </AppPageHeader>

      <!-- 3 张平铺 KPI 概览卡 -->
      <div class="cloud-friends__kpis">
        <div
          class="ui-card cloud-friends__kpi"
          :class="{ 'is-active': activeTab === 'friends' && statusFilter === 'all' }"
          @click="openFriendsWithFilter('all')"
        >
          <div class="cloud-friends__kpi-label">好友总数</div>
          <div class="cloud-friends__kpi-val ui-mono">{{ friends.length }}</div>
          <div class="cloud-friends__muted">当前网络区已建立关系</div>
        </div>

        <div
          class="ui-card cloud-friends__kpi"
          :class="{ 'is-active': activeTab === 'friends' && statusFilter === 'online' }"
          @click="openFriendsWithFilter('online')"
        >
          <div class="cloud-friends__kpi-label">有在线设备</div>
          <div class="cloud-friends__kpi-val ui-mono">{{ onlineFriendCount }}</div>
          <div class="cloud-friends__muted">
            {{ totalOnlineFriendNodes > 0 ? `共 ${totalOnlineFriendNodes} 台设备在线` : '暂无好友设备在线' }}
          </div>
        </div>

        <div
          class="ui-card cloud-friends__kpi"
          :class="{ 'is-active': activeTab === 'requests' }"
          @click="switchTab('requests')"
        >
          <div class="cloud-friends__kpi-label">待处理好友申请</div>
          <div class="cloud-friends__kpi-val ui-mono">{{ receivedRequests.length }}</div>
          <div class="cloud-friends__muted">
            {{ sentRequests.length > 0 ? `已发出 ${sentRequests.length} 条待确认` : '这里仅统计添加好友的申请' }}
          </div>
        </div>
      </div>

      <router-link to="/cloud/routes/pending" class="ui-card connection-inbox q-mb-md">
        <q-icon name="sync_alt" size="20px" />
        <strong>设备连接申请</strong>
        <span v-if="connectionError">加载失败，点击查看</span>
        <span v-else-if="!connectionsReady">加载中…</span>
        <span v-else>
          待我审批 {{ incomingConnections.length }} · 我已发出 {{ outgoingConnections.length }}
        </span>
        <q-space />
        <strong v-if="incomingConnections.length">去审批</strong>
        <span v-else>查看申请</span>
        <q-icon name="chevron_right" size="18px" />
      </router-link>

      <!-- 好友文件快传（MNTP）待审批来件与实时任务面板 -->
      <FriendXferPanel ref="xferPanelRef" />

      <!-- 主导航分段器 -->
      <div class="cloud-friends__bar">
        <div class="ui-segmented" role="tablist">
          <button type="button" role="tab" :class="{ 'is-active': activeTab === 'friends' }" @click="switchTab('friends')">
            我的好友 ({{ friends.length }})
          </button>
          <button type="button" role="tab" :class="{ 'is-active': activeTab === 'requests' }" @click="switchTab('requests')">
            好友申请 ({{ receivedRequests.length + sentRequests.length }})
          </button>
          <button type="button" role="tab" :class="{ 'is-active': activeTab === 'add' }" @click="switchTab('add')">
            添加与邀请
          </button>
        </div>

        <button
          type="button"
          class="ui-btn ui-btn--outline ui-btn--sm"
          :disabled="loading"
          @click="refreshAll"
        >
          <q-spinner v-if="loading" size="13px" />
          <q-icon v-else name="refresh" size="15px" />
          <span>刷新</span>
        </button>
      </div>

      <!-- Tab 1: 我的好友（单层平铺表格） -->
      <section v-show="activeTab === 'friends'" class="ui-card cloud-friends__card">
        <div class="ui-table-toolbar">
          <input
            v-model="searchQuery"
            type="text"
            class="cloud-friends__search"
            placeholder="按名称、备注、邮箱或用户 ID 筛选…"
          />
          <div class="ui-segmented">
            <button type="button" :class="{ 'is-active': statusFilter === 'all' }" @click="statusFilter = 'all'">
              全部
            </button>
            <button type="button" :class="{ 'is-active': statusFilter === 'online' }" @click="statusFilter = 'online'">
              有在线设备
            </button>
            <button type="button" :class="{ 'is-active': statusFilter === 'offline' }" @click="statusFilter = 'offline'">
              暂无在线
            </button>
          </div>
        </div>

        <div v-if="loading && friends.length === 0" class="cloud-friends__center">
          <q-spinner color="primary" size="26px" />
        </div>

        <div v-else-if="friends.length === 0" class="cloud-friends__empty">
          <div class="cloud-friends__empty-title">当前网络区还没有好友</div>
          <div class="cloud-friends__empty-sub">
            添加好友后，可查看对方开放发现的设备，并按需发起跨账号直连或服务共享。
          </div>
          <div class="cloud-friends__empty-actions">
            <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" @click="switchTab('add')">
              搜索同区成员
            </button>
            <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="quickCopyInviteCode">
              复制我的邀请码
            </button>
          </div>
        </div>

        <div v-else-if="filteredFriends.length === 0" class="cloud-friends__empty">
          <div class="cloud-friends__empty-title">没有符合条件的好友</div>
          <button type="button" class="ui-btn ui-btn--ghost ui-btn--sm q-mt-sm" @click="resetFilters">
            重置筛选
          </button>
        </div>

        <div v-else class="cloud-friends__table-wrap">
          <table class="ui-table">
            <thead>
              <tr>
                <th>好友</th>
                <th>可发现设备</th>
                <th>用户 ID</th>
                <th class="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="friend in filteredFriends" :key="friend.id">
                <td>
                  <div class="cloud-friends__person">
                    <div class="cloud-friends__avatar">
                      <img
                        v-if="hasValidAvatar(friend)"
                        :src="friend.avatar || ''"
                        :alt="getFriendDisplayName(friend)"
                        @error="markAvatarBroken(friend.id)"
                      />
                      <span v-else>{{ getAvatarInitial(getFriendDisplayName(friend)) }}</span>
                    </div>
                    <div>
                      <div class="cloud-friends__strong">
                        {{ getFriendDisplayName(friend) }}
                        <span
                          v-if="(friend as any).alias && (friend as any).alias !== friend.name"
                          class="cloud-friends__muted"
                        >
                          ({{ friend.name }})
                        </span>
                      </div>
                      <div class="cloud-friends__muted">{{ friend.email || `ID: ${friend.id}` }}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <span class="ui-pill" :class="getOnlineCount(friend) > 0 ? 'ui-pill--ok' : 'ui-pill--muted'">
                    <span class="ui-dot" :class="getOnlineCount(friend) > 0 ? 'ui-dot--ok' : 'ui-dot--muted'" />
                    <template v-if="getTotalCount(friend) > 0">
                      {{ getOnlineCount(friend) }} / {{ getTotalCount(friend) }} 台在线
                    </template>
                    <template v-else>暂无可用设备</template>
                  </span>
                </td>
                <td class="ui-mono cloud-friends__muted">{{ friend.id }}</td>
                <td class="col-actions">
                  <div class="cloud-friends__row-actions">
                    <button
                      type="button"
                      class="ui-btn ui-btn--primary ui-btn--sm"
                      v-if="xferPanelRef?.available"
                      @click="openFriendXfer(friend)"
                    >
                      发文件
                    </button>
                    <button
                      type="button"
                      class="ui-btn ui-btn--outline ui-btn--sm"
                      @click="goCreateConnection(friend.id)"
                    >
                      发起连接
                    </button>
                    <button
                      type="button"
                      class="ui-btn ui-btn--outline ui-btn--sm"
                      @click="openFriendDevices(friend)"
                    >
                      查看设备
                    </button>
                    <button type="button" class="ui-btn ui-btn--ghost ui-btn--sm">
                      <q-icon name="more_horiz" size="17px" />
                      <q-menu anchor="bottom right" self="top right">
                        <q-list dense style="min-width: 148px; padding: 4px">
                          <q-item clickable v-close-popup @click="copyText(String(friend.id), '好友 ID 已复制')">
                            <q-item-section>复制用户 ID</q-item-section>
                          </q-item>
                          <q-separator class="q-my-xs" />
                          <q-item clickable v-close-popup @click="confirmRemoveFriend(friend)">
                            <q-item-section class="text-negative">删除好友</q-item-section>
                          </q-item>
                        </q-list>
                      </q-menu>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Tab 2: 好友申请（单层平铺表格） -->
      <section v-show="activeTab === 'requests'" class="ui-card cloud-friends__card">
        <div class="ui-table-toolbar">
          <div class="ui-segmented">
            <button type="button" :class="{ 'is-active': requestSubTab === 'received' }" @click="requestSubTab = 'received'">
              收到的好友申请 ({{ receivedRequests.length }})
            </button>
            <button type="button" :class="{ 'is-active': requestSubTab === 'sent' }" @click="requestSubTab = 'sent'">
              我发出的 ({{ sentRequests.length }})
            </button>
          </div>
        </div>

        <div v-if="displayedRequests.length === 0" class="cloud-friends__empty">
          <div class="cloud-friends__empty-title">
            {{ requestSubTab === 'received' ? '暂无待处理的好友申请' : '暂无已发出的待确认申请' }}
          </div>
          <div class="cloud-friends__empty-sub">
            {{
              requestSubTab === 'received'
                ? '当同网络区成员向你发送好友申请时，会显示在这里。'
                : '可前往「添加与邀请」搜索同区成员或分享邀请码。'
            }}
          </div>
          <button type="button" class="ui-btn ui-btn--primary ui-btn--sm q-mt-md" @click="switchTab('add')">
            去添加 / 邀请好友
          </button>
        </div>

        <div v-else class="cloud-friends__table-wrap">
          <table class="ui-table">
            <thead>
              <tr>
                <th>{{ requestSubTab === 'received' ? '申请人' : '对方用户' }}</th>
                <th>附言</th>
                <th>申请时间</th>
                <th class="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="req in displayedRequests" :key="req.request_id">
                <td class="cloud-friends__strong">
                  {{ requestSubTab === 'received' ? req.from_user_name : req.to_user_name }}
                </td>
                <td class="cloud-friends__muted">
                  {{ getRequestRemarks(req) || (requestSubTab === 'received' ? '申请建立好友关系' : '等待对方确认') }}
                </td>
                <td class="ui-mono cloud-friends__muted">{{ formatDateTime(req.created_at) }}</td>
                <td class="col-actions">
                  <div class="cloud-friends__row-actions">
                    <template v-if="requestSubTab === 'received'">
                      <button
                        type="button"
                        class="ui-btn ui-btn--primary ui-btn--sm"
                        :disabled="busyActionKey !== null"
                        @click="handleAcceptRequest(req)"
                      >
                        同意
                      </button>
                      <button
                        type="button"
                        class="ui-btn ui-btn--danger-ghost ui-btn--sm"
                        :disabled="busyActionKey !== null"
                        @click="handleRejectRequest(req)"
                      >
                        拒绝
                      </button>
                    </template>
                    <template v-else>
                      <span class="ui-pill ui-pill--warn">待对方确认</span>
                      <button
                        type="button"
                        class="ui-btn ui-btn--danger-ghost ui-btn--sm"
                        :disabled="busyActionKey !== null"
                        @click="handleCancelRequest(req)"
                      >
                        撤回申请
                      </button>
                    </template>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Tab 3: 添加与邀请（双列平铺白卡，0 嵌套） -->
      <div v-show="activeTab === 'add'" class="cloud-friends__add-grid">
        <section class="ui-card cloud-friends__add-card">
          <span class="ui-pill ui-pill--brand">路径 1 · 对方已在本网络区</span>
          <h3 class="cloud-friends__add-title">搜索成员并发送好友申请</h3>
          <p class="cloud-friends__add-desc">
            为保护隐私，需输入<strong>完整用户名</strong>、<strong>完整邮箱</strong>或<strong>16 位用户 ID</strong> 精确匹配。
          </p>

          <div class="cloud-friends__search-row">
            <input
              v-model="memberSearchQuery"
              type="text"
              class="cloud-friends__input"
              placeholder="输入完整用户名、邮箱或 16 位用户 ID"
              @keyup.enter="handleMemberSearch"
            />
            <button
              type="button"
              class="ui-btn ui-btn--primary ui-btn--sm"
              :disabled="!memberSearchQuery.trim() || searchLoading"
              @click="handleMemberSearch"
            >
              <q-spinner v-if="searchLoading" size="13px" color="white" />
              <span>搜索</span>
            </button>
          </div>

          <input
            v-model="requestNote"
            type="text"
            maxlength="120"
            class="cloud-friends__input q-mt-sm"
            placeholder="可选：发送申请时的附言（如：我是张三，申请互联办公机）"
          />

          <div v-if="hasSearched && !searchLoading && searchResults.length === 0" class="cloud-friends__hint-box q-mt-md">
            未找到匹配成员。请确认对方已在当前网络区且输入完整；若尚未注册，请使用右侧邀请码。
          </div>

          <div v-else-if="searchResults.length > 0" class="cloud-friends__results q-mt-md">
            <div
              v-for="user in searchResults"
              :key="(user as any).user_id || user.id"
              class="cloud-friends__result-row"
            >
              <div>
                <div class="cloud-friends__strong">{{ user.name }}</div>
                <div class="cloud-friends__muted">{{ user.email || `ID: ${(user as any).user_id || user.id}` }}</div>
              </div>
              <div>
                <span v-if="user.is_friend" class="ui-pill ui-pill--ok">已是好友</span>
                <span v-else-if="user.has_pending_request" class="ui-pill ui-pill--warn">待确认</span>
                <button
                  v-else
                  type="button"
                  class="ui-btn ui-btn--primary ui-btn--sm"
                  :disabled="busyActionKey !== null"
                  @click="handleSendRequest(user)"
                >
                  发送申请
                </button>
              </div>
            </div>
          </div>
        </section>

        <section class="ui-card cloud-friends__add-card">
          <span class="ui-pill ui-pill--ok">路径 2 · 邀请新朋友注册</span>
          <h3 class="cloud-friends__add-title">分享个人邀请码（注册即自动成好友）</h3>
          <p class="cloud-friends__add-desc">
            新朋友使用你的邀请码或注册链接完成注册后，会自动加入当前网络区并与你建立好友关系。
          </p>

          <AppNoticeBanner
            v-if="!currentTenant"
            tone="warn"
            message="当前未选择网络区，请先切换网络区后再获取邀请码。"
            class="q-mt-md"
          />

          <div v-else-if="inviteLoading" class="cloud-friends__muted q-mt-md">正在获取个人邀请码…</div>

          <div v-else-if="myCode" class="cloud-friends__invite-box q-mt-md">
            <div class="cloud-friends__invite-head">
              <div>
                <div class="cloud-friends__muted">我的邀请码（{{ currentTenant.name }}）</div>
                <div class="cloud-friends__invite-code ui-mono">{{ myCode.code }}</div>
              </div>
              <span class="ui-pill" :class="inviteStatusClass">{{ inviteStatusText }}</span>
            </div>
            <div class="cloud-friends__muted q-mt-xs">
              {{ usageLimitText }} · {{ myCode.expires_at ? `到期：${formatDateTime(myCode.expires_at)}` : '长期有效' }}
            </div>
            <div class="cloud-friends__invite-actions q-mt-md">
              <button
                type="button"
                class="ui-btn ui-btn--primary ui-btn--sm"
                @click="copyText(myCode.code, '邀请码已复制')"
              >
                复制邀请码
              </button>
              <button
                type="button"
                class="ui-btn ui-btn--outline ui-btn--sm"
                @click="copyText(inviteLink(myCode.code), '邀请注册链接已复制')"
              >
                复制注册链接
              </button>
            </div>
          </div>

          <div v-else class="q-mt-md">
            <button
              type="button"
              class="ui-btn ui-btn--outline ui-btn--sm"
              :disabled="inviteLoading"
              @click="fetchMyCode"
            >
              获取邀请码
            </button>
          </div>

          <div class="cloud-friends__add-foot">
            <span class="cloud-friends__muted">需要查看邀请记录或凭码加入网络区？</span>
            <router-link to="/cloud/social/invitations" class="ui-btn ui-btn--ghost ui-btn--sm">
              前往邀请管理
            </router-link>
          </div>
        </section>
      </div>

      <!-- 使用引导弹窗 -->
      <q-dialog v-model="showGuideDialog">
        <div class="friends-modal">
          <div class="friends-modal__head">
            <h2 class="friends-modal__title">三步完成跨账号设备协作</h2>
            <button
              type="button"
              class="ui-btn ui-btn--ghost friends-modal__close"
              aria-label="关闭"
              @click="showGuideDialog = false"
            >
              <q-icon name="close" size="18px" />
            </button>
          </div>
          <div class="friends-modal__body">
            <div class="friends-modal__step">
              <strong>1. 建立好友关系</strong>
              <div>同网络区成员在「添加与邀请」按完整用户名 / 邮箱 / ID 搜索；未注册朋友直接发邀请码，注册即自动成好友。</div>
            </div>
            <div class="friends-modal__step">
              <strong>2. 发起设备直连</strong>
              <div>成为好友后，点击对应好友的「发起连接」，选择你的设备与对方可发现设备即可提交组网申请。</div>
            </div>
            <div class="friends-modal__step">
              <strong>3. 按需显式授权</strong>
              <div>好友关系仅限当前网络区，不会自动互通流量；每次设备互联或服务共享都需显式授权。</div>
            </div>
          </div>
          <div class="friends-modal__foot">
            <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" @click="showGuideDialog = false">
              知道了
            </button>
          </div>
        </div>
      </q-dialog>

      <!-- 好友可发现设备弹窗 -->
      <q-dialog v-model="devicesDialog.show">
        <div class="friends-modal">
          <div class="friends-modal__head">
            <div>
              <h2 class="friends-modal__title">
                {{ devicesDialog.friend ? getFriendDisplayName(devicesDialog.friend) : '好友设备' }}
              </h2>
              <div class="cloud-friends__muted">
                {{ devicesDialog.friend?.email || `ID: ${devicesDialog.friend?.id}` }}
              </div>
            </div>
            <button
              type="button"
              class="ui-btn ui-btn--ghost friends-modal__close"
              aria-label="关闭"
              @click="devicesDialog.show = false"
            >
              <q-icon name="close" size="18px" />
            </button>
          </div>

          <div class="friends-modal__body">
            <div v-if="devicesDialog.loading" class="cloud-friends__center">
              <q-spinner color="primary" size="22px" />
            </div>
            <div v-else-if="devicesDialog.nodes.length === 0" class="cloud-friends__empty">
              <div class="cloud-friends__empty-title">该好友暂无可发现设备</div>
              <div class="cloud-friends__empty-sub">对方启用并上线节点后，即可在此查看并发起连接。</div>
            </div>
            <table v-else class="ui-table friends-modal__table">
              <thead>
                <tr>
                  <th>设备名称</th>
                  <th>虚拟 IP</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="node in devicesDialog.nodes" :key="node.node_id || node.id">
                  <td class="cloud-friends__strong">
                    {{ node.name || node.node_name || `节点 #${node.node_id || node.id}` }}
                  </td>
                  <td class="ui-mono cloud-friends__muted">
                    {{ node.vpn_ip || (node.vpn_ip === null ? '未分配' : '暂无数据') }}
                  </td>
                  <td>
                    <span class="ui-pill" :class="isNodeOnline(node) ? 'ui-pill--ok' : 'ui-pill--muted'">
                      <span class="ui-dot" :class="isNodeOnline(node) ? 'ui-dot--ok' : 'ui-dot--muted'" />
                      {{ isNodeOnline(node) ? '在线' : '离线' }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="friends-modal__foot">
            <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="devicesDialog.show = false">
              关闭
            </button>
            <button
              v-if="devicesDialog.friend"
              type="button"
              class="ui-btn ui-btn--primary ui-btn--sm"
              @click="goCreateConnection(devicesDialog.friend.id)"
            >
              向 TA 发起连接申请
            </button>
          </div>
        </div>
      </q-dialog>

      <AppConfirmDialog
        v-model="removeDialog.show"
        title="确认删除好友？"
        :message="removeDialog.friend ? `确定要将 ${getFriendDisplayName(removeDialog.friend)} 移出好友列表吗？移除后双方将无法基于好友关系发起新的设备连接申请。` : ''"
        confirm-text="确认删除"
        :danger="true"
        :loading="loading"
        @confirm="executeRemoveFriend"
      />
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { notifyError } from 'src/composables/useNotify'
import { feedback } from 'src/utils/feedback'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppNoticeBanner from '../../components/ui/AppNoticeBanner.vue'
import AppConfirmDialog from '../../components/ui/AppConfirmDialog.vue'
import FriendXferPanel from '../../components/social/FriendXferPanel.vue'
import { useRoutes } from '../../composables/useRoutes'
import { useSocial } from '../../composables/useSocial'
import { useInviteCode } from '../../composables/useInviteCode'
import { useAuthStore } from '../../stores/auth'
import { normalizeNodeStatus } from '../../utils/nodeStatus'
import { NODE_STATUS } from '../../types/node'
import type { Friend, FriendRequest, SearchUser } from '../../types'

type SocialTab = 'friends' | 'requests' | 'add'

const $q = useQuasar()
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const {
  friends,
  receivedRequests,
  sentRequests,
  searchResults,
  searchLoading,
  loading,
  fetchOverview,
  searchUsers,
  sendFriendRequest,
  acceptFriendRequest,
  rejectFriendRequest,
  cancelFriendRequest,
  removeFriend,
  getFriendNodes
} = useSocial()

const {
  loading: inviteLoading,
  myCode,
  isUsedUp,
  isExpired,
  usageLimitText,
  fetchMyCode,
  inviteLink
} = useInviteCode()

const currentTenant = computed(() => authStore.currentTenant)
const showGuideDialog = ref(false)
const xferPanelRef = ref<InstanceType<typeof FriendXferPanel> | null>(null)

const activeTab = ref<SocialTab>(resolveInitialTab())
function resolveInitialTab(): SocialTab {
  const q = String(route.query.tab || '').trim()
  if (q === 'requests' || q === 'add') return q
  return 'friends'
}

const searchQuery = ref('')
const statusFilter = ref<'all' | 'online' | 'offline'>('all')
const brokenAvatarIds = ref<Set<string>>(new Set())
const requestSubTab = ref<'received' | 'sent'>('received')
const memberSearchQuery = ref('')
const requestNote = ref('')
const hasSearched = ref(false)
const busyActionKey = ref<string | null>(null)
let devicesReqSeq = 0

const devicesDialog = ref<{
  show: boolean
  loading: boolean
  friend: Friend | null
  nodes: any[]
}>({
  show: false,
  loading: false,
  friend: null,
  nodes: []
})

const removeDialog = ref<{
  show: boolean
  friend: Friend | null
}>({
  show: false,
  friend: null
})

const getOnlineCount = (friend: Friend): number =>
  Number((friend as any).online_node_count ?? (friend as any).online_nodes_count ?? 0)

const getTotalCount = (friend: Friend): number =>
  Number((friend as any).node_count ?? (friend as any).nodes_count ?? 0)

const onlineFriendCount = computed(() =>
  friends.value.filter(f => getOnlineCount(f) > 0).length
)

const totalOnlineFriendNodes = computed(() =>
  friends.value.reduce((sum, f) => sum + getOnlineCount(f), 0)
)

const filteredFriends = computed(() => {
  const keyword = searchQuery.value.trim().toLowerCase()
  return friends.value.filter(friend => {
    const online = getOnlineCount(friend) > 0
    if (statusFilter.value === 'online' && !online) return false
    if (statusFilter.value === 'offline' && online) return false

    if (!keyword) return true
    const name = (friend.name || '').toLowerCase()
    const email = (friend.email || '').toLowerCase()
    const alias = ((friend as any).alias || '').toLowerCase()
    const id = String(friend.id || '')
    return (
      name.includes(keyword) ||
      email.includes(keyword) ||
      alias.includes(keyword) ||
      id.includes(keyword)
    )
  })
})

const displayedRequests = computed(() =>
  requestSubTab.value === 'received' ? receivedRequests.value : sentRequests.value
)

const inviteStatusText = computed(() => {
  if (isExpired.value) return '已过期'
  if (isUsedUp.value) return '已用满'
  return '有效'
})

const inviteStatusClass = computed(() => {
  if (isExpired.value) return 'ui-pill--err'
  if (isUsedUp.value) return 'ui-pill--warn'
  return 'ui-pill--ok'
})

const hasValidAvatar = (friend: Friend): boolean => {
  const src = (friend.avatar || '').trim()
  if (!src || src === '/images/default-avatar.svg') return false
  return !brokenAvatarIds.value.has(String(friend.id))
}

const markAvatarBroken = (id: string | number) => {
  const next = new Set(brokenAvatarIds.value)
  next.add(String(id))
  brokenAvatarIds.value = next
}

const getFriendDisplayName = (friend: Friend): string =>
  (friend as any).alias || friend.name || `用户 ${friend.id}`

const getAvatarInitial = (name?: string): string => {
  const trimmed = (name || '').trim()
  return trimmed ? trimmed.charAt(0).toUpperCase() : '?'
}

const getRequestRemarks = (req: FriendRequest): string =>
  String((req as any).remarks || (req as any).message || '').trim()

const formatDateTime = (raw?: string): string => {
  if (!raw) return '-'
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return raw
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

const isNodeOnline = (node: any): boolean =>
  String(node.status).toLowerCase() === 'online' ||
  normalizeNodeStatus(node.node_status, node.status) === NODE_STATUS.ONLINE

const switchTab = (tab: SocialTab) => {
  activeTab.value = tab
  if (tab === 'add' && currentTenant.value && !myCode.value && !inviteLoading.value) {
    fetchMyCode()
  }
}

const openFriendsWithFilter = (filter: 'all' | 'online' | 'offline') => {
  activeTab.value = 'friends'
  statusFilter.value = filter
}

const resetFilters = () => {
  searchQuery.value = ''
  statusFilter.value = 'all'
}

const { incomingConnections, outgoingConnections, fetchPendingConnections, loading: loadingConnections } = useRoutes()
const connectionsReady = ref(false)
const connectionError = ref(false)

const refreshConnections = async () => {
  connectionError.value = !(await fetchPendingConnections())
  connectionsReady.value = true
}

const refreshVisibleConnections = () => {
  if (!document.hidden && !loadingConnections.value) refreshConnections()
}

const refreshAll = async () => {
  await Promise.all([fetchOverview(), refreshConnections()])
  if (activeTab.value === 'add' && currentTenant.value) {
    await fetchMyCode()
  }
}

const openFriendXfer = (friend: Friend) => {
  xferPanelRef.value?.openSendDialog(friend)
}

const goCreateConnection = (friendId: string | number) => {
  devicesDialog.value.show = false
  router.push({ path: '/cloud/routes/create', query: { friendId: String(friendId) } })
}

const openFriendDevices = async (friend: Friend) => {
  const reqSeq = ++devicesReqSeq
  devicesDialog.value = {
    show: true,
    loading: true,
    friend,
    nodes: []
  }
  try {
    const nodes = await getFriendNodes(String(friend.id))
    if (reqSeq !== devicesReqSeq) return
    devicesDialog.value.nodes = Array.isArray(nodes) ? nodes : []
  } finally {
    if (reqSeq === devicesReqSeq) {
      devicesDialog.value.loading = false
    }
  }
}

const confirmRemoveFriend = (friend: Friend) => {
  removeDialog.value = { show: true, friend }
}

const executeRemoveFriend = async () => {
  const target = removeDialog.value.friend
  if (!target) return
  const ok = await removeFriend(String(target.id), getFriendDisplayName(target))
  if (ok) {
    removeDialog.value = { show: false, friend: null }
  }
}

const handleAcceptRequest = async (req: FriendRequest) => {
  busyActionKey.value = `accept-${req.request_id}`
  try {
    await acceptFriendRequest(String(req.request_id))
  } finally {
    busyActionKey.value = null
  }
}

const handleRejectRequest = async (req: FriendRequest) => {
  busyActionKey.value = `reject-${req.request_id}`
  try {
    await rejectFriendRequest(String(req.request_id))
  } finally {
    busyActionKey.value = null
  }
}

const handleCancelRequest = async (req: FriendRequest) => {
  busyActionKey.value = `cancel-${req.request_id}`
  try {
    await cancelFriendRequest(Number(req.request_id))
  } finally {
    busyActionKey.value = null
  }
}

const handleMemberSearch = async () => {
  const q = memberSearchQuery.value.trim()
  if (!q) return
  hasSearched.value = true
  await searchUsers(q)
}

const handleSendRequest = async (user: SearchUser) => {
  const targetId = String((user as any).user_id ?? user.id)
  const note = requestNote.value.trim() || undefined
  busyActionKey.value = `send-${targetId}`
  try {
    const ok = await sendFriendRequest(targetId, note)
    if (ok) {
      requestNote.value = ''
    }
  } finally {
    busyActionKey.value = null
  }
}

const copyText = async (text: string, successMsg: string) => {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    $q.notify({ type: 'positive', message: successMsg, timeout: 1800 })
  } catch {
    notifyError(feedback('copy'))
  }
}

const quickCopyInviteCode = async () => {
  if (!currentTenant.value) {
    switchTab('add')
    return
  }
  if (!myCode.value) {
    await fetchMyCode()
  }
  if (myCode.value?.code) {
    await copyText(myCode.value.code, `邀请码 ${myCode.value.code} 已复制`)
  } else {
    switchTab('add')
  }
}

watch(
  () => currentTenant.value?.tenant_id,
  () => {
    connectionsReady.value = false
    refreshConnections()
    if (activeTab.value === 'add' && currentTenant.value) {
      fetchMyCode()
    }
  }
)

watch(() => route.query.inbox, stamp => {
  if (!stamp) return
  activeTab.value = resolveInitialTab()
  requestSubTab.value = 'received'
  if (route.query.kind === 'xfer_request') xferPanelRef.value?.pollRequests()
  else refreshAll()
})

let connectionTimer: number
onMounted(() => {
  refreshAll()
  document.addEventListener('visibilitychange', refreshVisibleConnections)
  connectionTimer = window.setInterval(refreshVisibleConnections, 30000)
})

onUnmounted(() => {
  document.removeEventListener('visibilitychange', refreshVisibleConnections)
  window.clearInterval(connectionTimer)
})
</script>

<style lang="scss" scoped>
.cloud-page-pad {
  padding: 20px 24px 32px;
}

.cloud-friends__kpis {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 16px;
}

.cloud-friends__kpi {
  margin-bottom: 0;
  padding: 15px 18px;
  cursor: pointer;
  transition: border-color 0.15s ease;

  &:hover,
  &.is-active {
    border-color: var(--ui-accent-border);
  }
}

.cloud-friends__kpi-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-muted);
}

.cloud-friends__kpi-val {
  margin-top: 6px;
  font-size: 24px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.connection-inbox {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 12px 16px;
  color: var(--q-primary);
  text-decoration: none;
}

.cloud-friends__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}

.cloud-friends__card {
  overflow: hidden;
}

.cloud-friends__search {
  width: 280px;
  height: 32px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-bg-surface);
  color: var(--ui-text-primary);
  font-size: 12.5px;
  outline: none;

  &:focus {
    border-color: var(--ui-accent);
  }
}

.cloud-friends__table-wrap {
  overflow-x: auto;
}

.cloud-friends__person {
  display: flex;
  align-items: center;
  gap: 10px;
}

.cloud-friends__avatar {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--ui-accent);
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.cloud-friends__row-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.cloud-friends__strong {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.cloud-friends__muted {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.cloud-friends__center,
.cloud-friends__empty {
  padding: 36px 20px;
  text-align: center;
}

.cloud-friends__empty-title {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.cloud-friends__empty-sub {
  margin-top: 5px;
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.cloud-friends__empty-actions {
  margin-top: 14px;
  display: flex;
  justify-content: center;
  gap: 8px;
}

.cloud-friends__add-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.cloud-friends__add-card {
  padding: 20px;
  display: flex;
  flex-direction: column;
}

.cloud-friends__add-title {
  margin: 10px 0 4px;
  font-size: 15px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.cloud-friends__add-desc {
  margin: 0 0 14px;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--ui-text-muted);
}

.cloud-friends__search-row {
  display: flex;
  gap: 8px;
}

.cloud-friends__input {
  width: 100%;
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

.cloud-friends__hint-box {
  padding: 12px;
  border-radius: 8px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
  font-size: 12.5px;
  color: var(--ui-text-muted);
}

.cloud-friends__results {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cloud-friends__result-row {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.cloud-friends__invite-box {
  padding: 14px 16px;
  border-radius: 10px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
}

.cloud-friends__invite-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.cloud-friends__invite-code {
  margin-top: 2px;
  font-size: 20px;
  font-weight: 700;
  color: var(--ui-text-primary);
  letter-spacing: 0.04em;
}

.cloud-friends__invite-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.cloud-friends__add-foot {
  margin-top: auto;
  padding-top: 16px;
  border-top: 1px solid var(--ui-border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.friends-modal {
  width: 520px;
  max-width: calc(100vw - 32px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  overflow: hidden;
}

.friends-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.friends-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.friends-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.friends-modal__body {
  padding: 16px 20px;
  max-height: 60vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 13px;
  color: var(--ui-text-secondary);
}

.friends-modal__step {
  line-height: 1.55;

  strong {
    display: block;
    color: var(--ui-text-primary);
    margin-bottom: 2px;
  }
}

.friends-modal__table {
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  overflow: hidden;

  th,
  td {
    padding: 9px 12px;
  }
}

.friends-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 900px) {
  .cloud-friends__kpis,
  .cloud-friends__add-grid {
    grid-template-columns: 1fr;
  }
}
</style>
