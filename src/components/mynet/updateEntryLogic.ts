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
          ? '已对齐'
          : c.reason || '未对齐'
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
  const hasAgentUpdate = Boolean(agentTarget) && !agent?.pending_rollback && !agent?.pinned_version
  const hasDesktopUpdate = isDesktop && Boolean(desktop?.ready_to_restart || desktop?.installer_url)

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

  const components = buildComponentRows({
    isDesktop,
    agent,
    desktop,
    agentMessage,
    desktopMessage,
  })

  if (!isDesktop) {
    const misalignedSummary = misalignedComponents.map(formatComponentLabel).join('、')
    const statusMessage = !manifestAligned && !checking
      ? `检测到组件版本未对齐${misalignedSummary ? `（${misalignedSummary}）` : ''}，请更新 Agent 以拉齐版本。`
      : agentMessage || '正在检查服务版本…'
    const warningMessage = !manifestAligned
      ? '为避免服务与离线知识库/核心组件版本不一致，建议立即更新拉齐。'
      : hasAgentUpdate
        ? '更新会重启本机服务，网络连接可能短暂中断。'
        : ''
    return {
      isDesktop: false,
      channel,
      hasAgentUpdate,
      hasDesktopUpdate: false,
      manifestLoaded,
      manifestAligned,
      misalignedComponents,
      canInstall: hasAgentUpdate && !checking && !installing,
      actionLabel: !manifestAligned ? '立即拉齐 Agent' : '更新 Agent',
      statusMessage,
      warningMessage,
      components,
    }
  }

  let statusMessage = ''
  if (checking) {
    statusMessage = '正在检查桌面端与全组件版本映射…'
  } else if (agent?.pending_rollback) {
    statusMessage = '上次更新仍待确认，请稍后再检查。'
  } else if (agent?.pinned_version) {
    statusMessage = `已锁定版本（${agent.pinned_version}），暂停更新。`
  } else if (!manifestAligned) {
    const names = misalignedComponents.map(formatComponentLabel).join('、')
    const targetVer = desktop?.available_version || agent?.target_product_version || agentTarget
    statusMessage = targetVer
      ? `检测到组件版本未对齐${names ? `（${names}）` : ''}，请立即整包更新至 ${targetVer} 以拉齐所有组件。`
      : `检测到组件版本未对齐${names ? `（${names}）` : ''}，请点击重新检查或安装整包以拉齐版本。`
  } else if (hasAgentUpdate && hasDesktopUpdate) {
    const ver = desktop?.available_version || agentTarget
    statusMessage = `发现新版本 ${ver}，将通过统一入口拉齐全部组件。`
  } else if (hasAgentUpdate) {
    statusMessage = `发现新版本 ${agentTarget}，点击下方按钮立即更新。`
  } else if (hasDesktopUpdate) {
    statusMessage = desktop?.installer_url
      ? `发现新版整包安装器 ${desktop.available_version || ''}`.trim()
      : `发现新版本 ${desktop?.available_version || ''}，点击立即更新并重启生效。`.trim()
  } else if (agentMessage.startsWith('检查失败') || desktopMessage.startsWith('检查失败')) {
    statusMessage = agentMessage.startsWith('检查失败') ? agentMessage : desktopMessage
  } else if (desktop?.last_error) {
    statusMessage = desktop.last_error
  } else if (desktopMessage || agentMessage) {
    statusMessage = desktop?.phase === 'up_to_date' && !agentTarget
      ? '全部组件已是最新且版本已对齐'
      : desktopMessage || agentMessage
  } else {
    statusMessage = '点击重新检查以获取最新版本信息'
  }

  let actionLabel = '立即更新'
  if (!manifestAligned && (hasDesktopUpdate || hasAgentUpdate)) {
    actionLabel = '立即拉齐更新'
  } else if (hasDesktopUpdate && !hasAgentUpdate) {
    actionLabel = desktop?.installer_url ? '下载并安装整包' : '安装并重启'
  }

  const warningMessage = !manifestAligned
    ? '当前检测到半套版本状态，已启用强制拉齐保护；请使用整包安装更新桌面壳、本机服务、嵌入页面与知识库。'
    : hasDesktopUpdate && desktop?.installer_url
      ? '整包安装会统一更新桌面壳、本机服务、嵌入页面、组网内核与离线知识库，网络连接可能短暂中断。'
      : hasAgentUpdate
        ? '更新会先升级并重启本机服务，网络连接可能短暂中断，随后自动完成桌面端更新。'
        : ''

  return {
    isDesktop: true,
    channel,
    hasAgentUpdate,
    hasDesktopUpdate,
    manifestLoaded,
    manifestAligned,
    misalignedComponents,
    canInstall: (hasAgentUpdate || hasDesktopUpdate) && !checking && !installing,
    actionLabel,
    statusMessage,
    warningMessage,
    components,
  }
}

export interface OrchestrateDeps {
  hasAgentUpdate: boolean
  hasDesktopUpdate: boolean
  preferFullInstaller?: boolean
  runAgentUpdate: () => Promise<{ ok: boolean; message: string }>
  runDesktopUpdate: () => Promise<void>
  refreshPublicKb?: () => Promise<unknown>
  reloadPage: () => void
}

/**
 * 编排桌面端统一更新：
 * 1) 若存在 Desktop 整包安装器（preferFullInstaller=true，如 macOS .pkg / Windows .exe），
 *    直接交由整包安装器一次性拉齐壳体+服务+内核+KB，避免先升服务再升壳产生半套；
 * 2) 否则若存在 Agent 更新，先执行 Agent 更新并等待 committed 确认；
 *    Agent 失败/回滚时立即中止，保护不触发 Desktop 壳体更新；
 * 3) 更新确认完成后强制刷新公共知识库缓存（syncPublicKb({ force: true })），再触发壳体更新或刷新页面。
 */
export async function orchestrateUnifiedUpdate(deps: OrchestrateDeps): Promise<{ ok: boolean; message: string }> {
  if (deps.hasDesktopUpdate && deps.preferFullInstaller) {
    await deps.runDesktopUpdate()
    if (deps.refreshPublicKb) {
      await deps.refreshPublicKb().catch(() => undefined)
    }
    return { ok: true, message: '整包更新已触发' }
  }

  if (deps.hasAgentUpdate) {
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
    return { ok: true, message: '桌面端更新已触发' }
  }
  if (deps.hasAgentUpdate) {
    deps.reloadPage()
    return { ok: true, message: '更新完成，正在重新载入…' }
  }
  return { ok: false, message: '当前没有可安装的更新' }
}
