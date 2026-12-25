export type AiAssistantScope = 'cloud' | 'local'

export type SlashCommandAction =
  | { type: 'list' }
  | { type: 'clear' }
  | { type: 'prompt'; prompt: string }
  | { type: 'route'; route: string }

export interface SlashCommandItem {
  command: string
  aliases?: string[]
  title: string
  description: string
  icon: string
  scopes: AiAssistantScope[]
  action: SlashCommandAction
}

export interface SuggestedActionButton {
  id: string
  label: string
  icon: string
  kind: 'prompt' | 'route' | 'command'
  prompt?: string
  route?: string
  command?: string
}

export interface ActionButtonGroup {
  title: string
  items: SuggestedActionButton[]
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    command: '/list',
    aliases: ['/help', '/menu'],
    title: '常见操作面板',
    description: '直接回车，在对话区输出常用操作按钮',
    icon: 'apps',
    scopes: ['cloud', 'local'],
    action: { type: 'list' },
  },
  {
    command: '/version',
    aliases: ['/版本', '/updates'],
    title: '版本与可用更新',
    description: '查看本机组件版本、渠道及可用更新，不执行安装',
    icon: 'system_update_alt',
    scopes: ['local'],
    action: {
      type: 'prompt',
      prompt: '只调用 get_upgrade_status 和 check_upgrade。按 Agent、GNB、UTC 列出当前版本、渠道、可用版本及检查失败原因。缺少数据标为未知。agent_queued 表示等待重连核实。不要安装或更改配置。',
    },
  },
  {
    command: '/guide',
    aliases: ['/onboarding', '/start'],
    title: '新手上手引导',
    description: '检查当前进度，一步步引导完成注册、建节点、加好友与分享加速',
    icon: 'explore',
    scopes: ['local'],
    action: { type: 'prompt', prompt: '新手上手：请先检查我的当前进度，然后一步步带我完成注册登录、建 IP 资源池、配置节点与密钥、加好友节点及分享 AI 加速。' },
  },
  {
    command: '/nodes',
    title: '查看我的设备',
    description: '检查当前网络区节点在线状态与版本',
    icon: 'devices',
    scopes: ['cloud', 'local'],
    action: { type: 'prompt', prompt: '我的节点都在线吗？请列出各节点状态。' },
  },
  {
    command: '/utc',
    title: '查看 UTC 加速状态',
    description: '查询加速开关、剩余额度与线路情况',
    icon: 'bolt',
    scopes: ['cloud', 'local'],
    action: { type: 'prompt', prompt: 'UTC 加速开了吗？额度还剩多少？' },
  },
  {
    command: '/relay',
    title: '查看个人加密中转',
    description: '查看我已入池的个人 UTC 中转节点与激励',
    icon: 'hub',
    scopes: ['cloud', 'local'],
    action: { type: 'prompt', prompt: '列出我的个人 UTC 加密中转节点与激励统计。' },
  },
  {
    command: '/services',
    title: '查看已发布服务',
    description: '查看我发布的内网服务与 AI 加速设备',
    icon: 'dns',
    scopes: ['cloud', 'local'],
    action: { type: 'prompt', prompt: '我发布了哪些服务？' },
  },
  {
    command: '/connections',
    title: '查看连接与路由',
    description: '查看当前活跃连接与跨节点路由状态',
    icon: 'alt_route',
    scopes: ['cloud', 'local'],
    action: { type: 'prompt', prompt: '我当前有哪些节点连接？各自是什么状态？' },
  },
  {
    command: '/approvals',
    title: '查看待审批请求',
    description: '查看待处理的连接申请与好友请求',
    icon: 'pending_actions',
    scopes: ['cloud', 'local'],
    action: { type: 'prompt', prompt: '我有哪些待审批的连接或好友请求？' },
  },
  {
    command: '/health',
    title: '本机深度体检',
    description: '检查本机健康状态、对端一致性与最近日志',
    icon: 'health_and_safety',
    scopes: ['local'],
    action: { type: 'prompt', prompt: '帮我深度检查本机健康状态、对端一致性和最近日志' },
  },
  {
    command: '/token',
    title: '生成装机 Token',
    description: '为本机节点生成一次性装机 Token',
    icon: 'vpn_key',
    scopes: ['local'],
    action: { type: 'prompt', prompt: '帮我为本机节点生成一个一次性装机 Token' },
  },
  {
    command: '/clear',
    title: '清空当前对话',
    description: '重置当前对话历史，开始新会话',
    icon: 'restart_alt',
    scopes: ['cloud', 'local'],
    action: { type: 'clear' },
  },
]

export function getSlashCommands(scope: AiAssistantScope): SlashCommandItem[] {
  return SLASH_COMMANDS.filter((item) => item.scopes.includes(scope))
}

/**
 * 仅当输入框以 `/` 开头且为单行命令片段时弹出快捷提示。
 * 输入 `/` 时返回当前 scope 全部命令（`/list` 排在第一位）。
 */
export function matchSlashCommands(input: string, scope: AiAssistantScope): SlashCommandItem[] {
  const trimmed = input.trimStart()
  if (!trimmed.startsWith('/') || trimmed.includes('\n')) return []

  const firstToken = trimmed.split(/\s+/)[0]?.toLowerCase() ?? ''
  const available = getSlashCommands(scope)
  if (firstToken === '/') return available

  return available.filter((item) => {
    if (item.command.startsWith(firstToken)) return true
    if (item.aliases?.some((alias) => alias.startsWith(firstToken))) return true
    return item.title.toLowerCase().includes(firstToken.slice(1))
  })
}

/**
 * 精确解析已提交的斜杠命令（例如用户直接回车 `/list` 或 `/clear`）。
 */
export function resolveExactSlashCommand(input: string, scope: AiAssistantScope): SlashCommandItem | null {
  const trimmed = input.trim().toLowerCase()
  if (!trimmed.startsWith('/')) return null
  const token = trimmed.split(/\s+/)[0] ?? ''
  const available = getSlashCommands(scope)
  return (
    available.find(
      (item) => item.command === token || Boolean(item.aliases?.includes(token)),
    ) ?? null
  )
}

export function buildCommonActionGroups(
  scope: AiAssistantScope,
  uiMode: 'lite' | 'pro' = 'pro',
): ActionButtonGroup[] {
  if (scope === 'local' && uiMode === 'lite') {
    return [
      {
        title: '新手上手引导',
        items: [
          {
            id: 'local-guide',
            label: '检查进度并一步步引导',
            icon: 'explore',
            kind: 'prompt',
            prompt: '新手上手：请先检查我的当前进度，并在极致版（/lite）内一步步带我完成设备配对、共享目录与 AI 加速配置。',
          },
          {
            id: 'local-cloud-nodes',
            label: '查看云端节点与状态',
            icon: 'devices',
            kind: 'prompt',
            prompt: '列出我云端所有节点与在线状态',
          },
          {
            id: 'local-token',
            label: '生成装机 Token',
            icon: 'vpn_key',
            kind: 'prompt',
            prompt: '帮我为本机节点生成一个一次性装机 Token',
          },
        ],
      },
      {
        title: '本机排障与运维',
        items: [
          {
            id: 'local-health',
            label: '本机深度体检',
            icon: 'health_and_safety',
            kind: 'prompt',
            prompt: '帮我深度检查本机健康状态、对端一致性和最近日志',
          },
          {
            id: 'local-repair',
            label: '刷新配置与路由',
            icon: 'build',
            kind: 'prompt',
            prompt: '帮我排查并按需刷新本机配置与路由',
          },
        ],
      },
      {
        title: '加速与个人中转',
        items: [
          {
            id: 'local-utc',
            label: '查 UTC 加速与额度',
            icon: 'bolt',
            kind: 'prompt',
            prompt: 'UTC 加速开了吗？额度还剩多少？',
          },
          {
            id: 'local-relay',
            label: '查个人 UTC 加密中转',
            icon: 'hub',
            kind: 'prompt',
            prompt: '列出我的个人 UTC 加密中转节点与激励统计。',
          },
          {
            id: 'lite-back',
            label: '留在极致版首页',
            icon: 'home',
            kind: 'route',
            route: '/lite',
          },
        ],
      },
    ]
  }
  if (scope === 'local') {
    return [
      {
        title: '新手上手引导',
        items: [
          {
            id: 'local-guide',
            label: '检查进度并一步步引导',
            icon: 'explore',
            kind: 'prompt',
            prompt: '新手上手：请先检查我的当前进度，然后一步步带我完成注册登录、建 IP 资源池、配置节点与密钥、加好友节点及分享 AI 加速。',
          },
          {
            id: 'route-ip-resources',
            label: 'IP 资源池',
            icon: 'open_in_new',
            kind: 'route',
            route: '/cloud/ip-resources',
          },
          {
            id: 'route-local-node',
            label: '本机节点与密钥',
            icon: 'open_in_new',
            kind: 'route',
            route: '/local/node',
          },
          {
            id: 'route-friends',
            label: '好友与协作',
            icon: 'open_in_new',
            kind: 'route',
            route: '/cloud/social/friends',
          },
        ],
      },
      {
        title: '本机排障与运维',
        items: [
          {
            id: 'local-health',
            label: '本机深度体检',
            icon: 'health_and_safety',
            kind: 'prompt',
            prompt: '帮我深度检查本机健康状态、对端一致性和最近日志',
          },
          {
            id: 'local-cloud-nodes',
            label: '查看云端节点与按需触达',
            icon: 'devices',
            kind: 'prompt',
            prompt: '列出我云端所有节点，看看哪些节点开启了按需触达',
          },
          {
            id: 'local-token',
            label: '生成装机 Token',
            icon: 'vpn_key',
            kind: 'prompt',
            prompt: '帮我为本机节点生成一个一次性装机 Token',
          },
        ],
      },
      {
        title: '加速与个人中转',
        items: [
          {
            id: 'local-utc',
            label: '查 UTC 加速与额度',
            icon: 'bolt',
            kind: 'prompt',
            prompt: 'UTC 加速开了吗？额度还剩多少？',
          },
          {
            id: 'local-relay',
            label: '查个人 UTC 加密中转',
            icon: 'hub',
            kind: 'prompt',
            prompt: '列出我的个人 UTC 加密中转节点与激励统计。',
          },
        ],
      },
      {
        title: '快捷页面直达',
        items: [
          {
            id: 'route-local-diag',
            label: '前往本机诊断',
            icon: 'open_in_new',
            kind: 'route',
            route: '/local/diagnostics',
          },
          {
            id: 'route-local-acc',
            label: '前往本机加速',
            icon: 'open_in_new',
            kind: 'route',
            route: '/local/acceleration',
          },
          {
            id: 'route-cloud-utc',
            label: '前往网络加速页',
            icon: 'open_in_new',
            kind: 'route',
            route: '/cloud/utc/nodes',
          },
        ],
      },
    ]
  }

  return [
    {
      title: '状态查看',
      items: [
        {
          id: 'cloud-nodes',
          label: '查看在线设备',
          icon: 'devices',
          kind: 'prompt',
          prompt: '我的节点都在线吗？请列出各节点状态。',
        },
        {
          id: 'cloud-connections',
          label: '查看连接与路由',
          icon: 'alt_route',
          kind: 'prompt',
          prompt: '我当前有哪些节点连接？各自是什么状态？',
        },
        {
          id: 'cloud-services',
          label: '查看已发布服务',
          icon: 'dns',
          kind: 'prompt',
          prompt: '我发布了哪些服务？',
        },
        {
          id: 'cloud-approvals',
          label: '查看待审批请求',
          icon: 'pending_actions',
          kind: 'prompt',
          prompt: '我有哪些待审批的连接或好友请求？',
        },
      ],
    },
    {
      title: '加速与带宽共享',
      items: [
        {
          id: 'cloud-utc',
          label: '查看 UTC 加速与额度',
          icon: 'bolt',
          kind: 'prompt',
          prompt: 'UTC 加速开了吗？额度还剩多少？',
        },
        {
          id: 'cloud-relay',
          label: '查看个人加密中转',
          icon: 'hub',
          kind: 'prompt',
          prompt: '列出我的个人 UTC 加密中转节点与激励统计。',
        },
        {
          id: 'route-utc-nodes',
          label: '前往网络加速页',
          icon: 'open_in_new',
          kind: 'route',
          route: '/cloud/utc/nodes',
        },
      ],
    },
    {
      title: '常用页面直达',
      items: [
        {
          id: 'route-nodes',
          label: '我的设备',
          icon: 'open_in_new',
          kind: 'route',
          route: '/cloud/nodes',
        },
        {
          id: 'route-routes',
          label: '连接与路由',
          icon: 'open_in_new',
          kind: 'route',
          route: '/cloud/routes',
        },
        {
          id: 'route-services',
          label: '服务与出口',
          icon: 'open_in_new',
          kind: 'route',
          route: '/cloud/services',
        },
      ],
    },
  ]
}

export interface FollowUpContext {
  scope: AiAssistantScope
  uiMode?: 'lite' | 'pro'
  toolNames?: string[]
  answerText?: string
  userPrompt?: string
}

/**
 * 每次回答结束后，结合本轮工具轨迹与回答内容生成 2~4 个下一步操作按钮建议。
 */
export function buildFollowUpSuggestions(ctx: FollowUpContext): SuggestedActionButton[] {
  const tools = new Set((ctx.toolNames ?? []).map((n) => n.toLowerCase()))
  const combined = `${ctx.userPrompt ?? ''}\n${ctx.answerText ?? ''}`.toLowerCase()
  const result: SuggestedActionButton[] = []

  const pushUnique = (btn: SuggestedActionButton): void => {
    if (result.length >= 4) return
    if (ctx.uiMode === 'lite' && btn.kind === 'route' && btn.route && btn.route !== '/lite') {
      return
    }
    if (result.some((item) => item.label === btn.label || item.id === btn.id)) return
    result.push(btn)
  }

  const isUtc =
    tools.has('mynet_user_utc_status') ||
    /utc|加速|配额|额度|传输通道/.test(combined)
  const isRelay =
    tools.has('mynet_user_personal_relays_list') ||
    /中转|共享|激励|bandwidth|relay/.test(combined)
  const isNodes =
    tools.has('mynet_user_nodes_list') ||
    tools.has('mynet_user_node_detail') ||
    /节点|设备|在线|离线|gnb|mynetd/.test(combined)
  const isServices =
    tools.has('mynet_user_services_list') ||
    /服务|出口|proxy|端口/.test(combined)
  const isApprovals =
    tools.has('mynet_user_pending_approvals') ||
    tools.has('mynet_user_friends_list') ||
    /审批|好友|申请/.test(combined)
  const isOnboarding =
    ctx.scope === 'local' &&
    (tools.has('get_onboarding_status') ||
      /新手|上手|引导|注册|资源池|密钥|公钥|域名加速|AI\s*加速/.test(combined))
  const isLocalDiag =
    ctx.scope === 'local' &&
    (tools.has('local_health_check') ||
      tools.has('local_peer_consistency') ||
      /体检|诊断|日志|对端|隧道/.test(combined))

  if (isOnboarding) {
    pushUnique({
      id: 'next-route-ip-pool',
      label: '前往 IP 资源',
      icon: 'open_in_new',
      kind: 'route',
      route: '/cloud/ip-resources',
    })
    pushUnique({
      id: 'next-route-local-node',
      label: '本机节点与密钥',
      icon: 'open_in_new',
      kind: 'route',
      route: '/local/node',
    })
    pushUnique({
      id: 'next-route-friends',
      label: '好友与协作',
      icon: 'open_in_new',
      kind: 'route',
      route: '/cloud/social/friends',
    })
    pushUnique({
      id: 'next-route-local-acc',
      label: '本机 AI 加速',
      icon: 'open_in_new',
      kind: 'route',
      route: '/local/acceleration/proxy',
    })
  } else if (isUtc) {
    pushUnique({
      id: 'next-relay',
      label: '查看个人加密中转',
      icon: 'hub',
      kind: 'prompt',
      prompt: '列出我的个人 UTC 加密中转节点与激励统计。',
    })
    pushUnique({
      id: 'next-route-utc',
      label: '前往网络加速页',
      icon: 'open_in_new',
      kind: 'route',
      route: '/cloud/utc/nodes',
    })
    pushUnique({
      id: 'next-nodes',
      label: '查看在线设备',
      icon: 'devices',
      kind: 'prompt',
      prompt: '我的节点都在线吗？请列出各节点状态。',
    })
  } else if (isRelay) {
    pushUnique({
      id: 'next-utc',
      label: '查看 UTC 加速额度',
      icon: 'bolt',
      kind: 'prompt',
      prompt: 'UTC 加速开了吗？额度还剩多少？',
    })
    pushUnique({
      id: 'next-route-utc',
      label: '前往网络加速页',
      icon: 'open_in_new',
      kind: 'route',
      route: '/cloud/utc/nodes',
    })
  } else if (isLocalDiag) {
    pushUnique({
      id: 'next-local-nodes',
      label: '查看云端节点',
      icon: 'devices',
      kind: 'prompt',
      prompt: '列出我云端所有节点，看看哪些节点开启了按需触达',
    })
    pushUnique({
      id: 'next-route-diag',
      label: '前往本机诊断页',
      icon: 'open_in_new',
      kind: 'route',
      route: '/local/diagnostics',
    })
    pushUnique({
      id: 'next-route-logs',
      label: '查看本机日志',
      icon: 'open_in_new',
      kind: 'route',
      route: '/local/logs',
    })
  } else if (isNodes) {
    pushUnique({
      id: 'next-connections',
      label: '查看连接与路由',
      icon: 'alt_route',
      kind: 'prompt',
      prompt: '我当前有哪些节点连接？各自是什么状态？',
    })
    pushUnique({
      id: 'next-utc',
      label: '查看 UTC 加速状态',
      icon: 'bolt',
      kind: 'prompt',
      prompt: 'UTC 加速开了吗？额度还剩多少？',
    })
    pushUnique({
      id: 'next-route-nodes',
      label: '前往我的设备',
      icon: 'open_in_new',
      kind: 'route',
      route: '/cloud/nodes',
    })
  } else if (isServices) {
    pushUnique({
      id: 'next-friends',
      label: '查看好友列表',
      icon: 'group',
      kind: 'prompt',
      prompt: '我有哪些好友以及可发现的节点？',
    })
    pushUnique({
      id: 'next-route-services',
      label: '前往服务与出口',
      icon: 'open_in_new',
      kind: 'route',
      route: '/cloud/services',
    })
  } else if (isApprovals) {
    pushUnique({
      id: 'next-connections',
      label: '查看连接与路由',
      icon: 'alt_route',
      kind: 'prompt',
      prompt: '我当前有哪些节点连接？各自是什么状态？',
    })
    pushUnique({
      id: 'next-route-pending',
      label: '前往待处理连接',
      icon: 'open_in_new',
      kind: 'route',
      route: '/cloud/routes/pending',
    })
  } else {
    pushUnique({
      id: 'next-nodes',
      label: '查看在线设备',
      icon: 'devices',
      kind: 'prompt',
      prompt: '我的节点都在线吗？请列出各节点状态。',
    })
    pushUnique({
      id: 'next-utc',
      label: '查看 UTC 加速状态',
      icon: 'bolt',
      kind: 'prompt',
      prompt: 'UTC 加速开了吗？额度还剩多少？',
    })
    pushUnique({
      id: 'next-services',
      label: '查看已发布服务',
      icon: 'dns',
      kind: 'prompt',
      prompt: '我发布了哪些服务？',
    })
  }

  pushUnique({
    id: 'next-list',
    label: '更多操作 (/list)',
    icon: 'apps',
    kind: 'command',
    command: '/list',
  })

  return result
}
