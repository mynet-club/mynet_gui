<template>
  <div v-if="!dismissed && currentTip" class="idle-tips-carousel row items-center no-wrap q-px-sm q-py-xs">
    <q-icon name="tips_and_updates" size="16px" color="primary" class="q-mr-xs shrink-0" />
    <button
      type="button"
      class="tip-button col text-left ellipsis"
      :title="currentTip.title"
      @click="emit('select-tip', currentTip)"
    >
      <span class="tip-label">{{ currentTip.category }}：</span>
      <span>{{ currentTip.title }}</span>
    </button>
    <q-btn
      v-if="tips.length > 1"
      flat
      round
      dense
      size="xs"
      icon="chevron_right"
      aria-label="下一条提示"
      @click="nextTip"
    />
    <q-btn
      flat
      round
      dense
      size="xs"
      icon="close"
      aria-label="关闭提示条"
      @click="dismiss"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { searchCachedKb } from '../../services/ai/publicKbSync'

export interface IdleTipItem {
  id: string
  category: string
  title: string
  prompt: string
}

const DISMISS_KEY = 'mynet.assistant.idle-tips-dismissed.v1'

const FALLBACK_TIPS: IdleTipItem[] = [
  {
    id: 'tip-dns-batch',
    category: '快捷技巧',
    title: '支持一次粘贴多个域名，批量添加或删除 DNS 加速域名',
    prompt: '怎么批量管理加速域名？',
  },
  {
    id: 'tip-zero-model',
    category: '本机快捷',
    title: '未配置大模型时也能检查本机状态、开关 DNS 加速和检查更新',
    prompt: '检查本机',
  },
  {
    id: 'tip-gnb-upgrade',
    category: '组件更新',
    title: '可独立检查并原位升级本机 GNB 组件，升级后自动保留节点身份',
    prompt: '检查 GNB 更新',
  },
  {
    id: 'tip-scope-iso',
    category: '多设备',
    title: '切换上方会话对象可分别管理本机与其他设备，草稿与历史互不串扰',
    prompt: '怎么切换管理的设备？',
  },
]

const props = withDefaults(
  defineProps<{
    paused?: boolean
    intervalMs?: number
  }>(),
  {
    paused: false,
    intervalMs: 7000,
  },
)

const emit = defineEmits<{
  'select-tip': [tip: IdleTipItem]
}>()

const dismissed = ref(false)
const index = ref(0)
const tips = ref<IdleTipItem[]>([...FALLBACK_TIPS])
let timer: ReturnType<typeof setInterval> | null = null

function loadTipsFromLocalKb(): void {
  try {
    const kbHits = searchCachedKb('加速 节点 诊断 升级 域名 帮助', 6)
    if (kbHits.length > 0) {
      const mapped: IdleTipItem[] = kbHits.map((hit, idx) => ({
        id: `kb-${hit.slug}-${idx}`,
        category: '使用技巧',
        title: hit.heading ? `${hit.title} · ${hit.heading}` : hit.title,
        prompt: hit.heading || hit.title,
      }))
      tips.value = [...mapped.slice(0, 4), ...FALLBACK_TIPS.slice(0, 2)]
    }
  } catch {
    tips.value = [...FALLBACK_TIPS]
  }
}

const currentTip = computed(() => tips.value[index.value % Math.max(1, tips.value.length)] ?? null)

function nextTip(): void {
  if (tips.value.length <= 1) return
  index.value = (index.value + 1) % tips.value.length
}

function dismiss(): void {
  dismissed.value = true
  stopTimer()
  try {
    sessionStorage.setItem(DISMISS_KEY, '1')
  } catch {
    /* ignore */
  }
}

function stopTimer(): void {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

function syncTimer(): void {
  stopTimer()
  if (dismissed.value || props.paused || tips.value.length <= 1) return
  timer = setInterval(nextTip, props.intervalMs)
}

watch(() => props.paused, () => syncTimer())

onMounted(() => {
  try {
    if (sessionStorage.getItem(DISMISS_KEY) === '1') {
      dismissed.value = true
      return
    }
  } catch {
    /* ignore */
  }
  loadTipsFromLocalKb()
  syncTimer()
})

onBeforeUnmount(() => {
  stopTimer()
})
</script>

<style scoped>
.idle-tips-carousel {
  background: rgba(59, 130, 246, 0.06);
  border-bottom: 1px solid rgba(148, 163, 184, 0.25);
  font-size: 12px;
  min-height: 30px;
}
.tip-button {
  background: transparent;
  border: 0;
  padding: 0;
  color: inherit;
  cursor: pointer;
  font-size: 12px;
}
.tip-button:hover {
  text-decoration: underline;
}
.tip-label {
  font-weight: 600;
  color: var(--q-primary);
}
</style>
