import { describe, expect, it } from 'vitest'
import {
  AI_DOMAIN_PRESETS,
  isDomainCovered,
  isPresetEnabled,
  presetCloudCoverage,
  togglePresetDomains
} from '../aiDomainPresets'

describe('aiDomainPresets', () => {
  const claude = AI_DOMAIN_PRESETS.find((p) => p.id === 'claude')!
  const xai = AI_DOMAIN_PRESETS.find((p) => p.id === 'xai')!

  it('matches exact and parent domains cleanly', () => {
    expect(isDomainCovered('claude.ai', ['claude.ai'])).toBe(true)
    expect(isDomainCovered('api.anthropic.com', ['anthropic.com'])).toBe(true)
    expect(isDomainCovered('api.anthropic.com', ['*.anthropic.com'])).toBe(true)
    expect(isDomainCovered('notanthropic.com', ['anthropic.com'])).toBe(false)
  })

  it('excludes social and sensitive domains from presets', () => {
    const allDomains = AI_DOMAIN_PRESETS.flatMap((p) => p.domains)
    expect(allDomains).not.toContain('x.com')
    expect(allDomains).not.toContain('twitter.com')
    expect(allDomains).not.toContain('youtube.com')
    expect(allDomains).not.toContain('pornhub.com')
    expect(xai.domains).toContain('grok.com')
    expect(xai.domains).toContain('x.ai')
  })

  it('disables a cloud-covered preset by adding its domains to customDirect and re-enables without polluting customAccel', () => {
    const cloud = [...xai.domains, 'google.com']
    expect(isPresetEnabled(xai, cloud, [], [])).toBe(true)
    expect(presetCloudCoverage(xai, cloud)).toEqual({ covered: 3, total: 3 })

    const off = togglePresetDomains(xai, false, cloud, [], [])
    expect(off.customAccel).toEqual([])
    expect(off.customDirect).toEqual(['x.ai', 'grok.com'])
    expect(isDomainCovered('grok.x.ai', off.customDirect)).toBe(true)
    expect(isPresetEnabled(xai, cloud, off.customAccel, off.customDirect)).toBe(false)

    const onAgain = togglePresetDomains(xai, true, cloud, off.customAccel, off.customDirect)
    expect(onAgain.customDirect).toEqual([])
    expect(onAgain.customAccel).toEqual([])
    expect(isPresetEnabled(xai, cloud, onAgain.customAccel, onAgain.customDirect)).toBe(true)
  })

  it('adds domains to customAccel when enabling a preset not yet in cloudDomains', () => {
    const on = togglePresetDomains(claude, true, [], [], [])
    expect(on.customAccel).toEqual(claude.domains)
    expect(on.customDirect).toEqual([])
    expect(isPresetEnabled(claude, [], on.customAccel, on.customDirect)).toBe(true)
  })
})
