import { describe, expect, it } from 'vitest'
import {
  buildCommonActionGroups,
  buildFollowUpSuggestions,
  matchSlashCommands,
  resolveExactSlashCommand,
} from '../slashCommands'

describe('AI slashCommands', () => {
  it('lists all commands with /list first when user types /', () => {
    const cloudCmds = matchSlashCommands('/', 'cloud')
    expect(cloudCmds.length).toBeGreaterThanOrEqual(5)
    expect(cloudCmds[0]?.command).toBe('/list')
    expect(cloudCmds.some((c) => c.command === '/health')).toBe(false)

    const localCmds = matchSlashCommands('/', 'local')
    expect(localCmds[0]?.command).toBe('/list')
    expect(localCmds.some((c) => c.command === '/health')).toBe(true)
    expect(localCmds.some((c) => c.command === '/token')).toBe(true)
  })

  it('filters commands by prefix and alias', () => {
    const matched = matchSlashCommands('/li', 'cloud')
    expect(matched.map((c) => c.command)).toEqual(['/list'])

    const byAlias = matchSlashCommands('/help', 'cloud')
    expect(byAlias.map((c) => c.command)).toEqual(['/list'])

    expect(matchSlashCommands('hello', 'cloud')).toEqual([])
    expect(matchSlashCommands('/list\nnext', 'cloud')).toEqual([])
  })

  it('resolves exact slash commands including aliases', () => {
    expect(resolveExactSlashCommand('/list', 'cloud')?.action.type).toBe('list')
    expect(resolveExactSlashCommand('/menu', 'local')?.action.type).toBe('list')
    expect(resolveExactSlashCommand('/clear', 'cloud')?.action.type).toBe('clear')
    expect(resolveExactSlashCommand('/utc', 'cloud')?.action.type).toBe('prompt')
    expect(resolveExactSlashCommand('/unknown', 'cloud')).toBeNull()
  })

  it('builds grouped action buttons for /list in both scopes', () => {
    const cloudGroups = buildCommonActionGroups('cloud')
    expect(cloudGroups.length).toBeGreaterThanOrEqual(2)
    expect(cloudGroups.flatMap((g) => g.items).some((b) => b.route === '/cloud/utc/nodes')).toBe(true)

    const localGroups = buildCommonActionGroups('local')
    expect(localGroups.flatMap((g) => g.items).some((b) => b.route === '/local/diagnostics')).toBe(true)
  })

  it('produces context-aware follow-up action buttons after replies', () => {
    const utcNext = buildFollowUpSuggestions({
      scope: 'cloud',
      toolNames: ['mynet_user_utc_status'],
      answerText: '你的 UTC 加速开关是打开的，但配额为 0',
    })
    expect(utcNext.length).toBeGreaterThanOrEqual(2)
    expect(utcNext.length).toBeLessThanOrEqual(4)
    expect(utcNext.some((b) => b.route === '/cloud/utc/nodes')).toBe(true)
    expect(utcNext.some((b) => b.command === '/list')).toBe(true)

    const genericNext = buildFollowUpSuggestions({
      scope: 'cloud',
      userPrompt: '我能干啥？',
      answerText: '我可以帮你查看节点、连接、服务与 UTC 状态。',
    })
    expect(genericNext.some((b) => b.id === 'next-nodes')).toBe(true)
    expect(genericNext.some((b) => b.command === '/list')).toBe(true)
  })
})
