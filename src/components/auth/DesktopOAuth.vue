<template>
  <div v-if="available.length" class="q-mt-md">
    <div class="oauth-divider" aria-hidden="true">{{ $t('auth.oauthOr') }}</div>
    <div v-if="!busy" class="oauth-options">
      <q-btn
        v-for="provider in available"
        :key="provider"
        flat no-caps
        class="oauth-button full-width"
        :disable="disabled"
        type="button"
        @click="start(provider)"
      >
        <svg v-if="provider === 'google'" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09Z"/>
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.99.66-2.25 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.16v2.84A11 11 0 0 0 12 23Z"/>
          <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.16a11 11 0 0 0 0 9.9Z"/>
          <path fill="#EA4335" d="M12 5.36c1.62 0 3.06.56 4.2 1.64l3.15-3.15C17.45 2.08 14.97 1 12 1 7.7 1 3.99 3.48 2.16 7.05l3.68 2.84C6.71 7.29 9.14 5.36 12 5.36Z"/>
        </svg>
        <q-icon v-else :name="fabGithub" size="20px" aria-hidden="true" />
        <span class="q-ml-sm">{{ $t('auth.oauthSignIn', { provider: provider === 'google' ? 'Google' : 'GitHub' }) }}</span>
      </q-btn>
    </div>
    <div v-else class="text-center" role="status" aria-live="polite">
      <q-spinner color="primary" />
      <div class="text-caption">请在系统浏览器完成授权，登录后将自动更新。</div>
      <q-btn v-if="ready" flat dense color="primary" label="重新打开浏览器" @click="openBrowser" />
      <q-btn flat dense label="取消" @click="cancel" />
    </div>
    <div v-if="error" class="text-caption text-negative q-mt-sm" role="alert">{{ error }}</div>
  </div>
</template>

<script setup lang="ts">
import { fabGithub } from '@quasar/extras/fontawesome-v6'
import { errorMessage } from '../../utils/feedback'
import { desktopLogin } from '../../services/local/desktopOAuth'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { isLocalHost } from '../../config/localMode'
import { localHttp } from '../../services/local/localApi'
import { useAuthStore } from '../../stores/auth'
import { isTauriDesktopRuntime } from '../../services/ai/trustedExecution'

const props = defineProps<{ tenant: string; disabled: boolean }>()
const emit = defineEmits<{ busy: [boolean]; success: [] }>()
const available = ref<string[]>([])
const busy = ref(false)
const ready = ref(false)
const error = ref('')
const auth = useAuthStore()
let active: AbortController | undefined
let url = ''

function cancel() {
  active?.abort()
  active = undefined
  busy.value = false
  ready.value = false
  url = ''
  emit('busy', false)
}

watch(() => props.tenant, async (tenant, _, cleanup) => {
  cancel()
  available.value = []
  error.value = ''
  if (!isLocalHost() || !/^[1-9]\d*$/.test(tenant)) return
  const request = new AbortController()
  cleanup(() => request.abort())
  try {
    const res = await localHttp.post('/wizard/oauth/loopback/providers', { tenant_id: tenant }, { signal: request.signal })
    if (!request.signal.aborted) {
      available.value = ['google', 'github'].filter(p => res.data?.data?.providers?.includes(p))
    }
  } catch {
    // Older agents support email only.
  }
}, { immediate: true })

onMounted(() => window.addEventListener('pagehide', cancel))
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', cancel)
  cancel()
})

function openBrowser() {
  if (!url) return
  // Tauri intercepts top-level HTTPS navigation and sends it to the system browser.
  if (isTauriDesktopRuntime()) window.location.assign(url)
  else window.open(url, '_blank', 'noopener,noreferrer')
}

async function start(provider: string) {
  if (busy.value || props.disabled) return
  const request = new AbortController()
  active = request
  const { signal } = request
  error.value = ''
  busy.value = true
  emit('busy', true)
  try {
    const state = await desktopLogin(props.tenant, provider, signal, (target) => {
      ready.value = true
      url = target
      openBrowser()
    })
    if (!state || signal.aborted) return
    await auth.completeLocalLogin(state)
    if (!signal.aborted) emit('success')
  } catch (e) {
    if (!signal.aborted) {
      error.value = errorMessage(e, '授权失败，请重试')
    }
  } finally {
    if (active === request) cancel()
  }
}
</script>

<style scoped>
.oauth-divider {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
  font-size: 12px;
  color: #64748b;
}
.oauth-divider::before,
.oauth-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: currentColor;
  opacity: .22;
}
.oauth-options {
  display: grid;
  gap: 10px;
}
.oauth-button {
  min-height: 42px;
  border: 1px solid #aeb7c4;
  border-radius: 10px;
  background: #fff;
  color: #1f2937;
  font-size: 14px;
  font-weight: 500;
  transition: border-color .15s, box-shadow .15s;
}
.oauth-button:not(.disabled):hover {
  border-color: #8093ab;
  box-shadow: 0 2px 5px rgb(15 23 42 / 8%);
}
.oauth-button:focus-visible {
  outline: 2px solid var(--q-primary);
  outline-offset: 3px;
}
.body--dark .oauth-divider { color: #adb9cc; }
.body--dark .oauth-button {
  background: #202124;
  border-color: #8e918f;
  color: #e8eaed;
}
</style>
