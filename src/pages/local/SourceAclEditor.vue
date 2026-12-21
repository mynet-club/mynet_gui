<template>
  <MynetConfigCard class="q-mt-md" title="来源访问控制" subtitle="仅本机网关 · IPv4 转发 · 按顺序首条命中">
    <div class="row items-center justify-between q-mb-sm">
      <q-toggle v-model="draft.enabled" label="启用来源规则" :disable="locked" />
      <q-badge outline :color="value?.enabled && active ? 'positive' : 'grey'">
        {{ value?.enabled ? active ? '已启用' : '等待代理客户端启用' : '未启用' }}
      </q-badge>
    </div>
    <div v-if="busy" class="text-caption text-warning">请先保存或重置上方全局策略。</div>
    <p>复用当前目标名单。未命中的 LAN 设备沿用全局策略。仅在指定的内网入口匹配 IP 和 MAC，节点 ID 通过当前隧道的来源地址匹配。</p>
    <q-input v-model="draft.lan" dense outlined label="LAN 入口网卡" placeholder="br-lan" :disable="locked"
      hint="填写实际网卡名，多个用逗号分隔。仅按节点匹配时可留空。" />
    <div v-for="(rule, i) in draft.rules" :key="i" class="acl-rule q-mt-md">
      <div class="row items-center q-gutter-xs q-mb-sm">
        <strong class="q-mr-sm">规则 {{ i + 1 }}</strong>
        <q-select v-model="rule.action" :options="actions" emit-value map-options dense outlined
          class="col" label="处理策略" :disable="locked" />
        <q-btn flat round dense icon="arrow_upward" aria-label="上移" :disable="locked || i === 0" @click="move(i, -1)" />
        <q-btn flat round dense icon="arrow_downward" aria-label="下移" :disable="locked || i === draft.rules.length - 1" @click="move(i, 1)" />
        <q-btn flat round dense icon="delete_outline" aria-label="删除规则" :disable="locked" @click="draft.rules.splice(i, 1)" />
      </div>
      <q-checkbox v-model="rule.all" label="全部 LAN 来源（仅限最后一条）" dense :disable="locked" @update:model-value="v => { if (!v && !rule.groups.length) rule.groups.push(newGroup()) }" />
      <template v-if="!rule.all">
        <div v-for="(group, j) in rule.groups" :key="j">
          <div class="row items-center q-mt-sm">
            <span class="text-caption">{{ j ? '或 · ' : '' }}条件组 {{ j + 1 }} · 同一栏多值任选，不同栏同时满足</span>
            <q-space />
            <q-btn flat dense label="移除组" :disable="locked || rule.groups.length === 1" @click="rule.groups.splice(j, 1)" />
          </div>
          <div class="row q-col-gutter-sm">
            <q-input v-model="group.addresses" class="col-12 col-md-4" dense outlined label="IPv4 / 网段" placeholder="192.168.1.0/24, 10.0.0.8" :disable="locked" />
            <q-input v-model="group.macs" class="col-12 col-md-4" dense outlined label="LAN MAC" placeholder="02:11:22:33:44:55" :disable="locked || !!group.nodes.trim()" />
            <q-input v-model="group.nodes" class="col-12 col-md-4" dense outlined label="MyNet 节点 ID" placeholder="多个 ID 用逗号分隔" :disable="locked || !!group.macs.trim()" />
          </div>
        </div>
        <q-btn class="q-mt-sm" flat dense icon="add" color="primary" label="添加条件组（或）" :disable="locked || rule.groups.length >= 8" @click="rule.groups.push(newGroup())" />
      </template>
    </div>
    <div class="row items-center q-gutter-sm q-mt-md">
      <q-btn outline icon="add" label="添加来源规则" color="primary" :disable="locked || draft.rules.length >= 64" @click="addRule" />
      <q-space />
      <q-btn flat label="重置来源" :disable="locked || !dirty" @click="reset" />
      <q-btn color="primary" label="保存来源规则" :loading="saving" :disable="locked || !dirty || !!validation" @click="save" />
    </div>
    <div class="q-mt-sm text-caption" role="status" :class="{ 'text-negative': validation || failed }">
      {{ validation || message || '来源规则单独保存。禁用后保留配置，恢复全局分流。' }}
    </div>
  </MynetConfigCard>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import MynetConfigCard from '../../components/mynet/MynetConfigCard.vue'
import type { SourceACL } from '../../types/local'
import { localGatewayApi } from '../../services/local/localApi'
import { errorMessage } from '../../utils/feedback'
import { actions, editSources, newGroup, sourcePayload } from './sourceAcl'

const props = defineProps<{ value: SourceACL | undefined; active: boolean; busy: boolean; conflict: boolean }>()
const emit = defineEmits<{ saved: [SourceACL]; editing: [boolean] }>()
const draft = ref(editSources(props.value))
const dirty = computed(() => JSON.stringify(draft.value) !== JSON.stringify(editSources(props.value)))
const saving = ref(false)
const locked = computed(() => props.busy || saving.value)
const message = ref('')
const failed = ref(false)
const validation = computed(() => {
  if (props.conflict && draft.value.enabled) return '请先关闭全隧道和 DoH 强制隧道并保存全局策略。'
  try { sourcePayload(draft.value); return '' } catch (err) { return errorMessage(err) }
})

function reset() {
  draft.value = editSources(props.value)
  message.value = ''
  failed.value = false
}
watch(() => props.value, () => { if (!saving.value && dirty.value) reset() })
watch([dirty, saving], () => emit('editing', dirty.value || saving.value))
watch(draft, () => { if (!saving.value) { message.value = ''; failed.value = false } }, { deep: true, flush: 'sync' })

function addRule() {
  const i = draft.value.rules.findIndex(rule => rule.all)
  draft.value.rules.splice(i < 0 ? draft.value.rules.length : i, 0, { action: 'whitelist', all: false, groups: [newGroup()] })
}
function move(i: number, step: number) {
  const [item] = draft.value.rules.splice(i, 1)
  if (item) draft.value.rules.splice(i + step, 0, item)
}
async function save() {
  if (locked.value || validation.value || !dirty.value) return
  saving.value = true
  failed.value = false
  try {
    const payload = sourcePayload(draft.value)
    const result = await localGatewayApi.saveProxySources(payload)
    draft.value = editSources(payload)
    emit('saved', payload)
    message.value = result.applied ? (payload.enabled ? '已应用来源规则。' : '已恢复全局分流。') : '已保存，代理客户端启用后应用。'
  } catch (err) {
    message.value = errorMessage(err)
    failed.value = true
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.acl-rule { padding: 14px; border: 1px solid var(--ui-border, #ddd); border-radius: 8px; }
</style>
