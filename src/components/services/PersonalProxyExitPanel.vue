<template>
  <AppSettingGroup
    title="个人 AI 加速设备（仅自己 / 好友）"
    description="与「个人 UTC 加密中转」严格隔离：开启后他人流量经本机宽带直访公网，IP 信誉与合规责任归属节点主人，仅限 Linux / OpenWrt 且禁止公开。"
  >
    <template #headerAction>
      <span class="ui-pill ui-pill--warn">AI 加速设备 · 需风险确认</span>
      <span class="ui-pill ui-pill--muted">0 计费 · 禁止公开</span>
    </template>

    <AppSettingRow label="目标节点 ID" hint="仅支持 Linux / OpenWrt 节点（依赖内核 ipset / nft set）">
      <input
        v-model.number="nodeId"
        type="number"
        class="proxy-exit__input ui-mono"
        placeholder="输入 Linux / OpenWrt 节点 ID"
        @keyup.enter="loadStatus"
      />
      <template #action>
        <button
          type="button"
          class="ui-btn ui-btn--outline ui-btn--sm"
          :disabled="loading"
          @click="loadStatus"
        >
          <q-spinner v-if="loading" size="13px" />
          <span>查询状态</span>
        </button>
      </template>
    </AppSettingRow>

    <div v-if="error || successMsg" class="proxy-exit__notices">
      <AppNoticeBanner v-if="error" tone="err" :message="error" />
      <AppNoticeBanner v-if="successMsg" tone="ok" :message="successMsg" />
    </div>

    <template v-if="status">
      <div v-if="!status.platform_supported" class="proxy-exit__notices">
        <AppNoticeBanner
          tone="info"
          :message="`当前节点平台（${status.platform_os || '非 Linux'}）不支持作为 AI 加速设备`"
          detail="AI 加速设备依赖 Linux 内核 ipset / nft set；macOS / Windows 设备请使用「加速与服务 → 共享中转」。"
        />
      </div>

      <template v-else>
        <AppSettingRow label="授权范围" hint="服务端硬限制仅允许「仅自己」或「指定好友」">
          <div class="ui-segmented">
            <button type="button" :class="{ 'is-active': scopeMode === 'self_only' }" @click="scopeMode = 'self_only'">
              仅自己（0 计费）
            </button>
            <button type="button" :class="{ 'is-active': scopeMode === 'friends' }" @click="scopeMode = 'friends'">
              自己 + 指定好友（0 计费）
            </button>
          </div>
        </AppSettingRow>

        <AppSettingRow v-if="scopeMode === 'friends'" label="授权好友 ID" hint="多个 user_id 用英文逗号分隔，如 502,503">
          <input
            v-model="friendIdsInput"
            type="text"
            class="proxy-exit__input ui-mono"
            placeholder="502,503"
          />
        </AppSettingRow>

        <AppSettingRow label="合规与责任确认">
          <q-checkbox
            v-model="riskAcknowledged"
            dense
            label="我已阅读并知晓：开启 AI 加速设备后，他人访问公网的流量将使用本机公网 IP，相关 IP 信誉与合规责任由设备主人自行承担。"
          />
          <template #action>
            <button
              v-if="status.scope_mode !== 'disabled'"
              type="button"
              class="ui-btn ui-btn--danger-ghost ui-btn--sm"
              :disabled="saving"
              @click="revokeProxyExit"
            >
              停用加速设备
            </button>
            <button
              type="button"
              class="ui-btn ui-btn--primary ui-btn--sm"
              :disabled="!riskAcknowledged || saving"
              @click="saveProxyExit"
            >
              <q-spinner v-if="saving" size="13px" color="white" />
              <span>保存授权</span>
            </button>
          </template>
        </AppSettingRow>
      </template>
    </template>
  </AppSettingGroup>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import AppSettingGroup from '../ui/AppSettingGroup.vue'
import AppSettingRow from '../ui/AppSettingRow.vue'
import AppNoticeBanner from '../ui/AppNoticeBanner.vue'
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
    successMsg.value = 'AI 加速设备授权已更新（0 计费）'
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
    successMsg.value = 'AI 加速设备授权已撤销'
  } catch (e) {
    error.value = describeUtcError(e)
  } finally {
    saving.value = false
  }
}
</script>

<style lang="scss" scoped>
.proxy-exit__input {
  width: 100%;
  max-width: 320px;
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

.proxy-exit__notices {
  padding: 12px 20px 0;
}
</style>
