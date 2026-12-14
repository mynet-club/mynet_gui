import { describe, expect, it } from 'vitest'
import {
  isLiteRoutePath,
  resolveAssistantRoute,
  userRequestedLiteMode,
  userRequestedProMode,
} from '../liteNavigation'

describe('liteNavigation', () => {
  it('detects /lite route paths', () => {
    expect(isLiteRoutePath('/lite')).toBe(true)
    expect(isLiteRoutePath('/lite/home')).toBe(true)
    expect(isLiteRoutePath('/local/home')).toBe(false)
    expect(isLiteRoutePath('/cloud/nodes')).toBe(false)
    expect(isLiteRoutePath('/literature')).toBe(false)
  })

  it('detects explicit user requests to switch between lite and pro modes', () => {
    expect(userRequestedProMode('切到专业模式')).toBe(true)
    expect(userRequestedProMode('请切换到专业控制台')).toBe(true)
    expect(userRequestedProMode('打开专业版')).toBe(true)
    expect(userRequestedProMode('去pro模式')).toBe(true)
    expect(userRequestedProMode('/pro')).toBe(true)
    expect(userRequestedProMode('帮我检查本机加速')).toBe(false)

    expect(userRequestedLiteMode('切回极致版')).toBe(true)
    expect(userRequestedLiteMode('/lite')).toBe(true)
    expect(userRequestedLiteMode('打开节点列表')).toBe(false)
  })

  it('keeps assistant routes inside /lite unless explicitly allowed', () => {
    expect(resolveAssistantRoute('/local/diagnostics', 'lite', false)).toEqual({
      target: '/lite',
      blockedByLite: true,
      original: '/local/diagnostics',
    })
    expect(resolveAssistantRoute('/cloud/ip-resources', 'lite', false)).toEqual({
      target: '/lite',
      blockedByLite: true,
      original: '/cloud/ip-resources',
    })
    expect(resolveAssistantRoute('/lite', 'lite', false)).toEqual({
      target: '/lite',
      blockedByLite: false,
      original: '/lite',
    })
    expect(resolveAssistantRoute('/local/diagnostics', 'lite', true)).toEqual({
      target: '/local/diagnostics',
      blockedByLite: false,
      original: '/local/diagnostics',
    })
    expect(resolveAssistantRoute('/local/diagnostics', 'pro', false)).toEqual({
      target: '/local/diagnostics',
      blockedByLite: false,
      original: '/local/diagnostics',
    })
  })
})
