export type ByokProviderId =
  | 'gemini'
  | 'deepseek'
  | 'qwen'
  | 'zhipu'
  | 'openai'
  | 'openrouter'
  | 'custom'

export interface ByokProviderPreset {
  id: ByokProviderId
  label: string
  baseUrl: string
  defaultModel: string
  models: readonly string[]
  keyPlaceholder: string
  hint: string
}

export const BYOK_PROVIDER_PRESETS: readonly ByokProviderPreset[] = [
  {
    id: 'gemini',
    label: 'Google Gemini (Flash)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'],
    keyPlaceholder: '输入 Google AI Studio Key',
    hint: '原生支持浏览器直连与高速 Flash 模型',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek (Flash)',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-flash',
    models: ['deepseek-flash', 'deepseek-chat', 'deepseek-reasoner'],
    keyPlaceholder: '输入 DeepSeek Key',
    hint: 'DeepSeek 开放平台（默认 deepseek-flash）',
  },
  {
    id: 'qwen',
    label: '通义千问 (Qwen Flash)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-flash',
    models: ['qwen-flash', 'qwen-turbo', 'qwen-plus'],
    keyPlaceholder: '输入阿里云百炼 Key',
    hint: '阿里云百炼 OpenAI 兼容模式',
  },
  {
    id: 'zhipu',
    label: '智谱清言 (GLM Flash)',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-flash',
    models: ['glm-4-flash', 'glm-4.5-flash', 'glm-4-air'],
    keyPlaceholder: '输入智谱 BigModel Key',
    hint: '智谱开放平台，支持轻量 Flash 模型',
  },
  {
    id: 'openai',
    label: 'OpenAI (Mini)',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1-nano'],
    keyPlaceholder: '输入 OpenAI Key',
    hint: 'OpenAI 官方接口',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (多模型聚合)',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.5-flash',
    models: [
      'google/gemini-2.5-flash',
      'google/gemini-2.5-flash-lite',
      'deepseek/deepseek-chat',
      'openai/gpt-4o-mini',
    ],
    keyPlaceholder: '输入 OpenRouter Key',
    hint: '多模型聚合平台，原生支持浏览器直连各类 Flash 模型',
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容接口',
    baseUrl: '',
    defaultModel: '',
    models: [],
    keyPlaceholder: '可选或填写接口 Key',
    hint: '支持火山豆包、硅基流动、本地 Ollama 或自建兼容网关（遇 CORS 自动走本机 mynetd 代理）',
  },
]

export interface ByokConfig {
  provider: ByokProviderId
  model: string
  apiKey: string
  baseUrl: string
  /** 勾选后 API Key 仅存 sessionStorage（关闭页面即焚），不落 localStorage */
  sessionOnly?: boolean
}

export interface ByokToolDefinition {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

export interface ByokToolCall {
  id: string
  type: 'function'
  function: {
    name: string
    arguments: string
  }
}

export interface ByokMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | null
  tool_calls?: ByokToolCall[]
  tool_call_id?: string
  name?: string
}

export const BYOK_STORAGE_KEY = 'mynet_local_byok_ai_v1'
export const BYOK_SESSION_KEY_STORAGE = 'mynet_local_byok_session_key_v1'
export const BYOK_HISTORY_STORAGE_KEY = 'mynet_local_byok_history_v1'
const MAX_HISTORY_MESSAGES = 50

export interface ByokHistoryItem {
  role: 'user' | 'assistant'
  content: string
}

export function getProviderPreset(id: string): ByokProviderPreset {
  return BYOK_PROVIDER_PRESETS.find((p) => p.id === id) ?? BYOK_PROVIDER_PRESETS[0]!
}

export function defaultByokConfig(): ByokConfig {
  const preset = BYOK_PROVIDER_PRESETS[0]!
  return {
    provider: preset.id,
    model: preset.defaultModel,
    apiKey: '',
    baseUrl: preset.baseUrl,
    sessionOnly: false,
  }
}

export function loadByokConfig(): ByokConfig {
  const fallback = defaultByokConfig()
  try {
    const raw = localStorage.getItem(BYOK_STORAGE_KEY)
    const sessionKey = (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(BYOK_SESSION_KEY_STORAGE) : '') ?? ''
    if (!raw) {
      return { ...fallback, apiKey: sessionKey.trim() }
    }
    const parsed = JSON.parse(raw) as Partial<ByokConfig>
    const preset = getProviderPreset(parsed.provider ?? fallback.provider)
    const sessionOnly = parsed.sessionOnly === true
    const persistedKey = typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : ''
    return {
      provider: preset.id,
      model: typeof parsed.model === 'string' && parsed.model.trim() !== '' ? parsed.model.trim() : preset.defaultModel,
      apiKey: sessionOnly ? sessionKey.trim() : (persistedKey || sessionKey.trim()),
      baseUrl: typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim() !== '' ? parsed.baseUrl.trim() : preset.baseUrl,
      sessionOnly,
    }
  } catch {
    return fallback
  }
}

export function saveByokConfig(config: ByokConfig): void {
  const sessionOnly = config.sessionOnly === true
  const trimmedKey = config.apiKey.trim()
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (sessionOnly && trimmedKey) {
        sessionStorage.setItem(BYOK_SESSION_KEY_STORAGE, trimmedKey)
      } else {
        sessionStorage.removeItem(BYOK_SESSION_KEY_STORAGE)
      }
    }
  } catch {
    /* 隐私模式忽略 sessionStorage */
  }
  localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify({
    provider: config.provider,
    model: config.model.trim(),
    apiKey: sessionOnly ? '' : trimmedKey,
    baseUrl: config.baseUrl.trim(),
    sessionOnly,
  }))
}

export function clearByokApiKey(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(BYOK_SESSION_KEY_STORAGE)
    }
  } catch {
    /* ignore */
  }
  const current = loadByokConfig()
  saveByokConfig({ ...current, apiKey: '' })
}

export function loadByokHistory(): ByokHistoryItem[] {
  try {
    const raw = localStorage.getItem(BYOK_HISTORY_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is ByokHistoryItem => (
        Boolean(item)
        && typeof item === 'object'
        && (item.role === 'user' || item.role === 'assistant')
        && typeof item.content === 'string'
      ))
      .slice(-MAX_HISTORY_MESSAGES)
  } catch {
    return []
  }
}

export function saveByokHistory(items: ByokHistoryItem[]): void {
  try {
    const trimmed = items
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim() !== '')
      .slice(-MAX_HISTORY_MESSAGES)
    localStorage.setItem(BYOK_HISTORY_STORAGE_KEY, JSON.stringify(trimmed))
  } catch {
    /* localStorage 配额满时静默忽略 */
  }
}

export function clearByokHistory(): void {
  try {
    localStorage.removeItem(BYOK_HISTORY_STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

export function buildCompletionsEndpoint(baseUrl: string): string {
  const cleaned = baseUrl.trim().replace(/\/+$/, '')
  if (cleaned === '') return ''
  if (cleaned.endsWith('/chat/completions')) return cleaned
  return `${cleaned}/chat/completions`
}

export function buildLocalSystemPrompt(diagnosticSnapshot?: string): string {
  const parts = [
    '你是 MyNet 本机客户端 AI 排障与配置助手，使用简洁清晰的中文回答用户问题。',
    '工具使用原则：',
    '1. 需要核实本机状态、健康检查、对端一致性、运行日志或云端节点/互通白名单时，优先调用只读工具获取真实数据；遇到 MyNet 概念、配置含义或排错步骤时，调用 search_mynet_kb 检索本地同步的官方手册，不要凭空猜测。',
    '2. 涉及修改本机或云端配置（重启隧道、刷新路由、切换按需触达 auto_mesh、调整互通白名单、生成一次性装机 Token）时，调用对应的 propose_* 工具生成结构化确认卡片，等待用户点击确认后执行。',
    '安全红线：',
    '1. 绝不要求用户粘贴私钥、密码或凭据。',
    '2. 无法调用函数工具时，才退回使用下方「可用修复动作」目录中的 [[action:<id>]] 标记；不要编造目录外的动作 id。',
  ]
  if (diagnosticSnapshot && diagnosticSnapshot.trim() !== '') {
    parts.push('', diagnosticSnapshot.trim())
  }
  return parts.join('\n')
}

function extractErrorMessage(body: unknown, status: number): string {
  if (body && typeof body === 'object') {
    const rec = body as Record<string, unknown>
    const errObj = rec.error as Record<string, unknown> | string | undefined
    if (typeof errObj === 'string' && errObj.trim() !== '') return errObj
    if (errObj && typeof errObj === 'object' && typeof errObj.message === 'string' && errObj.message.trim() !== '') {
      return errObj.message
    }
    if (typeof rec.message === 'string' && rec.message.trim() !== '') return rec.message
  }
  return `模型接口返回错误（HTTP ${status}）`
}

export interface ParsedSseToolCallDelta {
  index: number
  id?: string | undefined
  name?: string | undefined
  argumentsDelta?: string | undefined
}

export interface ParsedSseLine {
  delta: string
  toolCalls?: ParsedSseToolCallDelta[] | undefined
  done: boolean
}

export function parseOpenAiSseLine(line: string): ParsedSseLine | null {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith(':')) return null
  if (!trimmed.startsWith('data:')) return null

  const payload = trimmed.slice(5).trim()
  if (payload === '[DONE]') return { delta: '', done: true }
  if (payload === '') return null

  try {
    const parsed = JSON.parse(payload) as {
      choices?: Array<{
        delta?: {
          content?: string | null
          reasoning_content?: string | null
          tool_calls?: Array<{
            index?: number
            id?: string
            function?: { name?: string; arguments?: string }
          }>
        }
        message?: {
          content?: string | null
          tool_calls?: Array<{
            id?: string
            function?: { name?: string; arguments?: string }
          }>
        }
      }>
    }
    const choice = parsed.choices?.[0]
    const delta = choice?.delta?.content ?? choice?.message?.content ?? ''
    const rawToolCalls = choice?.delta?.tool_calls ?? choice?.message?.tool_calls
    const toolCalls: ParsedSseToolCallDelta[] | undefined = Array.isArray(rawToolCalls) && rawToolCalls.length > 0
      ? rawToolCalls.map((tc, idx) => ({
          index: typeof (tc as { index?: number }).index === 'number' ? (tc as { index: number }).index : idx,
          id: tc.id,
          name: tc.function?.name,
          argumentsDelta: tc.function?.arguments,
        }))
      : undefined
    return {
      delta: typeof delta === 'string' ? delta : '',
      toolCalls,
      done: false,
    }
  } catch {
    return null
  }
}

async function fetchCompletionsResponse(options: {
  endpoint: string
  apiKey: string
  payload: Record<string, unknown>
  signal?: AbortSignal | undefined
  allowLocalProxyFallback?: boolean | undefined
}): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream, application/json',
  }
  if (options.apiKey !== '') {
    headers.Authorization = `Bearer ${options.apiKey}`
  }

  try {
    const init: RequestInit = {
      method: 'POST',
      headers,
      body: JSON.stringify(options.payload),
    }
    if (options.signal) init.signal = options.signal
    return await fetch(options.endpoint, init)
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err
    if (options.allowLocalProxyFallback) {
      // 浏览器直连遇 CORS/网络错误时，自动经本机 mynetd /api/v1/ai/proxy 转发（Key 不离本机）
      const proxyInit: RequestInit = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
        },
        body: JSON.stringify({
          endpoint: options.endpoint,
          api_key: options.apiKey,
          body: options.payload,
        }),
      }
      if (options.signal) proxyInit.signal = options.signal
      const proxyResp = await fetch('/api/v1/ai/proxy', proxyInit)
      if (proxyResp.status !== 404) {
        return proxyResp
      }
    }
    throw new Error(
      '无法连接到模型接口（可能是网络不可达或该服务商未开放浏览器 CORS；升级本机 mynetd 后会自动走本机代理，或换用 Gemini Flash / DeepSeek / 智谱 / OpenRouter）',
    )
  }
}

export async function streamByokChat(options: {
  config: ByokConfig
  messages: ByokMessage[]
  tools?: readonly ByokToolDefinition[] | undefined
  signal?: AbortSignal | undefined
  allowLocalProxyFallback?: boolean | undefined
  onDelta?: ((chunk: string) => void) | undefined
}): Promise<{ text: string; toolCalls: ByokToolCall[] }> {
  const endpoint = buildCompletionsEndpoint(options.config.baseUrl)
  if (!endpoint) {
    throw new Error('请先填写有效的 API Base URL')
  }
  if (!options.config.model.trim()) {
    throw new Error('请先选择或填写模型名称')
  }
  const key = options.config.apiKey.trim()
  if (options.config.provider !== 'custom' && !key) {
    throw new Error('请先输入 API Key')
  }

  const payload: Record<string, unknown> = {
    model: options.config.model.trim(),
    messages: options.messages,
    stream: true,
  }
  if (options.tools && options.tools.length > 0) {
    payload.tools = options.tools
    payload.tool_choice = 'auto'
  }

  const response = await fetchCompletionsResponse({
    endpoint,
    apiKey: key,
    payload,
    signal: options.signal,
    allowLocalProxyFallback: options.allowLocalProxyFallback ?? true,
  })

  if (!response.ok) {
    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      body = null
    }
    throw new Error(extractErrorMessage(body, response.status))
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    const json = (await response.json()) as {
      choices?: Array<{
        message?: {
          content?: string | null
          tool_calls?: Array<{
            id?: string
            type?: 'function'
            function?: { name?: string; arguments?: string }
          }>
        }
      }>
    }
    const msg = json.choices?.[0]?.message
    const text = msg?.content ?? ''
    if (text) options.onDelta?.(text)
    const toolCalls: ByokToolCall[] = (msg?.tool_calls ?? [])
      .filter((tc) => Boolean(tc?.function?.name))
      .map((tc, idx) => ({
        id: tc.id || `call_${idx}`,
        type: 'function',
        function: {
          name: tc.function?.name ?? '',
          arguments: tc.function?.arguments ?? '{}',
        },
      }))
    return { text, toolCalls }
  }

  const reader = response.body?.getReader()
  if (!reader) {
    throw new Error('模型接口未返回可读流')
  }

  const decoder = new TextDecoder()
  let buffer = ''
  let fullText = ''
  const toolAcc = new Map<number, { id: string; name: string; arguments: string }>()

  const mergeToolCalls = (deltas?: ParsedSseToolCallDelta[]): void => {
    if (!deltas) return
    for (const d of deltas) {
      const cur = toolAcc.get(d.index) ?? { id: `call_${d.index}`, name: '', arguments: '' }
      if (d.id) cur.id = d.id
      if (d.name) cur.name += d.name
      if (d.argumentsDelta) cur.arguments += d.argumentsDelta
      toolAcc.set(d.index, cur)
    }
  }

  const processLines = (flush = false): boolean => {
    const lines = buffer.split('\n')
    buffer = flush ? '' : (lines.pop() ?? '')
    for (const line of lines) {
      const parsed = parseOpenAiSseLine(line)
      if (!parsed) continue
      if (parsed.done) return true
      if (parsed.delta) {
        fullText += parsed.delta
        options.onDelta?.(parsed.delta)
      }
      mergeToolCalls(parsed.toolCalls)
    }
    return false
  }

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    if (processLines(false)) break
  }
  buffer += decoder.decode()
  processLines(true)

  const toolCalls: ByokToolCall[] = Array.from(toolAcc.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, v]) => ({
      id: v.id,
      type: 'function' as const,
      function: {
        name: v.name,
        arguments: v.arguments || '{}',
      },
    }))
    .filter((tc) => tc.function.name !== '')

  return { text: fullText, toolCalls }
}
