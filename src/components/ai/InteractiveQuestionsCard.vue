<template>
  <div class="iq-card" :class="{ 'iq-card--submitted': submitted }">
    <div class="iq-card__head">
      <q-icon name="tune" size="16px" color="primary" />
      <span class="iq-card__title">{{ form.message || '请补充以下信息' }}</span>
      <q-space />
      <span v-if="isMultiStep && !submitted" class="iq-step-badge">
        第 {{ currentStep + 1 }} / {{ form.questions.length }} 步
      </span>
    </div>

    <div class="iq-card__body">
      <div v-for="q in visibleQuestions" :key="q.field" class="iq-field">
        <div class="iq-field__label">
          <span>{{ q.prompt }}</span>
          <span v-if="q.required" class="iq-field__req">必填</span>
        </div>

        <div v-if="q.input_type === 'select' && q.options && q.options.length > 4">
          <q-select
            v-model="values[q.field]"
            :options="q.options"
            option-value="value"
            option-label="label"
            emit-value
            map-options
            :clearable="!q.required"
            :placeholder="q.required ? '请选择' : '可选（留空则不选）'"
            dense
            outlined
            :disable="submitted"
            class="iq-input"
          />
        </div>

        <div v-else-if="q.input_type === 'select' && q.options && q.options.length > 0" class="iq-options">
          <button
            v-for="opt in q.options"
            :key="opt.value"
            type="button"
            class="iq-opt"
            :class="{ 'iq-opt--active': values[q.field] === opt.value }"
            :disabled="submitted"
            @click="values[q.field] = opt.value"
          >
            {{ opt.label }}
          </button>
        </div>

        <div v-else>
          <q-input
            v-model="values[q.field]"
            dense
            outlined
            :disable="submitted"
            :placeholder="q.default || '请输入'"
            :error="Boolean(fieldError(q))"
            :error-message="fieldError(q)"
            hide-bottom-space
            class="iq-input"
          />
          <div v-if="q.validation_hint" class="iq-hint">{{ q.validation_hint }}</div>
        </div>
      </div>
    </div>

    <div class="iq-card__foot">
      <span v-if="submitted" class="iq-done">
        <q-icon name="check_circle" size="15px" />
        已提交
      </span>
      <q-space />
      <q-btn v-if="!submitted && localForm" flat dense label="取消" :disable="busy" @click="emit('cancel')" />
      <q-btn
        v-if="!submitted && isMultiStep && currentStep > 0"
        flat
        dense
        label="上一步"
        :disable="busy"
        @click="currentStep--"
      />
      <q-btn
        v-if="!submitted && isMultiStep && currentStep < form.questions.length - 1"
        dense
        unelevated
        color="primary"
        label="下一步"
        :disable="busy || !canAdvanceStep"
        @click="currentStep++"
      />
      <q-btn
        v-if="!submitted && (!isMultiStep || currentStep === form.questions.length - 1)"
        dense
        unelevated
        color="primary"
        icon="send"
        label="提交并继续"
        :disable="busy || !canSubmit"
        @click="onSubmit"
      />
    </div>
  </div>
</template>

<script lang="ts">
// Drafts follow the in-memory form across layout changes, never the tool name.
const drafts = new WeakMap<object, Record<string, string>>()
</script>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { formFieldError, type InteractiveInputForm, type InteractiveQuestion } from '../../services/ai/localToolBridge'

const props = defineProps<{
  form: InteractiveInputForm
  busy?: boolean
  localForm?: boolean
}>()

const emit = defineEmits<{
  cancel: []
  submit: [payload: { form: InteractiveInputForm; answers: Record<string, string> }]
}>()

const submitted = ref(false)
const currentStep = ref(0)
const isMultiStep = computed(() => props.form.questions.length > 1)
const visibleQuestions = computed(() => {
  if (!isMultiStep.value) return props.form.questions
  const idx = Math.min(Math.max(0, currentStep.value), props.form.questions.length - 1)
  const current = props.form.questions[idx]
  return current ? [current] : []
})
const values = drafts.get(props.form) ?? reactive<Record<string, string>>({})
drafts.set(props.form, values)

for (const q of props.form.questions) {
  if (values[q.field] !== undefined) continue
  if (q.default !== undefined && q.default !== '') {
    values[q.field] = q.default
  } else if (q.required && q.options && q.options[0]) {
    values[q.field] = q.options[0].value
  } else {
    values[q.field] = ''
  }
}

const SAFE_TARGET_RE = /^[A-Za-z0-9][A-Za-z0-9._@:-]{0,127}$/
const SAFE_SSH_TARGET_RE = /^[A-Za-z_][A-Za-z0-9._-]{0,31}@[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/
const SAFE_NODE_NAME_RE = /^[\p{Script=Han}A-Za-z0-9][\p{Script=Han}A-Za-z0-9._-]{2,63}$/u
const SAFE_NODE_ID_RE = /^[0-9]{1,32}$/
const SAFE_IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/

function isSshTransport(): boolean {
  if (props.form.toolName === 'remote_deploy_openwrt') return true
  const t = String(values.transport ?? props.form.knownArgs.transport ?? 'ssh').toLowerCase()
  return t === 'ssh'
}

function fieldError(q: InteractiveQuestion): string {
  const val = (values[q.field] ?? '').trim()
  if (!val) return ''
  if (q.input_type === 'select' && q.options?.length && !q.options.some(o => o.value === val)) return '请从列表中选择'
  if (['port', 'api_port'].includes(q.field) && (!/^\d+$/.test(val) || Number(val) < 1 || Number(val) > 65535)) return '端口范围为 1 至 65535'
  if (q.field === 'target') {
    if (isSshTransport() && !SAFE_SSH_TARGET_RE.test(val)) {
      return 'SSH 连接必须明确登录账号与 IP/主机名，格式：账号@IP（如 arthur@192.168.0.16）'
    }
    if (!SAFE_TARGET_RE.test(val)) {
      return '仅允许字母、数字及 ._@:-，严禁空格、分号、引号或密码/私钥'
    }
  }
  if (q.field === 'node_name' && props.form.toolName !== 'remote_check_health' && !SAFE_NODE_NAME_RE.test(val)) {
    return '须为 3..64 位，仅允许中文、字母、数字及 ._-'
  }
  if ((q.field === 'node_id' || q.field === 'exit_node_id') && !SAFE_NODE_ID_RE.test(val)) {
    return '必须为纯数字'
  }
  if ((q.field === 'gateway_ip' || q.field === 'dns_ip') && !SAFE_IPV4_RE.test(val)) {
    return '请输入合法的 IPv4 地址'
  }
  return formFieldError(props.form, q.field, val)
}

const canAdvanceStep = computed(() => {
  const current = visibleQuestions.value[0]
  if (!current) return false
  const val = (values[current.field] ?? '').trim()
  const hasNodeIdSelected = Boolean((values.node_id ?? '').trim())
  if (current.field === 'node_name' && hasNodeIdSelected) return !fieldError(current)
  if (current.required && !val) return false
  return !fieldError(current)
})

const canSubmit = computed(() => {
  if (props.form.toolName === 'remote_check_health' && !['node_id','node_name','target','api_url'].some(key => values[key]?.trim() || props.form.knownArgs[key])) return false
  const hasNodeIdSelected = Boolean((values.node_id ?? '').trim())
  for (const q of props.form.questions) {
    const val = (values[q.field] ?? '').trim()
    // 已选已有 node_id 时不再强制填写新建节点名称
    if (q.field === 'node_name' && hasNodeIdSelected) continue
    if (q.required && !val) return false
    if (fieldError(q)) return false
  }
  return true
})

function onSubmit(): void {
  if (props.busy || !canSubmit.value || submitted.value) return
  const answers: Record<string, string> = {}
  for (const q of props.form.questions) {
    const val = (values[q.field] ?? '').trim()
    if (val !== '') answers[q.field] = val
  }
  submitted.value = true
  emit('submit', { form: props.form, answers })
}
</script>

<style scoped lang="scss">
.iq-card {
  border: 1px solid rgba(36, 90, 199, 0.24);
  border-radius: 10px;
  background: #f8faff;
  padding: 10px 12px;
  margin-top: 8px;
}
.iq-card--submitted {
  opacity: 0.78;
  background: #f4f6f9;
  border-color: #dce1ea;
}
.iq-card__head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
}
.iq-card__title {
  font-size: 12.5px;
  font-weight: 600;
  color: #1e293b;
  line-height: 1.4;
}
.iq-step-badge {
  font-size: 11px;
  font-weight: 600;
  color: #1d4ed8;
  background: rgba(36, 90, 199, 0.1);
  padding: 2px 7px;
  border-radius: 999px;
  white-space: nowrap;
}
.iq-card__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.iq-field__label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: #334155;
  margin-bottom: 5px;
}
.iq-field__req {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(220, 38, 38, 0.1);
  color: #b91c1c;
}
.iq-options {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.iq-opt {
  border: 1px solid #cbd5e1;
  background: #fff;
  color: #334155;
  border-radius: 8px;
  padding: 5px 10px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.14s ease;
  text-align: left;
}
.iq-opt:hover:not(:disabled) {
  border-color: #245ac7;
  color: #245ac7;
}
.iq-opt--active {
  border-color: #245ac7;
  background: #e7effe;
  color: #1d4ed8;
  font-weight: 600;
}
.iq-opt:disabled {
  cursor: default;
}
.iq-hint {
  font-size: 11px;
  color: #64748b;
  margin-top: 3px;
}
.iq-card__foot {
  display: flex;
  align-items: center;
  margin-top: 10px;
}
.iq-done {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #16a34a;
  font-weight: 600;
}
.body--dark .iq-card {background:#172033;color:#f1f5f9;border-color:#475569}
.body--dark .iq-field__label,.body--dark .iq-hint,.body--dark .iq-card__title {color:#cbd5e1}
.body--dark .iq-opt {background:#1e293b;color:#e2e8f0;border-color:#64748b}
.body--dark .iq-opt--active {color:#bfdbfe;background:#1e3a5f;border-color:#93c5fd}
</style>
