/**
 * 统一可信确认与执行通道（AS05 / AS11 / AS15 / AS16）。
 *
 * 执行路径优先级：
 * 1. Tauri Desktop 原生宿主：调用 `confirm_and_execute_assistant_operation`，
 *    operator token 与 confirmation_nonce 全程留在 Rust 内存，不暴露给 WebView。
 * 2. 本机回环 WebUI（同源 + HttpOnly mynet_local cookie）：
 *    先向 `/api/v1/assistant/operations/session-grant` 申请 5 分钟短时 HMAC 授权，
 *    再调用 `/confirm` 与 `/execute`，`confirmation_nonce` 用后即焚，不写日志/历史。
 * 3. 其他/不可信环境：仅预览（preview_only），绝不把 HTTP 200 或 preview_only 当作成功。
 */

export type TrustedExecutionStatus = 'done' | 'queued' | 'unknown' | 'error' | 'preview_only' | 'cancelled'

export interface TrustedPreviewResponse {
  ok?: boolean
  preview_only?: boolean
  operation_id?: string
  action?: string
  summary?: string
  impact?: string
  risk_level?: 'normal' | 'danger' | string
  requires_confirmation?: boolean
  target_device_id?: string
  target_device_name?: string
  params_preview?: Array<{ label: string; value: string }>
  diff?: Record<string, unknown>
  added_domains?: string[]
  removed_domains?: string[]
  ignored_domains?: string[]
  invalid_domains?: string[]
  resulting_domains?: string[]
  error?: string
  message?: string
}

export interface TrustedExecutionOutput {
  status: TrustedExecutionStatus
  text: string
  operationId?: string
  detail?: Record<string, unknown>
}

export interface AssistantHistoryEntry {
  id: string
  operation_id?: string
  action: string
  title: string
  summary: string
  status: string
  target_device_id?: string
  created_at: string
  reversible?: boolean
  rollback_action?: string
  rollback_params?: Record<string, unknown>
  readback?: Record<string, unknown>
}

const SENSITIVE_KEYS = new Set([
  'confirmation_nonce',
  'assistant_token',
  'operator_token',
  'grant',
  'token',
  'secret',
  'password',
  'api_key',
  'authorization',
])

const MCP_TOOL_TO_TRUSTED_ACTION: Record<string, string> = {
  toggle_exit_accel: 'local.accel.toggle',
  manage_exit_domains: 'local.accel.domains.manage',
  run_local_upgrade: 'local.upgrade.run',
  run_local_repair: 'local.repair.run',
  apply_network_tuning: 'local.tuning.apply',
  manage_network_monitor: 'local.monitor.manage',
  clear_network_history: 'local.monitor.clear_history',
  remote_upgrade: 'remote.node.upgrade',
  remote_deploy_node: 'remote.node.deploy',
  remote_deploy_openwrt: 'remote.openwrt.deploy',
  remote_set_gateway_dns: 'remote.gateway_dns.set',
  rollback_operation: 'operation.rollback',
}

export function mapToolToTrustedAction(toolName: string): string | null {
  if (!toolName) return null
  if (toolName.includes('.')) return toolName
  return MCP_TOOL_TO_TRUSTED_ACTION[toolName] ?? null
}

export function isTauriDesktopRuntime(): boolean {
  if (typeof window === 'undefined') return false
  const win = window as unknown as Record<string, unknown>
  return Boolean(win.__TAURI_INTERNALS__ || win.__TAURI__)
}

function localApiBase(): string {
  const raw = (import.meta.env.VITE_LOCAL_API_BASE as string | undefined)?.trim() ?? ''
  return raw.replace(/\/+$/, '')
}

/** 递归剔除敏感凭据字段，确保不进入 UI、消息历史或日志。 */
export function sanitizeSensitiveOutput<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeSensitiveOutput(item)) as unknown as T
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {}
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) continue
      clean[key] = sanitizeSensitiveOutput(val)
    }
    return clean as T
  }
  return value
}

async function parseJsonSafe(response: Response): Promise<Record<string, unknown>> {
  try {
    const data = await response.json()
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

export async function previewTrustedOperation(
  action: string,
  params: Record<string, unknown>,
  options: { targetDeviceId?: string; signal?: AbortSignal } = {},
): Promise<TrustedPreviewResponse> {
  const response = await fetch(`${localApiBase()}/api/v1/assistant/operations/preview`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    signal: options.signal ?? null,
    body: JSON.stringify({
      action,
      params,
      ...(options.targetDeviceId ? { target_device_id: options.targetDeviceId } : {}),
    }),
  })

  const body = sanitizeSensitiveOutput(await parseJsonSafe(response))
  const data = (body.data && typeof body.data === 'object'
    ? body.data
    : body) as TrustedPreviewResponse

  if (!response.ok || body.ok === false) {
    const message = String(data.error || data.message || body.error || body.message || `预览失败（HTTP ${response.status}）`)
    throw new Error(message)
  }

  return data
}

async function invokeTauriConfirmAndExecute(params: {
  operationId: string
  action: string
  title: string
  summary: string
  deviceLabel: string
  impact: string
}): Promise<TrustedExecutionOutput> {
  const win = window as unknown as {
    __TAURI_INTERNALS__?: { invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> }
    __TAURI__?: { core?: { invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> } }
  }
  const invokeFn = win.__TAURI_INTERNALS__?.invoke ?? win.__TAURI__?.core?.invoke
  if (typeof invokeFn !== 'function') {
    return {
      status: 'preview_only',
      text: '当前桌面端未注册可信确认接口，操作仅停留在预览状态。',
      operationId: params.operationId,
    }
  }

  const rawResult = await invokeFn('confirm_and_execute_assistant_operation', {
    request: {
      operation_id: params.operationId,
      action: params.action,
      title: params.title,
      summary: params.summary,
      device_label: params.deviceLabel,
      impact: params.impact,
      confirmed_by_user: true,
    },
  })

  const cleaned = sanitizeSensitiveOutput(
    rawResult && typeof rawResult === 'object' ? (rawResult as Record<string, unknown>) : {},
  )

  if (cleaned.cancelled === true || cleaned.status === 'cancelled') {
    return {
      status: 'cancelled',
      text: '你已取消本次操作，未对设备做出修改。',
      operationId: params.operationId,
    }
  }

  return interpretExecutionResult(cleaned, params.operationId)
}

export function interpretExecutionResult(
  payload: Record<string, unknown>,
  operationId?: string,
): TrustedExecutionOutput {
  const data = (payload.data && typeof payload.data === 'object'
    ? payload.data
    : payload) as Record<string, unknown>

  // 严禁将 preview_only 当作执行成功
  if (data.preview_only === true || payload.preview_only === true) {
    return {
      status: 'preview_only',
      text: String(
        data.message ||
          '该操作仅生成了预览，尚未执行。请在 MyNet 桌面端或本机控制台确认执行。',
      ),
      operationId: String(data.operation_id || operationId || ''),
      detail: data,
    }
  }

  const state = String(data.state || data.status || '').toLowerCase()
  const ok = data.ok ?? payload.ok

  if (ok === false || state === 'failed' || state === 'error' || state === 'auto_restored' || state === 'recovery_failed') {
    return {
      status: 'error',
      text: String(data.error || data.message || payload.error || '操作执行失败'),
      operationId: String(data.operation_id || operationId || ''),
      detail: data,
    }
  }

  if (state === 'queued' || state === 'pending' || state === 'running' || state === 'in_progress') {
    return {
      status: 'queued',
      text: String(data.message || '操作已进入执行队列，正在等待设备回读结果。'),
      operationId: String(data.operation_id || operationId || ''),
      detail: data,
    }
  }

  if (state === 'unknown' || state === 'unverified') {
    return {
      status: 'unknown',
      text: String(data.message || '执行结果暂未核实，请勿重复提交，稍后点击核验查看最新状态。'),
      operationId: String(data.operation_id || operationId || ''),
      detail: data,
    }
  }

  if (
    ok === true ||
    state === 'executed' ||
    state === 'done' ||
    state === 'succeeded' ||
    state === 'verified' ||
    state === 'completed'
  ) {
    return {
      status: 'done',
      text: String(data.message || data.summary || '操作已执行并完成状态回读。'),
      operationId: String(data.operation_id || operationId || ''),
      detail: data,
    }
  }

  return {
    status: 'unknown',
    text: String(data.message || '已收到响应但缺少明确执行结果，请核验设备当前状态。'),
    operationId: String(data.operation_id || operationId || ''),
    detail: data,
  }
}

export async function confirmAndExecuteTrustedOperation(options: {
  operationId: string
  action: string
  title: string
  summary: string
  deviceLabel?: string
  impact?: string
  trustedUserEvent: boolean
}): Promise<TrustedExecutionOutput> {
  if (options.trustedUserEvent !== true) {
    throw new Error('必须由用户明确点击确认按钮后才能执行。')
  }
  if (!options.operationId) {
    throw new Error('缺少操作预览标识，请重新生成预览后再确认。')
  }

  // 1. Tauri Desktop 原生宿主路径
  if (isTauriDesktopRuntime()) {
    return invokeTauriConfirmAndExecute({
      operationId: options.operationId,
      action: options.action,
      title: options.title,
      summary: options.summary,
      deviceLabel: options.deviceLabel || '本机',
      impact: options.impact || options.summary,
    })
  }

  // 2. 回环 WebUI 短时 session-grant 路径
  const base = localApiBase()
  const grantRes = await fetch(`${base}/api/v1/assistant/operations/session-grant`, {
    method: 'GET',
    credentials: 'include',
  })

  if (grantRes.status === 401 || grantRes.status === 403 || grantRes.status === 404) {
    return {
      status: 'preview_only',
      text: '当前入口未具备本机可信确认通道，操作仅保留在预览状态。请打开 MyNet 桌面端或本机控制台完成确认。',
      operationId: options.operationId,
    }
  }

  const grantBody = await parseJsonSafe(grantRes)
  const grantData = (grantBody.data && typeof grantBody.data === 'object'
    ? grantBody.data
    : grantBody) as Record<string, unknown>
  const grant = typeof grantData.grant === 'string' ? grantData.grant : ''

  if (!grantRes.ok || !grant) {
    return {
      status: 'preview_only',
      text: String(
        grantData.error ||
          grantData.message ||
          '未能获取本机确认授权，操作仅保留在预览状态。',
      ),
      operationId: options.operationId,
    }
  }

  const encodedId = encodeURIComponent(options.operationId)
  const confirmRes = await fetch(`${base}/api/v1/assistant/operations/${encodedId}/confirm`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-MyNet-Assistant-Grant': grant,
    },
    body: JSON.stringify({
      confirmed_by: 'webui_user_click',
      user_event_trusted: true,
    }),
  })

  const confirmBody = await parseJsonSafe(confirmRes)
  const confirmData = (confirmBody.data && typeof confirmBody.data === 'object'
    ? confirmBody.data
    : confirmBody) as Record<string, unknown>

  if (!confirmRes.ok || confirmBody.ok === false) {
    throw new Error(String(confirmData.error || confirmData.message || `确认失败（HTTP ${confirmRes.status}）`))
  }

  const nonce = typeof confirmData.confirmation_nonce === 'string' ? confirmData.confirmation_nonce : ''
  if (!nonce) {
    throw new Error('确认成功但未返回有效执行凭据，已中止执行。')
  }

  const execRes = await fetch(`${base}/api/v1/assistant/operations/${encodedId}/execute`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-MyNet-Assistant-Grant': grant,
    },
    body: JSON.stringify({
      confirmation_nonce: nonce,
    }),
  })

  const execBody = sanitizeSensitiveOutput(await parseJsonSafe(execRes))
  if (!execRes.ok) {
    const errObj = (execBody.data && typeof execBody.data === 'object'
      ? execBody.data
      : execBody) as Record<string, unknown>
    return {
      status: 'error',
      text: String(errObj.error || errObj.message || `执行失败（HTTP ${execRes.status}）`),
      operationId: options.operationId,
      detail: errObj,
    }
  }

  return interpretExecutionResult(execBody, options.operationId)
}

export async function listTrustedOperationHistory(limit = 20): Promise<AssistantHistoryEntry[]> {
  const response = await fetch(
    `${localApiBase()}/api/v1/assistant/operations/history?limit=${encodeURIComponent(String(limit))}`,
    {
      method: 'GET',
      credentials: 'include',
    },
  )
  if (!response.ok) return []
  const body = sanitizeSensitiveOutput(await parseJsonSafe(response))
  const data = (body.data && typeof body.data === 'object' ? body.data : body) as Record<string, unknown>
  const items = Array.isArray(data.items) ? data.items : Array.isArray(body.items) ? body.items : []
  return items as AssistantHistoryEntry[]
}
