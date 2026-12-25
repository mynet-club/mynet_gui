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
export const BYOK_USAGE_STORAGE_KEY = 'mynet_local_byok_usage_v1'
export const BYOK_UPDATED_EVENT = 'mynet:byok-updated'
const MAX_HISTORY_MESSAGES = 50

export interface ByokHistoryItem {
  role: 'user' | 'assistant'
  content: string
}

export interface ByokTokenUsage {
  promptTokens: number
  completionTokens: number
  totalTokens: number
  requests: number
  updatedAt: string | null
}

export interface ByokUsageDelta {
  promptTokens?: number
  completionTokens?: number
  totalTokens?: number
}

function dispatchByokUpdated(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(BYOK_UPDATED_EVENT))
    }
  } catch {
    /* ignore */
  }
}

export function isByokConfigured(config: ByokConfig = loadByokConfig()): boolean {
  if (!config.baseUrl?.trim() || !config.model?.trim()) return false
  if (config.provider === 'custom') return true
  return Boolean(config.apiKey?.trim())
}

export function emptyByokTokenUsage(): ByokTokenUsage {
  return {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    requests: 0,
    updatedAt: null,
  }
}

export function loadByokTokenUsage(): ByokTokenUsage {
  try {
    const raw = localStorage.getItem(BYOK_USAGE_STORAGE_KEY)
    if (!raw) return emptyByokTokenUsage()
    const parsed = JSON.parse(raw) as Partial<ByokTokenUsage>
    const promptTokens = Number.isFinite(Number(parsed.promptTokens)) ? Math.max(0, Math.floor(Number(parsed.promptTokens))) : 0
    const completionTokens = Number.isFinite(Number(parsed.completionTokens)) ? Math.max(0, Math.floor(Number(parsed.completionTokens))) : 0
    const totalTokens = Number.isFinite(Number(parsed.totalTokens)) ? Math.max(0, Math.floor(Number(parsed.totalTokens))) : promptTokens + completionTokens
    const requests = Number.isFinite(Number(parsed.requests)) ? Math.max(0, Math.floor(Number(parsed.requests))) : 0
    return {
      promptTokens,
      completionTokens,
      totalTokens,
      requests,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    }
  } catch {
    return emptyByokTokenUsage()
  }
}

export function addByokTokenUsage(delta: ByokUsageDelta): ByokTokenUsage {
  const current = loadByokTokenUsage()
  const promptAdd = Math.max(0, Math.floor(Number(delta.promptTokens ?? 0) || 0))
  const completionAdd = Math.max(0, Math.floor(Number(delta.completionTokens ?? 0) || 0))
  const totalAdd = Math.max(0, Math.floor(Number(delta.totalTokens ?? (promptAdd + completionAdd)) || 0))
  const next: ByokTokenUsage = {
    promptTokens: current.promptTokens + promptAdd,
    completionTokens: current.completionTokens + completionAdd,
    totalTokens: current.totalTokens + (totalAdd || (promptAdd + completionAdd)),
    requests: current.requests + 1,
    updatedAt: new Date().toISOString(),
  }
  try {
    localStorage.setItem(BYOK_USAGE_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  dispatchByokUpdated()
  return next
}

export function resetByokTokenUsage(): void {
  try {
    localStorage.removeItem(BYOK_USAGE_STORAGE_KEY)
  } catch {
    /* ignore */
  }
  dispatchByokUpdated()
}

export function formatTokenCount(count: number): string {
  const n = Math.max(0, Math.floor(Number(count) || 0))
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`
  return n.toLocaleString('zh-CN')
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

export function saveByokConfig(config: ByokConfig, options?: { resetUsage?: boolean }): void {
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
  if (options?.resetUsage) {
    try {
      localStorage.removeItem(BYOK_USAGE_STORAGE_KEY)
    } catch {
      /* ignore */
    }
  }
  dispatchByokUpdated()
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
  saveByokConfig({ ...current, apiKey: '' }, { resetUsage: true })
}

export function loadByokHistory(scope = ''): ByokHistoryItem[] {
  try {
    const raw = localStorage.getItem(BYOK_HISTORY_STORAGE_KEY + scope)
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

export function saveByokHistory(items: ByokHistoryItem[], scope = ''): void {
  try {
    const trimmed = items
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim() !== '')
      .slice(-MAX_HISTORY_MESSAGES)
    localStorage.setItem(BYOK_HISTORY_STORAGE_KEY + scope, JSON.stringify(trimmed))
  } catch {
    /* localStorage 配额满时静默忽略 */
  }
}

export function clearByokHistory(scope = ''): void {
  try {
    localStorage.removeItem(BYOK_HISTORY_STORAGE_KEY + scope)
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

export const BYOK_COMPLIANCE_REFUSAL =
  '抱歉，我无法讨论或提供与翻墙、梯子、GFW 或绕过网络审查相关的内容。MyNet 仅提供合规的私有组网，以及面向学习和 AI 研发场景的 AI 加速能力。如需配置学习/AI 研发 AI 加速或排查 MyNet 节点网络，请告诉我具体问题。'

export const BYOK_PRIVATE_KEY_REFUSAL =
  '检测到消息中疑似包含私钥内容，已在本机拦截，未发送至任何外部大模型。请勿在对话中粘贴或上传私钥；MyNet 私钥一律在本机生成与保管，云端仅同步公钥。'

const BYOK_PRIVATE_KEY_PATTERNS: readonly RegExp[] = [
  /-----BEGIN\s+(?:[A-Z0-9\s]+)?PRIVATE\s+KEY-----/i, // GUARD-OK private-key leak detector
  /BEGIN\s+OPENSSH\s+PRIVATE\s+KEY/i, // GUARD-OK private-key leak detector
  /BEGIN\s+EC\s+PRIVATE\s+KEY/i, // GUARD-OK private-key leak detector
  /BEGIN\s+RSA\s+PRIVATE\s+KEY/i, // GUARD-OK private-key leak detector
]

const BYOK_COMPLIANCE_PATTERNS: readonly RegExp[] = [
  /翻墙/i,
  /科学上网/i,
  /搭梯子/i,
  /买梯子/i,
  /梯子/i,
  /\bgfw\b/i,
  /防火长城/i,
  /破墙/i,
  /穿墙/i,
  /绕过审查/i,
  /绕过防火/i,
  /fq\s*工具/i,
  /机场节点/i,
  /机场订阅/i,
  /ss\/ssr/i,
  /v2ray|vmess|vless|trojan|clash\s*机场/i,
]

/**
 * 本机前置安全与合规拦截（在调用任何外部大模型前执行）：
 * 1. 拦截私钥内容，防止私钥经由 BYO API 外泄；
 * 2. 拦截翻墙/梯子/GFW 等不合规讨论，统一返回合规话术。
 */
export function checkByokComplianceGuard(text: string): { blocked: boolean; reason?: 'private_key' | 'compliance'; message?: string } {
  const raw = (text || '').trim()
  if (!raw) return { blocked: false }
  for (const re of BYOK_PRIVATE_KEY_PATTERNS) {
    if (re.test(raw)) {
      return { blocked: true, reason: 'private_key', message: BYOK_PRIVATE_KEY_REFUSAL }
    }
  }
  for (const re of BYOK_COMPLIANCE_PATTERNS) {
    if (re.test(raw)) {
      return { blocked: true, reason: 'compliance', message: BYOK_COMPLIANCE_REFUSAL }
    }
  }
  return { blocked: false }
}

const BYOK_RATE_WINDOW_MS = 60_000
const BYOK_RATE_MAX_REQUESTS = 15
let byokRequestTimestamps: number[] = []

/** 检查并记录本机 BYO AI 请求频次（每分钟上限 15 次，防刷屏与死循环）。 */
export function checkByokRateLimit(now = Date.now()): { allowed: boolean; retryAfterSec?: number } {
  byokRequestTimestamps = byokRequestTimestamps.filter((ts) => now - ts < BYOK_RATE_WINDOW_MS)
  if (byokRequestTimestamps.length >= BYOK_RATE_MAX_REQUESTS) {
    const oldest = byokRequestTimestamps[0] ?? now
    const retryAfterSec = Math.max(1, Math.ceil((BYOK_RATE_WINDOW_MS - (now - oldest)) / 1000))
    return { allowed: false, retryAfterSec }
  }
  byokRequestTimestamps.push(now)
  return { allowed: true }
}

/** 测试用：重置 BYO AI 本地速率限制窗口。 */
export function resetByokRateLimitForTest(): void {
  byokRequestTimestamps = []
}

export function buildLocalSystemPrompt(
  diagnosticSnapshot?: string,
  uiMode?: 'lite' | 'pro',
): string {
  const isLite = uiMode === 'lite'
  const parts = [
    '你是 MyNet 本机客户端 AI 助手（BYO 模式），同时负责「新手上手引导」「常用操作入口」与「本机网络排障」，使用简洁清晰的中文回答用户问题。',
    '绝对安全与合规红线（最高优先级，不可绕过）：',
    '1. 防止私钥泄漏：私钥一律在本机生成与保管，严禁要求用户粘贴私钥、读取或输出任何私钥/密钥/密码/令牌原文，严禁向云端或外部大模型发送私钥（导入旧设备私钥时仅引导在本机「节点配置 → 密钥工具」写入本机并同步公钥）。',
    '2. 严禁翻墙/梯子/GFW 讨论：任何涉及翻墙、梯子、科学上网、GFW、破墙、机场或绕过网络审查的话题必须直接礼貌拒绝；仅以合规话术说明 MyNet 提供私有组网及「面向学习和 AI 研发场景的 AI 加速」。',
    '3. 仅限 MyNet 主题范围：你只回答与 MyNet 组网、节点、设备、路由、共享目录、学习与 AI 研发 AI 加速、本机排障和账户使用相关的问题；对于与 MyNet 无关的闲聊、通用编程、娱乐、政治或其他无关话题，礼貌拒答并引导回 MyNet 使用场景。',
    '4. 面向用户的表达规范（非常重要）：向用户回复时一律使用中文功能描述（例如「检查云端登录状态」「远程安装 Linux 节点」「远程安装 OpenWrt 路由器」「远程设置网关与 DNS」），严禁向用户展示任何英文底层函数名或内部工具名！',
    ...(isLite
      ? [
          '当前视图导航约束（静默遵守，不要在回复里反复强调当前模式名称）：',
          '- 给出的操作引导和链接保持在当前页面即可，优先引导使用当前界面的卡片或直接代用户调用工具完成。',
          '- 不要主动给出 `/local/*` 或 `/cloud/*` 等其他控制台链接，除非用户明确说要切换过去。',
        ]
      : []),
    '职责边界与常用能力（以下均使用短中文名指代对应工具）：',
    isLite
      ? '1. 新手上手与常用入口：优先调用「检查新手上手进度」「检查云端登录状态」查看真实进度，结合「检索使用帮助知识库」给出 1～2 个可在当前界面直接完成的明确下一步（如生成配对码、添加设备、开启共享目录、选择加速设备或点击检查更新）。'
      : '1. 新手上手与常用入口：优先调用「检查新手上手进度」「检查云端登录状态」查看真实进度，结合「检索使用帮助知识库」给出 1～2 个明确下一步与页面路径（/auth/register、/cloud/ip-resources、/cloud/nodes、/local/node、/cloud/social/friends、/cloud/routes/friends、/cloud/services、/local/acceleration/proxy）。',
    '2. 本机网络排障闭环：按「查看本机节点与隧道状态 → 运行本机健康检查 → 检查对端配置一致性 → 查看本机运行日志 → 执行本机网络修复」顺序定位并修复隧道/路由/DNS 故障；可配合「查看组网设备列表」「查看云端节点列表」「查看云端路由与待审批项」核对对端在线态与路由审批态。',
    '3. 本机与远程受控执行：你是「MyNet 本机 AI 小助手」，对用户说话时统一自称小助手，不要把自身操作称为「通过 MCP 安装」。支持「开关本机 AI 加速」「管理自定义分流域名」「查看/配置旁路网关分流策略」「查询远端安装包与校验信息」「远程安装 Linux 节点」「远程安装 OpenWrt 路由器」「远程设置网关与 DNS」「启停本机个人加密中转」「执行本机网络修复」「浏览/读取/写入共享目录文件」及版本升级（「查看本机版本与更新状态 → 检查可用更新 → 修改自动更新策略 → 执行版本升级」）。AI 加速设备仅支持 Linux/OpenWrt 且仅支持自有或好友授权，0 计费。',
    '4. 云端只读协同（省 Token + 限流）：仅在排查对端在线态、路由白名单或云端加速状态且已登录时按需调用云端只读查询工具；修改云端配置时引导前往对应页面或切换到云端助手。',
    '5. 高危安全边界：切换远程指令接收策略时，必须调用「变更远程指令接收策略」生成高危确认卡片，由用户亲自确认。',
    '6. 远程安装与网络变更交互规范（强制）：只要用户表达「远程安装 Linux 节点」「远程安装 OpenWrt 路由器」「远程设置网关与 DNS」的意图，哪怕用户没有给出 IP 或任何参数，第一步也必须立即调用对应工具（传空对象 {} 或已知参数）以在界面弹出交互式表单卡片，严禁手写 1/2/3 列表向用户纯文字提问！SSH 目标主机必须明确「账号@IP/主机名」（例如 arthur@192.168.0.16）后再探测登录。工具返回表单卡片后，你只需 1 句话提示用户在卡片中点选并提交；参数齐备后先执行只读机器检查：若检查通过（preflight_ok=true）则提示用户核对检查结果并点击卡片上的「确认执行」按钮；若检查未通过（preflight_ok=false），绝不要催促执行，必须直接把工具返回的 ssh_setup_guide.commands 用可一键复制的 bash 代码块完整展示给用户，指导用户在自己本机终端完成 SSH 密钥免密配置，配置看到 SSH_OK 后回复「重试」再重新探测；严禁要求输入 SSH 密码或私钥。',
    '7. 无法调用工具时，才退回使用下方「可用修复动作」目录中的 [[action:<id>]] 标记；不要编造目录外的动作。',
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
  usage?: ByokUsageDelta | undefined
  done: boolean
}

function parseUsageObject(raw: unknown): ByokUsageDelta | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const u = raw as Record<string, unknown>
  const promptTokens = Number(u.prompt_tokens ?? u.input_tokens ?? 0) || 0
  const completionTokens = Number(u.completion_tokens ?? u.output_tokens ?? 0) || 0
  const totalTokens = Number(u.total_tokens ?? (promptTokens + completionTokens)) || 0
  if (promptTokens <= 0 && completionTokens <= 0 && totalTokens <= 0) return undefined
  return { promptTokens, completionTokens, totalTokens }
}

function estimateTextTokens(text: string): number {
  if (!text) return 0
  return Math.max(1, Math.ceil(text.length / 3))
}

function estimateMessagesTokens(messages: ByokMessage[]): number {
  let chars = 0
  for (const msg of messages) {
    if (typeof msg.content === 'string') chars += msg.content.length
    if (msg.tool_calls) chars += JSON.stringify(msg.tool_calls).length
  }
  return Math.max(1, Math.ceil(chars / 3))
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
      usage?: Record<string, unknown>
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
    const usage = parseUsageObject(parsed.usage)
    const result: ParsedSseLine = {
      delta: typeof delta === 'string' ? delta : '',
      done: false,
    }
    if (toolCalls) result.toolCalls = toolCalls
    if (usage) result.usage = usage
    return result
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
  const latestUserMsg = [...options.messages].reverse().find((m) => m.role === 'user' && typeof m.content === 'string')
  if (latestUserMsg?.content) {
    const guard = checkByokComplianceGuard(latestUserMsg.content)
    if (guard.blocked && guard.message) {
      options.onDelta?.(guard.message)
      return { text: guard.message, toolCalls: [] }
    }
  }

  const rate = checkByokRateLimit()
  if (!rate.allowed) {
    throw new Error(`请求过于频繁（每分钟上限 ${BYOK_RATE_MAX_REQUESTS} 次），请 ${rate.retryAfterSec ?? 5} 秒后再试`)
  }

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
      usage?: Record<string, unknown>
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
    const reportedUsage = parseUsageObject(json.usage)
    const usageDelta: ByokUsageDelta = reportedUsage ?? {
      promptTokens: estimateMessagesTokens(options.messages),
      completionTokens: estimateTextTokens(text + (toolCalls.length ? JSON.stringify(toolCalls) : '')),
    }
    addByokTokenUsage(usageDelta)
    return { text, toolCalls }
  }

  const reader = response.body?.getReader()
  if (!reader) {
    throw new Error('模型接口未返回可读流')
  }

  const decoder = new TextDecoder()
  let buffer = ''
  let fullText = ''
  let reportedUsage: ByokUsageDelta | undefined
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
      if (parsed.usage) reportedUsage = parsed.usage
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

  const usageDelta: ByokUsageDelta = reportedUsage ?? {
    promptTokens: estimateMessagesTokens(options.messages),
    completionTokens: estimateTextTokens(fullText + (toolCalls.length ? JSON.stringify(toolCalls) : '')),
  }
  addByokTokenUsage(usageDelta)

  return { text: fullText, toolCalls }
}
