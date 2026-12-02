import { describe, it, expect } from 'vitest'
import {
  LOCAL_BYO_TOOLS,
  dispatchLocalAiTool,
  executeActionProposal,
} from '../localToolBridge'

describe('localToolBridge', () => {
  it('exposes read-only tools and HITL propose_* tools without direct mutating tools', () => {
    const names = LOCAL_BYO_TOOLS.map((t) => t.function.name)
    expect(names).toContain('get_local_status')
    expect(names).toContain('run_local_check')
    expect(names).toContain('get_local_logs')
    expect(names).toContain('list_cloud_nodes')
    expect(names).toContain('propose_local_repair')
    expect(names).toContain('propose_update_auto_mesh')
    expect(names).toContain('propose_update_mesh_peers')
    expect(names).toContain('propose_create_claim_token')
    // 禁止出现直接删除/写密钥类工具
    for (const name of names) {
      expect(name).not.toMatch(/(delete|destroy|private_key|secret)/i)
    }
  })

  it('propose_update_auto_mesh never auto-executes and returns an HITL proposal card', async () => {
    const res = await dispatchLocalAiTool(
      'propose_update_auto_mesh',
      JSON.stringify({ node_id: '3764021915150630', node_name: 'Mac 笔记本', auto_mesh: false, reason: '减少连接数' }),
    )
    const parsed = JSON.parse(res.content)
    expect(parsed.proposed).toBe(true)
    expect(parsed.status).toBe('awaiting_user_confirmation')
    expect(res.proposal).toBeDefined()
    expect(res.proposal?.kind).toBe('update_auto_mesh')
    expect(res.proposal?.mutating).toBe(true)
    expect(res.proposal?.status).toBe('pending')
  })

  it('propose_create_claim_token creates a confirmation card', async () => {
    const res = await dispatchLocalAiTool(
      'propose_create_claim_token',
      JSON.stringify({ node_id: '3764021915150630', node_name: 'Mac 笔记本' }),
    )
    expect(res.proposal?.kind).toBe('create_claim_token')
    expect(res.proposal?.mutating).toBe(true)
  })

  it('executeActionProposal blocks unconfirmed mutating proposals at service layer', async () => {
    const res = await dispatchLocalAiTool(
      'propose_local_repair',
      JSON.stringify({ action_id: 'restart-gnb', reason: '隧道异常' }),
    )
    expect(res.proposal).toBeDefined()
    await expect(executeActionProposal(res.proposal!, false)).rejects.toThrow('确认')
  })
})
