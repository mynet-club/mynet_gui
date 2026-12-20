import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockPut, mockPost } = vi.hoisted(() => ({
  mockPut: vi.fn(),
  mockPost: vi.fn(),
}))

vi.mock('../../api', () => ({
  api: {
    put: mockPut,
    post: mockPost,
  },
}))

vi.mock('../../local/repairActions', () => ({
  runRepairAction: vi.fn(),
}))

import {
  executeActionProposal,
  extractProposalFromToolResult,
  type ActionProposalCard,
} from '../actionProposals'

describe('actionProposals', () => {
  beforeEach(() => {
    mockPut.mockReset()
    mockPost.mockReset()
  })

  it('extracts valid proposal card from cloud tool-result payload', () => {
    const card = extractProposalFromToolResult({
      proposed: true,
      status: 'awaiting_user_confirmation',
      proposal: {
        id: 'cloud_prop_1',
        kind: 'approve_route_request',
        title: '批准路由连接请求',
        summary: '批准从 A 到 B 的连接申请',
        impact: '将建立可达路由',
        paramsPreview: [{ label: '申请单号', value: '9001' }],
        payload: { request_id: '9001', response_message: '同意' },
        mutating: false, // 模型不能把写入标为免确认
        status: 'pending',
      },
    })

    expect(card).not.toBeNull()
    expect(card?.kind).toBe('approve_route_request')
    expect(card?.mutating).toBe(true)
  })

  it('rejects mutating execution without explicit confirmation', async () => {
    const card: ActionProposalCard = {
      id: 'p1',
      kind: 'approve_route_request',
      title: '批准路由连接请求',
      summary: 'test',
      impact: 'test',
      paramsPreview: [],
      payload: { request_id: '9001' },
      mutating: false, // 模型不能把写入标为免确认
      status: 'pending',
    }

    await expect(executeActionProposal(card, false)).rejects.toThrow('勾选确认')
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('executes approve_route_request after confirmation via cloud REST API', async () => {
    mockPost.mockResolvedValueOnce({ data: { success: true } })
    const card: ActionProposalCard = {
      id: 'p2',
      kind: 'approve_route_request',
      title: '批准路由连接请求',
      summary: 'test',
      impact: 'test',
      paramsPreview: [],
      payload: { request_id: '9001', response_message: 'ok' },
      mutating: true,
      status: 'pending',
    }

    const msg = await executeActionProposal(card, true)
    expect(mockPost).toHaveBeenCalledWith('/route/accept-request/9001', { response_message: 'ok' })
    expect(msg).toContain('#9001')
  })
})
