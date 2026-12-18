import projection from './actionRegistry.generated.json'
/**
 * AS03 统一动作注册表前端投影与四对象运行时校验。
 *
 * 单一事实源：mynet_ctl/docs/knowledge-base/spec/schemas/action-registry.json (v1.0.0)。
 * 本模块向 localToolBridge.ts、actionProposals.ts、repairActions.ts 提供：
 * 1. 四对象（AssistantSession / ActionDefinition / InteractionStep / Operation）类型与版本校验；
 * 2. 旧工具名 / 提案类型 / 修复动作 ID 到规范 action_id 的统一映射；
 * 3. 未知动作默认拒绝与服务端 /mcp tools/list 投影校验（写分类冲突 fail-closed）。
 */

export const ACTION_SCHEMA_VERSION = '1.0.0' as const
export const ACTION_REGISTRY_VERSION = '1.0.0' as const

export type ActionScope = 'local' | 'remote' | 'cloud' | 'network' | 'help'
export type ActionAccess = 'read' | 'write' | 'hybrid'
export type ActionRiskLevel = 'L1' | 'L2' | 'L3'
export type ActionTargetBinding =
  | 'none'
  | 'local_device'
  | 'node_id'
  | 'ssh_host_fingerprint'
  | 'tenant_resource'
export type ActionConfirmationPolicy = 'none' | 'inline' | 'expanded_impact' | 'explicit_danger'
export type ActionRecoveryMode = 'none' | 'rollback_operation' | 'compensating_action' | 'manual_guide'

export type SessionScope = 'local' | 'device' | 'network' | 'help'
export type SessionProvider = 'basic' | 'byo' | 'official' | 'external_mcp'

export type InteractionStepKind = 'question' | 'preview' | 'progress' | 'result' | 'recovery'
export type InteractionNextAction = 'submit' | 'back' | 'modify' | 'cancel'

export type OperationState =
  | 'draft'
  | 'needs_input'
  | 'preflight_ok'
  | 'awaiting_confirm'
  | 'running'
  | 'verifying'
  | 'succeeded'
  | 'partial'
  | 'failed'
  | 'unknown'
  | 'cancelled'
  | 'expired'
  | 'rolled_back'

export interface AssistantSession {
  schema_version: typeof ACTION_SCHEMA_VERSION
  actor_id: string
  tenant_id: string
  network_id: string
  scope: SessionScope
  device_id: string
  session_id: string
  provider: SessionProvider
  upstream_conversation_id: string | null
  context_revision: number
  draft: Record<string, unknown> | null
  task_refs: string[]
}

export interface ActionLegacyBranch {
  tool: string
  when: string
}

export interface ActionLegacyMappings {
  mcp_tools?: string[]
  mcp_branches?: ActionLegacyBranch[]
  gui_tools?: string[]
  proposal_kinds?: string[]
  repair_actions?: string[]
}

export interface ActionDefinition {
  schema_version: typeof ACTION_SCHEMA_VERSION
  action_id: string
  action_version: string
  title_zh: string
  description_zh: string
  scope: ActionScope
  access: ActionAccess
  risk_level: ActionRiskLevel
  target_binding: ActionTargetBinding
  required_capability: string
  required_permission: string
  confirmation_policy: ActionConfirmationPolicy
  param_schema: Record<string, unknown>
  condition_order: string[]
  adapters: {
    preflight: string
    execute: string
    verify: string
    recovery: ActionRecoveryMode
  }
  legacy_mappings: ActionLegacyMappings
  sensitive_output_fields?: string[]
}

export interface InteractionStepOption {
  value: string
  label: string
  recommended_reason?: string
}

export interface InteractionStep {
  schema_version: typeof ACTION_SCHEMA_VERSION
  step_id: string
  revision: number
  kind: InteractionStepKind
  field: string | null
  purpose_zh: string
  consequence_zh: string
  options: InteractionStepOption[]
  constraints: Record<string, unknown>
  selected_summary: string | null
  allowed_next: InteractionNextAction[]
}

export interface OperationTargetIdentity {
  binding: ActionTargetBinding
  device_id?: string
  node_id?: string
  host_fingerprint?: string
  tenant_id?: string
  resource_id?: string
}

export interface OperationRecoverySpec {
  mode: ActionRecoveryMode
  parent_operation_id: string | null
  rollback_action_id: string | null
  rollback_hint_zh: string | null
}

export interface Operation {
  schema_version: typeof ACTION_SCHEMA_VERSION
  operation_id: string
  revision: number
  actor_id: string
  session_id: string
  target_identity: OperationTargetIdentity
  action_id: string
  normalized_params_digest: string
  pre_state_version: string | null
  plan_id: string | null
  confirmation_nonce: string | null
  expires_at: string
  idempotency_key: string
  state: OperationState
  task_ref: string | null
  redacted_evidence: Record<string, unknown>
  recovery_spec: OperationRecoverySpec
}

export interface ActionRegistryDocument {
  schema_version: typeof ACTION_SCHEMA_VERSION
  registry_version: string
  generated_at: string
  actions: ActionDefinition[]
}

export interface ValidationResult {
  valid: boolean
  errors: string[]
}

export interface ResolvedGuiAction {
  action: ActionDefinition
  toolName: string
  access: ActionAccess
  isMutating: boolean
  args: Record<string, unknown>
}

export interface ProjectedMcpTool {
  name: string
  title: string
  description?: string
  inputSchema?: Record<string, any>
  action_id: string
  access: ActionAccess
  risk_level: ActionRiskLevel
  confirmation_policy: ActionConfirmationPolicy
  scope: ActionScope
  target_binding: ActionTargetBinding
}

export interface McpToolProjectionInput {
  name: string
  title?: string
  description?: string
  inputSchema?: Record<string, any>
  action_id?: string
  access?: string
  risk_level?: string
  confirmation_policy?: string
  scope?: string
  target_binding?: string
}

export const ACTION_REGISTRY = projection as unknown as ActionRegistryDocument

const ACTION_BY_ID = new Map<string, ActionDefinition>()
const ACTION_BY_MCP_TOOL = new Map<string, ActionDefinition>()
const ACTION_BY_GUI_TOOL = new Map<string, ActionDefinition>()
const ACTION_BY_PROPOSAL_KIND = new Map<string, ActionDefinition>()
const ACTION_BY_REPAIR_ID = new Map<string, ActionDefinition>()

for (const act of ACTION_REGISTRY.actions) {
  ACTION_BY_ID.set(act.action_id, act)
  const legacy = act.legacy_mappings
  for (const tool of legacy.mcp_tools ?? []) {
    const existing = ACTION_BY_MCP_TOOL.get(tool)
    if (!existing || (existing.access === 'read' && act.access === 'write')) {
      ACTION_BY_MCP_TOOL.set(tool, act)
    }
  }
  for (const br of legacy.mcp_branches ?? []) {
    const existing = ACTION_BY_MCP_TOOL.get(br.tool)
    if (!existing || (existing.access === 'read' && act.access === 'write')) {
      ACTION_BY_MCP_TOOL.set(br.tool, act)
    }
  }
  for (const tool of legacy.gui_tools ?? []) {
    ACTION_BY_GUI_TOOL.set(tool, act)
  }
  for (const pk of legacy.proposal_kinds ?? []) {
    ACTION_BY_PROPOSAL_KIND.set(pk, act)
  }
  for (const ra of legacy.repair_actions ?? []) {
    ACTION_BY_REPAIR_ID.set(ra, act)
  }
}

export function getActionDefinition(actionId: string): ActionDefinition | null {
  return ACTION_BY_ID.get(String(actionId ?? '').trim()) ?? null
}

export function resolveProposalKindAction(kind: string): ActionDefinition | null {
  return ACTION_BY_PROPOSAL_KIND.get(String(kind ?? '').trim()) ?? null
}

export function resolveRepairActionDefinition(repairId: string): ActionDefinition | null {
  return ACTION_BY_REPAIR_ID.get(String(repairId ?? '').trim()) ?? null
}

export function getActionTitleZH(nameOrActionId: string): string | undefined {
  const key = String(nameOrActionId ?? '').trim()
  return (
    ACTION_BY_ID.get(key)?.title_zh ??
    ACTION_BY_MCP_TOOL.get(key)?.title_zh ??
    ACTION_BY_GUI_TOOL.get(key)?.title_zh ??
    ACTION_BY_PROPOSAL_KIND.get(key)?.title_zh ??
    ACTION_BY_REPAIR_ID.get(key)?.title_zh
  )
}

export function getActionRiskLevel(nameOrActionId: string): 'normal' | 'danger' {
  const key = String(nameOrActionId ?? '').trim()
  const def =
    ACTION_BY_ID.get(key) ??
    ACTION_BY_MCP_TOOL.get(key) ??
    ACTION_BY_GUI_TOOL.get(key) ??
    ACTION_BY_PROPOSAL_KIND.get(key) ??
    ACTION_BY_REPAIR_ID.get(key)
  if (!def) return 'danger'
  return def.risk_level === 'L3' || def.confirmation_policy === 'explicit_danger' ? 'danger' : 'normal'
}

export function isMutatingAction(actionId: string): boolean {
  const def = getActionDefinition(actionId)
  return def ? def.access === 'write' || def.access === 'hybrid' : false
}

export function isMutatingLegacyTool(name: string, args?: Record<string, unknown>): boolean {
  const resolved = resolveLegacyToolAction(name, args)
  return resolved ? resolved.isMutating : false
}

export function resolveLegacyToolAction(
  name: string,
  rawArgs?: Record<string, unknown>,
): ResolvedGuiAction | null {
  const key = String(name ?? '').trim()
  if (!key) return null
  const args: Record<string, unknown> = rawArgs ? { ...rawArgs } : {}

  // 1. 旧 MCP 工具名或旧 GUI 工具名
  const legacyDef = ACTION_BY_MCP_TOOL.get(key) ?? ACTION_BY_GUI_TOOL.get(key)
  if (legacyDef) {
    if (key === 'mynet_manage_exit_domains') {
      const branch = String(args.action ?? '').trim().toLowerCase()
      if (branch === 'list') {
        const readDef = ACTION_BY_ID.get('local.accel.domains.list')!
        return { action: readDef, toolName: key, access: 'read', isMutating: false, args }
      }
      if (branch === 'add' || branch === 'remove') {
        const writeDef = ACTION_BY_ID.get('local.accel.domains.manage')!
        return { action: writeDef, toolName: key, access: 'write', isMutating: true, args }
      }
      return null
    }
    if (key === 'manage_network_monitor') {
      if ('enabled' in args) {
        if (typeof args.enabled !== 'boolean') return null
        const writeDef = ACTION_BY_ID.get('network.monitor.configure')!
        return { action: writeDef, toolName: key, access: 'write', isMutating: true, args }
      }
      const readDef = ACTION_BY_ID.get('network.monitor.get')!
      return { action: readDef, toolName: key, access: 'read', isMutating: false, args }
    }
    const isMutating = legacyDef.access === 'write' || legacyDef.access === 'hybrid'
    return { action: legacyDef, toolName: key, access: legacyDef.access, isMutating, args }
  }

  // 2. 规范 action_id 直接解析
  const canonicalDef = ACTION_BY_ID.get(key)
  if (!canonicalDef) return null

  if (canonicalDef.action_id === 'local.accel.domains.list') {
    args.action = 'list'
    return { action: canonicalDef, toolName: 'mynet_manage_exit_domains', access: 'read', isMutating: false, args }
  }
  if (canonicalDef.action_id === 'local.accel.domains.manage') {
    const branch = String(args.action ?? '').trim().toLowerCase()
    if (branch !== 'add' && branch !== 'remove') return null
    args.action = branch
    return { action: canonicalDef, toolName: 'mynet_manage_exit_domains', access: 'write', isMutating: true, args }
  }
  if (canonicalDef.action_id === 'network.monitor.get') {
    if ('enabled' in args) return null
    return { action: canonicalDef, toolName: 'manage_network_monitor', access: 'read', isMutating: false, args }
  }
  if (canonicalDef.action_id === 'network.monitor.configure') {
    if (typeof args.enabled !== 'boolean') return null
    return { action: canonicalDef, toolName: 'manage_network_monitor', access: 'write', isMutating: true, args }
  }

  const repairMap: Record<string, string> = {
    'local.repair.check': 'check',
    'local.repair.parity': 'parity',
    'local.repair.status': 'status',
    'local.repair.apply_config': 'apply-config',
    'local.repair.refresh_routes': 'refresh-routes',
    'local.repair.restart_gnb': 'restart-gnb',
    'local.repair.restart_wireguard': 'restart-wireguard',
  }
  if (canonicalDef.action_id in repairMap) {
    const repairId = repairMap[canonicalDef.action_id]!
    if (canonicalDef.access === 'read') {
      const readTool =
        repairId === 'check'
          ? 'run_local_check'
          : repairId === 'parity'
            ? 'run_local_parity'
            : 'get_local_status'
      return { action: canonicalDef, toolName: readTool, access: 'read', isMutating: false, args }
    }
    args.action_id = repairId
    return { action: canonicalDef, toolName: 'run_local_repair', access: 'write', isMutating: true, args }
  }

  const targetTool =
    canonicalDef.legacy_mappings.mcp_tools?.[0] ??
    canonicalDef.legacy_mappings.gui_tools?.[0] ??
    null
  if (!targetTool) return null

  const isMutating = canonicalDef.access === 'write' || canonicalDef.access === 'hybrid'
  return { action: canonicalDef, toolName: targetTool, access: canonicalDef.access, isMutating, args }
}

export function projectMcpToolsFromRegistry(
  mcpTools: ReadonlyArray<McpToolProjectionInput>,
): {
  tools: ProjectedMcpTool[]
  rejected: Array<{ name: string; reason: string }>
} {
  const tools: ProjectedMcpTool[] = []
  const rejected: Array<{ name: string; reason: string }> = []

  for (const raw of mcpTools) {
    const name = typeof raw?.name === 'string' ? raw.name.trim() : ''
    if (!name) {
      rejected.push({ name: '', reason: 'empty_tool_name' })
      continue
    }
    const def = ACTION_BY_MCP_TOOL.get(name)
    if (!def) {
      rejected.push({ name, reason: 'unknown_action' })
      continue
    }
    const expectedAccess: ActionAccess =
      name === 'mynet_manage_exit_domains' || name === 'manage_network_monitor'
        ? 'hybrid'
        : def.access
    if (raw.access && raw.access !== expectedAccess) {
      rejected.push({ name, reason: `access_mismatch:${raw.access}!=${expectedAccess}` })
      continue
    }
    if (raw.action_id && raw.action_id !== def.action_id) {
      rejected.push({ name, reason: `action_id_mismatch:${raw.action_id}!=${def.action_id}` })
      continue
    }
    tools.push({
      name,
      title: def.title_zh,
      ...(raw.description !== undefined ? { description: raw.description } : {}),
      ...(raw.inputSchema !== undefined ? { inputSchema: raw.inputSchema } : {}),
      action_id: def.action_id,
      access: expectedAccess,
      risk_level: def.risk_level,
      confirmation_policy: def.confirmation_policy,
      scope: def.scope,
      target_binding: def.target_binding,
    })
  }

  return { tools, rejected }
}

// ── 四对象运行时校验（拒绝未知 schema_version 与结构违规）──

const ACTION_ID_RE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/
const SEMVER_RE = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$/
const SHA256_RE = /^[0-9a-f]{64}$/
const RFC3339_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]+)?(?:Z|[+-][0-9]{2}:[0-9]{2})$/

const SESSION_SCOPES = new Set<SessionScope>(['local', 'device', 'network', 'help'])
const SESSION_PROVIDERS = new Set<SessionProvider>(['basic', 'byo', 'official', 'external_mcp'])
const ACTION_SCOPES = new Set<ActionScope>(['local', 'remote', 'cloud', 'network', 'help'])
const ACTION_ACCESSES = new Set<ActionAccess>(['read', 'write', 'hybrid'])
const ACTION_RISKS = new Set<ActionRiskLevel>(['L1', 'L2', 'L3'])
const TARGET_BINDINGS = new Set<ActionTargetBinding>([
  'none',
  'local_device',
  'node_id',
  'ssh_host_fingerprint',
  'tenant_resource',
])
const CONFIRM_POLICIES = new Set<ActionConfirmationPolicy>([
  'none',
  'inline',
  'expanded_impact',
  'explicit_danger',
])
const RECOVERY_MODES = new Set<ActionRecoveryMode>([
  'none',
  'rollback_operation',
  'compensating_action',
  'manual_guide',
])
const STEP_KINDS = new Set<InteractionStepKind>(['question', 'preview', 'progress', 'result', 'recovery'])
const NEXT_ACTIONS = new Set<InteractionNextAction>(['submit', 'back', 'modify', 'cancel'])
const OP_STATES = new Set<OperationState>([
  'draft',
  'needs_input',
  'preflight_ok',
  'awaiting_confirm',
  'running',
  'verifying',
  'succeeded',
  'partial',
  'failed',
  'unknown',
  'cancelled',
  'expired',
  'rolled_back',
])
const NONCE_REQUIRED_STATES = new Set<OperationState>([
  'running',
  'verifying',
  'succeeded',
  'partial',
  'rolled_back',
])

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v))
}

export function validateAssistantSession(input: unknown): ValidationResult {
  const errors: string[] = []
  if (!isPlainObject(input)) return { valid: false, errors: ['session must be an object'] }
  if (input.schema_version !== ACTION_SCHEMA_VERSION) {
    errors.push(`unsupported schema_version: ${String(input.schema_version)}`)
  }
  for (const key of ['actor_id', 'tenant_id', 'network_id', 'device_id', 'session_id']) {
    if (typeof input[key] !== 'string' || !input[key].trim()) errors.push(`${key} is required`)
  }
  if (!SESSION_SCOPES.has(input.scope as SessionScope)) errors.push(`invalid scope: ${String(input.scope)}`)
  if (!SESSION_PROVIDERS.has(input.provider as SessionProvider)) errors.push(`invalid provider: ${String(input.provider)}`)
  if (input.upstream_conversation_id !== null && typeof input.upstream_conversation_id !== 'string') {
    errors.push('upstream_conversation_id must be string or null')
  }
  if (typeof input.context_revision !== 'number' || !Number.isInteger(input.context_revision) || input.context_revision < 0) {
    errors.push('context_revision must be non-negative integer')
  }
  if (input.draft !== null && !isPlainObject(input.draft)) errors.push('draft must be object or null')
  if (!Array.isArray(input.task_refs) || input.task_refs.some((r) => typeof r !== 'string' || !r.trim())) {
    errors.push('task_refs must be string[]')
  }
  return { valid: errors.length === 0, errors }
}

export function validateActionDefinition(input: unknown): ValidationResult {
  const errors: string[] = []
  if (!isPlainObject(input)) return { valid: false, errors: ['action definition must be an object'] }
  if (input.schema_version !== ACTION_SCHEMA_VERSION) {
    errors.push(`unsupported schema_version: ${String(input.schema_version)}`)
  }
  if (typeof input.action_id !== 'string' || !ACTION_ID_RE.test(input.action_id)) {
    errors.push(`invalid action_id: ${String(input.action_id)}`)
  }
  if (typeof input.action_version !== 'string' || !SEMVER_RE.test(input.action_version)) {
    errors.push(`invalid action_version: ${String(input.action_version)}`)
  }
  if (typeof input.title_zh !== 'string' || !input.title_zh.trim()) errors.push('title_zh is required')
  if (typeof input.description_zh !== 'string' || !input.description_zh.trim()) errors.push('description_zh is required')
  if (!ACTION_SCOPES.has(input.scope as ActionScope)) errors.push(`invalid scope: ${String(input.scope)}`)
  if (!ACTION_ACCESSES.has(input.access as ActionAccess)) errors.push(`invalid access: ${String(input.access)}`)
  if (!ACTION_RISKS.has(input.risk_level as ActionRiskLevel)) errors.push(`invalid risk_level: ${String(input.risk_level)}`)
  if (!TARGET_BINDINGS.has(input.target_binding as ActionTargetBinding)) {
    errors.push(`invalid target_binding: ${String(input.target_binding)}`)
  }
  if (!CONFIRM_POLICIES.has(input.confirmation_policy as ActionConfirmationPolicy)) {
    errors.push(`invalid confirmation_policy: ${String(input.confirmation_policy)}`)
  }
  if (input.access === 'read' && input.confirmation_policy !== 'none') {
    errors.push('read action must have confirmation_policy=none')
  }
  if (input.access === 'read' && input.risk_level !== 'L1') {
    errors.push('read action must have risk_level=L1')
  }
  if ((input.access === 'write' || input.access === 'hybrid') && input.confirmation_policy === 'none') {
    errors.push('write/hybrid action must not have confirmation_policy=none')
  }
  if (!isPlainObject(input.param_schema) || input.param_schema.type !== 'object' || !isPlainObject(input.param_schema.properties)) {
    errors.push('param_schema must be an object schema with properties')
  } else if (Array.isArray(input.condition_order)) {
    const props = input.param_schema.properties
    for (const f of input.condition_order) {
      if (typeof f !== 'string' || !(f in props)) {
        errors.push(`condition_order field not in param_schema.properties: ${String(f)}`)
      }
    }
  }
  if (!Array.isArray(input.condition_order)) errors.push('condition_order must be an array')
  if (!isPlainObject(input.adapters)) {
    errors.push('adapters is required')
  } else {
    for (const k of ['preflight', 'execute', 'verify']) {
      if (typeof input.adapters[k] !== 'string' || !input.adapters[k].trim()) errors.push(`adapters.${k} is required`)
    }
    if (!RECOVERY_MODES.has(input.adapters.recovery as ActionRecoveryMode)) {
      errors.push(`invalid adapters.recovery: ${String(input.adapters.recovery)}`)
    }
  }
  if (!isPlainObject(input.legacy_mappings)) errors.push('legacy_mappings is required')
  return { valid: errors.length === 0, errors }
}

export function validateInteractionStep(input: unknown): ValidationResult {
  const errors: string[] = []
  if (!isPlainObject(input)) return { valid: false, errors: ['interaction step must be an object'] }
  if (input.schema_version !== ACTION_SCHEMA_VERSION) {
    errors.push(`unsupported schema_version: ${String(input.schema_version)}`)
  }
  if (typeof input.step_id !== 'string' || !input.step_id.trim()) errors.push('step_id is required')
  if (typeof input.revision !== 'number' || !Number.isInteger(input.revision) || input.revision < 1) {
    errors.push('revision must be integer >= 1')
  }
  if (!STEP_KINDS.has(input.kind as InteractionStepKind)) errors.push(`invalid kind: ${String(input.kind)}`)
  if (Array.isArray(input.field)) {
    errors.push('field must be a single field name or null; multi-field arrays are forbidden')
  } else if (input.kind === 'question' && (typeof input.field !== 'string' || !input.field.trim())) {
    errors.push('question step requires a single non-empty field name')
  } else if (input.field !== null && typeof input.field !== 'string') {
    errors.push('field must be string or null')
  }
  if (typeof input.purpose_zh !== 'string' || !input.purpose_zh.trim()) errors.push('purpose_zh is required')
  if (typeof input.consequence_zh !== 'string' || !input.consequence_zh.trim()) errors.push('consequence_zh is required')
  if (!Array.isArray(input.options)) errors.push('options must be an array')
  if (!isPlainObject(input.constraints)) errors.push('constraints must be an object')
  if (input.selected_summary !== null && typeof input.selected_summary !== 'string') {
    errors.push('selected_summary must be string or null')
  }
  if (
    !Array.isArray(input.allowed_next) ||
    input.allowed_next.length === 0 ||
    input.allowed_next.some((a) => !NEXT_ACTIONS.has(a as InteractionNextAction))
  ) {
    errors.push('allowed_next must be a non-empty array of valid next actions')
  }
  return { valid: errors.length === 0, errors }
}

export function validateOperation(input: unknown): ValidationResult {
  const errors: string[] = []
  if (!isPlainObject(input)) return { valid: false, errors: ['operation must be an object'] }
  if (input.schema_version !== ACTION_SCHEMA_VERSION) {
    errors.push(`unsupported schema_version: ${String(input.schema_version)}`)
  }
  for (const key of ['operation_id', 'actor_id', 'session_id', 'idempotency_key']) {
    if (typeof input[key] !== 'string' || !input[key].trim()) errors.push(`${key} is required`)
  }
  if (typeof input.revision !== 'number' || !Number.isInteger(input.revision) || input.revision < 1) {
    errors.push('revision must be integer >= 1')
  }
  if (!isPlainObject(input.target_identity) || !TARGET_BINDINGS.has(input.target_identity.binding as ActionTargetBinding)) {
    errors.push('target_identity.binding is invalid')
  }
  if (typeof input.action_id !== 'string' || !ACTION_ID_RE.test(input.action_id)) {
    errors.push(`invalid action_id: ${String(input.action_id)}`)
  }
  if (typeof input.normalized_params_digest !== 'string' || !SHA256_RE.test(input.normalized_params_digest)) {
    errors.push('normalized_params_digest must be 64-hex SHA-256')
  }
  if (typeof input.expires_at !== 'string' || !RFC3339_RE.test(input.expires_at)) {
    errors.push('expires_at must be RFC3339 date-time')
  }
  if (!OP_STATES.has(input.state as OperationState)) errors.push(`invalid state: ${String(input.state)}`)
  if (
    NONCE_REQUIRED_STATES.has(input.state as OperationState) &&
    (typeof input.confirmation_nonce !== 'string' || input.confirmation_nonce.length < 16)
  ) {
    errors.push(`state=${String(input.state)} requires confirmation_nonce (>=16 chars)`)
  }
  if (!isPlainObject(input.redacted_evidence)) errors.push('redacted_evidence must be an object')
  if (!isPlainObject(input.recovery_spec)) {
    errors.push('recovery_spec is required')
  } else {
    if (!RECOVERY_MODES.has(input.recovery_spec.mode as ActionRecoveryMode)) {
      errors.push(`invalid recovery_spec.mode: ${String(input.recovery_spec.mode)}`)
    }
    if (
      input.state === 'rolled_back' &&
      (typeof input.recovery_spec.parent_operation_id !== 'string' || !input.recovery_spec.parent_operation_id.trim())
    ) {
      errors.push('rolled_back operation requires recovery_spec.parent_operation_id')
    }
  }
  return { valid: errors.length === 0, errors }
}
