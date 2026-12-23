<template>
  <div v-if="available.length" class="q-mt-md">
    <q-separator class="q-mb-md" />
    <div v-if="!busy" class="row q-col-gutter-sm">
      <div v-for="provider in available" :key="provider" class="col">
        <q-btn outline no-caps class="full-width" :disable="disabled" type="button"
          :label="provider === 'google' ? 'Google 登录' : 'GitHub 登录'" @click="start(provider)" />
      </div>
    </div>
    <div v-else class="text-center" role="status" aria-live="polite">
      <q-spinner v-if="!match" color="primary" />
      <template v-else>
        <div class="text-caption">请在系统浏览器中输入以下六位数字</div>
        <div class="text-h5 text-weight-medium">{{ match }}</div>
        <q-btn flat dense color="primary" label="重新打开浏览器" @click="openBrowser" />
      </template>
      <q-btn flat dense label="取消" @click="cancel" />
    </div>
    <div v-if="error" class="text-caption text-negative q-mt-sm" role="alert">{{ error }}</div>
  </div>
</template>

<script setup lang="ts">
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
const match = ref('')
const error = ref('')
const auth = useAuthStore()
let active: AbortController | undefined
let url = ''

function cancel() {
  active?.abort()
  active = undefined
  busy.value = false
  match.value = ''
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
    const res = await localHttp.post('/wizard/oauth/providers', { tenant_id: tenant }, { signal: request.signal })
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
    const state = await desktopLogin(props.tenant, provider, signal, (target, digits) => {
      match.value = digits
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
