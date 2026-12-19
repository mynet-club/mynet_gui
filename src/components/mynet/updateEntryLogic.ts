export interface ManifestComponentStatus {
  name: string
  required: boolean
  aligned: boolean
  expected_version?: string
  actual_version?: string
  expected_sha256?: string
  actual_sha256?: string
  delivery?: string
  reason?: string
}

export interface AgentUpgradeStatus {
  current_version: string
  channel: string
  available_version?: string
  last_result: string
  last_error?: string
  pending_rollback: boolean
  pinned_version?: string
  install_mode?: string
  installed_product_version?: string
  target_product_version?: string
  manifest_loaded?: boolean
  manifest_aligned?: boolean
  misaligned_components?: string[]
  manifest_components?: ManifestComponentStatus[]
  mcp_tools_digest?: string
  gui_tree_sha256?: string
}

export interface DesktopUpgradeStatus {
  current_version: string
  phase: string
  available_version?: string
  ready_to_restart: boolean
  installer_url?: string
  last_error?: string
  manifest_aligned?: boolean
  misaligned_components?: string[]
}

export interface ComponentVersionRow {
  key: string
  name: string
  version: string
  expectedVersion?: string
  aligned?: boolean
  required?: boolean
  reason?: string
  statusText?: string
}

export interface UnifiedUpdateView {
  isDesktop: boolean
  channel: string
  productVersion: string
  hasAgentUpdate: boolean
  hasDesktopUpdate: boolean
  hasComponentUpdates: boolean
  manifestLoaded: boolean
  manifestAligned: boolean
  misalignedComponents: string[]
  canInstall: boolean
  actionLabel: string
  statusMessage: string
  warningMessage: string
  components: ComponentVersionRow[]
  downloadSize?: number
  restartServices?: string[]
  conflicts?: string[]
  warnings?: string[]
  transactionMessage?: string
}

const COMPONENT_LABELS: Record<string, string> = {
  desktop_shell: '桌面壳 (Desktop)',
  'mynet-desktop': '桌面壳 (Desktop)',
  agent: '本机服务 (Agent)',
  'mynet-agent': '本机服务 (Agent)',
  embedded_gui: '嵌入页面 (GUI)',
  'mynet-gui': '嵌入页面 (GUI)',
  tray: '系统托盘 (Tray)',
  'mynet-tray': '系统托盘 (Tray)',
  gnb: '组网内核 (GNB)',
  utc: '加速引擎 (UTC)',
  'utc-client': '加速引擎 (UTC)',
  updater: '升级器 (Updater)',
  'mynet-updater': '升级器 (Updater)',
  luci: '路由器界面 (LuCI)',
  'luci-app-mynet': '路由器界面 (LuCI)',
  mcp: 'MCP 工具层',
  tips_kb: '离线知识库 (KB)',
}

const V2_PACKAGE_TO_COMPONENT_KEY: Record<string, string> = {
  'mynet-desktop': 'desktop_shell',
  'mynet-agent': 'agent',
  'mynet-gui': 'embedded_gui',
  'mynet-tray': 'tray',
  gnb: 'gnb',
  'utc-client': 'utc',
  'mynet-updater': 'updater',
  'luci-app-mynet': 'luci',
}

export function formatComponentLabel(key: string): string {
  return COMPONENT_LABELS[key] || key
}

function shortDigest(hash?: string): string {
  if (!hash) return ''
  const trimmed = hash.trim()
  return trimmed.length > 12 ? `${trimmed.slice(0, 12)}…` : trimmed
}

export function resolveUpdateChannel(agent?: AgentUpgradeStatus): string {
  const ch = (agent?.channel || '').trim()
  return ch
}

function buildComponentRows(params: {
  isDesktop: boolean
  agent?: AgentUpgradeStatus | undefined
  desktop?: DesktopUpgradeStatus | undefined
  localPlan?: LocalUpgradePlan | undefined
  agentMessage: string
  desktopMessage: string
}): ComponentVersionRow[] {
  const { isDesktop, agent, desktop, localPlan, agentMessage, desktopMessage } = params
  const planChangesByKey = new Map<string, { package: string; from?: string; to: string }>()
  if (isLocalUpgradePlan(localPlan) && Array.isArray(localPlan.changes)) {
    for (const ch of localPlan.changes) {
      if (!ch?.package) continue
      const mapped = V2_PACKAGE_TO_COMPONENT_KEY[ch.package] || ch.package
      planChangesByKey.set(mapped, ch)
    }
  }
  const manifestList = agent?.manifest_components
  if (Array.isArray(manifestList) && manifestList.length > 0) {
    const seenKeys = new Set<string>()
    const rows = manifestList.map((c) => {
      seenKeys.add(c.name)
      const pendingChange = planChangesByKey.get(c.name)
      const actual = c.actual_version || shortDigest(c.actual_sha256) || '未检测到'
      const expected = pendingChange?.to || c.expected_version || shortDigest(c.expected_sha256) || ''
      const aligned = pendingChange ? false : c.aligned
      const statusText = !c.required
        ? '可选'
        : aligned
          ? '最新'
          : '有更新'
      return {
        key: c.name,
        name: formatComponentLabel(c.name),
        version: actual,
        ...(expected ? { expectedVersion: expected } : {}),
        aligned,
        required: c.required,
        ...(c.reason ? { reason: c.reason } : {}),
        statusText,
      }
    })
    for (const [mappedKey, ch] of planChangesByKey.entries()) {
      if (seenKeys.has(mappedKey)) continue
      rows.push({
        key: mappedKey,
        name: formatComponentLabel(mappedKey),
        version: ch.from || '未安装',
        expectedVersion: ch.to,
        aligned: false,
        required: true,
        statusText: '有更新',
      })
    }
    return rows
  }

  if (!isDesktop) {
    return [
      {
        key: 'agent',
        name: 'MyNet Agent',
        version: agent?.current_version || '未知',
        ...(agentMessage ? { statusText: agentMessage } : {}),
      },
    ]
  }

  return [
    {
      key: 'desktop_shell',
      name: 'MyNet Desktop',
      version: desktop?.current_version || '未知',
      ...(desktopMessage ? { statusText: desktopMessage } : {}),
    },
    {
      key: 'agent',
      name: 'MyNet Agent',
      version: agent?.current_version || '未知',
      ...(agentMessage ? { statusText: agentMessage } : {}),
    },
  ]
}

export function buildUnifiedUpdateView(params: {
  isDesktop: boolean
  agent?: AgentUpgradeStatus | undefined
  desktop?: DesktopUpgradeStatus | undefined
  localPlan?: LocalUpgradePlan | undefined
  transaction?: LocalUpgradeTransaction | undefined
  agentTarget: string
  agentMessage: string
  desktopMessage: string
  checking: boolean
  installing: boolean
  now?: number
}): UnifiedUpdateView {
  const { isDesktop, agent, desktop, localPlan, transaction, agentTarget, agentMessage, desktopMessage, checking, installing, now = Date.now() } = params
  const hasV2Plan = isLocalUpgradePlan(localPlan)
  const v2Blocked = hasV2Plan && localPlan.strategy === 'blocked'
  const v2HealthyCurrent = hasV2Plan && localPlan.health === 'healthy' && localPlan.availability === 'current' && localPlan.strategy === 'none' && !(localPlan.changes?.length)
  const v2HasChanges = hasV2Plan && ['components', 'repair'].includes(localPlan.strategy) && Boolean(localPlan.changes?.length)
  const v2Expired = v2HasChanges && !(Date.parse(localPlan.expires_at) > now)

  const channel = resolveUpdateChannel(agent) || (hasV2Plan ? localPlan.channel : '')
  const blocked = Boolean(agent?.pending_rollback || agent?.pinned_version || v2Blocked || v2Expired)
  const hasAgentUpdate = Boolean(agentTarget) && !blocked
  const hasDesktopUpdate = isDesktop && Boolean(desktop?.ready_to_restart || desktop?.installer_url) && !blocked

  const manifestLoaded = Boolean(
    agent?.manifest_loaded || (Array.isArray(agent?.manifest_components) && agent.manifest_components.length > 0)
  )

  const misalignedSet = new Set<string>()
  if (!v2HealthyCurrent) {
    if (v2HasChanges) {
      for (const ch of localPlan.changes || []) {
        if (ch.package) misalignedSet.add(ch.package)
      }
    } else {
      for (const name of desktop?.misaligned_components || []) {
        if (name) misalignedSet.add(name)
      }
      for (const name of agent?.misaligned_components || []) {
        if (name) misalignedSet.add(name)
      }
      for (const comp of agent?.manifest_components || []) {
        if (comp.required && !comp.aligned) {
          misalignedSet.add(comp.name)
        }
      }
    }
  }
  const misalignedComponents = Array.from(misalignedSet)

  const manifestAligned = v2HealthyCurrent
    ? true
    : v2HasChanges
      ? false
      : desktop?.phase !== 'misaligned' &&
        desktop?.manifest_aligned !== false &&
        !(manifestLoaded && agent?.manifest_aligned === false) &&
        misalignedComponents.length === 0

  const hasComponentUpdates = (v2HasChanges || !manifestAligned) && !blocked
  const conflicts = hasV2Plan ? (localPlan.problems || []) : []
  const warnings = hasV2Plan ? (localPlan.warnings || []) : []
  const downloadSize = hasV2Plan ? localPlan.download_size : 0
  const restartServices = hasV2Plan
    ? Array.from(new Set((localPlan.changes || []).flatMap((c) => c.restart || [])))
    : []
  const transactionMessage = transaction?.phase
    ? `${localTransactionMessage(transaction)}${transaction.reason ? ` · ${transaction.reason}` : ''}`
    : ''

  const productVersion = (agent?.installed_product_version || agent?.current_version || desktop?.current_version || '').replace(/^v/, '')
  const components = buildComponentRows({
    isDesktop,
    agent,
    desktop,
    localPlan,
    agentMessage,
    desktopMessage,
  })

  if (!isDesktop) {
    const outdatedSummary = misalignedComponents.map(formatComponentLabel).join('、')
    const statusMessage = checking
      ? '正在检查更新…'
      : v2Blocked
        ? localUpgradeMessage(localPlan)
        : v2Expired
          ? '更新计划已过期，请点击重新检查。'
          : hasComponentUpdates
            ? `发现组件更新${outdatedSummary ? `（${outdatedSummary}）` : ''}，点击下方按钮完成更新。`
            : v2HealthyCurrent
              ? '当前已是最新版本'
              : agentMessage || '当前已是最新版本'
    const warningMessage = hasAgentUpdate
      ? '更新将自动重启后台服务，网络连接可能短暂中断。'
      : hasComponentUpdates
        ? '点击后将自动更新所需组件，必要时会自动重启后台服务。'
        : ''
    return {
      isDesktop: false,
      channel,
      productVersion,
      hasAgentUpdate,
      hasDesktopUpdate: false,
      hasComponentUpdates,
      manifestLoaded,
      manifestAligned,
      misalignedComponents,
      canInstall: (hasAgentUpdate || hasComponentUpdates) && !checking && !installing && !blocked,
      actionLabel: '立即更新',
      statusMessage,
      warningMessage,
      components,
      ...(downloadSize > 0 ? { downloadSize } : {}),
      ...(restartServices.length ? { restartServices } : {}),
      ...(conflicts.length ? { conflicts } : {}),
      ...(warnings.length ? { warnings } : {}),
      ...(transactionMessage ? { transactionMessage } : {}),
    }
  }

  let statusMessage = ''
  if (checking) {
    statusMessage = '正在检查更新…'
  } else if (agent?.pending_rollback) {
    statusMessage = '上次更新仍待确认，请稍后再检查。'
  } else if (agent?.pinned_version) {
    statusMessage = `已锁定版本（${agent.pinned_version}），暂停更新。`
  } else if (v2Blocked) {
    statusMessage = localUpgradeMessage(localPlan)
  } else if (v2Expired) {
    statusMessage = '更新计划已过期，请点击重新检查。'
  } else if (hasComponentUpdates) {
    const names = misalignedComponents.map(formatComponentLabel).join('、')
    const targetVer = desktop?.available_version || agent?.target_product_version || agentTarget
    statusMessage = targetVer
      ? `发现新版本 ${targetVer}${names ? `（含组件更新：${names}）` : ''}，点击下方按钮即可更新。`
      : `发现组件更新${names ? `（${names}）` : ''}，点击下方按钮即可更新。`
  } else if (hasAgentUpdate && hasDesktopUpdate) {
    const ver = desktop?.available_version || agentTarget
    statusMessage = `发现新版本 ${ver}，点击下方按钮完成更新。`
  } else if (hasAgentUpdate) {
    statusMessage = `发现新版本 ${agentTarget}，点击下方按钮完成更新。`
  } else if (hasDesktopUpdate) {
    statusMessage = `发现新版本 ${desktop?.available_version || ''}，点击下方按钮完成更新并重启。`.trim()
  } else if (v2HealthyCurrent) {
    statusMessage = '当前已是最新版本'
  } else if (agentMessage.startsWith('检查失败') || desktopMessage.startsWith('检查失败')) {
    statusMessage = agentMessage.startsWith('检查失败') ? agentMessage : desktopMessage
  } else if (desktop?.last_error) {
    statusMessage = desktop.last_error
  } else if (desktopMessage || agentMessage) {
    statusMessage = desktop?.phase === 'up_to_date' && !agentTarget
      ? '当前已是最新版本'
      : desktopMessage || agentMessage
  } else {
    statusMessage = '点击重新检查以获取最新版本信息'
  }

  let actionLabel = '立即更新'
  if (hasDesktopUpdate && !hasAgentUpdate && !hasComponentUpdates && !desktop?.installer_url) {
    actionLabel = '更新并重启'
  }

  const warningMessage = hasDesktopUpdate && desktop?.installer_url
    ? '将下载并运行新版安装包，更新完成后自动重启桌面端与后台服务。'
    : hasDesktopUpdate
      ? '更新完成后将自动重启桌面端（若包含后台服务更新，会先重启后台服务）。'
      : hasAgentUpdate
        ? '更新将自动重启后台服务，网络连接可能短暂中断。'
        : hasComponentUpdates
          ? '将自动更新所需组件，完成后自动重启后台服务或刷新界面。'
          : ''

  return {
    isDesktop: true,
    channel,
    productVersion,
    hasAgentUpdate,
    hasDesktopUpdate,
    hasComponentUpdates,
    manifestLoaded,
    manifestAligned,
    misalignedComponents,
    canInstall: (hasAgentUpdate || hasDesktopUpdate || hasComponentUpdates) && !checking && !installing && !blocked,
    actionLabel,
    statusMessage,
    warningMessage,
    components,
    ...(downloadSize > 0 ? { downloadSize } : {}),
    ...(restartServices.length ? { restartServices } : {}),
    ...(conflicts.length ? { conflicts } : {}),
    ...(warnings.length ? { warnings } : {}),
    ...(transactionMessage ? { transactionMessage } : {}),
  }
}

export interface OrchestrateDeps {
  hasAgentUpdate: boolean
  hasDesktopUpdate: boolean
  hasComponentUpdates?: boolean
  preferFullInstaller?: boolean
  runAgentUpdate: () => Promise<{ ok: boolean; message: string }>
  runDesktopUpdate: () => Promise<void>
  refreshPublicKb?: () => Promise<unknown>
  reloadPage: () => void
}

/**
 * 编排桌面端统一更新：
 * 1) 若存在 Desktop 整包安装器（preferFullInstaller=true，如 macOS .pkg / Windows .exe），
 *    直接交由整包安装器一次性完成更新并重启；
 * 2) 否则若存在后台服务或组件更新，先执行后台更新并等待完成/重启确认；
 *    失败或回滚时中止后续步骤；
 * 3) 若存在桌面端更新则安装并重启前台桌面端；否则刷新界面生效。
 */
export async function orchestrateUnifiedUpdate(deps: OrchestrateDeps): Promise<{ ok: boolean; message: string }> {
  if (deps.hasDesktopUpdate && deps.preferFullInstaller) {
    await deps.runDesktopUpdate()
    if (deps.refreshPublicKb) {
      await deps.refreshPublicKb().catch(() => undefined)
    }
    return { ok: true, message: '已启动更新安装程序' }
  }

  const needBackendUpdate = Boolean(deps.hasAgentUpdate || deps.hasComponentUpdates)
  if (needBackendUpdate) {
    const agentRes = await deps.runAgentUpdate()
    if (!agentRes.ok) {
      return agentRes
    }
    if (deps.refreshPublicKb) {
      await deps.refreshPublicKb().catch(() => undefined)
    }
  }
  if (deps.hasDesktopUpdate) {
    await deps.runDesktopUpdate()
    return { ok: true, message: '正在重启桌面端以完成更新…' }
  }
  if (needBackendUpdate) {
    deps.reloadPage()
    return { ok: true, message: '更新完成，正在刷新界面…' }
  }
  return { ok: false, message: '当前没有可安装的更新' }
}

export interface LocalUpgradePlan {
  plan_id: string
  generation: string
  channel: string
  requested_package?: string
  target_os?: string
  install_mode?: string
  install_root?: string
  cli_path?: string
  health: string
  availability: string
  strategy: string
  problems?: string[]
  warnings?: string[]
  changes?: { package: string; from?: string; to: string; restart?: string[] }[]
  expires_at: string
  download_size: number
  peak_space: number
  requires_confirmation: boolean
  requires_privilege: boolean
}

export interface LocalUpgradeCommandResult {
  command: string
  guidance: string
  shell?: 'posix' | 'powershell'
  targetOS?: string
}

export function matchesUpgradeRequest(tx: LocalUpgradeTransaction, req: LocalUpgradeRunPayload): boolean {
  return tx.idempotency_key === req.idempotency_key && tx.plan_id === req.plan_id
}

export interface LocalUpgradeTransaction {
  idempotency_key?: string
  plan_id?: string
  transaction_id?: string
  phase: string
  reason?: string
  previous?: string
  generation?: string
}

export interface LocalUpgradeRunPayload {
  plan_id: string
  generation: string
  idempotency_key: string
  channel: string
  package?: string
  confirmed: true
}

const PLAN_ID = /^[a-f0-9]{64}$/
const BUILD_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{3,127}$/
const REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/
const CHANNELS = ['stable', 'beta', 'dev']
const SUPPORTED_TARGET_OS = new Set(['linux', 'darwin', 'windows', 'openwrt'])
// Disallow shell metacharacters, quotes, newlines and control chars in paths.
const SAFE_CLI_PATH = /^[A-Za-z0-9_./\\: ()-]{2,260}$/

function normalizeTargetOS(plan: LocalUpgradePlan): string {
  const explicit = (plan.target_os || '').trim().toLowerCase()
  if (SUPPORTED_TARGET_OS.has(explicit)) return explicit
  const mode = (plan.install_mode || '').trim().toLowerCase()
  if (mode.startsWith('openwrt')) return 'openwrt'
  if (mode.startsWith('darwin') || mode.startsWith('macos')) return 'darwin'
  if (mode.startsWith('windows') || mode.startsWith('win')) return 'windows'
  if (mode.startsWith('linux')) return 'linux'
  return ''
}

function isSafeAbsolutePath(p: string, targetOS: string): boolean {
  if (!SAFE_CLI_PATH.test(p) || p.includes('..')) return false
  if (targetOS === 'windows') {
    return /^[A-Za-z]:\\/.test(p)
  }
  return p.startsWith('/') && !p.includes('\\')
}

function quotePosixArg(val: string): string {
  if (/^[A-Za-z0-9_./:-]+$/.test(val)) return val
  return `'${val.replace(/'/g, `'\\''`)}'`
}

function quotePowerShellArg(val: string): string {
  return `'${val.replace(/'/g, `''`)}'`
}

function resolveTargetCLIPath(plan: LocalUpgradePlan, targetOS: string): string | null {
  const explicitCLI = (plan.cli_path || '').trim()
  if (explicitCLI) {
    return isSafeAbsolutePath(explicitCLI, targetOS) ? explicitCLI : null
  }
  const root = (plan.install_root || '').trim()
  if (root) {
    if (!isSafeAbsolutePath(root, targetOS)) return null
    if (targetOS === 'windows') {
      return `${root.replace(/[\\]+$/, '')}\\current\\bin\\mynet.exe`
    }
    return `${root.replace(/\/+$/, '')}/bin/mynet`
  }
  switch (targetOS) {
    case 'linux':
      return '/opt/mynet/bin/mynet'
    case 'darwin':
      return '/Library/Application Support/MyNet/bin/mynet'
    case 'windows':
      return 'C:\\ProgramData\\MyNet\\current\\bin\\mynet.exe'
    case 'openwrt':
      return '/usr/lib/mynet/bin/mynet'
    default:
      return null
  }
}

export function isLocalUpgradePlan(value: unknown): value is LocalUpgradePlan {
  const plan = value as Partial<LocalUpgradePlan> | null | undefined
  return Boolean(plan && typeof plan.plan_id === 'string' && PLAN_ID.test(plan.plan_id)
    && typeof plan.generation === 'string' && typeof plan.strategy === 'string'
    && typeof plan.channel === 'string' && CHANNELS.includes(plan.channel)
    && typeof plan.expires_at === 'string')
}

export function canConfirmLocalUpgrade(plan: LocalUpgradePlan | undefined, now = Date.now()): boolean {
  return Boolean(plan && isLocalUpgradePlan(plan)
    && BUILD_ID.test(plan.generation)
    && ['components', 'repair'].includes(plan.strategy)
    && plan.changes?.length
    && Date.parse(plan.expires_at) > now
    && (!plan.requested_package || BUILD_ID.test(plan.requested_package)))
}

export function buildV2RunPayload(
  plan: LocalUpgradePlan | undefined,
  requestID: string,
  now = Date.now(),
): LocalUpgradeRunPayload | null {
  if (!canConfirmLocalUpgrade(plan, now) || !plan || !REQUEST_ID.test(requestID)) return null
  return {
    plan_id: plan.plan_id,
    generation: plan.generation,
    idempotency_key: requestID,
    channel: plan.channel,
    ...(plan.requested_package ? { package: plan.requested_package } : {}),
    confirmed: true,
  }
}

export function buildLocalUpgradeCommand(
  plan: LocalUpgradePlan,
  requestID: string,
  now = Date.now(),
): LocalUpgradeCommandResult {
  if (!canConfirmLocalUpgrade(plan, now) || !REQUEST_ID.test(requestID)) {
    return { command: '', guidance: '计划已过期或无法执行，请重新检查。' }
  }
  // Never guess target OS from browser navigator/userAgent (may be managing a remote host).
  const targetOS = normalizeTargetOS(plan)
  if (!targetOS) {
    return {
      command: '',
      guidance: '目标设备未上报平台或安装路径信息，无法自动生成终端命令。请登录目标设备终端，先运行 mynet update --plan 确认路径与计划后再执行升级。',
    }
  }
  const cliPath = resolveTargetCLIPath(plan, targetOS)
  if (!cliPath) {
    return {
      command: '',
      targetOS,
      guidance: '目标设备返回的安装路径格式异常，已阻止生成命令。请在目标设备终端运行 mynet update --plan 核对安装路径。',
    }
  }

  const flagArgs = [
    '--plan-id', plan.plan_id,
    '--generation', plan.generation,
    '--channel', plan.channel,
    '--key', requestID,
    '--confirm', '--service-queue',
  ]
  if (plan.requested_package) flagArgs.push('--package', plan.requested_package)

  if (targetOS === 'windows') {
    const command = `& ${quotePowerShellArg(cliPath)} update ${flagArgs.join(' ')}`
    return {
      command,
      shell: 'powershell',
      targetOS,
      guidance: '请以管理员身份在目标 Windows 设备的 PowerShell 中执行下方命令。执行器会复核计划与权限，计划过期请重新检查。',
    }
  }

  const quotedCLI = quotePosixArg(cliPath)
  if (targetOS === 'openwrt') {
    const command = `${quotedCLI} update ${flagArgs.join(' ')}`
    return {
      command,
      shell: 'posix',
      targetOS,
      guidance: '请在目标 OpenWrt 设备的 root 终端（SSH）执行下方命令。执行器会复核计划与文件归属，计划过期请重新检查。',
    }
  }

  const command = `sudo ${quotedCLI} update ${flagArgs.join(' ')}`
  const platformLabel = targetOS === 'darwin' ? 'macOS' : 'Linux'
  return {
    command,
    shell: 'posix',
    targetOS,
    guidance: `请在目标 ${platformLabel} 设备终端执行下方命令。执行器会复核计划和权限，计划过期请重新检查。`,
  }
}

export function localUpgradeCommand(plan: LocalUpgradePlan, requestID: string, now = Date.now()): string {
  return buildLocalUpgradeCommand(plan, requestID, now).command
}

export function localUpgradeMessage(plan: LocalUpgradePlan): string {
  if (plan.strategy === 'bundle') return '此更新需要经验证的整包安装介质。'
  if (plan.strategy === 'blocked') return '存在冲突，当前无法执行更新。'
  if (plan.strategy === 'repair') return '当前安装检测到完整性问题，已有修复计划。'
  if (plan.strategy === 'components' && plan.changes?.length) return '已生成组件更新计划，请核对变更与影响。'
  if (plan.availability === 'current' && plan.health === 'healthy') return '当前组件已是最新版本。'
  return '暂时无法确认可用更新，请查看下方说明。'
}

export function localTransactionMessage(transaction: LocalUpgradeTransaction): string {
  const phases: Record<string, string> = {
    QUEUED: '更新已排队',
    PREPARED: '正在准备更新',
    STAGING: '正在验签并暂存组件',
    ACTIVATED: '已切换组件，等待验证',
    HEALTH_CHECKING: '正在检查服务状态',
    ROLLING_BACK: '正在恢复上一版本',
    COMMITTED: '更新已完成',
    ROLLED_BACK: '更新未完成，已恢复到上一版本',
    FAILED: '更新未完成',
  }
  return phases[transaction.phase] || transaction.phase
}

export function formatUpgradeSpace(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '未知'
  if (bytes === 0) return '0 B'
  return bytes < 1024 * 1024
    ? `${Math.ceil(bytes / 1024)} KiB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
}
