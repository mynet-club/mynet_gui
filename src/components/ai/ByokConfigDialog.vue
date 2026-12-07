<template>
  <q-dialog v-model="open" transition-show="scale" transition-hide="scale">
    <div class="byok-modal">
      <div class="byok-modal__head">
        <div>
          <h2 class="byok-modal__title">智能助手配置</h2>
          <div class="byok-modal__sub">
            API Key 仅保存在本机浏览器，不上传 MyNet 服务器；遇 CORS 自动经本机 mynetd 代理转发。
          </div>
        </div>
        <button type="button" class="ui-btn ui-btn--ghost byok-modal__close" @click="open = false">
          <q-icon name="close" size="18px" />
        </button>
      </div>

      <div class="byok-modal__body">
        <div class="byok-modal__field">
          <label class="byok-modal__label">模型提供商</label>
          <q-select
            v-model="form.provider"
            :options="providerOptions"
            emit-value
            map-options
            outlined
            dense
            @update:model-value="onProviderChange"
          />
        </div>

        <div class="byok-modal__field">
          <label class="byok-modal__label">模型名称</label>
          <q-select
            v-if="currentPreset.models.length > 0"
            v-model="form.model"
            :options="currentPreset.models"
            use-input
            hide-selected
            fill-input
            new-value-mode="add"
            outlined
            dense
            placeholder="选择推荐模型或手动输入"
            @input-value="(val: string) => { if (val) form.model = val }"
          />
          <q-input
            v-else
            v-model="form.model"
            outlined
            dense
            placeholder="例如：gemini-2.5-flash / qwen-flash / deepseek-chat"
          />
        </div>

        <div class="byok-modal__field">
          <label class="byok-modal__label">API Key</label>
          <q-input
            v-model="form.apiKey"
            :type="showKey ? 'text' : 'password'"
            outlined
            dense
            :placeholder="currentPreset.keyPlaceholder"
          >
            <template #append>
              <q-icon
                :name="showKey ? 'visibility_off' : 'visibility'"
                class="cursor-pointer"
                @click="showKey = !showKey"
              />
            </template>
          </q-input>
        </div>

        <div v-if="form.provider === 'custom' || showAdvancedUrl" class="byok-modal__field">
          <label class="byok-modal__label">API Base URL（OpenAI 兼容）</label>
          <q-input
            v-model="form.baseUrl"
            outlined
            dense
            placeholder="https://api.example.com/v1"
          />
        </div>

        <div class="byok-modal__opts">
          <q-checkbox
            v-model="form.sessionOnly"
            dense
            size="sm"
            label="仅本次会话记住 Key（关闭页面即清除，不落本机磁盘）"
          />
          <button
            v-if="form.provider !== 'custom'"
            type="button"
            class="byok-modal__link-btn"
            @click="showAdvancedUrl = !showAdvancedUrl"
          >
            {{ showAdvancedUrl ? '隐藏自定义地址' : '自定义接口地址' }}
          </button>
        </div>

        <div class="byok-modal__hint">{{ currentPreset.hint }}</div>

        <div class="byok-modal__usage-box">
          <div class="byok-modal__usage-row">
            <span class="byok-modal__usage-label">当前已记录 Token 用量</span>
            <span class="ui-mono byok-modal__usage-val">
              {{ formatTokenCount(usage.totalTokens) }} Tokens
              <span v-if="usage.requests > 0" class="byok-modal__usage-sub">
                （{{ usage.requests }} 次对话）
              </span>
            </span>
          </div>
          <div class="byok-modal__usage-tip">
            重新保存配置后，本机记录的 Token 使用量将自动清零重新统计。
          </div>
        </div>
      </div>

      <div class="byok-modal__foot">
        <button
          v-if="hasExistingConfig"
          type="button"
          class="ui-btn ui-btn--danger-ghost ui-btn--sm"
          @click="onClearKey"
        >
          清除配置
        </button>
        <div class="byok-modal__foot-spacer" />
        <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="open = false">
          取消
        </button>
        <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" @click="onSave">
          保存配置
        </button>
      </div>
    </div>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import {
  BYOK_PROVIDER_PRESETS,
  clearByokApiKey,
  formatTokenCount,
  getProviderPreset,
  isByokConfigured,
  loadByokConfig,
  loadByokTokenUsage,
  saveByokConfig,
  type ByokConfig,
  type ByokProviderId,
  type ByokTokenUsage,
} from '../../services/ai/byokChat'

const props = defineProps<{
  modelValue: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [config: ByokConfig]
}>()

const $q = useQuasar()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const form = reactive<ByokConfig>({ ...loadByokConfig() })
const usage = ref<ByokTokenUsage>(loadByokTokenUsage())
const showKey = ref(false)
const showAdvancedUrl = ref(false)

const providerOptions = BYOK_PROVIDER_PRESETS.map((p) => ({ label: p.label, value: p.id }))
const currentPreset = computed(() => getProviderPreset(form.provider))
const hasExistingConfig = computed(() => isByokConfigured(loadByokConfig()))

watch(open, (visible) => {
  if (visible) {
    Object.assign(form, loadByokConfig())
    usage.value = loadByokTokenUsage()
    showKey.value = false
    showAdvancedUrl.value = form.provider === 'custom'
  }
})

function onProviderChange(providerId: ByokProviderId): void {
  const preset = getProviderPreset(providerId)
  form.baseUrl = preset.baseUrl
  form.model = preset.defaultModel
}

function onSave(): void {
  if (!isByokConfigured(form)) {
    $q.notify({ type: 'warning', message: '请填全模型名称、接口地址与 API Key', timeout: 2200 })
    return
  }
  saveByokConfig({ ...form }, { resetUsage: true })
  usage.value = loadByokTokenUsage()
  $q.notify({
    type: 'positive',
    message: `已保存智能助手配置（${form.model}），Token 用量已清零重新统计`,
    timeout: 2200,
  })
  emit('saved', { ...form })
  open.value = false
}

function onClearKey(): void {
  clearByokApiKey()
  Object.assign(form, loadByokConfig())
  usage.value = loadByokTokenUsage()
  $q.notify({ type: 'info', message: '已清除本机智能助手 API Key 并清零 Token 统计', timeout: 2000 })
  emit('saved', { ...form })
  open.value = false
}
</script>

<style lang="scss" scoped>
.byok-modal {
  width: 520px;
  max-width: calc(100vw - 32px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  overflow: hidden;
}

.byok-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.byok-modal__title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.byok-modal__sub {
  margin-top: 3px;
  font-size: 12px;
  line-height: 1.45;
  color: var(--ui-text-muted);
}

.byok-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
  flex-shrink: 0;
}

.byok-modal__body {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.byok-modal__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.byok-modal__label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-secondary);
}

.byok-modal__opts {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.byok-modal__link-btn {
  border: none;
  background: transparent;
  padding: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--ui-accent);
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.byok-modal__hint {
  font-size: 12px;
  color: var(--ui-text-muted);
  line-height: 1.45;
}

.byok-modal__usage-box {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
}

.byok-modal__usage-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.byok-modal__usage-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-secondary);
}

.byok-modal__usage-val {
  font-size: 13px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.byok-modal__usage-sub {
  font-weight: 400;
  font-size: 12px;
  color: var(--ui-text-muted);
}

.byok-modal__usage-tip {
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--ui-text-muted);
}

.byok-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  align-items: center;
  gap: 8px;
}

.byok-modal__foot-spacer {
  flex: 1;
}
</style>
