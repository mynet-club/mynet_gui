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
}

const COMPONENT_LABELS: Record<string, string> = {
  desktop_shell: '桌面壳 (Desktop)',
  agent: '本机服务 (Agent)',
  embedded_gui: '嵌入页面 (GUI)',
  tray: '系统托盘 (Tray)',
  gnb: '组网内核 (GNB)',
  utc: '加速引擎 (UTC)',
  mcp: 'MCP 工具层',
  tips_kb: '离线知识库 (KB)',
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
  agentMessage: string
  desktopMessage: string
}): ComponentVersionRow[] {
  const { isDesktop, agent, desktop, agentMessage, desktopMessage } = params
  const manifestList = agent?.manifest_components
  if (Array.isArray(manifestList) && manifestList.length > 0) {
    return manifestList.map((c) => {
      const actual = c.actual_version || shortDigest(c.actual_sha256) || '未检测到'
      const expected = c.expected_version || shortDigest(c.expected_sha256) || ''
      const aligned = c.aligned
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
  agentTarget: string
  agentMessage: string
  desktopMessage: string
  checking: boolean
  installing: boolean
}): UnifiedUpdateView {
  const { isDesktop, agent, desktop, agentTarget, agentMessage, desktopMessage, checking, installing } = params
  const channel = resolveUpdateChannel(agent)
  const blocked = Boolean(agent?.pending_rollback || agent?.pinned_version)
  const hasAgentUpdate = Boolean(agentTarget) && !blocked
  const hasDesktopUpdate = isDesktop && Boolean(desktop?.ready_to_restart || desktop?.installer_url) && !blocked

  const manifestLoaded = Boolean(
    agent?.manifest_loaded || (Array.isArray(agent?.manifest_components) && agent.manifest_components.length > 0)
  )

  const misalignedSet = new Set<string>()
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
  const misalignedComponents = Array.from(misalignedSet)

  const manifestAligned =
    desktop?.phase !== 'misaligned' &&
    desktop?.manifest_aligned !== false &&
    !(manifestLoaded && agent?.manifest_aligned === false) &&
    misalignedComponents.length === 0

  const hasComponentUpdates = !manifestAligned && !blocked

  const components = buildComponentRows({
    isDesktop,
    agent,
    desktop,
    agentMessage,
    desktopMessage,
  })

  if (!isDesktop) {
    const outdatedSummary = misalignedComponents.map(formatComponentLabel).join('、')
    const statusMessage = checking
      ? '正在检查更新…'
      : hasComponentUpdates
        ? `发现组件更新${outdatedSummary ? `（${outdatedSummary}）` : ''}，点击下方按钮完成更新。`
        : agentMessage || '当前已是最新版本'
    const warningMessage = hasAgentUpdate
      ? '更新将自动重启后台服务，网络连接可能短暂中断。'
      : hasComponentUpdates
        ? '点击后将自动更新所需组件，必要时会自动重启后台服务。'
        : ''
    return {
      isDesktop: false,
      channel,
      hasAgentUpdate,
      hasDesktopUpdate: false,
      hasComponentUpdates,
      manifestLoaded,
      manifestAligned,
      misalignedComponents,
      canInstall: (hasAgentUpdate || hasComponentUpdates) && !checking && !installing,
      actionLabel: '立即更新',
      statusMessage,
      warningMessage,
      components,
    }
  }

  let statusMessage = ''
  if (checking) {
    statusMessage = '正在检查更新…'
  } else if (agent?.pending_rollback) {
    statusMessage = '上次更新仍待确认，请稍后再检查。'
  } else if (agent?.pinned_version) {
    statusMessage = `已锁定版本（${agent.pinned_version}），暂停更新。`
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
    hasAgentUpdate,
    hasDesktopUpdate,
    hasComponentUpdates,
    manifestLoaded,
    manifestAligned,
    misalignedComponents,
    canInstall: (hasAgentUpdate || hasDesktopUpdate || hasComponentUpdates) && !checking && !installing,
    actionLabel,
    statusMessage,
    warningMessage,
    components,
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
