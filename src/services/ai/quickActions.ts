/**
 * 本机零模型快捷助手（AS10 / AS11 / AS12）。
 *
 * 无需任何大模型、API Key 或外网，即可完成：
 * - 本机状态/健康检查
 * - DNS 加速开关（生成可信预览卡）
 * - DNS 加速域名批量添加/删除（解析、去重、校验、差异预览、一次确认）
 * - GNB/组件独立检查与升级预览（复用现有升级体系）
 * - 本地知识库离线帮助检索
 */

import type { ActionProposalCard } from './actionProposals'
import type { AssistantTarget } from './assistantScope'
import { searchCachedKb } from './publicKbSync'
import { previewTrustedOperation } from './trustedExecution'
import { isLocalUpgradePlan, localUpgradeMessage, canConfirmLocalUpgrade } from '../../components/mynet/updateEntryLogic'
import { localApi, localGatewayApi, localHttp } from '../local/localApi'

export type QuickActionKind =
  | 'local_status'
  | 'peers' | 'utc' | 'share' | 'dns_status' | 'gnb_version' | 'restart' | 'apply'
  | 'dns_toggle'
  | 'dns_domains_batch'
  | 'upgrade_check'
  | 'kb_help'
  | 'unknown'

export interface ParsedQuickAction {
  kind: QuickActionKind
  enable?: boolean
  domainOp?: 'add' | 'remove'
  domains?: string[]
  invalidTokens?: string[]
  component?: 'gnb' | 'all'
  query?: string
}

export interface QuickActionResult {
  text: string
  domainPrompt?: string
  updatePackage?: string
  proposal?: ActionProposalCard
}

const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i

/** 解析逗号、空格、换行、分号或顿号分隔的域名列表，返回去重合法列表与无效项。 */
export function parseBatchDomains(raw: string): { valid: string[]; invalid: string[] } {
  const cleaned = raw
    .replace(/^(?:批量)?(?:添加|新增|增加|加入|删除|移除|去掉|取消)?\s*(?:一个|一组)?\s*(?:DNS\s*)?(?:加速)?域名[：:\s]*/i, '')
    .trim()
  if (!cleaned) return { valid: [], invalid: [] }

  const tokens = cleaned
    .split(/[\s,，;；、\n\r]+/)
    .map((t) => t.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^\*\./, ''))
    .filter(Boolean)

  const seen = new Set<string>()
  const valid: string[] = []
  const invalid: string[] = []

  for (const token of tokens) {
    if (seen.has(token)) continue
    seen.add(token)
    if (DOMAIN_PATTERN.test(token)) {
      valid.push(token)
    } else if (!/^(?:把|将|这几个|这些|以下|帮我|请|给|到|从|列表|中|里)$/.test(token)) {
      invalid.push(token)
    }
  }
  return { valid, invalid }
}

export function parseQuickAction(input: string): ParsedQuickAction {
  const text = input.trim().replace(/[。！!？?]+$/, '')
  if (!text) return { kind: 'unknown', query: '' }

  if (/^(?:请|帮我)?(?:重新应用|应用当前|重载)(?:本机|组网)?配置$/.test(text)) return { kind: 'apply' }
  if (/^(?:请|帮我)?重启(?:本机)?(?:gnb|组网)(?:服务|内核)?$/i.test(text.replace(/\s/g, ''))) return { kind: 'restart' }
  if (/在线设备|在线节点|在线对端/.test(text)) return { kind: 'peers' }
  if (/utc.*(?:状态|运行)|查看.*utc$/i.test(text)) return { kind: 'utc' }
  if (/共享.*(?:状态|运行)|查看.*共享$/.test(text)) return { kind: 'share' }
  if (/gnb.*版本/i.test(text) && !/更新|升级/.test(text)) return { kind: 'gnb_version' }

  // 1. 批量域名增删（AS11）
  const isRemoveDomain = /(?:删除|移除|去掉|取消).*(?:域名|domain)/i.test(text)
  const isAddDomain = /(?:添加|新增|加入|增加).*(?:域名|domain)/i.test(text)
  if (isRemoveDomain || isAddDomain) {
    const { valid, invalid } = parseBatchDomains(text)
    return {
      kind: 'dns_domains_batch',
      domainOp: isRemoveDomain ? 'remove' : 'add',
      domains: valid,
      invalidTokens: invalid,
    }
  }

  // 2. DNS 加速开关（AS10）
  if (/(?:关闭|停用|禁用|关掉).*(?:dns|加速|出口)/i.test(text)) {
    return { kind: 'dns_toggle', enable: false }
  }
  if (/(?:开启|启用|打开).*(?:dns|加速|出口)/i.test(text)) {
    return { kind: 'dns_toggle', enable: true }
  }

  if (/DNS|加速域名/i.test(text)) return { kind: 'dns_status' }
  // 3. 升级检查 / GNB 独立升级（AS12）
  if (/(?:升级|更新|检查版本|检查更新).*(?:gnb|组件|本机|客户端|agent)?/i.test(text)) {
    return {
      kind: 'upgrade_check',
      component: /gnb/i.test(text) ? 'gnb' : 'all',
    }
  }

  // 4. 本机状态 / 健康检查（AS10）
  if (/(?:检查本机|本机状态|健康检查|节点状态|查看状态|状态如何|组网体检|本机体检|(?:本机|当前|查看|组网)\s*IP)/i.test(text)) {
    return { kind: 'local_status' }
  }

  // 5. 本地知识库帮助检索（AS10 / AS13）
  return { kind: 'kb_help', query: text }
}

export function continueDomains(text: string, prompt?: string): string {
  if (!prompt || /域名/u.test(text)) return text
  const { valid, invalid } = parseBatchDomains(text)
  return valid.length && !invalid.length ? prompt + ' ' + text : text
}

export async function runQuickAction(
  input: string,
  target: AssistantTarget = 'local',
  scope = '',
): Promise<QuickActionResult> {
  const parsed = parseQuickAction(input)

  if (parsed.kind === 'kb_help' || target === 'help') {
    const hits = searchCachedKb(parsed.query || input, 3)
    if (hits.length === 0) {
      return {
        text: '当前在「本机快捷」模式下未在本地帮助库找到直接匹配。你可以直接点击上方快捷按钮（检查本机、开关 DNS 加速、批量管理域名、检查 GNB 更新），或切换到「官方云端 / 自带模型」进行自然语言对话。',
      }
    }
    const lines = hits.map(
      (hit, idx) => `${idx + 1}. **${hit.title}**${hit.heading ? `（${hit.heading}）` : ''}\n${hit.snippet.slice(0, 220)}`,
    )
    return {
      text: `已从本地帮助库找到以下参考（未调用大模型）：\n\n${lines.join('\n\n')}`,
    }
  }

  if (target !== 'local') {
    return {
      text: '当前会话不是「本机」，快捷修改操作仅针对本机生效。请切换到「本机」会话后再试。',
    }
  }

  if (parsed.kind === 'local_status') {
    const node = await localGatewayApi.getNodeStatus()
    const acc = await localApi.getAcceleration().catch(() => null)
    const dns = !acc ? '未知' : acc.enabled && acc.dns_enabled !== false ? '已开启' : '已关闭'
    return { text: [
      '**本机状态**', '组网 IP：' + (node.overlay_ip || '未分配'),
      '运行状态：' + (node.one_line || node.state || '未知'),
      ...([['GNB', node.process_up], ['隧道', node.tun_up], ['路由', node.routes_ok]] as const)
        .map(([name, ok]) => name + '：' + (ok == null ? '未知' : ok ? '正常' : '未就绪')),
      'DNS 加速：' + dns,
    ].join('\n') }
  }
  if (parsed.kind === 'peers') {
    const peers = (await localGatewayApi.getNodeStatus()).peers
    if (!peers) return { text: '暂时无法获取在线设备。' }
    const online = peers.filter(p => !p.is_self && ['direct', 'relay'].includes(p.link || ''))
    return { text: ['本机在线对端 · ' + online.length, ...online.map(p =>
      [p.node_name || p.node_id, p.overlay, p.link === 'direct' ? '直连' : '中继'].join(' · '))].join('\n') }
  }
  if (parsed.kind === 'dns_status') {
    const cfg = await localApi.getAcceleration()
    const domains = cfg.custom_domains || []
    return { text: ['DNS 加速' + (cfg.enabled && cfg.dns_enabled !== false ? '已开启' : '已关闭'),
      '自定义域名 · ' + domains.length, ...domains].join('\n') }
  }
  if (parsed.kind === 'utc') {
    const utc = await localApi.getUtcStatus()
    return { text: 'UTC · ' + (utc.running ? '运行中' : utc.enabled ? '已启用，未运行' : '未启用') }
  }
  if (parsed.kind === 'share' || parsed.kind === 'gnb_version') {
    const { data } = await localHttp.get(parsed.kind === 'share' ? '/share/config' : '/upgrade/status')
    if (!data?.success || !data.data) throw new Error('暂时无法获取状态')
    if (parsed.kind === 'share') return { text: '文件共享 · ' + (data.data.running ? '运行中' : data.data.enabled ? '已启用，未运行' : '未启用') }
    return { text: '本机 GNB 版本 · ' + (data.data.component_states?.gnb?.current_version || '未知') }
  }
  if (parsed.kind === 'restart' || parsed.kind === 'apply') {
    const restart = parsed.kind === 'restart'
    const action = restart ? 'local.repair.restart_gnb' : 'local.repair.apply_config'
    const preview = await previewTrustedOperation(action, {}, { scope })
    return { text: '请核对本机操作。', proposal: {
      id: 'repair-' + preview.operation_id, kind: 'byo_local_change', status: 'pending', mutating: true,
      title: restart ? '重启组网服务' : '重新应用配置',
      summary: restart ? '停止并重新启动本机 GNB。' : '按当前配置重新设置组网与路由。',
      impact: '组网连接可能短暂中断。', paramsPreview: [{ label: '目标', value: '本机' }],
      payload: { trusted_action: action, trusted_operation_id: preview.operation_id, trusted_binding: preview.binding },
    } }
  }

  if (parsed.kind === 'dns_toggle') {
    const enable = Boolean(parsed.enable)
    const preview = await previewTrustedOperation('local.accel.toggle', { enabled: enable, dns_enabled: enable }, { scope })
    const title = enable ? '开启 DNS 加速' : '关闭 DNS 加速'
    const summary =
      preview.summary ||
      (enable
        ? '开启后，已配置的加速域名将通过加速通道解析。'
        : '关闭后，已配置的加速域名将使用正常 DNS 解析。现有域名列表会保留。')
    return {
      text: '已生成操作预览，请核对后点击确认。',
      proposal: {
        id: `quick-dns-toggle-${Date.now()}`,
        kind: 'byo_local_change',
        title,
        summary,
        impact: preview.impact || summary,
        mutating: true,
        riskLevel: 'normal',
        paramsPreview: [
          { label: '设备', value: preview.target_device_name || '本机' },
          { label: '目标状态', value: enable ? '开启' : '关闭' },
        ],
        payload: {
          name: 'toggle_exit_accel',
          trusted_action: 'local.accel.toggle',
          trusted_operation_id: preview.operation_id,
          trusted_binding: preview.binding,
          args: { enabled: enable },
        },
        status: 'pending',
      },
    }
  }

  if (parsed.kind === 'dns_domains_batch') {
    const domains = parsed.domains ?? []
    const invalid = parsed.invalidTokens ?? []
    if (domains.length === 0) {
      if (!invalid.length) {
        const verb = parsed.domainOp === 'remove' ? '删除' : '添加'
        return { domainPrompt: verb + '域名', text: '要' + verb + '哪些加速域名？多个域名可以用逗号分隔。下一步会展示变更，确认后才生效。' }
      }
      return {
        text: `未识别到合法域名${invalid.length > 0 ? `（无效项：${invalid.join('、')}）` : ''}。请提供如 \`example.com, api.example.com\` 格式的域名列表。`,
      }
    }
    const op = parsed.domainOp === 'remove' ? 'remove' : 'add'
    const preview = await previewTrustedOperation('local.accel.domains.manage', {
      action: op,
      domains,
    }, { scope })

    const added = preview.added_domains ?? (op === 'add' ? domains : [])
    const removed = preview.removed_domains ?? (op === 'remove' ? domains : [])
    const ignored = preview.ignored_domains ?? []
    const invalidAll = [...new Set([...invalid, ...(preview.invalid_domains ?? [])])]

    if (added.length === 0 && removed.length === 0) {
      return {
        text: `域名列表无需变更${ignored.length > 0 ? `（已跳过 ${ignored.length} 个重复或不存在项：${ignored.join('、')}）` : ''}${invalidAll.length > 0 ? `；无效项：${invalidAll.join('、')}` : ''}。`,
      }
    }

    const paramsPreview: Array<{ label: string; value: string }> = [
      { label: '设备', value: preview.target_device_name || '本机' },
      { label: '操作类型', value: op === 'add' ? '批量添加加速域名' : '批量删除加速域名' },
    ]
    if (added.length > 0) paramsPreview.push({ label: `新增 (${added.length})`, value: added.join(', ') })
    if (removed.length > 0) paramsPreview.push({ label: `移除 (${removed.length})`, value: removed.join(', ') })
    if (ignored.length > 0) paramsPreview.push({ label: `跳过 (${ignored.length})`, value: ignored.join(', ') })
    if (invalidAll.length > 0) paramsPreview.push({ label: `忽略无效项 (${invalidAll.length})`, value: invalidAll.join(', ') })

    return {
      text: '已生成域名差异预览，确认后将一次应用并回读最新域名列表。',
      proposal: {
        id: `quick-dns-domains-${Date.now()}`,
        kind: 'byo_local_change',
        title: op === 'add' ? `批量添加 ${added.length} 个加速域名` : `批量删除 ${removed.length} 个加速域名`,
        summary:
          preview.summary ||
          (op === 'add'
            ? '确认后会将新增域名加入本机加速列表，原有其他域名保持不变。'
            : '确认后会从本机加速列表移除上述域名，其余域名保持不变。'),
        impact: preview.impact || '仅更新本次变更涉及的加速域名，现有其他域名保持不变。',
        mutating: true,
        riskLevel: 'normal',
        paramsPreview,
        payload: {
          name: 'manage_exit_domains',
          trusted_action: 'local.accel.domains.manage',
          trusted_operation_id: preview.operation_id,
          trusted_binding: preview.binding,
          args: { action: op, domains },
        },
        status: 'pending',
      },
    }
  }

  if (parsed.kind === 'upgrade_check') {
    const component = parsed.component === 'gnb' ? 'gnb' : 'all'
    const requested = component === 'gnb' ? component : ''
    const { data } = await localHttp.get('/upgrade/plan', {
      timeout: 75000, params: requested ? { package: requested } : undefined,
    })
    const plan = data?.data
    if (data?.success !== true || !isLocalUpgradePlan(plan) || (plan.requested_package ?? '') !== requested) {
      return { text: '无法确认目标组件的更新计划，请稍后重试。' }
    }
    if (!canConfirmLocalUpgrade(plan)) return { text: localUpgradeMessage(plan) }
    const changes = plan.changes!.map(c => [c.package, c.from, '→', c.to].join(' ')).join('，')
    return { text: changes + '。请在更新中心核对影响并确认。', updatePackage: component }
  }

  return { text: '未识别该快捷指令，请尝试「检查本机」「关闭 DNS 加速」「添加域名 a.com, b.com」或「检查 GNB 更新」。' }
}
