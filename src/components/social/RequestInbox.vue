<template>
  <q-btn v-if="view && (view.count || view.unread)" class="request-bell" round color="primary"
    icon="notifications" aria-label="申请通知">
    <q-badge floating rounded color="negative">{{ view.unread || view.count }}</q-badge>
    <q-menu anchor="top right" self="bottom right" :offset="[0, 10]">
      <q-list style="min-width: 240px">
        <q-item-label header>申请通知 · {{ view.unread }} 条未读</q-item-label>
        <q-item v-for="g in view.pending" :key="g.type" v-close-popup clickable @click="open(g.type)">
          <q-item-section>{{ g.label }}</q-item-section>
          <q-item-section side>{{ g.count }} 条待处理</q-item-section>
        </q-item>
        <q-item v-for="item in view.items.filter(i => i.unread && i.status !== 'pending')" :key="item.id"
          v-close-popup clickable @click="open(item.type, item)">
          <q-item-section>{{ item.summary }}</q-item-section>
        </q-item>
      </q-list>
    </q-menu>
  </q-btn>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../../stores/auth'
import { useExperienceStore } from '../../stores/experience'
import { notificationService } from '../../services/notification'
import { notifyError } from '../../composables/useNotify'
import { inboxView, requestTarget, type RequestItem, type RequestKind } from './requestInbox'

const auth = useAuthStore()
const store = useExperienceStore()
const router = useRouter()
const q = useQuasar()
const now = ref(Date.now() / 1000)
const summary = computed(() => {
  const data = store.experience?.notify
  if (!auth.isAuthenticated || !data || data.user_id !== String(auth.user?.user_id)
    || data.tenant_id !== String(auth.currentTenant?.tenant_id ?? auth.user?.tenant_id)
    || data.node_id !== String(store.experience?.node?.node_id)) return null
  return data
})
const view = computed(() => summary.value && inboxView(summary.value, Math.max(now.value, Date.now() / 1000)))
let timer: ReturnType<typeof setTimeout> | undefined
let dismiss: (() => void) | undefined
const seen = new Set<string>()
watch(view, value => {
  clearTimeout(timer)
  const expires = value?.items.map(i => i.expires_at).filter((t): t is number => !!t) || []
  if (expires.length) timer = setTimeout(() => { now.value = Date.now() / 1000 },
    Math.min(2147483647, Math.max(1, Math.min(...expires) * 1000 - Date.now())))
  const unread = value?.items.filter(i => i.unread) || []
  const fresh = unread.find(i => !seen.has(i.id))
  if (!unread.length || fresh) dismiss?.()
  if (!value) seen.clear()
  for (const item of unread) seen.add(item.id)
  if (fresh) {
    dismiss = q.notify({ message: fresh.summary, position: 'top', timeout: 7000, group: 'request-inbox',
      actions: [{ label: '查看', color: 'white', handler: () => open(fresh.type, fresh) }] })
  }
}, { immediate: true })
onUnmounted(() => { clearTimeout(timer); dismiss?.() })

async function open(type: RequestKind, item?: RequestItem) {
  const rows = view.value?.items.filter(i => i.type === type && i.unread && (item ? item.id === i.id : i.status === 'pending')) || []
  await router.push(requestTarget(type, String(Date.now())))
  try {
    await Promise.all(rows.map(i => notificationService.markAsRead(i.id)))
  } catch {
    notifyError('标记已读失败，请稍后重试')
  }
}
</script>

<style scoped>
.request-bell { position: fixed; right: 20px; bottom: 100px; z-index: 1900; }
</style>
