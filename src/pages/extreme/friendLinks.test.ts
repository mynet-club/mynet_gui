import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import type { RouteDataResponse } from '../../types'
import type { AvailablePeerShare } from '../../services/peer/peerSessionService'
import { linkState, allowedShare, friendRequest, matchingSession } from './friendLinks'
import FriendNetwork from './FriendNetwork.vue'
import FriendShare from './FriendShare.vue'

const data = {
  connected_pairs: [
    { node_id: 9, target_node_id: '1' },
    { node_id: '2', target_node_id: '8' },
  ],
  requests: {
    sent: [{ status: 'pending', source_node_id: '3', target_node_id: '9' }],
    pending: [{ status: 'pending', source_node_id: '9', target_node_id: '4' }],
  },
} as unknown as RouteDataResponse
const share = {
  node_id: '9',
  vip: '10.0.0.9',
  protocol: 'smb',
  running: true,
  is_friend: true,
  share_name: 'Public',
  allow_friends: true,
} as AvailablePeerShare
const device = (id: string) => ({
  id,
  name: '配置' + id,
  vip: '10.0.0.' + id,
  os: 'Mac',
  isFriend: id === '9',
  isLocal: id === '1',
  online: true,
  isExitCandidate: false,
})
const peer = device('9')

describe('好友配置组网', () => {
  it.each([
    ['1', 'linked'],
    ['2', 'available'],
    ['3', 'sent'],
    ['4', 'received'],
  ])('只看配置 %s 与锁定目标的关系', (source, state) => {
    expect(linkState(data, source!, '9')).toBe(state)
  })
  it('无法确认关系时不发起申请', () => {
    expect(linkState(undefined, '2', '9')).toBe('unknown')
    expect(linkState({ ...data, requests: {} } as RouteDataResponse, '2', '9')).toBe('unknown')
    expect(linkState(data, '9', '9')).toBe('unknown')
    expect(linkState(data, '', '9')).toBe('unknown')
  })
  it('组网数量不包含其他目标的连接', async () => {
    const html = await renderToString(
      createSSRApp(FriendNetwork, {
        peer,
        devices: ['1', '2', '3', '4'].map(device),
        data,
        busy: false,
        canSend: true,
        notice: '',
      }),
    )
    expect(html).toContain('1 / 4 已组网')
    expect(html).not.toContain('配对码')
  })
})
describe('仅本机与当前好友的 SMB', () => {
  it('其他配置获准不能替代本机组网', () => {
    expect(allowedShare(data, '2', [share], '9', peer.vip)).toBeUndefined()
    expect(allowedShare(data, '1', [share], '9', peer.vip)).toBe(share)
    expect(allowedShare(undefined, '1', [share], '9', peer.vip)).toBeUndefined()
  })
  it.each([
    { node_id: '8' },
    { vip: '10.0.0.8' },
    { running: false },
    { is_friend: false },
    { share_name: '' },
    { allow_friends: false },
    { protocol: 'ftp' },
  ])('拒绝不匹配的共享 %j', (patch) => {
    expect(allowedShare(data, '1', [{ ...share, ...patch }], '9', peer.vip)).toBeUndefined()
  })
  it('未开放时不渲染目录', async () => {
    const html = await renderToString(
      createSSRApp(FriendShare, {
        peer,
        localName: '本机',
        share: undefined,
        busy: false,
        enabled: false,
        mounted: false,
        reason: '未开放',
      }),
    )
    expect(html).toContain('未开放')
    expect(html).not.toContain('挂载并打开')
  })
})

it('申请只从另一个已绑定自有配置发给指定好友配置', () => {
  const target = { id: '9', ownerId: '99' }
  const payload = friendRequest(data, '1', '2', target, ['2'])
  expect(payload).toEqual({
    source_node_id: '2',
    target_node_id: '9',
    target_user_id: '99',
    message: '',
  })
  for (const id of ['1', '3', '4', '5', '9']) {
    expect(friendRequest(data, '1', id, target, ['1', '2', '3', '4'])).toBeUndefined()
  }
  expect(friendRequest(data, '2', '1', target, ['1'])).toBeUndefined()
  expect(friendRequest(data, '1', '2', { id: '9' }, ['2'])).toBeUndefined()
  expect(
    friendRequest(
      { ...data, connected_pairs: [...data.connected_pairs!, { node_id: '2', target_node_id: '9' }] },
      '1',
      '2',
      target,
      ['2'],
    ),
  ).toBeUndefined()
})
it('挂载前核对本机、好友配置、地址、目录和协议', () => {
  const target = { ...peer, shareName: 'Public' }
  const session = {
    source_node_id: '1',
    target_node_id: '9',
    vip: peer.vip,
    share_name: 'Public',
    protocol: 'smb',
  }
  expect(matchingSession('1', target, session)).toBe(true)
  for (const patch of [
    { source_node_id: '2' },
    { target_node_id: '8' },
    { vip: '10.0.0.2' },
    { share_name: 'Other' },
    { protocol: 'ftp' },
  ]) {
    expect(matchingSession('1', target, { ...session, ...patch })).toBe(false)
  }
})
