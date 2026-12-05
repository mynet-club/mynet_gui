<template>
  <q-card flat bordered class="q-mt-md">
    <q-card-section class="row items-start justify-between q-pb-sm">
      <div>
        <div class="row items-center q-gutter-sm">
          <div class="text-subtitle1 text-weight-semibold">个人 Proxy 代理出口（仅自己 / 好友）</div>
          <q-badge color="amber-9" label="代理出口 · 需风险确认" />
          <q-badge outline color="grey-8" label="仅限 Linux / OpenWrt" />
          <q-badge outline color="teal-7" label="0 计费 · 禁止公开" />
        </div>
        <div class="text-caption text-grey-7 q-mt-xs">
          与「个人 UTC 加密中转」严格隔离：开启后他人流量将经本机宽带直接访问公网，IP 信誉与合规责任归属节点主人，服务端硬限制仅允许「仅自己」或「指定好友」。
        </div>
      </div>
    </q-card-section>

    <q-card-section class="q-pt-none q-gutter-sm">
      <div class="row q-col-gutter-sm items-center">
        <div class="col-12 col-sm-5">
          <q-input
            v-model.number="nodeId"
            type="number"
            dense
            outlined
            label="选择 Linux / OpenWrt 节点 ID"
          />
        </div>
        <div class="col-auto">
          <q-btn outline dense no-caps color="primary" label="查询状态" :loading="loading" @click="loadStatus" />
        </div>
      </div>

      <q-banner v-if="error" dense rounded class="bg-red-1 text-red-9 text-caption">{{ error }}</q-banner>
      <q-banner v-if="successMsg" dense rounded class="bg-green-1 text-green-9 text-caption">{{ successMsg }}</q-banner>

      <template v-if="status">
        <q-banner v-if="!status.platform_supported" dense rounded class="bg-grey-3 text-grey-9 text-caption">
          当前节点平台（{{ status.platform_os || '非 Linux' }}）不支持 Proxy 代理出口（依赖 Linux 内核 ipset / nft set）。macOS / Windows 设备请使用「UTC 网络加速 → 我的中转贡献」。
        </q-banner>

        <div v-else class="q-gutter-sm q-pt-xs">
          <q-btn-toggle
            v-model="scopeMode"
            no-caps
            unelevated
            toggle-color="primary"
            color="grey-2"
            text-color="grey-9"
            :options="[
              { label: '仅自己（0 计费）', value: 'self_only' },
              { label: '自己 + 指定好友（0 计费）', value: 'friends' }
            ]"
          />

          <q-input
            v-if="scopeMode === 'friends'"
            v-model="friendIdsInput"
            dense
            outlined
            label="授权好友 user_id（逗号分隔，如 502,503）"
          />

          <q-checkbox
            v-model="riskAcknowledged"
            dense
            color="amber-9"
            label="我已阅读并知晓：开启 Proxy 代理出口后，他人访问公网的流量将使用本机公网 IP，相关 IP 信誉与合规责任由节点主人自行承担。"
          />

          <div class="row q-gutter-sm q-pt-xs">
            <q-btn
              unelevated
              dense
              no-caps
              color="primary"
              label="保存 Proxy 出口授权"
              :disable="!riskAcknowledged"
              :loading="saving"
              @click="saveProxyExit"
            />
            <q-btn
              v-if="status.scope_mode !== 'disabled'"
              flat
              dense
              no-caps
              color="negative"
              label="撤销 Proxy 出口"
              :loading="saving"
              @click="revokeProxyExit"
            />
          </div>
        </div>
      </template>
    </q-card-section>
  </q-card>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { describeUtcError } from '../../services/utc/utcService'
import {
  personalProxyExitService,
  PROXY_EXIT_RISK_VERSION,
  type ProxyExitStatus
} from '../../services/utc/personalRelayService'

const nodeId = ref<number>(0)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const successMsg = ref('')
const status = ref<ProxyExitStatus | null>(null)
const scopeMode = ref<'self_only' | 'friends'>('self_only')
const friendIdsInput = ref('')
const riskAcknowledged = ref(false)

async function loadStatus(): Promise<void> {
  if (!nodeId.value || nodeId.value <= 0) {
    error.value = '请填写有效的节点 ID'
    return
  }
  loading.value = true
  error.value = ''
  successMsg.value = ''
  try {
    const res = await personalProxyExitService.get(nodeId.value)
    status.value = res
    scopeMode.value = res.scope_mode === 'friends' ? 'friends' : 'self_only'
    riskAcknowledged.value = res.risk_acknowledged
  } catch (e) {
    error.value = describeUtcError(e)
    status.value = null
  } finally {
    loading.value = false
  }
}

async function saveProxyExit(): Promise<void> {
  if (!nodeId.value || !riskAcknowledged.value) return
  saving.value = true
  error.value = ''
  successMsg.value = ''
  try {
    const friendIds =
      scopeMode.value === 'friends'
        ? friendIdsInput.value
            .split(',')
            .map((v) => Number(v.trim()))
            .filter((n) => Number.isInteger(n) && n > 0)
        : []
    const res = await personalProxyExitService.update(nodeId.value, {
      mode: scopeMode.value,
      friend_ids: friendIds,
      risk_acknowledged: true,
      risk_ack_version: PROXY_EXIT_RISK_VERSION
    })
    status.value = res
    successMsg.value = 'Proxy 代理出口授权已更新（0 计费）'
  } catch (e) {
    error.value = describeUtcError(e)
  } finally {
    saving.value = false
  }
}

async function revokeProxyExit(): Promise<void> {
  if (!nodeId.value) return
  saving.value = true
  error.value = ''
  successMsg.value = ''
  try {
    await personalProxyExitService.revoke(nodeId.value)
    await loadStatus()
    successMsg.value = 'Proxy 代理出口已撤销'
  } catch (e) {
    error.value = describeUtcError(e)
  } finally {
    saving.value = false
  }
}
</script>
