import { describe, expect, it, vi } from 'vitest'
import {
  buildUnifiedUpdateView,
  orchestrateUnifiedUpdate,
  resolveUpdateChannel,
  type AgentUpgradeStatus,
  type DesktopUpgradeStatus,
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
      agentMessage: '当前渠道暂无可用更新',
      desktopMessage: '已是最新版本',
      checking: false,
      installing: false,
    })

    expect(view.manifestLoaded).toBe(true)
    expect(view.manifestAligned).toBe(true)
    expect(view.components).toHaveLength(8)
    expect(view.components.every((c) => c.aligned === true)).toBe(true)
    expect(view.statusMessage).toContain('全部组件已是最新')
  })

  it('surfaces forced alignment blocker when manifest_aligned is false', () => {
    const misaligned = fullAlignedComponents.map((c) =>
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
        manifest_components: misaligned,
        target_product_version: 'v0.5.0-rc.13',
      },
      desktop: {
        ...baseDesktop,
        phase: 'misaligned',
        manifest_aligned: false,
        misaligned_components: ['tips_kb'],
        available_version: '0.5.0-rc.13',
        installer_url: '/d/mynet_darwin_arm64_v0.5.0-rc.13.pkg',
      },
      agentTarget: '',
      agentMessage: '',
      desktopMessage: '',
      checking: false,
      installing: false,
    })

    expect(view.manifestAligned).toBe(false)
    expect(view.misalignedComponents).toEqual(['tips_kb'])
    expect(view.canInstall).toBe(true)
    expect(view.actionLabel).toBe('立即拉齐更新')
    expect(view.statusMessage).toContain('离线知识库 (KB)')
    expect(view.warningMessage).toContain('强制拉齐保护')
  })

  it('retains Agent update entry in Lite / browser mode', () => {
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
    expect(view.actionLabel).toBe('更新 Agent')
    expect(view.components).toHaveLength(1)
    expect(view.components[0]?.name).toBe('MyNet Agent')
  })

  it('prefers full-package installer directly in Desktop mode without half-upgrading Agent first', async () => {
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
