<template>
  <div class="ui-page-shell local-node">
    <AppPageHeader
      title="节点配置"
      subtitle="查看本机节点身份、运行进程与网络摘要，执行节点切换与密钥维护"
      :badge="status.process_up ? '进程运行中' : '未运行'"
      :badge-tone="status.process_up ? 'ok' : 'muted'"
      :badge-dot="true"
    >
      <template #actions>
        <button
          type="button"
          class="ui-btn ui-btn--primary ui-btn--sm"
          :disabled="cmd.busy.value"
          @click="openSwitchDialog"
        >
          切换节点
        </button>
        <button
          type="button"
          class="ui-btn ui-btn--outline ui-btn--sm"
          @click="openKeysDrawer"
        >
          密钥工具
        </button>
        <button
          type="button"
          class="ui-btn ui-btn--outline ui-btn--sm"
          :disabled="cmd.busy.value"
          @click="onPull"
        >
          从云端同步
        </button>
        <button type="button" class="ui-btn ui-btn--ghost ui-btn--sm">
          <span>更多</span>
          <q-icon name="expand_more" size="16px" />
          <q-menu anchor="bottom right" self="top right" class="local-node__menu">
            <q-list dense style="min-width: 160px">
              <q-item clickable v-close-popup @click="onApply">
                <q-item-section>应用配置</q-item-section>
              </q-item>
              <q-item clickable v-close-popup @click="onParity">
                <q-item-section>一致性检查</q-item-section>
              </q-item>
              <q-separator />
              <q-item clickable v-close-popup @click="loadAll">
                <q-item-section>刷新状态</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </button>
      </template>
    </AppPageHeader>

    <AppNoticeBanner
      v-if="cmd.message.value"
      :tone="cmd.ok.value ? 'ok' : 'err'"
      :message="cmd.message.value"
      :dismissible="true"
      @dismiss="cmd.message.value = ''"
    />

    <AppNoticeBanner
      v-if="parityOut"
      tone="info"
      message="一致性检查结果"
      :dismissible="true"
      @dismiss="parityOut = ''"
    >
      <div>一致性检查结果</div>
      <pre class="local-node__parity ui-mono">{{ parityOut }}</pre>
    </AppNoticeBanner>

    <div class="local-node__grid">
      <section class="ui-card local-node__card">
        <div class="local-node__card-head">
          <div class="local-node__card-title">本机身份</div>
          <span class="ui-pill ui-pill--brand">{{ identityView.tenant_name || '未绑定网络区' }}</span>
        </div>
        <dl class="local-node__dl">
          <div class="local-node__kv">
            <dt>节点名称</dt>
            <dd>{{ identityView.node_name || '—' }}</dd>
          </div>
          <div class="local-node__kv">
            <dt>节点 ID</dt>
            <dd class="ui-mono">{{ identityView.node_id || status.node_id || '—' }}</dd>
          </div>
          <div class="local-node__kv">
            <dt>虚拟 IP</dt>
            <dd class="ui-mono">{{ status.overlay_ip || '—' }}</dd>
          </div>
          <div class="local-node__kv">
            <dt>网络接口</dt>
            <dd class="ui-mono">{{ status.tun_iface || '—' }}</dd>
          </div>
          <div class="local-node__kv">
            <dt>登录账号</dt>
            <dd>{{ identityView.user_email || '—' }}</dd>
          </div>
        </dl>
      </section>

      <section class="ui-card local-node__card">
        <div class="local-node__card-head">
          <div class="local-node__card-title">当前设备</div>
          <span class="ui-pill" :class="status.process_up ? 'ui-pill--ok' : 'ui-pill--muted'">
            <span class="ui-dot" :class="status.process_up ? 'ui-dot--ok' : 'ui-dot--muted'" />
            {{ status.process_up ? '运行中' : '未运行' }}
          </span>
        </div>
        <dl class="local-node__dl">
          <div class="local-node__kv">
            <dt>隧道驱动</dt>
            <dd>{{ driverLabel }}</dd>
          </div>
          <div class="local-node__kv">
            <dt>进程状态</dt>
            <dd>
              {{ status.process_up ? '运行中' : '未运行' }}
              <span v-if="processPid" class="ui-mono local-node__muted">· PID {{ processPid }}</span>
            </dd>
          </div>
          <div class="local-node__kv">
            <dt>连接状态</dt>
            <dd>{{ nodeState }}</dd>
          </div>
          <div class="local-node__kv">
            <dt>对端路由</dt>
            <dd class="ui-mono">{{ peerSummary }}</dd>
          </div>
          <div class="local-node__kv">
            <dt>状态说明</dt>
            <dd>{{ status.one_line || status.detail || '—' }}</dd>
          </div>
        </dl>
      </section>
    </div>

    <AppSettingGroup title="网络情况" description="当前加速链路、DNS 状态与系统默认路由摘要">
      <AppSettingRow label="域名加速" :hint="accelDetail || '由本机「域名加速」页面控制'">
        <span class="ui-pill" :class="accelToneClass">{{ accelLabel }}</span>
        <template #action>
          <router-link to="/local/acceleration/proxy" class="ui-btn ui-btn--ghost ui-btn--sm">
            管理加速
          </router-link>
        </template>
      </AppSettingRow>
      <AppSettingRow label="加速出口">
        <span class="local-node__val">{{ exitPeer }}</span>
      </AppSettingRow>
      <AppSettingRow label="DNS 接管">
        <span class="local-node__val">{{ dnsActive }}</span>
      </AppSettingRow>
      <AppSettingRow label="本机默认出口">
        <span class="ui-mono local-node__val">{{ localExit }}</span>
      </AppSettingRow>
      <AppSettingRow label="系统路由">
        <span class="ui-pill" :class="status.routes_ok ? 'ui-pill--ok' : 'ui-pill--warn'">
          {{ status.routes_ok ? '正常' : '未就绪' }}
        </span>
        <span class="local-node__muted q-ml-sm">缺失 {{ missingCount }} 条</span>
      </AppSettingRow>
    </AppSettingGroup>

    <!-- 切换节点：统一单选选择器弹窗 -->
    <AppPickerDialog
      v-model="showSwitch"
      title="切换节点"
      :subtitle="`当前使用：${identityView.node_id || status.node_id || '—'} · 选择这台机器改用的设备身份`"
      :options="switchOptions"
      :selected="focusNode ? [focusNode] : []"
      :multiple="false"
      search-placeholder="搜索设备名称或节点 ID…"
      confirm-text="切换到这台"
      :loading="cmd.busy.value"
      @confirm="onConfirmSwitchNode"
    />

    <!-- 密钥工具：统一侧滑抽屉（高危操作弹出确认框，支持系统文件选择导入与即时反馈） -->
    <AppSideDrawer
      v-model="showKeys"
      title="密钥工具"
      subtitle="写入或生成新密钥会改变本机身份，操作前建议先导出配置备份"
      :width="540"
    >
      <div class="keys-drawer">
        <AppNoticeBanner
          v-if="drawerNotice.message"
          :tone="drawerNotice.ok ? 'ok' : 'err'"
          :message="drawerNotice.message"
          :dismissible="true"
          @dismiss="drawerNotice.message = ''"
        />

        <div class="keys-drawer__section">
          <div class="keys-drawer__label-row">
            <span class="keys-drawer__label">当前公钥</span>
            <button
              v-if="currentPublicKey"
              type="button"
              class="ui-btn ui-btn--ghost ui-btn--sm"
              @click="copyPublicKey"
            >
              <q-icon name="content_copy" size="14px" />
              <span>复制公钥</span>
            </button>
          </div>
          <div class="keys-drawer__pub ui-mono">{{ currentPublicKey || '—' }}</div>
          <div class="keys-drawer__actions">
            <button
              type="button"
              class="ui-btn ui-btn--outline ui-btn--sm"
              :disabled="cmd.busy.value"
              @click="onSyncKey"
            >
              <q-spinner v-if="activeKeyOp === 'sync'" size="13px" />
              <span>同步当前公钥</span>
            </button>
            <button
              type="button"
              class="ui-btn ui-btn--outline ui-btn--sm"
              :disabled="cmd.busy.value"
              @click="onExport"
            >
              <q-spinner v-if="activeKeyOp === 'export'" size="13px" />
              <span>导出配置备份</span>
            </button>
          </div>
        </div>

        <div class="keys-drawer__section">
          <div class="keys-drawer__label-row">
            <span class="keys-drawer__label">导入或重建密钥</span>
            <button
              type="button"
              class="ui-btn ui-btn--ghost ui-btn--sm"
              :disabled="cmd.busy.value"
              @click="triggerKeyFilePicker"
            >
              <q-icon name="upload_file" size="15px" />
              <span>从文件选择</span>
            </button>
            <input
              ref="keyFileInput"
              type="file"
              accept=".private,.public,.txt,.key,.hex,.json,.conf,.pem"
              class="keys-drawer__file-input"
              @change="onKeyFileSelected"
            />
          </div>
          <div class="keys-drawer__field">
            <label class="keys-drawer__field-label">私钥（64 或 128 位十六进制 Hex）</label>
            <textarea
              v-model="importPriv"
              rows="3"
              class="keys-drawer__textarea ui-mono"
              :class="{ 'is-invalid': privFormatError }"
              placeholder="粘贴备份导出的私钥（GNB 为 128 位 Hex，WireGuard 为 64 位 Hex），或点击右上角「从文件选择」"
              spellcheck="false"
            />
            <div v-if="privFormatError" class="keys-drawer__field-err">{{ privFormatError }}</div>
            <div v-else-if="detectedKeyAlgo" class="keys-drawer__field-ok">{{ detectedKeyAlgo }}</div>
          </div>
          <div class="keys-drawer__field">
            <label class="keys-drawer__field-label">公钥（可选，64 位十六进制 Hex）</label>
            <input
              v-model="importPub"
              type="text"
              class="keys-drawer__input ui-mono"
              :class="{ 'is-invalid': pubFormatError }"
              placeholder="留空则按私钥自动推导"
              spellcheck="false"
            />
            <div v-if="pubFormatError" class="keys-drawer__field-err">{{ pubFormatError }}</div>
          </div>

          <div class="keys-drawer__actions">
            <button
              type="button"
              class="ui-btn ui-btn--primary ui-btn--sm"
              :disabled="cmd.busy.value || !importPriv.trim()"
              @click="onRequestWriteKey"
            >
              <q-spinner v-if="activeKeyOp === 'write'" size="13px" color="white" />
              <span>写入密钥</span>
            </button>
            <button
              type="button"
              class="ui-btn ui-btn--danger-ghost ui-btn--sm"
              :disabled="cmd.busy.value"
              @click="showGenerateConfirm = true"
            >
              <q-spinner v-if="activeKeyOp === 'generate'" size="13px" />
              <span>生成新密钥</span>
            </button>
          </div>
        </div>

        <div class="keys-drawer__section">
          <div class="keys-drawer__label-row">
            <span class="keys-drawer__label">本地配置备份（{{ backupRows.length }}）</span>
            <button
              type="button"
              class="ui-btn ui-btn--ghost ui-btn--sm"
              @click="loadBackups"
            >
              <q-icon name="refresh" size="14px" />
              <span>刷新</span>
            </button>
          </div>
          <table v-if="backupRows.length > 0" class="ui-table keys-drawer__table">
            <thead>
              <tr>
                <th>备份文件</th>
                <th>导出时间</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="b in backupRows" :key="b.name + b.time">
                <td>
                  <div class="ui-mono keys-drawer__backup-name">{{ b.name }}</div>
                  <div v-if="b.sizeText" class="local-node__muted">{{ b.sizeText }}</div>
                </td>
                <td class="local-node__muted keys-drawer__backup-time">{{ b.time }}</td>
              </tr>
            </tbody>
          </table>
          <div v-else class="local-node__muted">暂无本地备份记录</div>
        </div>
      </div>
    </AppSideDrawer>

    <AppConfirmDialog
      v-model="showWriteConfirm"
      title="写入密钥？"
      message="将使用填写的私钥覆盖当前本机身份，旧身份会立即失效。"
      confirm-text="确认写入"
      :danger="true"
      :loading="activeKeyOp === 'write'"
      @confirm="confirmWriteKey"
    />

    <AppConfirmDialog
      v-model="showGenerateConfirm"
      title="生成新密钥？"
      message="将生成全新密钥对并自动同步，当前旧身份会立即失效。"
      confirm-text="确认生成"
      :danger="true"
      :loading="activeKeyOp === 'generate'"
      @confirm="confirmGenerateKey"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useQuasar } from 'quasar'
import { useExperienceStore } from '../../stores/experience'
import { localGatewayApi } from '../../services/local/localApi'
import { useLocalCommand } from '../../composables/useLocalCommand'
import type { LocalNodeStatus } from '../../types/local'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'
import AppSettingGroup from '../../components/ui/AppSettingGroup.vue'
import AppSettingRow from '../../components/ui/AppSettingRow.vue'
import AppNoticeBanner from '../../components/ui/AppNoticeBanner.vue'
import AppPickerDialog, { type PickerOption } from '../../components/ui/AppPickerDialog.vue'
import AppSideDrawer from '../../components/ui/AppSideDrawer.vue'
import AppConfirmDialog from '../../components/ui/AppConfirmDialog.vue'

const $q = useQuasar()
const store = useExperienceStore()
const cmd = useLocalCommand()
const status = ref<LocalNodeStatus>({})
const identity = ref<Record<string, string>>({})
const keys = ref<{ pub?: string; public_hex?: string; algorithm?: string }>({})
const currentPublicKey = computed(() => (keys.value.public_hex || keys.value.pub || '').trim())
const showSwitch = ref(false)
const showKeys = ref(false)
const showWriteConfirm = ref(false)
const showGenerateConfirm = ref(false)
const activeKeyOp = ref<'' | 'sync' | 'export' | 'write' | 'generate'>('')
const drawerNotice = reactive({ ok: true, message: '' })
const keyFileInput = ref<HTMLInputElement | null>(null)
const importPriv = ref('')
const importPub = ref('')
const backups = ref<unknown[]>([])
const parityOut = ref('')
const focusNode = ref('')
const cloudNodes = ref<{ node_id: string; node_name?: string; online?: boolean }[]>([])

const identityView = computed(() => {
  const w = store.experience?.wizard as Record<string, string> | undefined
  return {
    node_name: identity.value.node_name || '',
    node_id: identity.value.node_id || status.value.node_id || '',
    tenant_name: identity.value.tenant_name || w?.tenant_name || '',
    user_email: identity.value.user_email || w?.user_email || ''
  }
})

const nodeState = computed(() => String(status.value.state || '—'))
const driverLabel = computed(() => {
  const d = String(status.value.driver || 'gnb')
  return d === 'wireguard' ? 'WireGuard' : 'gnb (OpenGNB)'
})
const processPid = computed(() => {
  const n = store.experience?.node as { process_pid?: number } | undefined
  return n?.process_pid ? String(n.process_pid) : ''
})
const peerSummary = computed(() => {
  const total = status.value.peers_total
  if (typeof total === 'number') return `${status.value.peers_routed ?? 0} / ${total}`
  const list = (status.value.peers || []).filter((p) => !p.is_self && p.node_id)
  return list.length ? `${list.filter((p) => p.routed).length} / ${list.length}` : '0'
})
const missingCount = computed(() => (status.value.missing_routes || []).length)

const accelLabel = computed(() => {
  const a = store.acceleration
  if (!a) return '状态未知'
  if (a.runtime?.state === 'dns_overridden' || a.lifecycle === 'degraded') return '已中断'
  if (a.runtime?.active || a.lifecycle === 'active') return '运行中'
  if (a.lifecycle === 'waiting_tunnel' || a.enabled) return '已暂停'
  return '未开启'
})
const accelToneClass = computed(() => {
  const a = store.acceleration
  if (!a) return 'ui-pill--muted'
  if (a.runtime?.state === 'dns_overridden' || a.lifecycle === 'degraded') return 'ui-pill--err'
  if (a.runtime?.active || a.lifecycle === 'active') return 'ui-pill--ok'
  if (a.lifecycle === 'waiting_tunnel' || a.enabled) return 'ui-pill--warn'
  return 'ui-pill--muted'
})
const accelDetail = computed(() => {
  const a = store.acceleration
  if (!a) return ''
  if (a.runtime?.state === 'dns_overridden') return 'DNS 已被外部更改'
  const n = a.runtime?.domains ?? 0
  return a.runtime?.active && n ? `DNS 加速 ${n} 个域名` : ''
})
const exitPeer = computed(() => {
  const a = store.acceleration
  return a?.exit_label || a?.exit_peer || '未选择'
})
const dnsActive = computed(() => {
  const a = store.acceleration
  if (!a) return '未生效'
  return a.dns_active || (a.dns_enabled ? '已开' : '未开')
})
const localExit = computed(() => {
  const m = (status.value.system_routes_text || '').match(/^default\s+(\S+)/m)
  return m?.[1] || '—'
})

const HEX_PATTERN = /^[0-9a-fA-F]+$/

function validatePrivateKeyHex(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (!HEX_PATTERN.test(trimmed)) {
    return '私钥格式无效：只能包含十六进制字符（0-9、a-f），请勿包含空格、换行或非 Hex 内容'
  }
  if (trimmed.length !== 64 && trimmed.length !== 128) {
    return `私钥长度无效：需为 64 位（WireGuard/Seed）或 128 位（GNB Ed25519）十六进制字符，当前 ${trimmed.length} 位`
  }
  return ''
}

function validatePublicKeyHex(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (!HEX_PATTERN.test(trimmed)) {
    return '公钥格式无效：只能包含十六进制字符（0-9、a-f）'
  }
  if (trimmed.length !== 64) {
    return `公钥长度无效：需为 64 位十六进制字符，当前 ${trimmed.length} 位`
  }
  return ''
}

const privFormatError = computed(() => validatePrivateKeyHex(importPriv.value))
const pubFormatError = computed(() => validatePublicKeyHex(importPub.value))
const detectedKeyAlgo = computed(() => {
  const trimmed = importPriv.value.trim()
  if (!trimmed || privFormatError.value) return ''
  if (trimmed.length === 128) return '格式有效 · 已识别为 128 位 GNB Ed25519 私钥'
  if (trimmed.length === 64) return '格式有效 · 已识别为 64 位 X25519 / Ed25519 Seed 私钥'
  return ''
})

function formatBackupTime(raw: unknown): string {
  const s = String(raw || '').trim()
  if (!s) return '—'
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return s
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function formatBackupSize(raw: unknown): string {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return ''
  if (n >= 1 << 20) return `${(n / (1 << 20)).toFixed(1)} MB`
  if (n >= 1 << 10) return `${(n / (1 << 10)).toFixed(1)} KB`
  return `${n} B`
}

const backupRows = computed(() =>
  backups.value.map((b) => {
    const o = b as Record<string, unknown>
    const timeVal = o.mod_time || o.time || o.created_at || o.mtime
    const sizeStr = formatBackupSize(o.size)
    const filesCount = Number(o.files || 0)
    const sizeText = [sizeStr, filesCount > 0 ? `${filesCount} 个文件` : ''].filter(Boolean).join(' · ')
    return {
      name: String(o.name || o.file || o.path || '—'),
      time: formatBackupTime(timeVal),
      sizeText
    }
  })
)

const switchOptions = computed<PickerOption[]>(() =>
  cloudNodes.value.map((n) => ({
    value: String(n.node_id),
    label: n.node_name || String(n.node_id),
    meta: `节点 ID：${n.node_id}`,
    badge: n.online ? '在线' : '离线',
    badgeTone: n.online ? 'ok' : 'muted'
  }))
)

function openKeysDrawer() {
  drawerNotice.message = ''
  showKeys.value = true
  void loadAll()
  void loadBackups()
}

function triggerKeyFilePicker() {
  keyFileInput.value?.click()
}

function onRequestWriteKey() {
  const privTrimmed = importPriv.value.trim()
  if (!privTrimmed) {
    drawerNotice.ok = false
    drawerNotice.message = '请先填写或导入私钥（Hex）'
    return
  }
  const pErr = validatePrivateKeyHex(privTrimmed)
  if (pErr) {
    drawerNotice.ok = false
    drawerNotice.message = pErr
    $q.notify({ type: 'warning', message: pErr, timeout: 2600 })
    return
  }
  const pubErr = validatePublicKeyHex(importPub.value)
  if (pubErr) {
    drawerNotice.ok = false
    drawerNotice.message = pubErr
    $q.notify({ type: 'warning', message: pubErr, timeout: 2600 })
    return
  }
  drawerNotice.message = ''
  showWriteConfirm.value = true
}

async function onKeyFileSelected(ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    if (file.size === 0) {
      const msg = '所选文件内容为空'
      drawerNotice.ok = false
      drawerNotice.message = msg
      $q.notify({ type: 'warning', message: msg, timeout: 2000 })
      return
    }
    if (file.size > 64 * 1024 || /\.(tar\.gz|tgz|zip|gz|png|jpg|jpeg|pdf)$/i.test(file.name)) {
      const msg = '文件格式不支持：请选择纯文本私钥文件（.private / .key / .hex / .txt）或密钥 JSON 文件，勿直接选择压缩包'
      drawerNotice.ok = false
      drawerNotice.message = msg
      $q.notify({ type: 'warning', message: msg, timeout: 2800 })
      return
    }
    const raw = (await file.text()).trim()
    if (!raw || raw.includes('\u0000')) {
      const msg = '所选文件包含无法识别的二进制内容，请检查是否为纯文本密钥文件'
      drawerNotice.ok = false
      drawerNotice.message = msg
      $q.notify({ type: 'warning', message: msg, timeout: 2400 })
      return
    }

    let extractedPriv = ''
    let extractedPub = ''
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>
      if (parsed && typeof parsed === 'object') {
        extractedPriv = String(parsed.private_hex || parsed.private_key || parsed.priv || '').trim()
        extractedPub = String(parsed.public_hex || parsed.public_key || parsed.pub || '').trim()
      }
    } catch {
      extractedPriv = raw.replace(/\s+/g, '')
    }

    const privErr = extractedPriv
      ? validatePrivateKeyHex(extractedPriv)
      : '未能从文件中识别出私钥字段（需要 64 或 128 位十六进制私钥）'
    if (privErr) {
      const msg = `导入校验未通过（${file.name}）：${privErr}`
      drawerNotice.ok = false
      drawerNotice.message = msg
      $q.notify({ type: 'negative', message: msg, timeout: 3000 })
      return
    }
    const pubErr = validatePublicKeyHex(extractedPub)
    if (pubErr) {
      const msg = `导入校验未通过（${file.name}）：${pubErr}`
      drawerNotice.ok = false
      drawerNotice.message = msg
      $q.notify({ type: 'negative', message: msg, timeout: 3000 })
      return
    }

    importPriv.value = extractedPriv
    if (extractedPub) importPub.value = extractedPub
    drawerNotice.ok = true
    drawerNotice.message = `已通过格式校验并从 ${file.name} 读取私钥（${extractedPriv.length} 位 Hex），点击「写入密钥」确认覆盖`
    $q.notify({ type: 'positive', message: `已读取并校验 ${file.name}`, timeout: 1800 })
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : '读取文件失败', timeout: 2200 })
  } finally {
    input.value = ''
  }
}

async function copyPublicKey() {
  if (!currentPublicKey.value) return
  try {
    await navigator.clipboard.writeText(currentPublicKey.value)
    $q.notify({ type: 'positive', message: '已复制当前公钥', timeout: 1600 })
  } catch {
    $q.notify({ type: 'warning', message: '复制失败，请手动复制', timeout: 1800 })
  }
}

async function openSwitchDialog() {
  focusNode.value = identityView.value.node_id || status.value.node_id || ''
  showSwitch.value = true
  await loadCloudNodes()
}

async function loadAll() {
  try { status.value = await localGatewayApi.getNodeStatus() } catch { /* partial */ }
  try {
    const id = await localGatewayApi.runCommand(['config', 'identity', '--json'], 15000)
    identity.value = JSON.parse(id.stdout || '{}')
  } catch { /* optional */ }
  try {
    const k = await localGatewayApi.runCommand(['config', 'keys', '--json'], 15000)
    keys.value = JSON.parse(k.stdout || '{}')
  } catch { /* optional */ }
  store.refreshAcceleration().catch(() => undefined)
}

async function loadCloudNodes() {
  try {
    const res = await import('../../services/local/localApi').then((m) => m.localHttp.get('/config/cloud'))
    const payload = res.data as { data?: { nodes?: unknown[] }; nodes?: unknown[] }
    const raw = payload?.data?.nodes || payload?.nodes || []
    cloudNodes.value = (raw as { node_id?: string; id?: string; node_name?: string; name?: string; online?: boolean; status?: string }[])
      .map((n) => {
        const row: { node_id: string; node_name?: string; online?: boolean } = {
          node_id: String(n.node_id ?? n.id ?? '')
        }
        const name = n.node_name || n.name
        if (name) row.node_name = name
        row.online = n.online === true || n.status === 'online' || n.status === 'active'
        return row
      })
      .filter((n) => n.node_id)
  } catch {
    cloudNodes.value = []
  }
}

async function loadBackups() {
  try {
    const r = await localGatewayApi.runCommand(['config', 'backups', '--json'], 15000)
    const data = JSON.parse(r.stdout || '[]')
    backups.value = Array.isArray(data) ? data : (data.items || data.backups || [])
  } catch {
    backups.value = []
  }
}

async function onConfirmSwitchNode(values: string[]) {
  const target = values[0]
  if (!target) return
  focusNode.value = target
  cmd.busy.value = true
  cmd.message.value = ''
  try {
    const { localHttp, readLocalTenantId } = await import('../../services/local/localApi')
    const tenant = (await readLocalTenantId()) || ''
    if (!tenant) {
      throw new Error('未能获取当前网络区（tenant），请先登录账号')
    }
    const picked = cloudNodes.value.find((n) => n.node_id === target)
    await localHttp.post('/config/active', {
      tenant,
      node: target,
      setup_only: true,
      vpn_type: picked ? 'gnb' : undefined
    }, { timeout: 60000 })
    await localHttp.post('/config/connect', {}, { timeout: 180000 })
    cmd.ok.value = true
    cmd.message.value = `已切换到节点 ${target}`
    showSwitch.value = false
    await loadAll()
  } catch (e) {
    cmd.ok.value = false
    cmd.message.value = e instanceof Error ? e.message : String(e)
  } finally {
    cmd.busy.value = false
  }
}

async function confirmWriteKey() {
  cmd.busy.value = true
  activeKeyOp.value = 'write'
  drawerNotice.message = ''
  try {
    const { localHttp } = await import('../../services/local/localApi')
    await localHttp.post('/config/keys', {
      private_hex: importPriv.value.trim(),
      public_hex: importPub.value.trim() || undefined
    })
    cmd.ok.value = true
    cmd.message.value = '密钥已写入'
    drawerNotice.ok = true
    drawerNotice.message = '密钥已写入并生效'
    importPriv.value = ''
    importPub.value = ''
    showWriteConfirm.value = false
    $q.notify({ type: 'positive', message: '密钥已写入并生效', timeout: 2000 })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    cmd.ok.value = false
    cmd.message.value = msg
    drawerNotice.ok = false
    drawerNotice.message = msg
    $q.notify({ type: 'negative', message: msg, timeout: 2600 })
  } finally {
    activeKeyOp.value = ''
    cmd.busy.value = false
  }
  await loadAll()
}

async function confirmGenerateKey() {
  cmd.busy.value = true
  activeKeyOp.value = 'generate'
  drawerNotice.message = ''
  try {
    const { localHttp } = await import('../../services/local/localApi')
    await localHttp.post('/config/keys', { generate: true })
    cmd.ok.value = true
    cmd.message.value = '密钥已生成并同步'
    drawerNotice.ok = true
    drawerNotice.message = '新密钥对已生成并同步至云端'
    showGenerateConfirm.value = false
    $q.notify({ type: 'positive', message: '新密钥对已生成并同步', timeout: 2000 })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    cmd.ok.value = false
    cmd.message.value = msg
    drawerNotice.ok = false
    drawerNotice.message = msg
    $q.notify({ type: 'negative', message: msg, timeout: 2600 })
  } finally {
    activeKeyOp.value = ''
    cmd.busy.value = false
  }
  await loadAll()
}

async function onSyncKey() {
  activeKeyOp.value = 'sync'
  drawerNotice.message = ''
  try {
    await cmd.run(['config', 'keys', 'sync', '--json'], '同步公钥')
    drawerNotice.ok = cmd.ok.value
    drawerNotice.message = cmd.message.value || '当前公钥已同步'
    $q.notify({ type: cmd.ok.value ? 'positive' : 'negative', message: drawerNotice.message, timeout: 2200 })
    await loadAll()
  } finally {
    activeKeyOp.value = ''
  }
}

async function onExport() {
  activeKeyOp.value = 'export'
  drawerNotice.message = ''
  try {
    await cmd.run(['config', 'export'], '导出备份')
    drawerNotice.ok = cmd.ok.value
    drawerNotice.message = cmd.message.value || '配置备份已导出至本机'
    $q.notify({ type: cmd.ok.value ? 'positive' : 'negative', message: drawerNotice.message, timeout: 2200 })
    await loadBackups()
  } finally {
    activeKeyOp.value = ''
  }
}
function onPull() { cmd.run(['config', 'pull', '--json'], '同步配置', 90000).then(loadAll) }
function onApply() { cmd.run(['apply', '--auto'], '应用配置', 90000).then(loadAll) }
async function onParity() {
  try {
    const r = await localGatewayApi.runCommand(['config', 'parity', '--json'], 20000)
    parityOut.value = r.stdout || r.stderr || '一致'
  } catch (e) {
    parityOut.value = e instanceof Error ? e.message : String(e)
  }
}

onMounted(() => {
  void loadAll()
  void loadCloudNodes()
  void loadBackups()
})
</script>

<style lang="scss" scoped>
.local-node__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.local-node__card {
  padding: 16px 20px;
}

.local-node__card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 12px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--ui-border-subtle);
}

.local-node__card-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.local-node__dl {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.local-node__kv {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: 12px;
  align-items: baseline;
  font-size: 13px;

  dt {
    color: var(--ui-text-muted);
    font-weight: 500;
  }

  dd {
    margin: 0;
    color: var(--ui-text-primary);
    word-break: break-word;
  }
}

.local-node__val {
  font-size: 13.5px;
  color: var(--ui-text-primary);
}

.local-node__muted {
  color: var(--ui-text-muted);
  font-size: 12px;
}

.local-node__parity {
  margin: 8px 0 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  font-size: 12px;
  max-height: 200px;
  overflow: auto;
  white-space: pre-wrap;
}

.keys-drawer {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.keys-drawer__section {
  padding-bottom: 18px;
  border-bottom: 1px solid var(--ui-border-subtle);

  &:last-child {
    border-bottom: none;
    padding-bottom: 0;
  }
}

.keys-drawer__label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.keys-drawer__label {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.keys-drawer__file-input {
  display: none;
}

.keys-drawer__pub {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
  font-size: 12px;
  color: var(--ui-text-secondary);
  word-break: break-all;
  margin-bottom: 10px;
}

.keys-drawer__field {
  margin-bottom: 12px;
}

.keys-drawer__field-label {
  display: block;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-secondary);
  margin-bottom: 5px;
}

.keys-drawer__textarea,
.keys-drawer__input {
  width: 100%;
  padding: 8px 11px;
  border-radius: 8px;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-bg-surface);
  color: var(--ui-text-primary);
  font-size: 12.5px;
  outline: none;

  &:focus {
    border-color: var(--ui-accent);
  }

  &.is-invalid {
    border-color: var(--ui-err);
  }
}

.keys-drawer__field-err {
  margin-top: 4px;
  font-size: 11.5px;
  line-height: 1.45;
  color: var(--ui-err-text);
}

.keys-drawer__field-ok {
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--ui-ok-text);
}

.keys-drawer__backup-name {
  word-break: break-all;
}

.keys-drawer__backup-time {
  white-space: nowrap;
}

.keys-drawer__confirm {
  padding: 12px 14px;
  border-radius: 9px;
  border: 1px solid rgba(220, 38, 38, 0.3);
  background: var(--ui-err-soft);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.keys-drawer__confirm-text {
  font-size: 12.5px;
  color: var(--ui-err-text);
  line-height: 1.45;
}

.keys-drawer__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.keys-drawer__table {
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  overflow: hidden;

  th {
    white-space: nowrap;
  }

  th,
  td {
    padding: 8px 12px;
  }
}
</style>
