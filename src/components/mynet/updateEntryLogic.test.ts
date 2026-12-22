import { describe, expect, it, vi } from 'vitest'
import {
  groupComponents,
  buildLocalUpgradeCommand,
  buildUnifiedUpdateView,
  buildV2RunPayload,
  matchesUpgradeRequest,
  canConfirmLocalUpgrade,
  formatUpgradeSpace,
  isLocalUpgradePlan,
  localTransactionMessage,
  localUpgradeCommand,
  localUpgradeMessage,
  orchestrateUnifiedUpdate,
  resolveUpdateChannel,
  type AgentUpgradeStatus,
  type DesktopUpgradeStatus,
  type LocalUpgradePlan,
  type ManifestComponentStatus,
} from './updateEntryLogic'

const baseAgent: AgentUpgradeStatus = {
  current_version: '0.5.0-rc.12',
  channel: 'stable',
  last_result: 'up_to_date',
  pending_rollback: false,
}

const baseDesktop: DesktopUpgradeStatus = {
  current_version: '0.5.0-rc.12',
  phase: 'up_to_date',
  ready_to_restart: false,
}

const fullAlignedComponents: ManifestComponentStatus[] = [
  { name: 'desktop_shell', required: true, aligned: true, expected_version: '0.5.0-rc.13', actual_version: '0.5.0-rc.13' },
  { name: 'agent', required: true, aligned: true, expected_version: '0.5.0-rc.13', actual_version: '0.5.0-rc.13' },
  { name: 'embedded_gui', required: true, aligned: true, expected_sha256: '1111222233334444', actual_sha256: '1111222233334444' },
  { name: 'tray', required: true, aligned: true, expected_version: '0.5.0-rc.13', actual_version: '0.5.0-rc.13' },
  { name: 'gnb', required: true, aligned: true, expected_version: '1.6.9', actual_version: '1.6.9' },
  { name: 'utc', required: true, aligned: true, expected_version: 'be30a6c', actual_version: 'be30a6c' },
  { name: 'mcp', required: true, aligned: true, expected_sha256: 'aaaabbbbccccdddd', actual_sha256: 'aaaabbbbccccdddd' },
  { name: 'tips_kb', required: true, aligned: true, expected_version: 'v20261216.1', actual_version: 'v20261216.1' },
]

describe('UpdateEntry unified logic', () => {
  it('reads real channel from upgrade/status without hardcoded beta', () => {
    expect(resolveUpdateChannel(undefined)).toBe('')
    expect(resolveUpdateChannel({ ...baseAgent, channel: 'stable' })).toBe('stable')
    expect(resolveUpdateChannel({ ...baseAgent, channel: 'beta' })).toBe('beta')
  })

  it('presents single unified entry in Desktop mode and keeps component versions read-only', () => {
    const view = buildUnifiedUpdateView({
      isDesktop: true,
      agent: { ...baseAgent, channel: 'stable', available_version: '0.5.0', last_result: 'update_available' },
      desktop: { ...baseDesktop, ready_to_restart: true, available_version: '0.5.0' },
      agentTarget: '0.5.0',
      agentMessage: '发现新版本 0.5.0',
      desktopMessage: '发现新版本 0.5.0',
      checking: false,
      installing: false,
    })

    expect(view.isDesktop).toBe(true)
    expect(view.channel).toBe('stable')
    expect(view.manifestAligned).toBe(true)
    expect(view.canInstall).toBe(true)
    expect(view.actionLabel).toBe('立即更新')
    expect(view.components.map((c) => c.name)).toEqual(['MyNet Desktop', 'MyNet Agent'])
  })

  it('renders all 8 read-only manifest components when manifest_components is returned', () => {
    const view = buildUnifiedUpdateView({
      isDesktop: true,
      agent: {
        ...baseAgent,
        manifest_loaded: true,
        manifest_aligned: true,
        manifest_components: fullAlignedComponents,
      },
      desktop: { ...baseDesktop, manifest_aligned: true },
      agentTarget: '',
      agentMessage: '当前已是最新版本',
      desktopMessage: '当前已是最新版本',
      checking: false,
      installing: false,
    })

    expect(view.manifestLoaded).toBe(true)
    expect(view.manifestAligned).toBe(true)
    expect(view.hasComponentUpdates).toBe(false)
    expect(view.components).toHaveLength(8)
    expect(view.components.every((c) => c.aligned === true && c.statusText === '最新')).toBe(true)
    expect(view.statusMessage).toBe('当前已是最新版本')
  })

  it('does not turn legacy manifest drift into an actionable update', () => {
    const outdated = fullAlignedComponents.map((c) =>
      c.name === 'tips_kb'
        ? { ...c, aligned: false, actual_version: 'v20261210.1', reason: 'sha256 mismatch' }
        : c
    )
    const view = buildUnifiedUpdateView({
      isDesktop: true,
      agent: {
        ...baseAgent,
        channel: 'beta',
        manifest_loaded: true,
        manifest_aligned: false,
        misaligned_components: ['tips_kb'],
        manifest_components: outdated,
      },
      desktop: {
        ...baseDesktop,
        phase: 'misaligned',
        manifest_aligned: false,
        misaligned_components: ['tips_kb'],
      },
      agentTarget: '',
      agentMessage: '',
      desktopMessage: '',
      checking: false,
      installing: false,
    })

    expect(view.manifestAligned).toBe(false)
    expect(view.hasComponentUpdates).toBe(false)
    expect(view.misalignedComponents).toEqual(['tips_kb'])
    expect(view.canInstall).toBe(false)
    expect(view.warningMessage).toBe('')
    expect(view.components.find(c => c.key === 'tips_kb')?.statusText).toBe('需检查')
  })

  it('retains Agent and component update entry in Lite / browser mode', () => {
    const view = buildUnifiedUpdateView({
      isDesktop: false,
      agent: { ...baseAgent, channel: 'beta', available_version: '0.5.0-rc.13', last_result: 'update_available' },
      desktop: undefined,
      agentTarget: '0.5.0-rc.13',
      agentMessage: '发现新版本 0.5.0-rc.13',
      desktopMessage: '',
      checking: false,
      installing: false,
    })

    expect(view.isDesktop).toBe(false)
    expect(view.channel).toBe('beta')
    expect(view.canInstall).toBe(true)
    expect(view.actionLabel).toBe('立即更新')
    expect(view.components).toHaveLength(1)
    expect(view.components[0]?.name).toBe('MyNet Agent')
  })

  it('runs component update and reloads when only hasComponentUpdates is true', async () => {
    const runAgent = vi.fn(async () => ({ ok: true, message: 'done' }))
    const runDesktop = vi.fn(async () => undefined)
    const refreshKb = vi.fn(async () => undefined)
    const reload = vi.fn()

    const res = await orchestrateUnifiedUpdate({
      hasAgentUpdate: false,
      hasDesktopUpdate: false,
      hasComponentUpdates: true,
      runAgentUpdate: runAgent,
      runDesktopUpdate: runDesktop,
      refreshPublicKb: refreshKb,
      reloadPage: reload,
    })

    expect(res.ok).toBe(true)
    expect(runAgent).toHaveBeenCalledTimes(1)
    expect(runDesktop).not.toHaveBeenCalled()
    expect(refreshKb).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('prefers full-package installer directly in Desktop mode when installer_url is present', async () => {
    const runAgent = vi.fn(async () => ({ ok: true, message: 'committed' }))
    const runDesktop = vi.fn(async () => undefined)
    const refreshKb = vi.fn(async () => undefined)
    const reload = vi.fn()

    const res = await orchestrateUnifiedUpdate({
      hasAgentUpdate: true,
      hasDesktopUpdate: true,
      preferFullInstaller: true,
      runAgentUpdate: runAgent,
      runDesktopUpdate: runDesktop,
      refreshPublicKb: refreshKb,
      reloadPage: reload,
    })

    expect(res.ok).toBe(true)
    expect(runAgent).not.toHaveBeenCalled()
    expect(runDesktop).toHaveBeenCalledTimes(1)
    expect(refreshKb).toHaveBeenCalledTimes(1)
    expect(reload).not.toHaveBeenCalled()
  })

  it('orchestrates Agent before Desktop, refreshes public KB on success, and aborts Desktop on rollback', async () => {
    const order: string[] = []
    const runDesktopFail = vi.fn(async () => { order.push('desktop') })
    const refreshKbFail = vi.fn(async () => { order.push('kb') })
    const reloadFail = vi.fn()

    const aborted = await orchestrateUnifiedUpdate({
      hasAgentUpdate: true,
      hasDesktopUpdate: true,
      runAgentUpdate: async () => {
        order.push('agent')
        return { ok: false, message: '已恢复原版本。' }
      },
      runDesktopUpdate: runDesktopFail,
      refreshPublicKb: refreshKbFail,
      reloadPage: reloadFail,
    })
    expect(aborted.ok).toBe(false)
    expect(runDesktopFail).not.toHaveBeenCalled()
    expect(refreshKbFail).not.toHaveBeenCalled()
    expect(reloadFail).not.toHaveBeenCalled()

    order.length = 0
    const runDesktopOk = vi.fn(async () => { order.push('desktop') })
    const refreshKbOk = vi.fn(async () => { order.push('kb') })
    const succeeded = await orchestrateUnifiedUpdate({
      hasAgentUpdate: true,
      hasDesktopUpdate: true,
      runAgentUpdate: async () => {
        order.push('agent')
        return { ok: true, message: 'committed' }
      },
      runDesktopUpdate: runDesktopOk,
      refreshPublicKb: refreshKbOk,
      reloadPage: reloadFail,
    })
    expect(succeeded.ok).toBe(true)
    expect(order).toEqual(['agent', 'kb', 'desktop'])
    expect(runDesktopOk).toHaveBeenCalledTimes(1)
    expect(refreshKbOk).toHaveBeenCalledTimes(1)
  })
})

const pinnedPlan: LocalUpgradePlan = {
  plan_id: 'a'.repeat(64), generation: 'test-generation', channel: 'beta',
  target_os: 'linux', install_mode: 'linux-v2', install_root: '/opt/mynet', cli_path: '/opt/mynet/bin/mynet',
  health: 'healthy', availability: 'available', strategy: 'components',
  changes: [{ package: 'mynet-gui', from: '1.0.0', to: '1.1.0', restart: [] }],
  expires_at: '2026-12-21T01:00:00Z', download_size: 1024, peak_space: 3 * 1024 * 1024,
  requires_confirmation: true, requires_privilege: true,
}
const planTime = Date.parse('2026-12-21T00:00:00Z')

describe('Lite v2 update plan', () => {
  it('pins the confirmed CLI handoff to the plan, generation, channel and selected package', () => {
    expect(isLocalUpgradePlan(pinnedPlan)).toBe(true)
    expect(canConfirmLocalUpgrade(pinnedPlan, planTime)).toBe(true)
    expect(localUpgradeCommand({ ...pinnedPlan, requested_package: 'mynet-gui' }, 'ui-request', planTime))
      .toBe(`sudo /opt/mynet/bin/mynet update --plan-id ${pinnedPlan.plan_id} --generation test-generation --channel beta --key ui-request --confirm --service-queue --package mynet-gui`)
    expect(formatUpgradeSpace(pinnedPlan.peak_space)).toBe('3.0 MiB')
  })

  it('generates target-specific executable commands across Linux, macOS, Windows, OpenWrt and remote hosts', () => {
    const linuxCustom = buildLocalUpgradeCommand(
      { ...pinnedPlan, target_os: 'linux', cli_path: '/opt/my net/bin/mynet' },
      'req-linux',
      planTime,
    )
    expect(linuxCustom.shell).toBe('posix')
    expect(linuxCustom.command).toBe(
      `sudo '/opt/my net/bin/mynet' update --plan-id ${pinnedPlan.plan_id} --generation test-generation --channel beta --key req-linux --confirm --service-queue`,
    )

    const macPlan = buildLocalUpgradeCommand(
      {
        ...pinnedPlan,
        target_os: 'darwin',
        install_mode: 'macos-pkg',
        install_root: '/Library/Application Support/MyNet',
        cli_path: '/Library/Application Support/MyNet/bin/mynet',
      },
      'req-mac',
      planTime,
    )
    expect(macPlan.shell).toBe('posix')
    expect(macPlan.command).toBe(
      `sudo '/Library/Application Support/MyNet/bin/mynet' update --plan-id ${pinnedPlan.plan_id} --generation test-generation --channel beta --key req-mac --confirm --service-queue`,
    )
    expect(macPlan.guidance).toContain('macOS')

    const winPlan = buildLocalUpgradeCommand(
      {
        ...pinnedPlan,
        target_os: 'windows',
        install_mode: 'windows-nsis',
        install_root: 'C:\\Program Files\\MyNet',
        cli_path: 'C:\\Program Files\\MyNet\\current\\bin\\mynet.exe',
      },
      'req-win',
      planTime,
    )
    expect(winPlan.shell).toBe('powershell')
    expect(winPlan.command).toBe(
      `& 'C:\\Program Files\\MyNet\\current\\bin\\mynet.exe' update --plan-id ${pinnedPlan.plan_id} --generation test-generation --channel beta --key req-win --confirm --service-queue`,
    )
    expect(winPlan.command).not.toContain('sudo')
    expect(winPlan.guidance).toContain('PowerShell')

    const openwrtPlan = buildLocalUpgradeCommand(
      {
        ...pinnedPlan,
        target_os: 'openwrt',
        install_mode: 'openwrt-opkg',
        install_root: '/usr/lib/mynet',
        cli_path: '/usr/lib/mynet/bin/mynet',
      },
      'req-owrt',
      planTime,
    )
    expect(openwrtPlan.shell).toBe('posix')
    expect(openwrtPlan.command).toBe(
      `/usr/lib/mynet/bin/mynet update --plan-id ${pinnedPlan.plan_id} --generation test-generation --channel beta --key req-owrt --confirm --service-queue`,
    )
    expect(openwrtPlan.command).not.toContain('sudo')
    expect(openwrtPlan.guidance).toContain('OpenWrt')
  })

  it('refuses to guess platform when target metadata is missing or path is unsafe', () => {
    const missing = { ...pinnedPlan }
    delete missing.target_os
    delete missing.install_mode
    delete missing.install_root
    delete missing.cli_path
    const unknownTarget = buildLocalUpgradeCommand(
      missing,
      'req-unknown',
      planTime,
    )
    expect(unknownTarget.command).toBe('')
    expect(unknownTarget.guidance).toContain('mynet update --plan')

    const unsafePath = buildLocalUpgradeCommand(
      {
        ...pinnedPlan,
        target_os: 'linux',
        cli_path: '/opt/mynet/bin/mynet;rm -rf /',
      },
      'req-unsafe',
      planTime,
    )
    expect(unsafePath.command).toBe('')
    expect(unsafePath.guidance).toContain('路径格式异常')

    const relativePath = buildLocalUpgradeCommand(
      {
        ...pinnedPlan,
        target_os: 'windows',
        cli_path: '..\\..\\mynet.exe',
      },
      'req-rel',
      planTime,
    )
    expect(relativePath.command).toBe('')
  })

  it('does not produce commands for legacy, expired, blocked or shell-unsafe responses', () => {
    expect(isLocalUpgradePlan(baseAgent)).toBe(false)
    expect(localUpgradeCommand(pinnedPlan, 'ui-request', Date.parse(pinnedPlan.expires_at))).toBe('')
    expect(localUpgradeCommand({ ...pinnedPlan, strategy: 'blocked' }, 'ui-request', planTime)).toBe('')
    expect(localUpgradeCommand({ ...pinnedPlan, strategy: 'bundle' }, 'ui-request', planTime)).toBe('')
    expect(localUpgradeCommand({ ...pinnedPlan, generation: 'x && echo mutation' }, 'ui-request', planTime)).toBe('')
    expect(localUpgradeCommand({ ...pinnedPlan, requested_package: 'x;echo' }, 'ui-request', planTime)).toBe('')
    expect(localUpgradeCommand(pinnedPlan, 'ui-request;echo', planTime)).toBe('')
  })

  it('keeps offline, conflict and rollback states distinct', () => {
    expect(localUpgradeMessage({ ...pinnedPlan, strategy: 'none', availability: 'unknown' })).toContain('暂时无法确认')
    expect(localUpgradeMessage({ ...pinnedPlan, strategy: 'blocked' })).toContain('存在冲突')
    expect(localTransactionMessage({ phase: 'HEALTH_CHECKING' })).toContain('检查服务')
    expect(localTransactionMessage({ phase: 'ROLLED_BACK' })).toContain('恢复到上一版本')
  })

  it('suppresses legacy exact-SHA misalignment false positives when v2 plan is healthy and current', () => {
    const healthyPlan: LocalUpgradePlan = {
      ...pinnedPlan,
      health: 'healthy',
      availability: 'current',
      strategy: 'none',
      changes: [],
      download_size: 0,
    }
    const view = buildUnifiedUpdateView({
      isDesktop: true,
      agent: {
        ...baseAgent,
        manifest_loaded: true,
        manifest_aligned: false,
        misaligned_components: ['embedded_gui'],
      },
      desktop: {
        ...baseDesktop,
        phase: 'misaligned',
        manifest_aligned: false,
        misaligned_components: ['embedded_gui'],
      },
      localPlan: healthyPlan,
      agentTarget: '',
      agentMessage: '',
      desktopMessage: '',
      checking: false,
      installing: false,
    })
    expect(view.manifestAligned).toBe(true)
    expect(view.hasComponentUpdates).toBe(false)
    expect(view.canInstall).toBe(false)
    expect(view.statusMessage).toBe('当前已是最新版本')
  })

  it('blocks Desktop install when v2 plan reports compatibility conflicts and surfaces download/service impact', () => {
    const blockedPlan: LocalUpgradePlan = {
      ...pinnedPlan,
      strategy: 'blocked',
      problems: ['gnb 2.0.0 requires agent >= 0.6.0'],
    }
    const blockedView = buildUnifiedUpdateView({
      isDesktop: true,
      agent: baseAgent,
      desktop: baseDesktop,
      localPlan: blockedPlan,
      agentTarget: '',
      agentMessage: '',
      desktopMessage: '',
      checking: false,
      installing: false,
    })
    expect(blockedView.canInstall).toBe(false)
    expect(blockedView.conflicts).toEqual(['gnb 2.0.0 requires agent >= 0.6.0'])

    const upgradePlan: LocalUpgradePlan = {
      ...pinnedPlan,
      changes: [{ package: 'gnb', from: '1.6.9-rc.14', to: '1.6.9-rc.15', restart: ['mynet_gnb'] }],
      download_size: 2048,
    }
    const upgradeView = buildUnifiedUpdateView({
      isDesktop: true,
      agent: baseAgent,
      desktop: baseDesktop,
      localPlan: upgradePlan,
      transaction: { phase: 'ROLLED_BACK', reason: 'health check timeout' },
      agentTarget: '',
      agentMessage: '',
      desktopMessage: '',
      checking: false,
      installing: false,
      now: planTime,
    })
    expect(upgradeView.canInstall).toBe(true)
    expect(upgradeView.downloadSize).toBe(2048)
    expect(upgradeView.restartServices).toEqual(['mynet_gnb'])
    expect(upgradeView.transactionMessage).toContain('恢复到上一版本')
  })

  it('rejects expired v2 plan in unified view and builds exact Go ExecuteRequest payload when valid', () => {
    const expiredView = buildUnifiedUpdateView({
      isDesktop: true,
      agent: baseAgent,
      desktop: baseDesktop,
      localPlan: pinnedPlan,
      agentTarget: '',
      agentMessage: '',
      desktopMessage: '',
      checking: false,
      installing: false,
      now: Date.parse(pinnedPlan.expires_at) + 1000,
    })
    expect(expiredView.canInstall).toBe(false)
    expect(expiredView.statusMessage).toContain('已过期')

    expect(buildV2RunPayload(pinnedPlan, 'desktop-1', Date.parse(pinnedPlan.expires_at) + 1000)).toBeNull()
    expect(buildV2RunPayload({ ...pinnedPlan, strategy: 'blocked' }, 'desktop-1', planTime)).toBeNull()
    expect(buildV2RunPayload({ ...pinnedPlan, requested_package: 'mynet-gui' }, 'desktop-1', planTime)).toEqual({
      plan_id: pinnedPlan.plan_id,
      generation: 'test-generation',
      idempotency_key: 'desktop-1',
      channel: 'beta',
      package: 'mynet-gui',
      confirmed: true,
    })
  })
})


it('ignores a previous transaction while the confirmed job is queued', () => {
  const payload = buildV2RunPayload(pinnedPlan, 'desktop-1', planTime)!
  const tx = { phase: 'COMMITTED', idempotency_key: 'desktop-1', plan_id: pinnedPlan.plan_id }
  expect(matchesUpgradeRequest(tx, payload)).toBe(true)
  expect(matchesUpgradeRequest({ ...tx, idempotency_key: 'desktop-old' }, payload)).toBe(false)
  expect(matchesUpgradeRequest({ ...tx, plan_id: 'other' }, payload)).toBe(false)
  expect(matchesUpgradeRequest({ phase: 'FAILED' }, payload)).toBe(false)
})

it('shows bundle baseline productVersion alongside all 6 v2 small packages and overlays pending v2 changes', () => {
  const v2Components: ManifestComponentStatus[] = [
    { name: 'desktop_shell', required: true, aligned: true, actual_version: '0.5.0-rc.15' },
    { name: 'agent', required: true, aligned: true, actual_version: '0.5.0-rc.16' },
    { name: 'embedded_gui', required: true, aligned: true, actual_version: '0.5.0-rc.15' },
    { name: 'gnb', required: true, aligned: true, actual_version: '1.6.9' },
    { name: 'utc', required: true, aligned: true, actual_version: '1.3.0-rc.16' },
    { name: 'updater', required: true, aligned: true, actual_version: '1.1.1' },
  ]
  const view = buildUnifiedUpdateView({
    isDesktop: true,
    agent: {
      ...baseAgent,
      channel: 'beta',
      current_version: '0.5.0-rc.16',
      installed_product_version: '0.5.0-rc.16',
      manifest_loaded: true,
      manifest_aligned: true,
      manifest_components: v2Components,
    },
    desktop: { ...baseDesktop, current_version: '0.5.0-rc.15' },
    localPlan: {
      ...pinnedPlan,
      changes: [{ package: 'mynet-gui', from: '0.5.0-rc.15', to: '0.5.0-rc.16', restart: [] }],
    },
    agentTarget: '',
    agentMessage: '',
    desktopMessage: '',
    checking: false,
    installing: false,
    now: planTime,
  })

  expect(view.productVersion).toBe('0.5.0-rc.16')
  expect(view.components).toHaveLength(6)
  expect(view.components.map((c) => c.name)).toEqual([
    '桌面壳 (Desktop)',
    '本机服务 (Agent)',
    '嵌入页面 (GUI)',
    '组网内核 (GNB)',
    '加速引擎 (UTC)',
    '升级器 (Updater)',
  ])
  const guiRow = view.components.find((c) => c.key === 'embedded_gui')
  expect(guiRow?.aligned).toBe(false)
  expect(guiRow?.expectedVersion).toBe('0.5.0-rc.16')
  expect(guiRow?.statusText).toBe('有更新')
  expect(view.components.find((c) => c.key === 'desktop_shell')?.statusText).toBe('最新')
})


describe('更新中心', () => {
  const current = { ...pinnedPlan, availability: 'current', strategy: 'none', changes: [] }
  const input = {
    isDesktop: true, agent: { ...baseAgent, manifest_components: fullAlignedComponents },
    localPlan: current, checking: false, installing: false, now: planTime,
    agentTarget: '0.5.0-rc.17', agentMessage: '', desktopMessage: '',
  }
  const shell = { ...baseDesktop, phase: 'installer_available', installer_url: 'https://ctl.mynet.club/d/mynet/a.pkg' }

  it.each(['v0.5.0-rc.12', '0.5.0-rc.11', '0.5.0-rc.12+repack', ''])('ignores stale URL and legacy target %s', available_version => {
    const view = buildUnifiedUpdateView({ ...input, desktop: { ...shell, available_version } })
    expect(view.canInstall).toBe(false)
    expect(view.statusMessage).toBe('当前已是最新版本')
    expect(view.warningMessage).toBe('')
  })

  it('compares the installer against the installed product even when the shell was reused', () => {
    const desktop = { ...shell, available_version: '0.5.0-rc.16' }
    expect(buildUnifiedUpdateView({ ...input, desktop }).hasDesktopUpdate).toBe(true)
    expect(buildUnifiedUpdateView({ ...input, desktop, agent: { ...baseAgent, installed_product_version: '0.5.0-rc.16' } }).canInstall).toBe(false)
  })

  it('does not leak old badges or actions while checking, blocked or unavailable', () => {
    for (const state of [{ checking: true }, { planError: '检查失败' }, { localPlan: { ...pinnedPlan, strategy: 'blocked' } }]) {
      const view = buildUnifiedUpdateView({ ...input, localPlan: pinnedPlan, ...state })
      expect(view.canInstall).toBe(false)
      expect(view.warningMessage).toBe('')
      expect(view.components.some(row => row.statusText === '有更新')).toBe(false)
    }
  })

  it('binds gnb to the selected plan and never launches the full installer for it', () => {
    const localPlan = { ...pinnedPlan, requested_package: 'gnb', changes: [{ package: 'gnb', from: '1.6.8', to: '1.6.9' }] }
    const view = buildUnifiedUpdateView({ ...input, localPlan, desktop: { ...shell, available_version: '0.6.0' } })
    expect(view.canInstall).toBe(true)
    expect(view.hasDesktopUpdate).toBe(false)
    expect(view.hasAgentUpdate).toBe(false)
    expect(buildV2RunPayload(localPlan, 'run-gnb', planTime)?.package).toBe('gnb')
    expect(localUpgradeCommand(localPlan, 'run-gnb', planTime)).toContain('--package gnb')
    const groups = groupComponents(view.components)
    expect(groups.find(g => g.title === '网络组件')?.rows.some(r => r.key === 'gnb')).toBe(true)
    expect(groups.flatMap(g => g.rows)).toHaveLength(view.components.length)
  })
})

it('shows overall progress and transfer rate while downloading a component', () => {
  const message = localTransactionMessage({
    phase: 'DOWNLOADING', package: 'mynet-agent', downloaded_bytes: 1048576,
    total_bytes: 2097152, speed_bps: 25600,
  })
  expect(message).toContain('mynet-agent · 50%')
  expect(message).toContain('1.0 MiB / 2.0 MiB · 25 KiB/s')
})
