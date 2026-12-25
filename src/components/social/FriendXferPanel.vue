<template>
  <div class="xfer-panel">
    <!-- 待确认的好友来件横幅 -->
    <section v-if="pendingIncoming.length > 0" class="ui-card xfer-inbox q-mb-md">
      <div class="xfer-inbox__head">
        <div class="xfer-inbox__title">
          <q-icon name="file_download" size="18px" color="primary" />
          <strong>收到 {{ pendingIncoming.length }} 个好友文件快传请求</strong>
        </div>
        <span class="xfer-muted">直连传输 · 云端不中转文件内容</span>
      </div>

      <div class="xfer-inbox__list">
        <div v-for="req in pendingIncoming" :key="req.request_id" class="xfer-inbox__item">
          <div class="xfer-inbox__meta">
            <div class="xfer-strong">
              {{ req.sender_user_name }}（{{ req.sender_node_name }}）→ {{ req.receiver_node_name }}
            </div>
            <div class="xfer-muted">
              共 {{ req.max_files }} 个文件 · {{ formatBytes(req.max_bytes) }}
              <template v-if="req.preview_names.length">
                · {{ req.preview_names.slice(0, 3).join('、') }}
                <template v-if="req.max_files > 3"> 等</template>
              </template>
            </div>
          </div>
          <div class="xfer-inbox__actions">
            <button
              type="button"
              class="ui-btn ui-btn--primary ui-btn--sm"
              :disabled="busyRequestId === req.request_id"
              @click="openApproveDialog(req)"
            >
              同意接收
            </button>
            <button
              type="button"
              class="ui-btn ui-btn--danger-ghost ui-btn--sm"
              :disabled="busyRequestId === req.request_id"
              @click="handleReject(req)"
            >
              拒绝
            </button>
          </div>
        </div>
      </div>
    </section>

    <section v-if="waiting.length" class="ui-card q-mb-md">
      <div v-for="req in waiting" :key="req.request_id" class="xfer-inbox__item">
        <span>等待 {{ req.receiver_node_name }} 接收 {{ req.max_files }} 个文件</span>
        <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="cancelPending(req.request_id)">
          撤回申请
        </button>
      </div>
    </section>

    <!-- 实时文件传输任务列表 -->
    <section v-if="tasks.length > 0" class="ui-card xfer-tasks q-mb-md">
      <div class="xfer-inbox__head">
        <div class="xfer-inbox__title">
          <q-icon name="swap_vert" size="18px" color="primary" />
          <strong>文件快传任务 ({{ tasks.length }})</strong>
        </div>
        <button type="button" class="ui-btn ui-btn--ghost ui-btn--sm" @click="refreshTasks">
          刷新状态
        </button>
      </div>

      <div class="xfer-tasks__list">
        <div v-for="task in tasks" :key="task.session_id" class="xfer-task-row">
          <div class="xfer-task-row__top">
            <div>
              <span class="ui-pill" :class="taskStatePillClass(task.state)">
                {{ taskStateLabel(task.state) }}
              </span>
              <strong class="q-ml-sm">
                {{ task.direction === 'send' ? '发送文件' : '接收文件' }}
              </strong>
              <span class="xfer-muted q-ml-sm ui-mono">{{ task.session_id }}</span>
            </div>
            <div class="xfer-task-row__controls">
              <button
                v-if="task.direction === 'send' && task.state === 'running'"
                type="button"
                class="ui-btn ui-btn--outline ui-btn--sm"
                @click="handlePause(task.session_id)"
              >
                暂停
              </button>
              <button
                v-if="task.direction === 'send' && task.state === 'paused'"
                type="button"
                class="ui-btn ui-btn--primary ui-btn--sm"
                @click="handleResume(task.session_id)"
              >
                继续
              </button>
              <button
                v-if="task.state === 'running' || task.state === 'paused' || task.state === 'pending'"
                type="button"
                class="ui-btn ui-btn--danger-ghost ui-btn--sm"
                @click="handleCancelTask(task.session_id)"
              >
                取消
              </button>
            </div>
          </div>

          <q-linear-progress
            class="q-mt-xs"
            rounded
            size="6px"
            :value="calcProgress(task)"
            :color="task.state === 'failed' ? 'negative' : task.state === 'completed' ? 'positive' : 'primary'"
          />

          <div class="xfer-task-row__foot xfer-muted">
            <span>
              {{ task.committed_files }} / {{ task.total_files }} 个文件 ·
              {{ formatBytes(task.transferred_bytes) }} / {{ formatBytes(task.total_bytes) }}
            </span>
            <span v-if="task.state === 'running' && task.bytes_per_sec > 0" class="ui-mono">
              {{ formatBytes(task.bytes_per_sec) }}/s
            </span>
            <a v-for="name in task.downloads" :key="name" :download="name"
              :href="xferService.download(task.session_id, name)" class="ui-btn ui-btn--outline ui-btn--sm">
              下载 {{ name }}
            </a>
          </div>
          <div v-if="task.error" class="xfer-error-text">{{ task.error }}</div>
        </div>
      </div>
    </section>

    <!-- 发起好友文件快传弹窗 -->
    <q-dialog v-model="sendDialog.show">
      <div class="xfer-modal">
        <div class="xfer-modal__head">
          <div>
            <h2 class="xfer-modal__title">
              向 {{ sendDialog.friendName }} 发送文件
            </h2>
            <div class="xfer-muted">通过 MyNet 虚拟网点对点加密直传，需对方同意后开始</div>
          </div>
          <button
            type="button"
            class="ui-btn ui-btn--ghost xfer-modal__close"
            aria-label="关闭"
            @click="sendDialog.show = false"
          >
            <q-icon name="close" size="18px" />
          </button>
        </div>

        <div class="xfer-modal__body">
          <div v-if="sendDialog.routeRequired" class="xfer-notice-warn">
            <div>
              <strong>尚未建立设备连接：</strong>这两台设备之间还没有可用的组网路由，无法建立点对点传输。
            </div>
            <button
              type="button"
              class="ui-btn ui-btn--primary ui-btn--sm q-mt-sm"
              @click="goCreateRouteForFriend"
            >
              前往建立设备连接
            </button>
          </div>

          <div class="xfer-field">
            <label class="xfer-label">我的发送设备</label>
            <select v-model="sendDialog.senderNodeId" class="xfer-select">
              <option value="" disabled>请选择本机在线设备</option>
              <option v-for="n in myNodes" :key="n.node_id" :value="String(n.node_id)">
                {{ n.node_name || `节点 #${n.node_id}` }}
              </option>
            </select>
          </div>

          <div class="xfer-field">
            <label class="xfer-label">对方接收设备</label>
            <select v-model="sendDialog.receiverNodeId" class="xfer-select">
              <option value="" disabled>请选择好友设备</option>
              <option v-for="n in sendDialog.friendNodes" :key="n.node_id || n.id" :value="String(n.node_id || n.id)">
                {{ n.name || n.node_name || `节点 #${n.node_id || n.id}` }}
                {{ n.vpn_ip ? `(${n.vpn_ip})` : '' }}
              </option>
            </select>
          </div>

          <div class="xfer-field">
            <label class="xfer-label">待发送文件</label>
            <div class="xfer-picker-row">
              <button
                type="button"
                class="ui-btn ui-btn--outline ui-btn--sm"
                :disabled="sendDialog.submitting || staging || !!sendDialog.waitingRequestId"
                @click="picker?.click()"
              >
                <q-icon name="attach_file" size="15px" />
                <span>选择文件…</span>
              </button>
              <input ref="picker" type="file" multiple hidden @change="handlePickFiles" />
              <span v-if="staging" class="xfer-muted">正在本机暂存 {{ formatBytes(stagedBytes) }}</span>
              <span v-else-if="sendDialog.manifest" class="xfer-muted">
                已选 {{ sendDialog.manifest.total_files }} 个文件，共 {{ formatBytes(sendDialog.manifest.total_bytes) }}
              </span>
              <span v-else class="xfer-muted">尚未选择文件</span>
            </div>
            <div v-if="sendDialog.files.length > 0" class="xfer-file-preview">
              <div v-for="f in sendDialog.files.slice(0, 5)" :key="f.id" class="xfer-muted ui-mono">
                {{ f.rel_path }}
              </div>
              <div v-if="sendDialog.files.length > 5" class="xfer-muted">
                … 共 {{ sendDialog.files.length }} 个文件
              </div>
            </div>
          </div>

          <div v-if="sendDialog.waitingRequestId" class="xfer-waiting-box">
            <q-spinner color="primary" size="16px" />
            <span>已发出申请，等待对方确认接收…确认后将自动开始传输。</span>
          </div>
        </div>

        <div class="xfer-modal__foot">
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="sendDialog.show = false">
            关闭
          </button>
          <button
            type="button"
            class="ui-btn ui-btn--primary ui-btn--sm"
            :disabled="!canSubmitSend"
            @click="handleSubmitSend"
          >
            <q-spinner v-if="sendDialog.submitting" size="13px" color="white" />
            <span>发起文件快传</span>
          </button>
        </div>
      </div>
    </q-dialog>

    <!-- 接收方选择保存目录并同意弹窗 -->
    <q-dialog v-model="approveDialog.show">
      <div class="xfer-modal">
        <div class="xfer-modal__head">
          <div>
            <h2 class="xfer-modal__title">接收好友文件</h2>
            <div v-if="approveDialog.req" class="xfer-muted">
              来自 {{ approveDialog.req.sender_user_name }} · {{ approveDialog.req.max_files }} 个文件（{{ formatBytes(approveDialog.req.max_bytes) }}）
            </div>
          </div>
          <button
            type="button"
            class="ui-btn ui-btn--ghost xfer-modal__close"
            aria-label="关闭"
            @click="approveDialog.show = false"
          >
            <q-icon name="close" size="18px" />
          </button>
        </div>

        <div class="xfer-modal__body">
          <p>文件将暂存到本机 MyNet 的接收区。传输完成后，可在任务列表中逐个下载。</p>
        </div>

        <div class="xfer-modal__foot">
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" @click="approveDialog.show = false">
            取消
          </button>
          <button
            type="button"
            class="ui-btn ui-btn--primary ui-btn--sm"
            :disabled="approveDialog.submitting"
            @click="confirmApprove"
          >
            <q-spinner v-if="approveDialog.submitting" size="13px" color="white" />
            <span>确认接收</span>
          </button>
        </div>
      </div>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { useSocial } from '../../composables/useSocial'
import {
  formatBytes,
  parseXferError,
  xferService,
  type XferLocalFileInput,
  type XferPreparedManifest,
  type XferRequestRecord,
  type XferSessionState,
  type XferTaskSummary,
} from '../../services/xfer/xferService'
import type { Friend } from '../../types'

const $q = useQuasar()
const router = useRouter()
const { getFriendNodes } = useSocial()

const available = ref(false)
const picker = ref<HTMLInputElement>()
const staging = ref(false)
const stagedBytes = ref(0)
const activeNode = ref('')
const incomingRequests = ref<XferRequestRecord[]>([])
const outgoingRequests = ref<XferRequestRecord[]>([])
const tasks = ref<XferTaskSummary[]>([])
const myNodes = ref<Array<{ node_id: string | number; node_name?: string; vpn_ip?: string; node_ip?: string }>>([])
const busyRequestId = ref<string | null>(null)
let isPolling = false

const notifiedTerminalIds = new Set<string>()

const waiting = computed(() => outgoingRequests.value.filter(r =>
  (r.status === 'pending' || r.status === 'approved') && r.sender_node_id === activeNode.value
))

async function cancelPending(id: string) {
  try {
    await xferService.cancelRequest(id)
    await pollRequests()
  } catch (err) {
    $q.notify({ type: 'negative', message: parseXferError(err).message })
  }
}

const pendingIncoming = computed(() =>
  incomingRequests.value.filter(r => (r.status === 'pending' || r.status === 'approved') && r.receiver_node_id === activeNode.value)
)

const sendDialog = ref<{
  show: boolean
  friendId: string
  friendName: string
  friendNodes: any[]
  senderNodeId: string
  receiverNodeId: string
  files: XferLocalFileInput[]
  manifest: XferPreparedManifest | null
  submitting: boolean
  routeRequired: boolean
  waitingRequestId: string | null
}>({
  show: false,
  friendId: '',
  friendName: '',
  friendNodes: [],
  senderNodeId: '',
  receiverNodeId: '',
  files: [],
  manifest: null,
  submitting: false,
  routeRequired: false,
  waitingRequestId: null,
})

const approveDialog = ref<{
  show: boolean
  req: XferRequestRecord | null
  submitting: boolean
}>({
  show: false,
  req: null,
  submitting: false,
})

const canSubmitSend = computed(
  () =>
    available.value &&
    !staging.value && !sendDialog.value.waitingRequestId && !sendDialog.value.submitting &&
    Boolean(sendDialog.value.senderNodeId) &&
    Boolean(sendDialog.value.receiverNodeId) &&
    sendDialog.value.files.length > 0 &&
    Boolean(sendDialog.value.manifest)
)

async function openSendDialog(friend: Pick<Friend, 'id' | 'name' | 'alias'>, targetId?: string) {
  const displayName = friend.alias || friend.name || `用户 ${friend.id}`
  sendDialog.value = {
    show: true,
    friendId: String(friend.id),
    friendName: displayName,
    friendNodes: [],
    senderNodeId: myNodes.value[0] ? String(myNodes.value[0].node_id) : '',
    receiverNodeId: '',
    files: [],
    manifest: null,
    submitting: false,
    routeRequired: false,
    waitingRequestId: null,
  }

  try {
    const [local, friendNodes] = await Promise.all([
      xferService.getIdentity(), getFriendNodes(String(friend.id), true),
    ])
    activeNode.value = local.node_id
    myNodes.value = [{ node_id: local.node_id, node_name: '本机 · ' + local.listen_addr }]
    sendDialog.value.senderNodeId = local.node_id
    sendDialog.value.friendNodes = Array.isArray(friendNodes) ? friendNodes : []
    if (sendDialog.value.friendNodes.length > 0) {
      const nodes = sendDialog.value.friendNodes
      const target = targetId ? nodes.find(n => String(n.node_id ?? n.id) === targetId) : nodes[0]
      sendDialog.value.receiverNodeId = target ? String(target.node_id ?? target.id) : ''
    }
  } catch (err) {
    $q.notify({ type: 'negative', message: parseXferError(err).message })
  }
}

async function handlePickFiles() {
  const input = picker.value
  if (!input?.files?.length || staging.value) return
  const files = Array.from(input.files)
  input.value = ''
  const dialog = sendDialog.value
  dialog.manifest = null
  dialog.files = []
  staging.value = true
  stagedBytes.value = 0
  try {
    dialog.files = await xferService.stage(files, bytes => { stagedBytes.value = bytes })
    dialog.manifest = await xferService.prepareManifest(dialog.files)
  } catch (err) {
    $q.notify({ type: 'negative', message: parseXferError(err).message })
  } finally {
    staging.value = false
  }
}

async function handleSubmitSend() {
  if (!sendDialog.value.manifest) return
  sendDialog.value.submitting = true
  sendDialog.value.routeRequired = false
  try {
    const id = await xferService.getIdentity()
    if (id.node_id !== sendDialog.value.senderNodeId) throw new Error('本机节点已切换，请重新选择文件')
    const req = await xferService.createRequest({
      sender_node_id: sendDialog.value.senderNodeId,
      receiver_node_id: sendDialog.value.receiverNodeId,
      sender_cert_sha256: id.cert_sha256,
      manifest_digest: sendDialog.value.manifest.manifest_digest,
      max_files: sendDialog.value.manifest.total_files,
      max_bytes: sendDialog.value.manifest.total_bytes,
      preview_names: sendDialog.value.manifest.preview_names,
    })
    try {
      await xferService.queueSend(req.request_id, sendDialog.value.files)
    } catch (err) {
      await xferService.cancelRequest(req.request_id).catch(() => undefined)
      throw err
    }
    sendDialog.value.waitingRequestId = req.request_id
    $q.notify({ type: 'positive', message: '文件快传申请已发出，等待对方同意' })
    await pollRequests()
  } catch (err) {
    const info = parseXferError(err)
    if (info.errorCode === 'ROUTE_REQUIRED') {
      sendDialog.value.routeRequired = true
    } else {
      $q.notify({ type: 'negative', message: info.message })
    }
  } finally {
    sendDialog.value.submitting = false
  }
}

function goCreateRouteForFriend() {
  sendDialog.value.show = false
  router.push({ path: '/cloud/routes/create', query: { friendId: sendDialog.value.friendId } })
}

function openApproveDialog(req: XferRequestRecord) {
  approveDialog.value = {
    show: true,
    req,
    submitting: false,
  }
}

async function confirmApprove() {
  const req = approveDialog.value.req
  if (!req) return
  approveDialog.value.submitting = true
  busyRequestId.value = req.request_id
  try {
    const id = await xferService.getIdentity()
    if (id.node_id !== req.receiver_node_id) throw new Error('此请求属于另一台接收设备')
    const approved = await xferService.approveRequest(req.request_id, {
      receiver_port: id.listen_port,
      receiver_cert_sha256: id.cert_sha256,
    })
    if (!approved.ticket) throw new Error('未收到有效的文件传输票据')
    await xferService.acceptTicket(req.request_id)
    await xferService.markReady(req.request_id)
    approveDialog.value.show = false
    $q.notify({ type: 'positive', message: '已同意接收并放行连接，正在等待对方传输' })
    await Promise.all([pollRequests(), refreshTasks()])
  } catch (err) {
    $q.notify({ type: 'negative', message: parseXferError(err).message })
  } finally {
    approveDialog.value.submitting = false
    busyRequestId.value = null
  }
}

async function handleReject(req: XferRequestRecord) {
  busyRequestId.value = req.request_id
  try {
    await xferService.rejectRequest(req.request_id)
    $q.notify({ type: 'info', message: '已拒绝该文件传输请求' })
    await pollRequests()
  } catch (err) {
    $q.notify({ type: 'negative', message: parseXferError(err).message })
  } finally {
    busyRequestId.value = null
  }
}

async function pollRequests() {
  if (isPolling) return
  isPolling = true
  try {
    const { incoming, outgoing } = await xferService.listRequests()
    incomingRequests.value = incoming
    outgoingRequests.value = outgoing

    for (const req of outgoing) {
      // P1-12：对方拒绝/取消/过期时及时清理等待状态并提示用户
      if (
        (req.status === 'rejected' || req.status === 'cancelled' || req.status === 'expired') &&
        sendDialog.value.waitingRequestId === req.request_id
      ) {
        if (sendDialog.value.waitingRequestId === req.request_id) {
          sendDialog.value.waitingRequestId = null
        }
        if (!notifiedTerminalIds.has(req.request_id)) {
          notifiedTerminalIds.add(req.request_id)
          const msg =
            req.status === 'rejected'
              ? req.reject_reason || '对方已拒绝本次文件传输'
              : req.status === 'expired'
                ? '文件传输请求已过期，请重新发起'
                : '文件传输请求已取消'
          $q.notify({ type: 'warning', message: msg })
        }
        continue
      }

      if (req.status === 'ready' && sendDialog.value.waitingRequestId === req.request_id) {
        sendDialog.value.waitingRequestId = null
        sendDialog.value.show = false
        $q.notify({ type: 'positive', message: '对方已就绪，本机正在启动传输' })
      }
    }
  } catch {
    // 静默忽略轮询网络抖动
  } finally {
    isPolling = false
  }
}

async function refreshTasks() {
  if (!available.value) return
  try {
    tasks.value = await xferService.listTasks()
  } catch {
    activeNode.value = ''
    tasks.value = []
    incomingRequests.value = []
  }
}

async function handlePause(sessionId: string) {
  try {
    await xferService.pause(sessionId)
    await refreshTasks()
  } catch (err) {
    $q.notify({ type: 'negative', message: parseXferError(err).message })
  }
}

async function handleResume(sessionId: string) {
  try {
    await xferService.resume(sessionId)
    await refreshTasks()
  } catch (err) {
    $q.notify({ type: 'negative', message: parseXferError(err).message })
  }
}

async function handleCancelTask(sessionId: string) {
  try {
    await xferService.cancel(sessionId)
    await xferService.cancelRequest(sessionId).catch(() => undefined)
    await refreshTasks()
  } catch (err) {
    $q.notify({ type: 'negative', message: parseXferError(err).message })
  }
}

function calcProgress(t: XferTaskSummary): number {
  if (t.state === 'completed') return 1
  if (!t.total_bytes || t.total_bytes <= 0) return 0
  return Math.min(1, t.transferred_bytes / t.total_bytes)
}

function taskStateLabel(state: XferSessionState): string {
  switch (state) {
    case 'pending':
      return '等待连接'
    case 'running':
      return '传输中'
    case 'paused':
      return '已暂停'
    case 'completed':
      return '已完成'
    case 'cancelled':
      return '已取消'
    case 'failed':
      return '传输失败'
  }
}

function taskStatePillClass(state: XferSessionState): string {
  if (state === 'completed') return 'ui-pill--ok'
  if (state === 'failed') return 'ui-pill--err'
  if (state === 'paused' || state === 'pending') return 'ui-pill--warn'
  return 'ui-pill--brand'
}

let pollTimer: number | undefined
let disposed = false

onMounted(async () => {
  available.value = await xferService.available()
  if (!available.value || disposed) return
  let refreshing = false
  async function refresh() {
    if (document.hidden || disposed || refreshing) return
    refreshing = true
    try {
      if (!activeNode.value) activeNode.value = (await xferService.getIdentity()).node_id
      await Promise.all([pollRequests(), refreshTasks()])
    } catch { /* 组网恢复后重试 */ }
    finally { refreshing = false }
  }
  void refresh()
  pollTimer = window.setInterval(refresh, 3000)
})

onUnmounted(() => {
  disposed = true
  if (pollTimer !== undefined) window.clearInterval(pollTimer)
})

defineExpose({
  available,
  openSendDialog,
  pollRequests,
})
</script>

<style lang="scss" scoped>
.xfer-inbox,
.xfer-tasks {
  padding: 14px 16px;
}

.xfer-inbox__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.xfer-inbox__title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.xfer-inbox__list,
.xfer-tasks__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.xfer-inbox__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
}

.xfer-inbox__actions,
.xfer-task-row__controls {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.xfer-task-row {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
}

.xfer-task-row__top,
.xfer-task-row__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 4px;
}

.xfer-strong {
  font-weight: 600;
  color: var(--ui-text-primary);
}

.xfer-muted {
  font-size: 12px;
  color: var(--ui-text-muted);
}

.xfer-error-text {
  margin-top: 4px;
  font-size: 12px;
  color: #dc2626;
}

.xfer-modal {
  width: 520px;
  max-width: calc(100vw - 32px);
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  box-shadow: var(--ui-shadow-modal);
  overflow: hidden;
}

.xfer-modal__head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.xfer-modal__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ui-text-primary);
}

.xfer-modal__close {
  width: 30px;
  height: 30px;
  padding: 0;
}

.xfer-modal__body {
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.xfer-modal__foot {
  padding: 12px 20px;
  border-top: 1px solid var(--ui-border);
  background: var(--ui-bg-canvas);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.xfer-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.xfer-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-text-primary);
}

.xfer-select,
.xfer-input {
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-bg-surface);
  color: var(--ui-text-primary);
  font-size: 13px;
}

.xfer-picker-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.xfer-file-preview {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.xfer-notice-warn {
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(245, 158, 11, 0.1);
  border: 1px solid rgba(245, 158, 11, 0.35);
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--ui-text-primary);
}

.xfer-waiting-box {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--ui-bg-canvas);
  border: 1px solid var(--ui-border);
  font-size: 12.5px;
}
</style>
