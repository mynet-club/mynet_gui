import type { SourceACL, SourceAction, SourceRule } from '../../types/local'

export const actions: { value: SourceAction; label: string }[] = [
  { value: 'direct', label: '全量直连' },
  { value: 'proxy', label: '全量代理' },
  { value: 'whitelist', label: '白名单 · 命中代理' },
  { value: 'blacklist', label: '黑名单 · 未命中代理' },
  { value: 'deny', label: '禁止转发' }
]

export function editSources(value?: SourceACL) {
  return {
    enabled: !!value?.enabled,
    lan: value?.lan?.join(', ') ?? '',
    rules: (value?.rules ?? []).map(rule => ({
      action: rule.action,
      all: !!rule.all,
      groups: (rule.groups ?? []).map(group => ({
        addresses: group.addresses?.join(', ') ?? '',
        macs: group.macs?.join(', ') ?? '',
        nodes: group.nodes?.join(', ') ?? ''
      }))
    }))
  }
}

export type SourceDraft = ReturnType<typeof editSources>
export const newGroup = () => ({ addresses: '', macs: '', nodes: '' })

function list(text: string) {
  return [...new Set(text.trim().split(/[\s,，]+/).filter(Boolean))]
}

function validAddress(text: string) {
  const [ip, bits, extra] = text.split('/')
  if (!ip || extra !== undefined || (bits !== undefined && !/^([1-9]|[12]\d|3[0-2])$/.test(bits))) return false
  const parts = ip.split('.')
  if (parts.length !== 4 || parts.some(s => !/^(0|[1-9]\d{0,2})$/.test(s) || Number(s) > 255)) return false
  const value = parts.reduce((n, s) => n * 256 + Number(s), 0)
  return !bits || value % 2 ** (32 - Number(bits)) === 0
}

export function sourcePayload(draft: SourceDraft): SourceACL {
  const lan = list(draft.lan)
  if (lan.length > 8 || lan.some(s => s === 'lo' || !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,14}$/.test(s))) {
    throw new Error('请填写有效的 LAN 接口名，最多 8 个。')
  }
  if (draft.rules.length > 64 || (draft.enabled && !draft.rules.length)) throw new Error('启用时需要 1 至 64 条规则。')
  const rules = draft.rules.map((r, i): SourceRule => {
    const prefix = '第 ' + (i + 1) + ' 条规则'
    if (!actions.some(a => a.value === r.action)) throw new Error(prefix + '需要选择策略。')
    if (r.all) {
      if (!lan.length || i !== draft.rules.length - 1) throw new Error('全部 LAN 来源需指定入口，并放在最后。')
      return { action: r.action, all: true }
    }
    if (!r.groups.length || r.groups.length > 8) throw new Error(prefix + '需要 1 至 8 个条件组。')
    const groups = r.groups.map(g => {
      const addresses = list(g.addresses)
      const macs = list(g.macs.toLowerCase())
      const nodes = list(g.nodes)
      const size = addresses.length + macs.length + nodes.length
      if (!size || size > 64) throw new Error(prefix + '的每个条件组需填写 1 至 64 个值。')
      if (nodes.length && macs.length) throw new Error(prefix + '的节点和 MAC 请分组匹配。')
      if (!nodes.length && !lan.length) throw new Error('请填写 LAN 入口，例如 br-lan。')
      if (!addresses.every(validAddress)) throw new Error(prefix + '的 IPv4 地址或网段无效。请填写网段起始地址。')
      if (macs.some(m => !/^[\da-f][02468ace](:[\da-f]{2}){5}$/.test(m) || m === '00:00:00:00:00:00')) throw new Error(prefix + '的 MAC 地址无效。')
      if (nodes.some(n => !/^[1-9]\d{0,19}$/.test(n))) throw new Error(prefix + '的节点 ID 无效。')
      return { addresses, macs, nodes }
    })
    return { action: r.action, groups }
  })
  return { enabled: draft.enabled, lan, rules }
}
