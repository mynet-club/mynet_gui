<template>
  <div class="extreme-shell">
    <header class="extreme-windowbar">
      <div class="extreme-brand">
        <span class="extreme-brandmark" aria-hidden="true">
          <svg viewBox="0 0 24 24" class="extreme-icon">
            <circle cx="5" cy="12" r="2.5" />
            <circle cx="19" cy="5" r="2.5" />
            <circle cx="19" cy="19" r="2.5" />
            <path d="m7.3 11 9.4-5m-9.4 7 9.4 5" />
          </svg>
        </span>
        <span class="extreme-brand-name">MyNet</span>
        <span class="extreme-badge">极致版</span>
      </div>

      <div class="extreme-topbar-actions">
        <div class="extreme-user-chip" :title="accountTooltip">
          <span class="extreme-user-dot" :class="{ online: isLoggedIn }" />
          <span class="extreme-user-text">
            {{ isLoggedIn ? accountLabel : '未登录云端' }}
          </span>
          <button
            v-if="isLoggedIn"
            type="button"
            class="extreme-user-action"
            @click="switchAccount"
          >
            切换
          </button>
          <button
            v-else
            type="button"
            class="extreme-user-action"
            @click="goLogin"
          >
            登录
          </button>
        </div>
        <button type="button" class="extreme-switch-btn" @click="goConsole">
          切换专业控制台 ↗
        </button>
      </div>
    </header>

    <div class="extreme-body">
      <router-view />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { isLocalMode } from '../config/localMode'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const authStore = useAuthStore()

const isLoggedIn = computed(() => Boolean(authStore.isAuthenticated && authStore.user))
const accountLabel = computed(() => {
  const u = authStore.user
  if (!u) return '未登录'
  if (u.email && u.name && u.name !== u.email) {
    return `${u.name} (${u.email})`
  }
  return u.email || u.name || '已登录'
})
const accountTooltip = computed(() => {
  const u = authStore.user
  return u?.email ? `当前登录：${u.email}` : '未登录云端账号'
})

async function switchAccount() {
  try {
    await authStore.logout()
  } catch {
    /* ignore */
  }
  void router.push('/auth/login?redirect=/lite')
}

function goLogin() {
  void router.push('/auth/login?redirect=/lite')
}

function goConsole() {
  try {
    localStorage.setItem('mynet_ui_mode', 'pro')
  } catch {
    /* ignore */
  }
  void router.push(isLocalMode() ? '/local/home' : '/cloud/dashboard')
}
</script>

<style scoped>
.extreme-shell {
  height: 100vh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: #ffffff;
  color: #20252f;
  font: 14px/1.5 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
}
.extreme-windowbar {
  height: 48px;
  background: #f6f7f9;
  border-bottom: 1px solid #dfe3e9;
  padding: 0 19px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: none;
}
.extreme-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 700;
}
.extreme-brandmark {
  width: 25px;
  height: 25px;
  border-radius: 7px;
  background: #245ac7;
  color: #fff;
  display: grid;
  place-items: center;
}
.extreme-icon {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.extreme-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 99px;
  background: #e7effe;
  color: #245ac7;
}
.extreme-topbar-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.extreme-user-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 99px;
  background: #ffffff;
  border: 1px solid #dfe3e9;
  font-size: 12px;
  color: #364152;
  max-width: 280px;
}
.extreme-user-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #9aa5b5;
  flex: none;
}
.extreme-user-dot.online {
  background: #16a34a;
}
.extreme-user-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
.extreme-user-action {
  border: none;
  background: transparent;
  color: #245ac7;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  padding: 0 2px;
  flex: none;
}
.extreme-user-action:hover {
  text-decoration: underline;
}
.extreme-switch-btn {
  border: 1px solid #dfe3e9;
  background: #fff;
  color: #4d586a;
  border-radius: 8px;
  padding: 5px 11px;
  font-size: 12px;
  cursor: pointer;
}
.extreme-switch-btn:hover {
  background: #e8edf5;
  border-color: #a3adbc;
  color: #20252f;
}
.extreme-body {
  flex: 1;
  min-height: 0;
  height: calc(100vh - 48px);
  overflow: hidden;
}
</style>
