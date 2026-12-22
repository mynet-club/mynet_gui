const IPV4_OR_CIDR_RE =
  /^(?:[0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])(?:\.(?:[0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])){3}(?:\/(?:[0-9]|[12][0-9]|3[0-2]))?$/

/**
 * 判断单行规则是否为 IPv4 地址或 IPv4 CIDR（例如 1.1.1.1 或 203.0.113.0/24）。
 */
export function isIPv4OrCIDR(raw: string): boolean {
  return IPV4_OR_CIDR_RE.test(raw.trim())
}

/**
 * 将混合输入的规则行自动拆分为域名列表与 IPv4/CIDR 列表（去重、保序）。
 */
export function splitDomainsAndIps(lines: string[]): { domains: string[]; ips: string[] } {
  const domains: string[] = []
  const ips: string[] = []
  const seenDomains = new Set<string>()
  const seenIps = new Set<string>()

  for (const raw of lines) {
    const entry = raw.trim()
    if (!entry) continue
    if (isIPv4OrCIDR(entry)) {
      if (!seenIps.has(entry)) {
        seenIps.add(entry)
        ips.push(entry)
      }
    } else {
      const key = entry.toLowerCase()
      if (!seenDomains.has(key)) {
        seenDomains.add(key)
        domains.push(entry)
      }
    }
  }

  return { domains, ips }
}

/**
 * 将域名列表与 IPv4/CIDR 列表合并为文本框展示行（域名在前、IP 在后，去重、保序）。
 */
export function mergeDomainsAndIps(
  domains?: string[] | null,
  ips?: string[] | null
): string[] {
  const out: string[] = []
  const seen = new Set<string>()

  for (const raw of [...(domains || []), ...(ips || [])]) {
    const entry = raw.trim()
    if (!entry) continue
    const key = isIPv4OrCIDR(entry) ? entry : entry.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      out.push(entry)
    }
  }

  return out
}
