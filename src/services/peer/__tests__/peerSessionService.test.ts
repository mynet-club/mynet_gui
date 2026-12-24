import { describe, it, expect } from 'vitest'
import { localHttp } from '../../local/localApi'
import contractFixtures from './fixtures/share_contract_v1.json'
import {
  peerSessionService,
  parseLocalShareConfig,
  parseLocalShareOpenResult,
  parseLocalShareMountResult,
  parseLocalShareMountsResult,
  parseLocalShareUnmountResult,
  parseShareErrorPayload,
} from '../peerSessionService'

describe('share DTO compatibility matrix (H04/H06/H07/H08)', () => {
  it('validates shared share_contract_v1.json fixtures across Agent/GUI boundary', () => {
    expect(contractFixtures.schema_version).toBe('share-contract-v1')

    const cfgDirect = parseLocalShareConfig(contractFixtures.config_dto_success.data)
    const cfgLegacy = parseLocalShareConfig(contractFixtures.config_legacy_stdout_success.data)
    expect(cfgDirect).toBeDefined()
    expect(cfgDirect?.path).toBe('/Users/alice/MyNet 共享')
    expect(cfgDirect?.running).toBe(true)
    expect(cfgLegacy?.path).toBe('/Users/alice/MyNet 共享')
    expect(cfgLegacy?.running).toBe(true)

    const openDirect = parseLocalShareOpenResult(contractFixtures.open_dto_opened.data)
    expect(openDirect).toEqual({
      opened: true,
      path: '/Users/alice/MyNet 共享',
    })

    const openLaunchOnly = parseLocalShareOpenResult(contractFixtures.open_dto_launch_requested.data)
    expect(openLaunchOnly).toEqual({
      opened: false,
      launch_requested: true,
      path: '/Users/alice/MyNet 共享',
    })

    const mountTrue = parseLocalShareMountResult(contractFixtures.mount_dto_success.data)
    expect(mountTrue?.mounted).toBe(true)
    const mountFalse = parseLocalShareMountResult(contractFixtures.mount_dto_not_mounted.data)
    expect(mountFalse?.mounted).toBe(false)
    expect(mountFalse?.guidance).toBe('无法拉起系统文件管理器')

    for (const invalid of contractFixtures.invalid_payloads) {
      expect(parseLocalShareConfig(invalid.data)).toBeUndefined()
    }
  })

  it('parses direct DTO and legacy stdout error envelopes without leaking raw CLI details (H06/H07)', () => {
    const directErr = parseShareErrorPayload({
      response: { status: 422, data: contractFixtures.serve_dto_error_with_guidance },
    })
    expect(directErr.status).toBe(422)
    expect(directErr.message).toBe('请在系统设置中开启文件共享')
    expect(directErr.config?.error_code).toBe('MACOS_SHARING_PERMISSION_REQUIRED')
    expect(directErr.config?.running).toBe(false)

    const legacyErr = parseShareErrorPayload({
      response: { status: 422, data: contractFixtures.serve_legacy_stdout_error },
    })
    expect(legacyErr.status).toBe(422)
    expect(legacyErr.message).toBe('未检测到本机有效组网虚拟 IP')
    expect(legacyErr.config?.error_code).toBe('SHARE_OVERLAY_VIP_REQUIRED')

    // Ensure open error without config never produces a fake LocalShareConfig
    const openErr = parseShareErrorPayload({
      response: { status: 422, data: contractFixtures.open_dto_error },
    })
    expect(openErr.config).toBeUndefined()
    expect(openErr.message).toBe('未检测到可用的桌面会话，无法打开共享目录')
  })

  it('rejects empty, scalar, malformed, and incomplete share config payloads', () => {
    expect(parseLocalShareConfig(null)).toBeUndefined()
    expect(parseLocalShareConfig('text')).toBeUndefined()
    expect(parseLocalShareConfig(123)).toBeUndefined()
    expect(parseLocalShareConfig([])).toBeUndefined()
    expect(parseLocalShareConfig({ stdout: '' })).toBeUndefined()
    expect(parseLocalShareConfig({ stdout: 'not-json' })).toBeUndefined()
    expect(parseLocalShareConfig({ stdout: '[]' })).toBeUndefined()
    expect(parseLocalShareConfig({ enabled: true, running: false })).toBeUndefined()
    expect(parseLocalShareConfig({ path: '/tmp/ok' })).toBeUndefined()
  })

  it('distinguishes opened=true vs launch_requested=true vs failed open', () => {
    expect(parseLocalShareOpenResult({ opened: true, path: '/tmp/a' })).toEqual({
      opened: true,
      path: '/tmp/a',
    })
    expect(parseLocalShareOpenResult({ opened: false, launch_requested: true, path: '/tmp/a' })).toEqual({
      opened: false,
      launch_requested: true,
      path: '/tmp/a',
    })
    expect(parseLocalShareOpenResult({ path: '/tmp/a' })).toBeUndefined()
    expect(parseLocalShareOpenResult({ stdout: '{"opened":false}' })).toEqual({ opened: false })
  })

  it('validates mount result required mounted boolean', () => {
    expect(parseLocalShareMountResult({ mounted: true, url: 'smb://10.0.0.1/s' })).toEqual({
      mounted: true,
      url: 'smb://10.0.0.1/s',
    })
    expect(parseLocalShareMountResult({ url: 'smb://10.0.0.1/s' })).toBeUndefined()
    expect(parseLocalShareMountResult({ stdout: 'bad' })).toBeUndefined()
  })
})

it('replays legacy Ops envelopes through the HTTP client including failed 200 responses', async () => {
  const original = localHttp.defaults.adapter
  let fail = false
  localHttp.defaults.adapter = async config => {
    if (config.url === '/share/open') throw { response: { status: 404 } }
    const data = fail ? contractFixtures.serve_legacy_stdout_error
      : config.url === '/share/mount' ? { success: true, data: { stdout: '{"mounted":true}' } }
        : contractFixtures.config_legacy_stdout_success
    return { config, data, headers: {}, status: 200, statusText: 'OK' }
  }
  try {
    const service = peerSessionService
    const cfg = await service.getLocalShareConfig()
    expect((await service.updateLocalShareConfig({ path: cfg.path })).path).toBe(cfg.path)
    expect((await service.toggleLocalShareServe('start')).running).toBe(true)
    expect((await service.mountPeerShare({ vip: '10.244.0.10' })).mounted).toBe(true)
    await expect(service.openLocalShareDir()).rejects.toMatchObject({ response: { status: 404 } })
    fail = true
    for (const operation of [
      () => service.updateLocalShareConfig({ path: cfg.path }),
      () => service.toggleLocalShareServe('stop'),
      () => service.mountPeerShare({ vip: '10.244.0.10' }),
    ]) {
      await expect(operation()).rejects.toThrow('未检测到本机有效组网虚拟 IP')
    }
  } finally {
    if (original === undefined) delete localHttp.defaults.adapter
    else localHttp.defaults.adapter = original
  }
})

it('queries available peer shares and reports local share status via cloud API', async () => {
  const { vi } = await import('vitest')
  const { api } = await import('../../api')
  const { buildShareAddress } = await import('../../../pages/extreme/extremePresets')

  const getSpy = vi.spyOn(api, 'get').mockResolvedValueOnce({
    data: {
      success: true,
      data: {
        shares: [
          {
            node_id: '202',
            node_name: 'Office Mac',
            vip: '10.244.0.22',
            os: 'darwin',
            online: true,
            is_friend: true,
            owner_name: 'Bob',
            share_name: 'TeamShare',
            protocol: 'smb',
            port: 445,
            username: 'mynetshare',
            running: true,
            allow_friends: true,
          },
        ],
      },
    },
  } as never)
  const putSpy = vi.spyOn(api, 'put').mockResolvedValueOnce({
    data: { success: true, data: {} },
  } as never)

  try {
    const shares = await peerSessionService.listAvailablePeerShares('101')
    expect(shares).toHaveLength(1)
    expect(shares[0]?.node_id).toBe('202')
    expect(shares[0]?.share_name).toBe('TeamShare')
    expect(buildShareAddress(shares[0]?.vip || '', shares[0]?.share_name)).toBe(['smb', '://', '10.244.0.22/TeamShare'].join(''))
    expect(getSpy).toHaveBeenCalledWith('/peer-sessions/share/available', {
      params: { source_node_id: 101 },
    })

    await peerSessionService.reportLocalShareStatus({
      node_id: '101',
      running: true,
      allow_friends: false,
      share_name: 'MyNetShare',
    })
    expect(putSpy).toHaveBeenCalledWith('/peer-sessions/share/status', {
      node_id: 101,
      running: true,
      allow_friends: false,
      share_name: 'MyNetShare',
    })
  } finally {
    getSpy.mockRestore()
    putSpy.mockRestore()
  }
})

it('preserves the share policy and verified mount directory', () => {
  const cfg = { path: '/Documents/MyNet/Share', running: false }
  expect(parseLocalShareConfig(cfg)?.writable).toBe(false)
  expect(parseLocalShareConfig({ ...cfg, writable: true, allowed_ips: ['10.0.0.2'] }))
    .toMatchObject({ writable: true, allowed_ips: ['10.0.0.2'] })
  const mount = { mounted: true, path: '/Documents/MyNet/10.0.0.2/MyNetShare', backend: 'netfs_smb' }
  expect(parseLocalShareMountResult(mount)).toEqual(mount)
  expect(parseLocalShareMountsResult({ items: [{ vip: '10.0.0.2', share_name: 'MyNetShare', path: '/Documents/MyNet/10.0.0.2/MyNetShare', backend: 'netfs_smb' }] }))
    .toEqual([{ vip: '10.0.0.2', share_name: 'MyNetShare', path: '/Documents/MyNet/10.0.0.2/MyNetShare', backend: 'netfs_smb' }])
  expect(parseLocalShareMountsResult({ mounts: [{ vip: '10.0.0.2', share_name: 'MyNetShare', path: '/Documents/MyNet/10.0.0.2/MyNetShare', backend: 'netfs_smb' }] }))
    .toEqual([{ vip: '10.0.0.2', share_name: 'MyNetShare', path: '/Documents/MyNet/10.0.0.2/MyNetShare', backend: 'netfs_smb' }])
  expect(parseLocalShareUnmountResult({ unmounted: true, vip: '10.0.0.2', share_name: 'MyNetShare', path: '/Documents/MyNet/10.0.0.2/MyNetShare' }))
    .toEqual({ unmounted: true, vip: '10.0.0.2', share_name: 'MyNetShare', path: '/Documents/MyNet/10.0.0.2/MyNetShare' })
})

it('calls mount/mounts/unmount endpoints with expected timeouts and parses backend', async () => {
  const original = localHttp.defaults.adapter
  const seen: Array<{ url: string | undefined; timeout: number | undefined }> = []
  localHttp.defaults.adapter = async config => {
    seen.push({ url: config.url, timeout: config.timeout })
    if (config.url === '/share/mount') {
      return {
        config,
        data: { success: true, data: { mounted: true, vip: '10.244.0.10', share_name: 'Docs', path: '/Documents/MyNet/10.244.0.10/Docs', backend: 'windows_smb' } },
        headers: {},
        status: 200,
        statusText: 'OK',
      }
    }
    if (config.url === '/share/mounts') {
      return {
        config,
        data: { success: true, data: { items: [{ vip: '10.244.0.10', share_name: 'Docs', path: '/Documents/MyNet/10.244.0.10/Docs', backend: 'windows_smb' }] } },
        headers: {},
        status: 200,
        statusText: 'OK',
      }
    }
    if (config.url === '/share/unmount') {
      return {
        config,
        data: { success: true, data: { unmounted: true, vip: '10.244.0.10', share_name: 'Docs', path: '/Documents/MyNet/10.244.0.10/Docs' } },
        headers: {},
        status: 200,
        statusText: 'OK',
      }
    }
    throw new Error(`unexpected url ${config.url}`)
  }
  try {
    const m = await peerSessionService.mountPeerShare({ vip: '10.244.0.10', share_name: 'Docs' })
    expect(m.backend).toBe('windows_smb')
    const list = await peerSessionService.listMountedPeerShares()
    expect(list).toHaveLength(1)
    expect(list[0]?.share_name).toBe('Docs')
    const u = await peerSessionService.unmountPeerShare({ vip: '10.244.0.10', share_name: 'Docs' })
    expect(u.unmounted).toBe(true)
    expect(seen).toEqual([
      { url: '/share/mount', timeout: 120000 },
      { url: '/share/mounts', timeout: localHttp.defaults.timeout },
      { url: '/share/unmount', timeout: 30000 },
    ])
  } finally {
    if (original === undefined) delete localHttp.defaults.adapter
    else localHttp.defaults.adapter = original
  }
})
