import { describe, expect, it } from 'vitest'
import { isIPv4OrCIDR, mergeDomainsAndIps, splitDomainsAndIps } from '../ruleEntries'

describe('ruleEntries', () => {
  it('identifies valid IPv4 addresses and IPv4 CIDRs', () => {
    expect(isIPv4OrCIDR('1.1.1.1')).toBe(true)
    expect(isIPv4OrCIDR(' 203.0.113.10/32 ')).toBe(true)
    expect(isIPv4OrCIDR('198.51.100.0/24')).toBe(true)
    expect(isIPv4OrCIDR('0.0.0.0/0')).toBe(true)

    expect(isIPv4OrCIDR('openai.com')).toBe(false)
    expect(isIPv4OrCIDR('256.1.1.1')).toBe(false)
    expect(isIPv4OrCIDR('1.1.1.1/33')).toBe(false)
    expect(isIPv4OrCIDR('1.2.3')).toBe(false)
    expect(isIPv4OrCIDR('01.2.3.4')).toBe(false)
    expect(isIPv4OrCIDR('')).toBe(false)
  })

  it('splits mixed lines into deduplicated domains and ips', () => {
    const res = splitDomainsAndIps([
      '  openai.com  ',
      '1.1.1.1',
      '',
      'github.com',
      '203.0.113.0/24',
      'OPENAI.COM',
      '1.1.1.1',
      'internal.corp'
    ])
    expect(res).toEqual({
      domains: ['openai.com', 'github.com', 'internal.corp'],
      ips: ['1.1.1.1', '203.0.113.0/24']
    })
  })

  it('merges domains and ips in order without duplicates', () => {
    expect(
      mergeDomainsAndIps(['openai.com', 'github.com'], ['1.1.1.1/32', '203.0.113.10'])
    ).toEqual(['openai.com', 'github.com', '1.1.1.1/32', '203.0.113.10'])

    expect(
      mergeDomainsAndIps(['openai.com', ' '], ['1.1.1.1', '1.1.1.1'])
    ).toEqual(['openai.com', '1.1.1.1'])

    expect(mergeDomainsAndIps(undefined, null)).toEqual([])
  })
})
