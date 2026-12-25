import { expect, it } from 'vitest'
import { inboxView, requestTarget, type RequestSummary } from './requestInbox'

const summary: RequestSummary = {
  user_id: '1', tenant_id: '2', node_id: '3', latest_cursor: 'a',
  unread_count: 1, pending_friend_count: 1, pending_route_count: 0, pending_xfer_count: 1,
  latest_items: [
    { id: '1', type: 'xfer_request', unread: true, status: 'pending', summary: '快传', expires_at: 20 },
    { id: '2', type: 'friend_request', unread: false, status: 'pending', summary: '好友', expires_at: null },
  ],
}
it('drops expired requests and retains read but unresolved requests', () => {
  expect(inboxView(summary, 19)).toMatchObject({ unread: 1, count: 2 })
  expect(inboxView(summary, 20)).toMatchObject({ unread: 0, count: 1, pending: [{ type: 'friend_request' }] })
})
it('uses counts beyond the five previews and opens each local detail view', () => {
  expect(inboxView({ ...summary, pending_route_count: 10 }, 15).count).toBe(12)
  expect(requestTarget('node_route_request', '1').query.pairing).toBe('1')
  expect(requestTarget('friend_request', '1').query.tab).toBe('requests')
  expect(requestTarget('xfer_request', '1').query.kind).toBe('xfer_request')
})
