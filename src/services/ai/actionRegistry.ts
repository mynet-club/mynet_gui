/**
 * AS03 统一动作注册表前端投影与四对象运行时校验。
 *
 * 单一事实源：mynet_ctl/docs/knowledge-base/spec/schemas/action-registry.json (v1.0.0)。
 * 本模块向 localToolBridge.ts、actionProposals.ts、repairActions.ts 提供：
 * 1. 四对象（AssistantSession / ActionDefinition / InteractionStep / Operation）类型与版本校验；
 * 2. 旧工具名 / 提案类型 / 修复动作 ID 到规范 action_id 的统一映射；
 * 3. 未知动作默认拒绝与服务端 /mcp tools/list 投影校验（写分类冲突 fail-closed）。
 */

export const ACTION_SCHEMA_VERSION = '1.0.0' as const
export const ACTION_REGISTRY_VERSION = '1.0.0' as const

export type ActionScope = 'local' | 'remote' | 'cloud' | 'network' | 'help'
export type ActionAccess = 'read' | 'write' | 'hybrid'
export type ActionRiskLevel = 'L1' | 'L2' | 'L3'
export type ActionTargetBinding =
  | 'none'
  | 'local_device'
  | 'node_id'
  | 'ssh_host_fingerprint'
  | 'tenant_resource'
export type ActionConfirmationPolicy = 'none' | 'inline' | 'expanded_impact' | 'explicit_danger'
export type ActionRecoveryMode = 'none' | 'rollback_operation' | 'compensating_action' | 'manual_guide'

export type SessionScope = 'local' | 'device' | 'network' | 'help'
export type SessionProvider = 'basic' | 'byo' | 'official' | 'external_mcp'

export type InteractionStepKind = 'question' | 'preview' | 'progress' | 'result' | 'recovery'
export type InteractionNextAction = 'submit' | 'back' | 'modify' | 'cancel'

export type OperationState =
  | 'draft'
  | 'needs_input'
  | 'preflight_ok'
  | 'awaiting_confirm'
  | 'running'
  | 'verifying'
  | 'succeeded'
  | 'partial'
  | 'failed'
  | 'unknown'
  | 'cancelled'
  | 'expired'
  | 'rolled_back'

export interface AssistantSession {
  schema_version: typeof ACTION_SCHEMA_VERSION
  actor_id: string
  tenant_id: string
  network_id: string
  scope: SessionScope
  device_id: string
  session_id: string
  provider: SessionProvider
  upstream_conversation_id: string | null
  context_revision: number
  draft: Record<string, unknown> | null
  task_refs: string[]
}

export interface ActionLegacyBranch {
  tool: string
  when: string
}

export interface ActionLegacyMappings {
  mcp_tools?: string[]
  mcp_branches?: ActionLegacyBranch[]
  gui_tools?: string[]
  proposal_kinds?: string[]
  repair_actions?: string[]
}

export interface ActionDefinition {
  schema_version: typeof ACTION_SCHEMA_VERSION
  action_id: string
  action_version: string
  title_zh: string
  description_zh: string
  scope: ActionScope
  access: ActionAccess
  risk_level: ActionRiskLevel
  target_binding: ActionTargetBinding
  required_capability: string
  required_permission: string
  confirmation_policy: ActionConfirmationPolicy
  param_schema: Record<string, unknown>
  condition_order: string[]
  adapters: {
    preflight: string
    execute: string
    verify: string
    recovery: ActionRecoveryMode
  }
  legacy_mappings: ActionLegacyMappings
  sensitive_output_fields?: string[]
}

export interface InteractionStepOption {
  value: string
  label: string
  recommended_reason?: string
}

export interface InteractionStep {
  schema_version: typeof ACTION_SCHEMA_VERSION
  step_id: string
  revision: number
  kind: InteractionStepKind
  field: string | null
  purpose_zh: string
  consequence_zh: string
  options: InteractionStepOption[]
  constraints: Record<string, unknown>
  selected_summary: string | null
  allowed_next: InteractionNextAction[]
}

export interface OperationTargetIdentity {
  binding: ActionTargetBinding
  device_id?: string
  node_id?: string
  host_fingerprint?: string
  tenant_id?: string
  resource_id?: string
}

export interface OperationRecoverySpec {
  mode: ActionRecoveryMode
  parent_operation_id: string | null
  rollback_action_id: string | null
  rollback_hint_zh: string | null
}

export interface Operation {
  schema_version: typeof ACTION_SCHEMA_VERSION
  operation_id: string
  revision: number
  actor_id: string
  session_id: string
  target_identity: OperationTargetIdentity
  action_id: string
  normalized_params_digest: string
  pre_state_version: string | null
  plan_id: string | null
  confirmation_nonce: string | null
  expires_at: string
  idempotency_key: string
  state: OperationState
  task_ref: string | null
  redacted_evidence: Record<string, unknown>
  recovery_spec: OperationRecoverySpec
}

export interface ActionRegistryDocument {
  schema_version: typeof ACTION_SCHEMA_VERSION
  registry_version: string
  generated_at: string
  actions: ActionDefinition[]
}

export interface ValidationResult {
  valid: boolean
  errors: string[]
}

export interface ResolvedGuiAction {
  action: ActionDefinition
  toolName: string
  access: ActionAccess
  isMutating: boolean
  args: Record<string, unknown>
}

export interface ProjectedMcpTool {
  name: string
  title: string
  description?: string
  inputSchema?: Record<string, any>
  action_id: string
  access: ActionAccess
  risk_level: ActionRiskLevel
  confirmation_policy: ActionConfirmationPolicy
  scope: ActionScope
  target_binding: ActionTargetBinding
}

export interface McpToolProjectionInput {
  name: string
  title?: string
  description?: string
  inputSchema?: Record<string, any>
  action_id?: string
  access?: string
  risk_level?: string
  confirmation_policy?: string
  scope?: string
  target_binding?: string
}

export const ACTION_REGISTRY: ActionRegistryDocument = {
  schema_version: ACTION_SCHEMA_VERSION,
  registry_version: ACTION_REGISTRY_VERSION,
  generated_at: '2026-12-18',
  actions: [
  {
    "schema_version": "1.0.0",
    "action_id": "local.status.get",
    "action_version": "1.0.0",
    "title_zh": "查看本机状态",
    "description_zh": "读取本机 mynetd 状态、网关连接态、节点运行态与 UTC 加速状态（只读）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "localapi:/api/v1/status",
      "execute": "mcp:get_local_status",
      "verify": "localapi:/api/v1/status",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "get_local_status"
      ],
      "gui_tools": [
        "get_local_status"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.accel.status",
    "action_version": "1.0.0",
    "title_zh": "查看域名加速状态",
    "description_zh": "读取本机 PC 加速开关、DNS hook 运行态与出口探测状态（只读）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "localapi:/api/v1/acceleration/status",
      "execute": "mcp:get_local_acceleration_status",
      "verify": "localapi:/api/v1/acceleration/status",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "get_local_acceleration_status"
      ],
      "gui_tools": [
        "get_local_acceleration_status"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.accel.toggle",
    "action_version": "1.0.0",
    "title_zh": "开关本机域名加速",
    "description_zh": "开启或关闭本机 PC 加速与 DNS 分流（自动保存并 apply，关闭时恢复系统 DNS 与路由）。",
    "scope": "local",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean",
          "description": "true=开启加速；false=关闭加速并恢复系统 DNS"
        },
        "dns_enabled": {
          "type": "boolean",
          "description": "可选：开启加速时是否同步开启 DNS hook"
        }
      },
      "required": [
        "enabled"
      ]
    },
    "condition_order": [
      "enabled",
      "dns_enabled"
    ],
    "adapters": {
      "preflight": "localapi:/api/v1/acceleration",
      "execute": "mcp:set_local_acceleration",
      "verify": "localapi:/api/v1/acceleration/status",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "set_local_acceleration"
      ],
      "gui_tools": [
        "set_local_acceleration"
      ],
      "proposal_kinds": [
        "local_acceleration_toggle"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.accel.domains.list",
    "action_version": "1.0.0",
    "title_zh": "查看自定义分流域名",
    "description_zh": "读取本机自定义加速域名、云端基线与拦截列表（只读分支）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "action": {
          "type": "string",
          "description": "固定为 list",
          "enum": [
            "list"
          ]
        }
      },
      "required": [
        "action"
      ]
    },
    "condition_order": [],
    "adapters": {
      "preflight": "localapi:/api/v1/acceleration/domains",
      "execute": "mcp:mynet_manage_exit_domains:list",
      "verify": "localapi:/api/v1/acceleration/domains",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_branches": [
        {
          "tool": "mynet_manage_exit_domains",
          "when": "action==list"
        }
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.accel.domains.manage",
    "action_version": "1.0.0",
    "title_zh": "管理自定义分流域名",
    "description_zh": "添加或移除本机单出口自定义加速域名（写分支，保留无关配置）。",
    "scope": "local",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "action": {
          "type": "string",
          "description": "操作类型：add 或 remove",
          "enum": [
            "add",
            "remove"
          ]
        },
        "domain": {
          "type": "string",
          "description": "目标域名，例如 youtube.com"
        }
      },
      "required": [
        "action",
        "domain"
      ]
    },
    "condition_order": [
      "domain"
    ],
    "adapters": {
      "preflight": "localapi:/api/v1/acceleration/domains",
      "execute": "mcp:mynet_manage_exit_domains:write",
      "verify": "localapi:/api/v1/acceleration/domains",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "mynet_manage_exit_domains"
      ],
      "mcp_branches": [
        {
          "tool": "mynet_manage_exit_domains",
          "when": "action==add|remove"
        }
      ],
      "gui_tools": [
        "mynet_manage_exit_domains"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.accel.domains.batch",
    "action_version": "1.0.0",
    "title_zh": "批量管理自定义分流域名",
    "description_zh": "批量预检并增删本机自定义加速域名，区分新增、重复、云端覆盖、拦截冲突与无效项，保留无关配置。",
    "scope": "local",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "expanded_impact",
    "param_schema": {
      "type": "object",
      "properties": {
        "add_domains": {
          "type": "array",
          "description": "待新增的自定义域名列表",
          "items": {
            "type": "string"
          }
        },
        "remove_domains": {
          "type": "array",
          "description": "待移除的自定义域名列表",
          "items": {
            "type": "string"
          }
        },
        "expected_revision": {
          "type": "string",
          "description": "可选：乐观锁版本号，防止并发覆盖"
        }
      }
    },
    "condition_order": [
      "add_domains",
      "remove_domains"
    ],
    "adapters": {
      "preflight": "localapi:/api/v1/acceleration/domains",
      "execute": "localapi:/api/v1/acceleration",
      "verify": "localapi:/api/v1/acceleration/domains",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {}
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.utc_relay.status",
    "action_version": "1.0.0",
    "title_zh": "查看个人加密中转状态",
    "description_zh": "读取本机个人 UTC 加密中转（utc-edge）运行状态与端口（只读，不含敏感指纹）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "localapi:/api/v1/utc/relay/status",
      "execute": "mcp:get_local_utc_relay_status",
      "verify": "localapi:/api/v1/utc/relay/status",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "get_local_utc_relay_status"
      ],
      "gui_tools": [
        "get_local_utc_relay_status"
      ]
    },
    "sensitive_output_fields": [
      "spki_sha256"
    ]
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.utc_relay.toggle",
    "action_version": "1.0.0",
    "title_zh": "启停个人加密中转",
    "description_zh": "启动或暂停本机个人 UTC 加密中转进程（utc-edge）。",
    "scope": "local",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean",
          "description": "true=启动本机中转；false=暂停本机中转"
        }
      },
      "required": [
        "enabled"
      ]
    },
    "condition_order": [
      "enabled"
    ],
    "adapters": {
      "preflight": "localapi:/api/v1/utc/relay/status",
      "execute": "mcp:set_local_utc_relay",
      "verify": "localapi:/api/v1/utc/relay/status",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "set_local_utc_relay"
      ],
      "gui_tools": [
        "set_local_utc_relay"
      ],
      "proposal_kinds": [
        "local_utc_relay_toggle"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.remote_monitor.get",
    "action_version": "1.0.0",
    "title_zh": "查看远程指令策略",
    "description_zh": "读取本机远程监控与云端指令接收（accept_remote_commands）策略开关（只读）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "localapi:/api/v1/policy/remote-monitor",
      "execute": "mcp:get_local_remote_monitor_policy",
      "verify": "localapi:/api/v1/policy/remote-monitor",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "get_local_remote_monitor_policy"
      ],
      "gui_tools": [
        "get_local_remote_monitor_policy"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.remote_monitor.set",
    "action_version": "1.0.0",
    "title_zh": "变更远程指令接收策略",
    "description_zh": "修改本机远程监控与云端指令接收安全策略（高危安全边界变更，需显式确认）。",
    "scope": "local",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean",
          "description": "true=允许接收云端运维指令；false=拒绝远程指令"
        },
        "reason": {
          "type": "string",
          "description": "变更原因（简洁中文）"
        }
      },
      "required": [
        "enabled"
      ]
    },
    "condition_order": [
      "enabled",
      "reason"
    ],
    "adapters": {
      "preflight": "localapi:/api/v1/policy/remote-monitor",
      "execute": "localapi:/api/v1/policy/remote-monitor",
      "verify": "localapi:/api/v1/policy/remote-monitor",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "gui_tools": [
        "propose_local_remote_monitor_policy"
      ],
      "proposal_kinds": [
        "local_remote_monitor_policy"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.byo.change",
    "action_version": "1.0.0",
    "title_zh": "本机助手变更确认",
    "description_zh": "本机 BYO 助手发起的受控本机/网络写操作确认卡封装（禁止经云端提案执行器直接执行）。",
    "scope": "local",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string",
          "description": "目标工具或动作名"
        },
        "args": {
          "type": "object",
          "description": "规范化参数"
        }
      },
      "required": [
        "name",
        "args"
      ]
    },
    "condition_order": [
      "name"
    ],
    "adapters": {
      "preflight": "gui:previewByoTool",
      "execute": "gui:confirmByoChange",
      "verify": "gui:confirmByoChange",
      "recovery": "manual_guide"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "byo_local_change"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.logs.get",
    "action_version": "1.0.0",
    "title_zh": "查看本机运行日志",
    "description_zh": "读取本机最近运行事件与 mynetd/gnb 日志尾部（只读，最多 100 行）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "lines": {
          "type": "integer",
          "description": "日志行数（默认 50，上限 100）"
        }
      }
    },
    "condition_order": [],
    "adapters": {
      "preflight": "localapi:/api/v1/logs",
      "execute": "mcp:get_local_logs",
      "verify": "localapi:/api/v1/logs",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "get_local_logs"
      ],
      "gui_tools": [
        "get_local_logs"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.check.run",
    "action_version": "1.0.0",
    "title_zh": "运行本机健康检查",
    "description_zh": "执行只读健康检查 mynet check，核对系统能力、网关、密钥权限与驱动一致性。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "ops:check",
      "execute": "mcp:run_local_check",
      "verify": "ops:check",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "run_local_check"
      ],
      "gui_tools": [
        "run_local_check"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.parity.run",
    "action_version": "1.0.0",
    "title_zh": "检查对端配置一致性",
    "description_zh": "执行只读对端一致性检查 mynet config parity --json，对比 zip/crypto/passcode。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "ops:config_parity",
      "execute": "mcp:run_local_parity",
      "verify": "ops:config_parity",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "run_local_parity"
      ],
      "gui_tools": [
        "run_local_parity"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.repair.run",
    "action_version": "1.0.0",
    "title_zh": "执行本机网络修复",
    "description_zh": "执行本机白名单内的网络修复动作（apply-config / refresh-routes / restart-gnb / restart-wireguard）。",
    "scope": "local",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "action_id": {
          "type": "string",
          "description": "白名单修复动作 ID",
          "enum": [
            "apply-config",
            "refresh-routes",
            "restart-gnb",
            "restart-wireguard"
          ]
        }
      },
      "required": [
        "action_id"
      ]
    },
    "condition_order": [
      "action_id"
    ],
    "adapters": {
      "preflight": "local.repair.allowlist",
      "execute": "mcp:run_local_repair",
      "verify": "local.check.run",
      "recovery": "manual_guide"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "run_local_repair"
      ],
      "gui_tools": [
        "run_local_repair"
      ],
      "proposal_kinds": [
        "local_repair"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.repair.check",
    "action_version": "1.0.0",
    "title_zh": "运行健康检查",
    "description_zh": "检查配置、驱动与系统路由是否一致（mynet check）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "ops:check",
      "execute": "localapi:/api/v1/command:check",
      "verify": "ops:check",
      "recovery": "none"
    },
    "legacy_mappings": {
      "repair_actions": [
        "check"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.repair.parity",
    "action_version": "1.0.0",
    "title_zh": "检查对端一致性",
    "description_zh": "对比 node.conf 与对端约定（zip / crypto / passcode）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "ops:config_parity",
      "execute": "localapi:/api/v1/command:config_parity",
      "verify": "ops:config_parity",
      "recovery": "none"
    },
    "legacy_mappings": {
      "repair_actions": [
        "parity"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.repair.status",
    "action_version": "1.0.0",
    "title_zh": "刷新节点状态",
    "description_zh": "重新读取本机节点运行态（mynet status --json）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "ops:status",
      "execute": "localapi:/api/v1/command:status",
      "verify": "ops:status",
      "recovery": "none"
    },
    "legacy_mappings": {
      "repair_actions": [
        "status"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.repair.apply_config",
    "action_version": "1.0.0",
    "title_zh": "应用当前配置",
    "description_zh": "把当前节点配置渲染为驱动原生配置（mynet apply）。",
    "scope": "local",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "local.check.run",
      "execute": "localapi:/api/v1/command:apply",
      "verify": "local.check.run",
      "recovery": "manual_guide"
    },
    "legacy_mappings": {
      "repair_actions": [
        "apply-config"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.repair.refresh_routes",
    "action_version": "1.0.0",
    "title_zh": "刷新路由",
    "description_zh": "重新下发路由（mynet refresh-routes）。",
    "scope": "local",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "local.check.run",
      "execute": "localapi:/api/v1/command:refresh-routes",
      "verify": "local.check.run",
      "recovery": "manual_guide"
    },
    "legacy_mappings": {
      "repair_actions": [
        "refresh-routes"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.repair.restart_gnb",
    "action_version": "1.0.0",
    "title_zh": "重启 gnb 隧道",
    "description_zh": "重启 gnb 驱动进程（mynet service restart gnb）。",
    "scope": "local",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "local.status.get",
      "execute": "localapi:/api/v1/command:service_restart_gnb",
      "verify": "local.status.get",
      "recovery": "manual_guide"
    },
    "legacy_mappings": {
      "repair_actions": [
        "restart-gnb"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.repair.restart_wireguard",
    "action_version": "1.0.0",
    "title_zh": "重启 wireguard 隧道",
    "description_zh": "重启 wireguard 驱动（mynet service restart wireguard）。",
    "scope": "local",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "local.status.get",
      "execute": "localapi:/api/v1/command:service_restart_wireguard",
      "verify": "local.status.get",
      "recovery": "manual_guide"
    },
    "legacy_mappings": {
      "repair_actions": [
        "restart-wireguard"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.devices.list",
    "action_version": "1.0.0",
    "title_zh": "查看组网设备列表",
    "description_zh": "读取本机当前节点状态与已缓存的关联对端设备名称列表（只读）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "localapi:/api/v1/node-status",
      "execute": "mcp:mynet_list_devices",
      "verify": "localapi:/api/v1/node-status",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "mynet_list_devices"
      ],
      "gui_tools": [
        "mynet_list_devices"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.share.list",
    "action_version": "1.0.0",
    "title_zh": "浏览共享目录文件",
    "description_zh": "列出本机已授权共享目录内的文件与子目录（只读，严格禁止越权访问目录外路径）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "subpath": {
          "type": "string",
          "description": "相对共享根目录的子路径，留空表示根目录"
        }
      }
    },
    "condition_order": [],
    "adapters": {
      "preflight": "localapi:share_config",
      "execute": "mcp:mynet_list_share_files",
      "verify": "localapi:share_config",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "mynet_list_share_files"
      ],
      "gui_tools": [
        "mynet_list_share_files"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.share.read",
    "action_version": "1.0.0",
    "title_zh": "读取共享目录文件",
    "description_zh": "读取本机已授权共享目录内的文本文件内容（上限 64KB，严禁路径遍历）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string",
          "description": "相对共享根目录的文件路径"
        }
      },
      "required": [
        "path"
      ]
    },
    "condition_order": [],
    "adapters": {
      "preflight": "localapi:share_config",
      "execute": "mcp:mynet_read_share_file",
      "verify": "localapi:share_config",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "mynet_read_share_file"
      ],
      "gui_tools": [
        "mynet_read_share_file"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.share.write",
    "action_version": "1.0.0",
    "title_zh": "写入共享目录文件",
    "description_zh": "向本机已开启的授权共享目录写入文本文件（严禁路径遍历；共享未启用时拒绝写入）。",
    "scope": "local",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string",
          "description": "相对共享根目录的目标文件路径"
        },
        "content": {
          "type": "string",
          "description": "要写入的文本内容（上限 64KB）"
        }
      },
      "required": [
        "path",
        "content"
      ]
    },
    "condition_order": [
      "path"
    ],
    "adapters": {
      "preflight": "localapi:share_config",
      "execute": "mcp:mynet_write_share_file",
      "verify": "local.share.read",
      "recovery": "manual_guide"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "mynet_write_share_file"
      ],
      "gui_tools": [
        "mynet_write_share_file"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.upgrade.status",
    "action_version": "1.0.0",
    "title_zh": "查看版本与更新状态",
    "description_zh": "读取本机当前版本、更新渠道、可用新版本、上次检查结果与回滚观察状态（只读）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "localapi:/api/v1/upgrade/status",
      "execute": "mcp:get_upgrade_status",
      "verify": "localapi:/api/v1/upgrade/status",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "get_upgrade_status"
      ],
      "gui_tools": [
        "get_upgrade_status"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.upgrade.check",
    "action_version": "1.0.0",
    "title_zh": "检查可用更新",
    "description_zh": "立即向 ctl.mynet.club 检查本机组件是否有可用更新或缺失（只读探测，不替换二进制）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "component": {
          "type": "string",
          "description": "检查范围（默认 all）",
          "enum": [
            "all",
            "align",
            "agent",
            "mynet",
            "gnb",
            "utc",
            "tray",
            "tips_kb"
          ]
        }
      }
    },
    "condition_order": [],
    "adapters": {
      "preflight": "localapi:/api/v1/upgrade/status",
      "execute": "mcp:check_upgrade",
      "verify": "localapi:/api/v1/upgrade/status",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "check_upgrade"
      ],
      "gui_tools": [
        "check_upgrade"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.upgrade.set_config",
    "action_version": "1.0.0",
    "title_zh": "修改自动更新策略",
    "description_zh": "修改本机自动升级策略（enabled / channel / mode / check_interval_hours / maintenance_window / pinned_version）。",
    "scope": "local",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean",
          "description": "是否启用自动巡检"
        },
        "channel": {
          "type": "string",
          "description": "更新渠道",
          "enum": [
            "stable",
            "beta",
            "dev"
          ]
        },
        "mode": {
          "type": "string",
          "description": "升级模式",
          "enum": [
            "silent",
            "notify",
            "manual"
          ]
        },
        "check_interval_hours": {
          "type": "integer",
          "description": "巡检周期（小时）"
        },
        "maintenance_window": {
          "type": "string",
          "description": "静默升级维护窗口，例如 02:00-05:00"
        },
        "pinned_version": {
          "type": "string",
          "description": "锁定版本号（留空表示不锁定）"
        }
      }
    },
    "condition_order": [
      "channel",
      "mode"
    ],
    "adapters": {
      "preflight": "localapi:/api/v1/upgrade/status",
      "execute": "mcp:set_upgrade_config",
      "verify": "localapi:/api/v1/upgrade/status",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "set_upgrade_config"
      ],
      "gui_tools": [
        "set_upgrade_config"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.upgrade.run",
    "action_version": "1.0.0",
    "title_zh": "执行版本升级",
    "description_zh": "仅升级或补齐本机组件，不能用于远端升级。禁止以部署或重新认领代替升级。",
    "scope": "local",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "confirm": {
          "type": "boolean",
          "description": "必须为 true 以确认执行版本替换与重启"
        },
        "channel": {
          "type": "string",
          "description": "可选：覆盖本次升级渠道",
          "enum": [
            "stable",
            "beta",
            "dev"
          ]
        },
        "component": {
          "type": "string",
          "description": "可选：目标组件（默认 all）",
          "enum": [
            "all",
            "align",
            "agent",
            "mynet",
            "gnb",
            "utc",
            "tray",
            "tips_kb"
          ]
        }
      },
      "required": [
        "confirm"
      ]
    },
    "condition_order": [
      "component",
      "channel"
    ],
    "adapters": {
      "preflight": "local.upgrade.check",
      "execute": "mcp:run_upgrade",
      "verify": "local.upgrade.status",
      "recovery": "rollback_operation"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "run_upgrade"
      ],
      "gui_tools": [
        "run_upgrade"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.node.claim",
    "action_version": "1.0.0",
    "title_zh": "认领并绑定节点",
    "description_zh": "将指定 node_id（或 64 位 hex 引导 token）认领到本机并渲染驱动配置，随后自动执行 mynet check 自检。",
    "scope": "local",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "要认领的节点 ID（与 token 二选一）"
        },
        "token": {
          "type": "string",
          "description": "64 位十六进制一次性引导 Token（免登录认领，与 node_id 二选一）"
        },
        "vpn_type": {
          "type": "string",
          "description": "可选：指定 VPN 类型",
          "enum": [
            "gnb",
            "wireguard"
          ]
        },
        "endpoint": {
          "type": "string",
          "description": "可选：节点公网入口 host:port"
        },
        "confirm": {
          "type": "boolean",
          "description": "二次确认开关"
        }
      }
    },
    "condition_order": [
      "node_id",
      "vpn_type",
      "endpoint"
    ],
    "adapters": {
      "preflight": "local.status.get",
      "execute": "mcp:node_claim",
      "verify": "local.check.run",
      "recovery": "manual_guide"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "node_claim"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.config.use",
    "action_version": "1.0.0",
    "title_zh": "切换节点配置上下文",
    "description_zh": "切换本机活动节点身份（mynet config use online --tenant T [--node ID] 或 local），不删除旧身份文件。",
    "scope": "local",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "expanded_impact",
    "param_schema": {
      "type": "object",
      "properties": {
        "mode": {
          "type": "string",
          "description": "目标模式（默认 online）",
          "enum": [
            "online",
            "local"
          ]
        },
        "tenant_id": {
          "type": "string",
          "description": "online 模式必填的租户/网络区 ID"
        },
        "node_id": {
          "type": "string",
          "description": "可选：指定切换到该租户下的具体 node_id"
        }
      }
    },
    "condition_order": [
      "mode",
      "tenant_id",
      "node_id"
    ],
    "adapters": {
      "preflight": "local.status.get",
      "execute": "mcp:config_use",
      "verify": "local.status.get",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "config_use"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.gateway_proxy.get",
    "action_version": "1.0.0",
    "title_zh": "查看旁路网关分流策略",
    "description_zh": "读取本机旁路网关代理分流策略（role / region / policy / exits / dirty 状态，只读）。",
    "scope": "local",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "local.read",
    "required_permission": "mynet.local.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "localapi:gateway_proxy",
      "execute": "mcp:get_gateway_proxy",
      "verify": "localapi:gateway_proxy",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "get_gateway_proxy"
      ],
      "gui_tools": [
        "get_gateway_proxy"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "local.gateway_proxy.set",
    "action_version": "1.0.0",
    "title_zh": "配置旁路网关分流策略",
    "description_zh": "配置并应用本机旁路网关代理分流策略（双控写意图 → 自动回写云端 → 自动执行 mynet proxy apply）。",
    "scope": "local",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean",
          "description": "是否启用旁路网关透明代理分流"
        },
        "role": {
          "type": "string",
          "description": "代理角色",
          "enum": [
            "client",
            "server",
            "both"
          ]
        },
        "region": {
          "type": "string",
          "description": "所在区域",
          "enum": [
            "domestic",
            "international"
          ]
        },
        "policy": {
          "type": "string",
          "description": "分流策略",
          "enum": [
            "blacklist",
            "whitelist"
          ]
        },
        "exit_node_ids": {
          "type": "array",
          "description": "出口节点 ID 列表",
          "items": {
            "type": "string"
          }
        },
        "confirm": {
          "type": "boolean",
          "description": "二次确认开关"
        }
      },
      "required": [
        "enabled"
      ]
    },
    "condition_order": [
      "enabled",
      "role",
      "region",
      "policy",
      "exit_node_ids"
    ],
    "adapters": {
      "preflight": "local.gateway_proxy.get",
      "execute": "mcp:set_gateway_proxy",
      "verify": "local.gateway_proxy.get",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "set_gateway_proxy"
      ],
      "gui_tools": [
        "set_gateway_proxy"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "remote.install.plan",
    "action_version": "1.0.0",
    "title_zh": "查询远端安装方案",
    "description_zh": "为远端 Linux 或 OpenWrt 节点生成安装、升级或维护方案（只读，不连接 SSH）。",
    "scope": "remote",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "none",
    "required_capability": "remote.read",
    "required_permission": "mynet.remote.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "target_os": {
          "type": "string",
          "description": "目标设备系统类型",
          "enum": [
            "linux",
            "openwrt"
          ]
        },
        "arch": {
          "type": "string",
          "description": "目标架构"
        },
        "action": {
          "type": "string",
          "description": "操作类型",
          "enum": [
            "install",
            "upgrade",
            "maintain"
          ]
        },
        "channel": {
          "type": "string",
          "description": "安装包渠道",
          "enum": [
            "stable",
            "beta",
            "dev"
          ]
        },
        "openwrt_pkg_mgr": {
          "type": "string",
          "description": "OpenWrt 包管理器",
          "enum": [
            "auto",
            "opkg",
            "apk"
          ]
        }
      },
      "required": [
        "target_os",
        "arch"
      ]
    },
    "condition_order": [
      "target_os",
      "arch"
    ],
    "adapters": {
      "preflight": "ctl:manifest",
      "execute": "mcp:get_remote_install_plan",
      "verify": "ctl:manifest",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "get_remote_install_plan"
      ],
      "gui_tools": [
        "get_remote_install_plan"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "remote.health.check",
    "action_version": "1.0.0",
    "title_zh": "检查远程节点健康",
    "description_zh": "只读检查远程 MyNet 节点健康状态（API 直连或 SSH/OrbStack 免密诊断）。",
    "scope": "remote",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "node_id",
    "required_capability": "remote.read",
    "required_permission": "mynet.remote.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "mode": {
          "type": "string",
          "description": "检查模式",
          "enum": [
            "auto",
            "api",
            "ssh"
          ]
        },
        "api_url": {
          "type": "string",
          "description": "远端节点 API 地址"
        },
        "api_port": {
          "type": "integer",
          "description": "远端节点本机 API 端口"
        },
        "node_name": {
          "type": "string",
          "description": "组网节点名"
        },
        "node_id": {
          "type": "string",
          "description": "组网节点 ID"
        },
        "transport": {
          "type": "string",
          "description": "SSH 诊断连接方式",
          "enum": [
            "ssh",
            "orb"
          ]
        },
        "target": {
          "type": "string",
          "description": "SSH 地址或 OrbStack 虚拟机名"
        },
        "port": {
          "type": "integer",
          "description": "SSH 端口"
        },
        "local_user": {
          "type": "string",
          "description": "本机执行 ssh/orb 的非特权用户名"
        },
        "log_lines": {
          "type": "integer",
          "description": "最近错误日志行数"
        },
        "timeout_sec": {
          "type": "integer",
          "description": "单通道超时秒数"
        }
      }
    },
    "condition_order": [
      "node_id",
      "target"
    ],
    "adapters": {
      "preflight": "remote.health.preflight",
      "execute": "mcp:remote_check_health",
      "verify": "remote.health.check",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "remote_check_health"
      ],
      "gui_tools": [
        "remote_check_health"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "remote.deploy.node",
    "action_version": "1.0.0",
    "title_zh": "远程安装 Linux 节点",
    "description_zh": "通过本机 MCP 端到端在远端 Linux 主机或本机 OrbStack 虚拟机上完成安装、认领与可选旁路网关配置。",
    "scope": "remote",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "ssh_host_fingerprint",
    "required_capability": "remote.write",
    "required_permission": "mynet.remote.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "transport": {
          "type": "string",
          "description": "远端连接方式",
          "enum": [
            "ssh",
            "orb"
          ]
        },
        "target": {
          "type": "string",
          "description": "目标标识：user@host 或虚拟机名"
        },
        "port": {
          "type": "integer",
          "description": "SSH 端口"
        },
        "local_user": {
          "type": "string",
          "description": "本机执行 ssh/orb 的非特权用户名"
        },
        "channel": {
          "type": "string",
          "description": "安装包渠道",
          "enum": [
            "stable",
            "beta",
            "dev"
          ]
        },
        "node_id": {
          "type": "string",
          "description": "要认领的已有节点 ID"
        },
        "node_name": {
          "type": "string",
          "description": "自动新建节点的名称"
        },
        "enable_gateway": {
          "type": "boolean",
          "description": "是否自动开启旁路网关模式"
        },
        "exit_node_id": {
          "type": "string",
          "description": "旁路网关出口节点 ID"
        },
        "region": {
          "type": "string",
          "description": "旁路网关分流区域",
          "enum": [
            "domestic",
            "international"
          ]
        },
        "policy": {
          "type": "string",
          "description": "旁路网关分流策略",
          "enum": [
            "blacklist",
            "whitelist"
          ]
        },
        "confirm": {
          "type": "boolean",
          "description": "二次确认开关"
        }
      },
      "required": [
        "transport",
        "target"
      ]
    },
    "condition_order": [
      "transport",
      "target",
      "node_id",
      "node_name",
      "enable_gateway"
    ],
    "adapters": {
      "preflight": "remote.deploy.preflight",
      "execute": "mcp:remote_deploy_node",
      "verify": "remote.health.check",
      "recovery": "manual_guide"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "remote_deploy_node"
      ],
      "gui_tools": [
        "remote_deploy_node"
      ],
      "proposal_kinds": [
        "remote_deploy_node"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "remote.gateway.set_dns",
    "action_version": "1.0.0",
    "title_zh": "远程设置网关与 DNS",
    "description_zh": "通过 SSH 为其他 Linux 或 Windows 主机设置指定 MyNet 节点作为默认网关与 DNS。",
    "scope": "remote",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "ssh_host_fingerprint",
    "required_capability": "remote.write",
    "required_permission": "mynet.remote.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "transport": {
          "type": "string",
          "description": "连接方式",
          "enum": [
            "ssh",
            "orb"
          ]
        },
        "target": {
          "type": "string",
          "description": "目标地址"
        },
        "port": {
          "type": "integer",
          "description": "SSH 端口"
        },
        "local_user": {
          "type": "string",
          "description": "本机执行 ssh/orb 的非特权用户名"
        },
        "target_os": {
          "type": "string",
          "description": "目标操作系统",
          "enum": [
            "auto",
            "linux",
            "windows"
          ]
        },
        "gateway_ip": {
          "type": "string",
          "description": "默认网关 IPv4 地址"
        },
        "dns_ip": {
          "type": "string",
          "description": "DNS IPv4 地址"
        },
        "confirm": {
          "type": "boolean",
          "description": "确认执行开关"
        }
      }
    },
    "condition_order": [
      "transport",
      "target",
      "target_os",
      "gateway_ip",
      "dns_ip"
    ],
    "adapters": {
      "preflight": "remote.gateway.preflight",
      "execute": "mcp:remote_set_gateway_dns",
      "verify": "remote.health.check",
      "recovery": "manual_guide"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "remote_set_gateway_dns"
      ],
      "gui_tools": [
        "remote_set_gateway_dns"
      ],
      "proposal_kinds": [
        "remote_set_gateway_dns"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "remote.deploy.openwrt",
    "action_version": "1.0.0",
    "title_zh": "远程安装 OpenWrt 路由器",
    "description_zh": "为远端 OpenWrt 路由器执行远程安装、认领与上线验收。",
    "scope": "remote",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "ssh_host_fingerprint",
    "required_capability": "remote.write",
    "required_permission": "mynet.remote.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "transport": {
          "type": "string",
          "description": "连接方式",
          "enum": [
            "ssh"
          ]
        },
        "target": {
          "type": "string",
          "description": "OpenWrt SSH 地址"
        },
        "port": {
          "type": "integer",
          "description": "SSH 端口"
        },
        "local_user": {
          "type": "string",
          "description": "本机执行 ssh 的非特权用户名"
        },
        "channel": {
          "type": "string",
          "description": "安装包渠道",
          "enum": [
            "stable",
            "beta",
            "dev"
          ]
        },
        "pkg_mgr": {
          "type": "string",
          "description": "OpenWrt 包管理器",
          "enum": [
            "auto",
            "opkg",
            "apk"
          ]
        },
        "node_id": {
          "type": "string",
          "description": "要认领的已有节点 ID"
        },
        "node_name": {
          "type": "string",
          "description": "新建节点名称"
        },
        "confirm": {
          "type": "boolean",
          "description": "二次确认开关"
        }
      }
    },
    "condition_order": [
      "target",
      "pkg_mgr",
      "node_id",
      "node_name"
    ],
    "adapters": {
      "preflight": "remote.openwrt.preflight",
      "execute": "mcp:remote_deploy_openwrt",
      "verify": "remote.health.check",
      "recovery": "manual_guide"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "remote_deploy_openwrt"
      ],
      "gui_tools": [
        "remote_deploy_openwrt"
      ],
      "proposal_kinds": [
        "remote_deploy_openwrt"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "remote.upgrade.run",
    "action_version": "1.0.0",
    "title_zh": "远端原位升级",
    "description_zh": "仅为指定 SSH 目标执行原位升级预览与受保护升级（支持 agent/gnb/utc/align，禁止重装和重新认领）。",
    "scope": "remote",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "ssh_host_fingerprint",
    "required_capability": "remote.write",
    "required_permission": "mynet.remote.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "target": {
          "type": "string",
          "description": "SSH 目标（user@host）"
        },
        "port": {
          "type": "integer",
          "description": "SSH 端口"
        },
        "component": {
          "type": "string",
          "description": "目标组件",
          "enum": [
            "agent",
            "gnb",
            "utc",
            "align"
          ]
        },
        "channel": {
          "type": "string",
          "description": "升级渠道",
          "enum": [
            "stable",
            "beta",
            "dev"
          ]
        },
        "operation_id": {
          "type": "string",
          "description": "预览返回的操作号"
        },
        "confirm": {
          "type": "boolean",
          "description": "确认执行开关"
        }
      }
    },
    "condition_order": [
      "target",
      "component",
      "channel"
    ],
    "adapters": {
      "preflight": "remote.upgrade.preview",
      "execute": "mcp:remote_upgrade",
      "verify": "network.operation.verify",
      "recovery": "rollback_operation"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "remote_upgrade"
      ],
      "gui_tools": [
        "remote_upgrade"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.health.audit",
    "action_version": "1.0.0",
    "title_zh": "批量巡检整网节点与延迟矩阵",
    "description_zh": "只读批量巡检整网或多个 MyNet 节点的健康状态并生成延迟/丢包矩阵。",
    "scope": "network",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "none",
    "required_capability": "network.read",
    "required_permission": "mynet.network.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "background": {
          "type": "boolean",
          "description": "后台巡检"
        },
        "node_ids": {
          "type": "array",
          "description": "指定巡检的节点 ID 列表",
          "items": {
            "type": "string"
          }
        },
        "node_names": {
          "type": "array",
          "description": "指定巡检的节点名称列表",
          "items": {
            "type": "string"
          }
        },
        "include_offline": {
          "type": "boolean",
          "description": "是否包含离线节点"
        },
        "include_peer_matrix": {
          "type": "boolean",
          "description": "是否附加节点互通矩阵"
        },
        "ssh_targets": {
          "type": "object",
          "description": "节点到 SSH 目标的映射"
        },
        "api_port": {
          "type": "integer",
          "description": "远端节点本机 API 端口"
        },
        "ping_count": {
          "type": "integer",
          "description": "每条链路采样次数"
        },
        "concurrency": {
          "type": "integer",
          "description": "并发巡检上限"
        },
        "timeout_sec": {
          "type": "integer",
          "description": "单节点探测超时秒数"
        },
        "max_nodes": {
          "type": "integer",
          "description": "单次巡检最多覆盖节点数"
        }
      }
    },
    "condition_order": [],
    "adapters": {
      "preflight": "network.audit.preflight",
      "execute": "mcp:network_health_audit",
      "verify": "network.task.result",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "network_health_audit"
      ],
      "gui_tools": [
        "network_health_audit"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.tuning.diagnose",
    "action_version": "1.0.0",
    "title_zh": "排查网络与调优建议",
    "description_zh": "只读执行 MyNet 连通性排查五步法与 TCP/隧道调优体检，联动知识库返回根因线索与白名单建议。",
    "scope": "network",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "ssh_host_fingerprint",
    "required_capability": "network.read",
    "required_permission": "mynet.network.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "scope": {
          "type": "string",
          "description": "排查范围",
          "enum": [
            "local",
            "remote"
          ]
        },
        "transport": {
          "type": "string",
          "description": "远端连接方式",
          "enum": [
            "ssh",
            "orb"
          ]
        },
        "target": {
          "type": "string",
          "description": "远端 SSH 目标或 OrbStack 虚拟机名"
        },
        "port": {
          "type": "integer",
          "description": "SSH 端口"
        },
        "local_user": {
          "type": "string",
          "description": "本机执行 ssh/orb 的非特权用户名"
        },
        "peer_ip": {
          "type": "string",
          "description": "待测对端或目标 IP"
        },
        "symptom": {
          "type": "string",
          "description": "症状分类",
          "enum": [
            "auto",
            "unreachable",
            "slow_one_way",
            "tls_timeout",
            "high_loss",
            "ssh_hang"
          ]
        },
        "timeout_sec": {
          "type": "integer",
          "description": "诊断超时秒数"
        }
      }
    },
    "condition_order": [
      "scope",
      "target",
      "symptom"
    ],
    "adapters": {
      "preflight": "network.tuning.diagnose",
      "execute": "mcp:diagnose_network_tuning",
      "verify": "network.tuning.diagnose",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "diagnose_network_tuning"
      ],
      "gui_tools": [
        "diagnose_network_tuning"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.tuning.apply",
    "action_version": "1.0.0",
    "title_zh": "执行网络调优与修复",
    "description_zh": "在本机或远端节点执行固定白名单内的网络调优与修复动作（零任意命令执行，支持备份与回滚）。",
    "scope": "network",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "ssh_host_fingerprint",
    "required_capability": "network.write",
    "required_permission": "mynet.network.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "operation_id": {
          "type": "string",
          "description": "本机 PMTU 预览返回的操作号"
        },
        "peer_node_id": {
          "type": "string",
          "description": "本机 PMTU 前后复测的已管理设备 ID"
        },
        "action": {
          "type": "string",
          "description": "固定白名单调优/修复动作 ID",
          "enum": [
            "enable_bbr",
            "enable_pmtu_probing",
            "disable_gro",
            "enable_mss_clamp",
            "enable_ip_forward",
            "apply_routes",
            "restart_gnb",
            "restart_mynetd"
          ]
        },
        "scope": {
          "type": "string",
          "description": "执行范围",
          "enum": [
            "local",
            "remote"
          ]
        },
        "transport": {
          "type": "string",
          "description": "远端连接方式",
          "enum": [
            "ssh",
            "orb"
          ]
        },
        "target": {
          "type": "string",
          "description": "远端 SSH 目标或 OrbStack 虚拟机名"
        },
        "port": {
          "type": "integer",
          "description": "SSH 端口"
        },
        "local_user": {
          "type": "string",
          "description": "本机执行 ssh/orb 的非特权用户名"
        },
        "iface": {
          "type": "string",
          "description": "网卡名"
        },
        "confirm": {
          "type": "boolean",
          "description": "确认执行开关"
        },
        "timeout_sec": {
          "type": "integer",
          "description": "执行超时秒数"
        }
      },
      "required": [
        "action"
      ]
    },
    "condition_order": [
      "action",
      "scope",
      "target",
      "iface"
    ],
    "adapters": {
      "preflight": "network.tuning.preview",
      "execute": "mcp:apply_network_tuning",
      "verify": "network.operation.verify",
      "recovery": "rollback_operation"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "apply_network_tuning"
      ],
      "gui_tools": [
        "apply_network_tuning"
      ],
      "proposal_kinds": [
        "apply_network_tuning"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.task.status",
    "action_version": "1.0.0",
    "title_zh": "查看巡检进度",
    "description_zh": "按任务号恢复后台巡检进度，含完成数、耗时和摘要（只读）。",
    "scope": "network",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "none",
    "required_capability": "network.read",
    "required_permission": "mynet.network.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "task_id": {
          "type": "string",
          "description": "巡检任务号"
        }
      },
      "required": [
        "task_id"
      ]
    },
    "condition_order": [],
    "adapters": {
      "preflight": "network.task.status",
      "execute": "mcp:get_task_status",
      "verify": "network.task.status",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "get_task_status"
      ],
      "gui_tools": [
        "get_task_status"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.task.result",
    "action_version": "1.0.0",
    "title_zh": "查看巡检明细",
    "description_zh": "按分区和偏移量读取巡检明细（nodes、anomalies、local、matrix 或 kb，只读）。",
    "scope": "network",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "none",
    "required_capability": "network.read",
    "required_permission": "mynet.network.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "task_id": {
          "type": "string",
          "description": "巡检任务号"
        },
        "section": {
          "type": "string",
          "description": "结果分区"
        },
        "offset": {
          "type": "integer",
          "description": "分页偏移量"
        },
        "limit": {
          "type": "integer",
          "description": "单页条数"
        }
      },
      "required": [
        "task_id"
      ]
    },
    "condition_order": [],
    "adapters": {
      "preflight": "network.task.status",
      "execute": "mcp:get_task_result",
      "verify": "network.task.result",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "get_task_result"
      ],
      "gui_tools": [
        "get_task_result"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.task.cancel",
    "action_version": "1.0.0",
    "title_zh": "取消巡检",
    "description_zh": "取消本次只读巡检任务，再查询状态确认。",
    "scope": "network",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "none",
    "required_capability": "network.write",
    "required_permission": "mynet.network.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "task_id": {
          "type": "string",
          "description": "巡检任务号"
        }
      },
      "required": [
        "task_id"
      ]
    },
    "condition_order": [
      "task_id"
    ],
    "adapters": {
      "preflight": "network.task.status",
      "execute": "mcp:cancel_task",
      "verify": "network.task.status",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "cancel_task"
      ],
      "gui_tools": [
        "cancel_task"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.topology.get",
    "action_version": "1.0.0",
    "title_zh": "查看网络拓扑",
    "description_zh": "只读查看已管理设备与本机的连接、来源和观测时间。",
    "scope": "network",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "none",
    "required_capability": "network.read",
    "required_permission": "mynet.network.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "offset": {
          "type": "integer",
          "description": "分页偏移量"
        },
        "limit": {
          "type": "integer",
          "description": "单页条数"
        }
      }
    },
    "condition_order": [],
    "adapters": {
      "preflight": "network.topology.get",
      "execute": "mcp:get_network_topology",
      "verify": "network.topology.get",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "get_network_topology"
      ],
      "gui_tools": [
        "get_network_topology"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.connection.diagnose",
    "action_version": "1.0.0",
    "title_zh": "诊断设备连接",
    "description_zh": "指定 source_id（默认 local）和 destination_id，或按设备名选择，只读诊断设备间路径。",
    "scope": "network",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "node_id",
    "required_capability": "network.read",
    "required_permission": "mynet.network.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "source_id": {
          "type": "string",
          "description": "源设备 ID"
        },
        "destination_id": {
          "type": "string",
          "description": "目标设备 ID"
        },
        "source_name": {
          "type": "string",
          "description": "源设备名称"
        },
        "destination_name": {
          "type": "string",
          "description": "目标设备名称"
        },
        "task_id": {
          "type": "string",
          "description": "关联巡检任务号"
        }
      }
    },
    "condition_order": [
      "source_id",
      "destination_id"
    ],
    "adapters": {
      "preflight": "network.connection.diagnose",
      "execute": "mcp:diagnose_connection",
      "verify": "network.connection.diagnose",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "diagnose_connection"
      ],
      "gui_tools": [
        "diagnose_connection"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.history.get",
    "action_version": "1.0.0",
    "title_zh": "查看巡检历史",
    "description_zh": "读取本机脱敏巡检报告和通知，node_id 可查看同路径历史及基线（只读）。",
    "scope": "network",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "none",
    "required_capability": "network.read",
    "required_permission": "mynet.network.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "可选：按节点过滤"
        },
        "offset": {
          "type": "integer",
          "description": "分页偏移量"
        },
        "limit": {
          "type": "integer",
          "description": "单页条数"
        }
      }
    },
    "condition_order": [],
    "adapters": {
      "preflight": "network.history.get",
      "execute": "mcp:get_network_history",
      "verify": "network.history.get",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "get_network_history"
      ],
      "gui_tools": [
        "get_network_history"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.monitor.get",
    "action_version": "1.0.0",
    "title_zh": "查看定期巡检设置",
    "description_zh": "读取本机定期只读巡检策略与下次执行时间（只读分支）。",
    "scope": "network",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "local_device",
    "required_capability": "network.read",
    "required_permission": "mynet.network.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "network.monitor.get",
      "execute": "mcp:manage_network_monitor:read",
      "verify": "network.monitor.get",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_branches": [
        {
          "tool": "manage_network_monitor",
          "when": "read_only"
        }
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.monitor.configure",
    "action_version": "1.0.0",
    "title_zh": "定期巡检设置",
    "description_zh": "修改本机定期只读巡检开关、间隔与静默时间（写分支，需明确确认）。",
    "scope": "network",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "network.write",
    "required_permission": "mynet.network.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean",
          "description": "是否启用定期巡检"
        },
        "interval_minutes": {
          "type": "integer",
          "description": "巡检间隔（15..10080 分钟）"
        },
        "quiet_start": {
          "type": "integer",
          "description": "静默开始小时（0..23）"
        },
        "quiet_end": {
          "type": "integer",
          "description": "静默结束小时（0..23）"
        },
        "confirm": {
          "type": "boolean",
          "description": "确认修改开关"
        }
      }
    },
    "condition_order": [
      "enabled",
      "interval_minutes",
      "quiet_start",
      "quiet_end"
    ],
    "adapters": {
      "preflight": "network.monitor.get",
      "execute": "mcp:manage_network_monitor:write",
      "verify": "network.monitor.get",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "manage_network_monitor"
      ],
      "mcp_branches": [
        {
          "tool": "manage_network_monitor",
          "when": "has_enabled"
        }
      ],
      "gui_tools": [
        "manage_network_monitor"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.history.clear",
    "action_version": "1.0.0",
    "title_zh": "清理巡检历史",
    "description_zh": "仅在确认后删除本机脱敏巡检记录和通知（不可恢复）。",
    "scope": "network",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "network.write",
    "required_permission": "mynet.network.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "confirm": {
          "type": "boolean",
          "description": "确认删除开关"
        }
      }
    },
    "condition_order": [],
    "adapters": {
      "preflight": "network.history.get",
      "execute": "mcp:clear_network_history",
      "verify": "network.history.get",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "clear_network_history"
      ],
      "gui_tools": [
        "clear_network_history"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.operation.verify",
    "action_version": "1.0.0",
    "title_zh": "核验变更结果",
    "description_zh": "只读复测原目标，核对版本、身份或调优效果。",
    "scope": "network",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "none",
    "required_capability": "network.read",
    "required_permission": "mynet.network.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "operation_id": {
          "type": "string",
          "description": "操作号"
        },
        "receipt_only": {
          "type": "boolean",
          "description": "OpenWrt 仅查设备回执"
        },
        "target": {
          "type": "string",
          "description": "目标地址"
        },
        "port": {
          "type": "integer",
          "description": "SSH 端口"
        }
      },
      "required": [
        "operation_id"
      ]
    },
    "condition_order": [],
    "adapters": {
      "preflight": "network.operation.verify",
      "execute": "mcp:verify_operation",
      "verify": "network.operation.verify",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "verify_operation"
      ],
      "gui_tools": [
        "verify_operation"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "network.operation.rollback",
    "action_version": "1.0.0",
    "title_zh": "恢复变更",
    "description_zh": "核对当前状态与原快照后预览并恢复原变更（需再次确认）。",
    "scope": "network",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "none",
    "required_capability": "network.write",
    "required_permission": "mynet.network.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "operation_id": {
          "type": "string",
          "description": "原操作号"
        },
        "confirm": {
          "type": "boolean",
          "description": "确认恢复开关"
        }
      },
      "required": [
        "operation_id"
      ]
    },
    "condition_order": [
      "operation_id"
    ],
    "adapters": {
      "preflight": "network.operation.verify",
      "execute": "mcp:rollback_operation",
      "verify": "network.operation.verify",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "rollback_operation"
      ],
      "gui_tools": [
        "rollback_operation"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "help.kb.search_local",
    "action_version": "1.0.0",
    "title_zh": "查询排障知识",
    "description_zh": "在本机离线知识库和已保存的经验中搜索（只读）。",
    "scope": "help",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "none",
    "required_capability": "help.read",
    "required_permission": "mynet.help.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "query": {
          "type": "string",
          "description": "检索词"
        }
      },
      "required": [
        "query"
      ]
    },
    "condition_order": [],
    "adapters": {
      "preflight": "kb:local",
      "execute": "mcp:search_knowledge_base",
      "verify": "kb:local",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "search_knowledge_base"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "help.kb.search_public",
    "action_version": "1.0.0",
    "title_zh": "检索使用帮助知识库",
    "description_zh": "在本地同步的 MyNet 官方知识库（JSONL）中检索使用手册与排错指南（只读、离线可用）。",
    "scope": "help",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "none",
    "required_capability": "help.read",
    "required_permission": "mynet.help.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "query": {
          "type": "string",
          "description": "自然语言检索问题"
        },
        "top_k": {
          "type": "integer",
          "description": "返回条数（默认 5，上限 10）"
        }
      },
      "required": [
        "query"
      ]
    },
    "condition_order": [],
    "adapters": {
      "preflight": "kb:public",
      "execute": "gui:search_mynet_kb",
      "verify": "kb:public",
      "recovery": "none"
    },
    "legacy_mappings": {
      "gui_tools": [
        "search_mynet_kb"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "help.kb.contribute",
    "action_version": "1.0.0",
    "title_zh": "沉淀排障经验到知识库",
    "description_zh": "将排查并验证解决成功的故障/调优经验自动脱敏并沉淀到本机知识库。",
    "scope": "help",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "local_device",
    "required_capability": "local.write",
    "required_permission": "mynet.local.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "title": {
          "type": "string",
          "description": "经验标题"
        },
        "symptom": {
          "type": "string",
          "description": "故障现象"
        },
        "root_cause": {
          "type": "string",
          "description": "定位根因"
        },
        "solution": {
          "type": "string",
          "description": "生效修复/调优方案"
        },
        "environment": {
          "type": "string",
          "description": "环境概要"
        },
        "checks_performed": {
          "type": "array",
          "description": "取证步骤",
          "items": {
            "type": "string"
          }
        },
        "tuning_applied": {
          "type": "array",
          "description": "执行的调优动作",
          "items": {
            "type": "string"
          }
        },
        "verification_result": {
          "type": "string",
          "description": "修复后验证指标"
        },
        "tags": {
          "type": "array",
          "description": "标签",
          "items": {
            "type": "string"
          }
        },
        "related_kb": {
          "type": "array",
          "description": "关联官方文档",
          "items": {
            "type": "string"
          }
        },
        "anonymize_network": {
          "type": "boolean",
          "description": "是否匿名化 IP 与 SSH 地址"
        },
        "confirm": {
          "type": "boolean",
          "description": "确认落盘开关"
        }
      },
      "required": [
        "title",
        "symptom",
        "root_cause",
        "solution"
      ]
    },
    "condition_order": [
      "title",
      "symptom",
      "root_cause",
      "solution"
    ],
    "adapters": {
      "preflight": "kb.contribute.preview",
      "execute": "mcp:contribute_kb_case",
      "verify": "kb:local",
      "recovery": "manual_guide"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "contribute_kb_case"
      ],
      "gui_tools": [
        "contribute_kb_case"
      ],
      "proposal_kinds": [
        "contribute_kb_case"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.auth.status",
    "action_version": "1.0.0",
    "title_zh": "检查云端登录状态",
    "description_zh": "读取本机当前登录账号态（邮箱、user_id、tenant_id、token 有效期与脱敏预览，只读）。",
    "scope": "cloud",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "none",
    "required_capability": "cloud.read",
    "required_permission": "mynet.cloud.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "localapi:credential_status",
      "execute": "mcp:auth_status",
      "verify": "localapi:credential_status",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "auth_status"
      ],
      "gui_tools": [
        "auth_status"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.node.list",
    "action_version": "1.0.0",
    "title_zh": "查看云端节点列表",
    "description_zh": "通过本机 mynetd 中继查询当前账号下的节点列表（只读）。",
    "scope": "cloud",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.read",
    "required_permission": "mynet.cloud.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "cloud:/api/v1/nodes",
      "execute": "mcp:node_list",
      "verify": "cloud:/api/v1/nodes",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "node_list"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.nodes.summary",
    "action_version": "1.0.0",
    "title_zh": "查看云端节点列表",
    "description_zh": "查询当前账号在云端的节点精简摘要（只读且带缓存限流）。",
    "scope": "cloud",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.read",
    "required_permission": "mynet.cloud.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "cloud:/api/v1/nodes",
      "execute": "gui:get_cloud_nodes_summary",
      "verify": "cloud:/api/v1/nodes",
      "recovery": "none"
    },
    "legacy_mappings": {
      "gui_tools": [
        "get_cloud_nodes_summary"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.node.detail",
    "action_version": "1.0.0",
    "title_zh": "查看云端节点详情",
    "description_zh": "查询单个云端节点的精简运行态、按需互通对端白名单及 Proxy 出口状态（只读）。",
    "scope": "cloud",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "node_id",
    "required_capability": "cloud.read",
    "required_permission": "mynet.cloud.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "目标节点 ID"
        }
      },
      "required": [
        "node_id"
      ]
    },
    "condition_order": [],
    "adapters": {
      "preflight": "cloud:/api/v1/nodes/{id}",
      "execute": "gui:get_cloud_node_detail",
      "verify": "cloud:/api/v1/nodes/{id}",
      "recovery": "none"
    },
    "legacy_mappings": {
      "gui_tools": [
        "get_cloud_node_detail"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.connections.summary",
    "action_version": "1.0.0",
    "title_zh": "查看云端路由与待审批项",
    "description_zh": "查询当前云端路由/连接摘要与待审批请求数量（只读）。",
    "scope": "cloud",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.read",
    "required_permission": "mynet.cloud.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "cloud:/api/v1/route/data",
      "execute": "gui:get_cloud_connections_summary",
      "verify": "cloud:/api/v1/route/data",
      "recovery": "none"
    },
    "legacy_mappings": {
      "gui_tools": [
        "get_cloud_connections_summary"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.utc.summary",
    "action_version": "1.0.0",
    "title_zh": "查看云端加速与中转汇总",
    "description_zh": "查询当前账号云端 UTC 加速开关、用量进度与个人 UTC 中转精简状态（只读）。",
    "scope": "cloud",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.read",
    "required_permission": "mynet.cloud.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "cloud:/api/v1/utc/acceleration",
      "execute": "gui:get_cloud_utc_summary",
      "verify": "cloud:/api/v1/utc/acceleration",
      "recovery": "none"
    },
    "legacy_mappings": {
      "gui_tools": [
        "get_cloud_utc_summary"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.onboarding.status",
    "action_version": "1.0.0",
    "title_zh": "检查新手上手进度",
    "description_zh": "一次性检查用户当前的新手上手进度（只读，未登录时不触发云端请求）。",
    "scope": "cloud",
    "access": "read",
    "risk_level": "L1",
    "target_binding": "none",
    "required_capability": "cloud.read",
    "required_permission": "mynet.cloud.read",
    "confirmation_policy": "none",
    "param_schema": {
      "type": "object",
      "properties": {}
    },
    "condition_order": [],
    "adapters": {
      "preflight": "local.status.get",
      "execute": "gui:get_onboarding_status",
      "verify": "cloud:/api/v1/nodes",
      "recovery": "none"
    },
    "legacy_mappings": {
      "gui_tools": [
        "get_onboarding_status"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.node.create",
    "action_version": "1.0.0",
    "title_zh": "新建云端节点",
    "description_zh": "在后端创建新节点记录（POST /api/v1/nodes/quick-create）。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_name": {
          "type": "string",
          "description": "新节点名称（至少 3 个字符）"
        },
        "vpn_type": {
          "type": "string",
          "description": "VPN 类型（默认 gnb）",
          "enum": [
            "gnb",
            "wireguard"
          ]
        },
        "description": {
          "type": "string",
          "description": "可选节点备注"
        }
      },
      "required": [
        "node_name"
      ]
    },
    "condition_order": [
      "node_name",
      "vpn_type",
      "description"
    ],
    "adapters": {
      "preflight": "cloud.node.list",
      "execute": "mcp:node_create",
      "verify": "cloud.node.list",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "node_create"
      ],
      "proposal_kinds": [
        "create_node"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.node.rename",
    "action_version": "1.0.0",
    "title_zh": "重命名云端节点",
    "description_zh": "修改云端节点名称或备注信息。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "node_id",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "目标节点 ID"
        },
        "node_name": {
          "type": "string",
          "description": "新节点名称"
        },
        "description": {
          "type": "string",
          "description": "节点备注"
        }
      },
      "required": [
        "node_id"
      ]
    },
    "condition_order": [
      "node_id",
      "node_name"
    ],
    "adapters": {
      "preflight": "cloud.node.detail",
      "execute": "cloudapi:PUT /api/v1/nodes/{id}",
      "verify": "cloud.node.detail",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "rename_node"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.node.update_status",
    "action_version": "1.0.0",
    "title_zh": "更新云端节点状态",
    "description_zh": "启用或停用云端节点状态。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "node_id",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "目标节点 ID"
        },
        "status": {
          "type": "integer",
          "description": "目标状态码"
        }
      },
      "required": [
        "node_id",
        "status"
      ]
    },
    "condition_order": [
      "node_id",
      "status"
    ],
    "adapters": {
      "preflight": "cloud.node.detail",
      "execute": "cloudapi:PATCH /api/v1/nodes/{id}/status",
      "verify": "cloud.node.detail",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "update_node_status"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.node.update_auto_mesh",
    "action_version": "1.0.0",
    "title_zh": "更新节点自动互通策略",
    "description_zh": "切换云端节点的 auto_mesh 全网互通或按需触达模式。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "node_id",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "目标节点 ID"
        },
        "auto_mesh": {
          "type": "boolean",
          "description": "是否默认全网互通"
        }
      },
      "required": [
        "node_id",
        "auto_mesh"
      ]
    },
    "condition_order": [
      "node_id",
      "auto_mesh"
    ],
    "adapters": {
      "preflight": "cloud.node.detail",
      "execute": "cloudapi:PUT /api/v1/nodes/{id}",
      "verify": "cloud.node.detail",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "update_auto_mesh"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.node.update_mesh_peers",
    "action_version": "1.0.0",
    "title_zh": "更新节点按需互通白名单",
    "description_zh": "更新云端节点的按需互通对端节点白名单。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "node_id",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "目标节点 ID"
        },
        "peer_node_ids": {
          "type": "array",
          "description": "对端节点 ID 列表",
          "items": {
            "type": "string"
          }
        }
      },
      "required": [
        "node_id",
        "peer_node_ids"
      ]
    },
    "condition_order": [
      "node_id",
      "peer_node_ids"
    ],
    "adapters": {
      "preflight": "cloud.node.detail",
      "execute": "cloudapi:PUT /api/v1/nodes/{id}/mesh-peers",
      "verify": "cloud.node.detail",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "update_mesh_peers"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.node.issue_claim_token",
    "action_version": "1.0.0",
    "title_zh": "签发一次性认领凭证",
    "description_zh": "为指定节点签发一次性设备绑定凭证（claim_token 仅走受保护展示通道，禁止进入模型上下文）。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "node_id",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "要绑定的节点 ID"
        }
      },
      "required": [
        "node_id"
      ]
    },
    "condition_order": [
      "node_id"
    ],
    "adapters": {
      "preflight": "cloud.node.detail",
      "execute": "mcp:node_issue_claim_token",
      "verify": "cloud.node.detail",
      "recovery": "none"
    },
    "legacy_mappings": {
      "mcp_tools": [
        "node_issue_claim_token"
      ]
    },
    "sensitive_output_fields": [
      "claim_token"
    ]
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.node.create_claim_token",
    "action_version": "1.0.0",
    "title_zh": "签发一次性认领凭证",
    "description_zh": "为指定云端节点签发一次性认领命令（claim_token 仅走受保护展示通道）。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "node_id",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "目标节点 ID"
        }
      },
      "required": [
        "node_id"
      ]
    },
    "condition_order": [
      "node_id"
    ],
    "adapters": {
      "preflight": "cloud.node.detail",
      "execute": "cloudapi:POST /api/v1/nodes/{id}/claim-token",
      "verify": "cloud.node.detail",
      "recovery": "none"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "create_claim_token"
      ]
    },
    "sensitive_output_fields": [
      "claim_token"
    ]
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.node.publish_bundle",
    "action_version": "1.0.0",
    "title_zh": "重新发布节点配置包",
    "description_zh": "为指定云端节点重新生成并发布最新配置包（Bundle）。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "node_id",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "目标节点 ID"
        }
      },
      "required": [
        "node_id"
      ]
    },
    "condition_order": [
      "node_id"
    ],
    "adapters": {
      "preflight": "cloud.node.detail",
      "execute": "cloudapi:POST /api/v1/nodes/{id}/bundle/publish",
      "verify": "cloud.node.detail",
      "recovery": "none"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "publish_node_bundle"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.node.delete",
    "action_version": "1.0.0",
    "title_zh": "删除云端节点",
    "description_zh": "永久删除指定云端节点（不可恢复）。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "node_id",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "目标节点 ID"
        }
      },
      "required": [
        "node_id"
      ]
    },
    "condition_order": [
      "node_id"
    ],
    "adapters": {
      "preflight": "cloud.node.detail",
      "execute": "cloudapi:DELETE /api/v1/nodes/{id}",
      "verify": "cloud.node.list",
      "recovery": "none"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "delete_node"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.route.send_request",
    "action_version": "1.0.0",
    "title_zh": "发送路由连接申请",
    "description_zh": "向好友节点发送路由连接申请。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "source_node_id": {
          "type": "integer",
          "description": "源节点 ID"
        },
        "target_node_id": {
          "type": "integer",
          "description": "目标节点 ID"
        },
        "target_user_id": {
          "type": "integer",
          "description": "目标用户 ID"
        },
        "vpn_type": {
          "type": "string",
          "description": "VPN 类型"
        },
        "message": {
          "type": "string",
          "description": "申请留言"
        }
      },
      "required": [
        "source_node_id",
        "target_node_id",
        "target_user_id"
      ]
    },
    "condition_order": [
      "source_node_id",
      "target_node_id",
      "target_user_id"
    ],
    "adapters": {
      "preflight": "cloud.connections.summary",
      "execute": "cloudapi:POST /api/v1/route/send-request",
      "verify": "cloud.connections.summary",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "send_route_request"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.route.approve_request",
    "action_version": "1.0.0",
    "title_zh": "批准路由连接请求",
    "description_zh": "批准收到的好友路由连接申请并下发拓扑配置。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "request_id": {
          "type": "string",
          "description": "申请单号"
        },
        "response_message": {
          "type": "string",
          "description": "回复留言"
        }
      },
      "required": [
        "request_id"
      ]
    },
    "condition_order": [
      "request_id"
    ],
    "adapters": {
      "preflight": "cloud.connections.summary",
      "execute": "cloudapi:POST /api/v1/route/accept-request/{id}",
      "verify": "cloud.connections.summary",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "approve_route_request"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.route.reject_request",
    "action_version": "1.0.0",
    "title_zh": "拒绝路由连接请求",
    "description_zh": "拒绝收到的好友路由连接申请。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "request_id": {
          "type": "string",
          "description": "申请单号"
        },
        "response_message": {
          "type": "string",
          "description": "拒绝原因"
        },
        "reason": {
          "type": "string",
          "description": "拒绝原因"
        }
      },
      "required": [
        "request_id"
      ]
    },
    "condition_order": [
      "request_id"
    ],
    "adapters": {
      "preflight": "cloud.connections.summary",
      "execute": "cloudapi:POST /api/v1/route/reject-request/{id}",
      "verify": "cloud.connections.summary",
      "recovery": "none"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "reject_route_request"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.route.delete",
    "action_version": "1.0.0",
    "title_zh": "删除路由",
    "description_zh": "删除指定云端路由连接。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "route_id": {
          "type": "string",
          "description": "路由 ID"
        }
      },
      "required": [
        "route_id"
      ]
    },
    "condition_order": [
      "route_id"
    ],
    "adapters": {
      "preflight": "cloud.connections.summary",
      "execute": "cloudapi:DELETE /api/v1/route/{id}",
      "verify": "cloud.connections.summary",
      "recovery": "none"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "delete_route"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.service.create",
    "action_version": "1.0.0",
    "title_zh": "发布内网服务",
    "description_zh": "在云端发布内网服务记录。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "service_name": {
          "type": "string",
          "description": "服务名称"
        },
        "service_type": {
          "type": "string",
          "description": "服务类型"
        },
        "service_address": {
          "type": "string",
          "description": "服务地址"
        },
        "service_port": {
          "type": "integer",
          "description": "服务端口"
        },
        "service_protocol": {
          "type": "string",
          "description": "协议"
        },
        "service_description": {
          "type": "string",
          "description": "服务说明"
        }
      },
      "required": [
        "service_name",
        "service_address",
        "service_port"
      ]
    },
    "condition_order": [
      "service_name",
      "service_address",
      "service_port"
    ],
    "adapters": {
      "preflight": "cloud.connections.summary",
      "execute": "cloudapi:POST /api/v1/services/create",
      "verify": "cloud.connections.summary",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "create_service"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.service.delete",
    "action_version": "1.0.0",
    "title_zh": "删除内网服务",
    "description_zh": "删除指定云端内网服务。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "service_id": {
          "type": "string",
          "description": "服务 ID"
        }
      },
      "required": [
        "service_id"
      ]
    },
    "condition_order": [
      "service_id"
    ],
    "adapters": {
      "preflight": "cloud.connections.summary",
      "execute": "cloudapi:DELETE /api/v1/services/delete/{id}",
      "verify": "cloud.connections.summary",
      "recovery": "none"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "delete_service"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.service.share_with_friends",
    "action_version": "1.0.0",
    "title_zh": "分享服务给好友",
    "description_zh": "将指定内网服务分享给好友列表。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "service_id": {
          "type": "string",
          "description": "服务 ID"
        },
        "friend_ids": {
          "type": "array",
          "description": "好友用户 ID 列表",
          "items": {
            "type": "integer"
          }
        }
      },
      "required": [
        "service_id",
        "friend_ids"
      ]
    },
    "condition_order": [
      "service_id",
      "friend_ids"
    ],
    "adapters": {
      "preflight": "cloud.connections.summary",
      "execute": "cloudapi:POST /api/v1/services/share/{id}",
      "verify": "cloud.connections.summary",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "share_service_with_friends"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.proxy_exit.update",
    "action_version": "1.0.0",
    "title_zh": "更新域名加速出口白名单",
    "description_zh": "更新节点域名加速出口模式（仅支持 self_only 或 friends，禁止公开共享）。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "node_id",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "出口节点 ID"
        },
        "mode": {
          "type": "string",
          "description": "出口模式",
          "enum": [
            "self_only",
            "friends"
          ]
        },
        "friend_ids": {
          "type": "array",
          "description": "授权好友 ID 列表",
          "items": {
            "type": "integer"
          }
        },
        "risk_ack_version": {
          "type": "string",
          "description": "风险确认版本"
        }
      },
      "required": [
        "node_id",
        "mode"
      ]
    },
    "condition_order": [
      "node_id",
      "mode",
      "friend_ids"
    ],
    "adapters": {
      "preflight": "cloud.node.detail",
      "execute": "cloudapi:PUT /api/v1/nodes/{id}/proxy-exit",
      "verify": "cloud.node.detail",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "update_proxy_exit"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.proxy_exit.revoke",
    "action_version": "1.0.0",
    "title_zh": "撤销域名加速出口许可",
    "description_zh": "撤销指定节点的全部代理出口许可。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "node_id",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "出口节点 ID"
        }
      },
      "required": [
        "node_id"
      ]
    },
    "condition_order": [
      "node_id"
    ],
    "adapters": {
      "preflight": "cloud.node.detail",
      "execute": "cloudapi:DELETE /api/v1/nodes/{id}/proxy-exit",
      "verify": "cloud.node.detail",
      "recovery": "none"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "revoke_proxy_exit"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.friend.approve_request",
    "action_version": "1.0.0",
    "title_zh": "同意好友申请",
    "description_zh": "同意收到的好友申请。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "request_id": {
          "type": "integer",
          "description": "好友申请 ID"
        }
      },
      "required": [
        "request_id"
      ]
    },
    "condition_order": [
      "request_id"
    ],
    "adapters": {
      "preflight": "cloud.connections.summary",
      "execute": "cloudapi:POST /api/v1/social/friend-request/accept",
      "verify": "cloud.connections.summary",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "approve_friend_request"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.friend.reject_request",
    "action_version": "1.0.0",
    "title_zh": "拒绝好友申请",
    "description_zh": "拒绝收到的好友申请。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "request_id": {
          "type": "integer",
          "description": "好友申请 ID"
        }
      },
      "required": [
        "request_id"
      ]
    },
    "condition_order": [
      "request_id"
    ],
    "adapters": {
      "preflight": "cloud.connections.summary",
      "execute": "cloudapi:POST /api/v1/social/friend-request/reject",
      "verify": "cloud.connections.summary",
      "recovery": "none"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "reject_friend_request"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.friend.remove",
    "action_version": "1.0.0",
    "title_zh": "解除好友关系",
    "description_zh": "解除与指定用户的好友关系。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "friend_user_id": {
          "type": "integer",
          "description": "好友用户 ID"
        }
      },
      "required": [
        "friend_user_id"
      ]
    },
    "condition_order": [
      "friend_user_id"
    ],
    "adapters": {
      "preflight": "cloud.connections.summary",
      "execute": "cloudapi:POST /api/v1/social/friend/remove",
      "verify": "cloud.connections.summary",
      "recovery": "none"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "remove_friend"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.ip_pool.allocate",
    "action_version": "1.0.0",
    "title_zh": "申请 IP 资源段",
    "description_zh": "在当前网络区申请新的 IP 资源段。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "group_count": {
          "type": "integer",
          "description": "申请组数"
        },
        "prefer_continuous": {
          "type": "boolean",
          "description": "是否优先连续网段"
        }
      }
    },
    "condition_order": [
      "group_count",
      "prefer_continuous"
    ],
    "adapters": {
      "preflight": "cloud.onboarding.status",
      "execute": "cloudapi:POST /api/v1/ippools",
      "verify": "cloud.onboarding.status",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "allocate_ip_pool"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.ip_pool.release",
    "action_version": "1.0.0",
    "title_zh": "释放 IP 资源段",
    "description_zh": "释放指定序号的 IP 资源段。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "sequence": {
          "type": "integer",
          "description": "资源段序号"
        }
      },
      "required": [
        "sequence"
      ]
    },
    "condition_order": [
      "sequence"
    ],
    "adapters": {
      "preflight": "cloud.onboarding.status",
      "execute": "cloudapi:DELETE /api/v1/ippools/{sequence}",
      "verify": "cloud.onboarding.status",
      "recovery": "none"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "release_ip_pool"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.tenant.switch",
    "action_version": "1.0.0",
    "title_zh": "切换活动网络区",
    "description_zh": "切换当前登录账号的活动租户/网络区。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "expanded_impact",
    "param_schema": {
      "type": "object",
      "properties": {
        "tenant_id": {
          "type": "integer",
          "description": "目标租户 ID"
        },
        "tenant_name": {
          "type": "string",
          "description": "目标租户名称"
        }
      },
      "required": [
        "tenant_id"
      ]
    },
    "condition_order": [
      "tenant_id"
    ],
    "adapters": {
      "preflight": "cloud.auth.status",
      "execute": "cloudapi:POST /api/v1/user/tenants/switch",
      "verify": "cloud.auth.status",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "switch_tenant"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.utc_relay.update",
    "action_version": "1.0.0",
    "title_zh": "更新个人加密中转配置",
    "description_zh": "更新个人 UTC 加密中转 Edge 的开关、可见范围、带宽或配对上限。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L2",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "inline",
    "param_schema": {
      "type": "object",
      "properties": {
        "edge_id": {
          "type": "integer",
          "description": "Edge ID"
        },
        "enabled": {
          "type": "boolean",
          "description": "是否启用"
        },
        "visibility": {
          "type": "string",
          "description": "可见范围",
          "enum": [
            "private",
            "friends",
            "public"
          ]
        },
        "bandwidth_mbps": {
          "type": "integer",
          "description": "带宽上限 Mbps"
        },
        "max_pairs": {
          "type": "integer",
          "description": "最大配对数"
        }
      },
      "required": [
        "edge_id"
      ]
    },
    "condition_order": [
      "edge_id",
      "enabled",
      "visibility"
    ],
    "adapters": {
      "preflight": "cloud.utc.summary",
      "execute": "cloudapi:PATCH /api/v1/utc/personal-relays/{edge_id}",
      "verify": "cloud.utc.summary",
      "recovery": "compensating_action"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "update_personal_relay"
      ]
    }
  },
  {
    "schema_version": "1.0.0",
    "action_id": "cloud.utc_relay.delete",
    "action_version": "1.0.0",
    "title_zh": "撤销个人加密中转",
    "description_zh": "撤销并下线指定个人 UTC 加密中转 Edge。",
    "scope": "cloud",
    "access": "write",
    "risk_level": "L3",
    "target_binding": "tenant_resource",
    "required_capability": "cloud.write",
    "required_permission": "mynet.cloud.write",
    "confirmation_policy": "explicit_danger",
    "param_schema": {
      "type": "object",
      "properties": {
        "edge_id": {
          "type": "integer",
          "description": "Edge ID"
        }
      },
      "required": [
        "edge_id"
      ]
    },
    "condition_order": [
      "edge_id"
    ],
    "adapters": {
      "preflight": "cloud.utc.summary",
      "execute": "cloudapi:DELETE /api/v1/utc/personal-relays/{edge_id}",
      "verify": "cloud.utc.summary",
      "recovery": "none"
    },
    "legacy_mappings": {
      "proposal_kinds": [
        "delete_personal_relay"
      ]
    }
  }
] as ActionDefinition[],
}

const ACTION_BY_ID = new Map<string, ActionDefinition>()
const ACTION_BY_MCP_TOOL = new Map<string, ActionDefinition>()
const ACTION_BY_GUI_TOOL = new Map<string, ActionDefinition>()
const ACTION_BY_PROPOSAL_KIND = new Map<string, ActionDefinition>()
const ACTION_BY_REPAIR_ID = new Map<string, ActionDefinition>()

for (const act of ACTION_REGISTRY.actions) {
  ACTION_BY_ID.set(act.action_id, act)
  const legacy = act.legacy_mappings
  for (const tool of legacy.mcp_tools ?? []) {
    const existing = ACTION_BY_MCP_TOOL.get(tool)
    if (!existing || (existing.access === 'read' && act.access === 'write')) {
      ACTION_BY_MCP_TOOL.set(tool, act)
    }
  }
  for (const br of legacy.mcp_branches ?? []) {
    const existing = ACTION_BY_MCP_TOOL.get(br.tool)
    if (!existing || (existing.access === 'read' && act.access === 'write')) {
      ACTION_BY_MCP_TOOL.set(br.tool, act)
    }
  }
  for (const tool of legacy.gui_tools ?? []) {
    ACTION_BY_GUI_TOOL.set(tool, act)
  }
  for (const pk of legacy.proposal_kinds ?? []) {
    ACTION_BY_PROPOSAL_KIND.set(pk, act)
  }
  for (const ra of legacy.repair_actions ?? []) {
    ACTION_BY_REPAIR_ID.set(ra, act)
  }
}

export function getActionDefinition(actionId: string): ActionDefinition | null {
  return ACTION_BY_ID.get(String(actionId ?? '').trim()) ?? null
}

export function resolveProposalKindAction(kind: string): ActionDefinition | null {
  return ACTION_BY_PROPOSAL_KIND.get(String(kind ?? '').trim()) ?? null
}

export function resolveRepairActionDefinition(repairId: string): ActionDefinition | null {
  return ACTION_BY_REPAIR_ID.get(String(repairId ?? '').trim()) ?? null
}

export function getActionTitleZH(nameOrActionId: string): string | undefined {
  const key = String(nameOrActionId ?? '').trim()
  return (
    ACTION_BY_ID.get(key)?.title_zh ??
    ACTION_BY_MCP_TOOL.get(key)?.title_zh ??
    ACTION_BY_GUI_TOOL.get(key)?.title_zh ??
    ACTION_BY_PROPOSAL_KIND.get(key)?.title_zh ??
    ACTION_BY_REPAIR_ID.get(key)?.title_zh
  )
}

export function getActionRiskLevel(nameOrActionId: string): 'normal' | 'danger' {
  const key = String(nameOrActionId ?? '').trim()
  const def =
    ACTION_BY_ID.get(key) ??
    ACTION_BY_MCP_TOOL.get(key) ??
    ACTION_BY_GUI_TOOL.get(key) ??
    ACTION_BY_PROPOSAL_KIND.get(key) ??
    ACTION_BY_REPAIR_ID.get(key)
  if (!def) return 'danger'
  return def.risk_level === 'L3' || def.confirmation_policy === 'explicit_danger' ? 'danger' : 'normal'
}

export function isMutatingAction(actionId: string): boolean {
  const def = getActionDefinition(actionId)
  return def ? def.access === 'write' || def.access === 'hybrid' : false
}

export function isMutatingLegacyTool(name: string, args?: Record<string, unknown>): boolean {
  const resolved = resolveLegacyToolAction(name, args)
  return resolved ? resolved.isMutating : false
}

export function resolveLegacyToolAction(
  name: string,
  rawArgs?: Record<string, unknown>,
): ResolvedGuiAction | null {
  const key = String(name ?? '').trim()
  if (!key) return null
  const args: Record<string, unknown> = rawArgs ? { ...rawArgs } : {}

  // 1. 旧 MCP 工具名或旧 GUI 工具名
  const legacyDef = ACTION_BY_MCP_TOOL.get(key) ?? ACTION_BY_GUI_TOOL.get(key)
  if (legacyDef) {
    if (key === 'mynet_manage_exit_domains') {
      const branch = String(args.action ?? '').trim().toLowerCase()
      if (branch === 'list') {
        const readDef = ACTION_BY_ID.get('local.accel.domains.list')!
        return { action: readDef, toolName: key, access: 'read', isMutating: false, args }
      }
      if (branch === 'add' || branch === 'remove') {
        const writeDef = ACTION_BY_ID.get('local.accel.domains.manage')!
        return { action: writeDef, toolName: key, access: 'write', isMutating: true, args }
      }
      return null
    }
    if (key === 'manage_network_monitor') {
      if ('enabled' in args) {
        const writeDef = ACTION_BY_ID.get('network.monitor.configure')!
        return { action: writeDef, toolName: key, access: 'write', isMutating: true, args }
      }
      const readDef = ACTION_BY_ID.get('network.monitor.get')!
      return { action: readDef, toolName: key, access: 'read', isMutating: false, args }
    }
    const isMutating = legacyDef.access === 'write' || legacyDef.access === 'hybrid'
    return { action: legacyDef, toolName: key, access: legacyDef.access, isMutating, args }
  }

  // 2. 规范 action_id 直接解析
  const canonicalDef = ACTION_BY_ID.get(key)
  if (!canonicalDef) return null

  if (canonicalDef.action_id === 'local.accel.domains.list') {
    args.action = 'list'
    return { action: canonicalDef, toolName: 'mynet_manage_exit_domains', access: 'read', isMutating: false, args }
  }
  if (canonicalDef.action_id === 'local.accel.domains.manage') {
    const branch = String(args.action ?? '').trim().toLowerCase()
    if (branch !== 'add' && branch !== 'remove') return null
    args.action = branch
    return { action: canonicalDef, toolName: 'mynet_manage_exit_domains', access: 'write', isMutating: true, args }
  }
  if (canonicalDef.action_id === 'network.monitor.get') {
    if ('enabled' in args) return null
    return { action: canonicalDef, toolName: 'manage_network_monitor', access: 'read', isMutating: false, args }
  }
  if (canonicalDef.action_id === 'network.monitor.configure') {
    if (!('enabled' in args)) return null
    return { action: canonicalDef, toolName: 'manage_network_monitor', access: 'write', isMutating: true, args }
  }

  const repairMap: Record<string, string> = {
    'local.repair.check': 'check',
    'local.repair.parity': 'parity',
    'local.repair.status': 'status',
    'local.repair.apply_config': 'apply-config',
    'local.repair.refresh_routes': 'refresh-routes',
    'local.repair.restart_gnb': 'restart-gnb',
    'local.repair.restart_wireguard': 'restart-wireguard',
  }
  if (canonicalDef.action_id in repairMap) {
    const repairId = repairMap[canonicalDef.action_id]!
    if (canonicalDef.access === 'read') {
      const readTool =
        repairId === 'check'
          ? 'run_local_check'
          : repairId === 'parity'
            ? 'run_local_parity'
            : 'get_local_status'
      return { action: canonicalDef, toolName: readTool, access: 'read', isMutating: false, args }
    }
    args.action_id = repairId
    return { action: canonicalDef, toolName: 'run_local_repair', access: 'write', isMutating: true, args }
  }

  const targetTool =
    canonicalDef.legacy_mappings.mcp_tools?.[0] ??
    canonicalDef.legacy_mappings.gui_tools?.[0] ??
    null
  if (!targetTool) return null

  const isMutating = canonicalDef.access === 'write' || canonicalDef.access === 'hybrid'
  return { action: canonicalDef, toolName: targetTool, access: canonicalDef.access, isMutating, args }
}

export function projectMcpToolsFromRegistry(
  mcpTools: ReadonlyArray<McpToolProjectionInput>,
): {
  tools: ProjectedMcpTool[]
  rejected: Array<{ name: string; reason: string }>
} {
  const tools: ProjectedMcpTool[] = []
  const rejected: Array<{ name: string; reason: string }> = []

  for (const raw of mcpTools) {
    const name = String(raw?.name ?? '').trim()
    if (!name) {
      rejected.push({ name: '', reason: 'empty_tool_name' })
      continue
    }
    const def = ACTION_BY_MCP_TOOL.get(name)
    if (!def) {
      rejected.push({ name, reason: 'unknown_action' })
      continue
    }
    const expectedAccess: ActionAccess =
      name === 'mynet_manage_exit_domains' || name === 'manage_network_monitor'
        ? 'hybrid'
        : def.access
    if (raw.access && raw.access !== expectedAccess) {
      rejected.push({ name, reason: `access_mismatch:${raw.access}!=${expectedAccess}` })
      continue
    }
    if (raw.action_id && raw.action_id !== def.action_id) {
      rejected.push({ name, reason: `action_id_mismatch:${raw.action_id}!=${def.action_id}` })
      continue
    }
    tools.push({
      name,
      title: def.title_zh,
      ...(raw.description !== undefined ? { description: raw.description } : {}),
      ...(raw.inputSchema !== undefined ? { inputSchema: raw.inputSchema } : {}),
      action_id: def.action_id,
      access: expectedAccess,
      risk_level: def.risk_level,
      confirmation_policy: def.confirmation_policy,
      scope: def.scope,
      target_binding: def.target_binding,
    })
  }

  return { tools, rejected }
}

// ── 四对象运行时校验（拒绝未知 schema_version 与结构违规）──

const ACTION_ID_RE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/
const SEMVER_RE = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$/
const SHA256_RE = /^[0-9a-f]{64}$/
const RFC3339_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]+)?(?:Z|[+-][0-9]{2}:[0-9]{2})$/

const SESSION_SCOPES = new Set<SessionScope>(['local', 'device', 'network', 'help'])
const SESSION_PROVIDERS = new Set<SessionProvider>(['basic', 'byo', 'official', 'external_mcp'])
const ACTION_SCOPES = new Set<ActionScope>(['local', 'remote', 'cloud', 'network', 'help'])
const ACTION_ACCESSES = new Set<ActionAccess>(['read', 'write', 'hybrid'])
const ACTION_RISKS = new Set<ActionRiskLevel>(['L1', 'L2', 'L3'])
const TARGET_BINDINGS = new Set<ActionTargetBinding>([
  'none',
  'local_device',
  'node_id',
  'ssh_host_fingerprint',
  'tenant_resource',
])
const CONFIRM_POLICIES = new Set<ActionConfirmationPolicy>([
  'none',
  'inline',
  'expanded_impact',
  'explicit_danger',
])
const RECOVERY_MODES = new Set<ActionRecoveryMode>([
  'none',
  'rollback_operation',
  'compensating_action',
  'manual_guide',
])
const STEP_KINDS = new Set<InteractionStepKind>(['question', 'preview', 'progress', 'result', 'recovery'])
const NEXT_ACTIONS = new Set<InteractionNextAction>(['submit', 'back', 'modify', 'cancel'])
const OP_STATES = new Set<OperationState>([
  'draft',
  'needs_input',
  'preflight_ok',
  'awaiting_confirm',
  'running',
  'verifying',
  'succeeded',
  'partial',
  'failed',
  'unknown',
  'cancelled',
  'expired',
  'rolled_back',
])
const NONCE_REQUIRED_STATES = new Set<OperationState>([
  'running',
  'verifying',
  'succeeded',
  'partial',
  'rolled_back',
])

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v))
}

export function validateAssistantSession(input: unknown): ValidationResult {
  const errors: string[] = []
  if (!isPlainObject(input)) return { valid: false, errors: ['session must be an object'] }
  if (input.schema_version !== ACTION_SCHEMA_VERSION) {
    errors.push(`unsupported schema_version: ${String(input.schema_version)}`)
  }
  for (const key of ['actor_id', 'tenant_id', 'network_id', 'device_id', 'session_id']) {
    if (typeof input[key] !== 'string' || !input[key].trim()) errors.push(`${key} is required`)
  }
  if (!SESSION_SCOPES.has(input.scope as SessionScope)) errors.push(`invalid scope: ${String(input.scope)}`)
  if (!SESSION_PROVIDERS.has(input.provider as SessionProvider)) errors.push(`invalid provider: ${String(input.provider)}`)
  if (input.upstream_conversation_id !== null && typeof input.upstream_conversation_id !== 'string') {
    errors.push('upstream_conversation_id must be string or null')
  }
  if (typeof input.context_revision !== 'number' || !Number.isInteger(input.context_revision) || input.context_revision < 0) {
    errors.push('context_revision must be non-negative integer')
  }
  if (input.draft !== null && !isPlainObject(input.draft)) errors.push('draft must be object or null')
  if (!Array.isArray(input.task_refs) || input.task_refs.some((r) => typeof r !== 'string' || !r.trim())) {
    errors.push('task_refs must be string[]')
  }
  return { valid: errors.length === 0, errors }
}

export function validateActionDefinition(input: unknown): ValidationResult {
  const errors: string[] = []
  if (!isPlainObject(input)) return { valid: false, errors: ['action definition must be an object'] }
  if (input.schema_version !== ACTION_SCHEMA_VERSION) {
    errors.push(`unsupported schema_version: ${String(input.schema_version)}`)
  }
  if (typeof input.action_id !== 'string' || !ACTION_ID_RE.test(input.action_id)) {
    errors.push(`invalid action_id: ${String(input.action_id)}`)
  }
  if (typeof input.action_version !== 'string' || !SEMVER_RE.test(input.action_version)) {
    errors.push(`invalid action_version: ${String(input.action_version)}`)
  }
  if (typeof input.title_zh !== 'string' || !input.title_zh.trim()) errors.push('title_zh is required')
  if (typeof input.description_zh !== 'string' || !input.description_zh.trim()) errors.push('description_zh is required')
  if (!ACTION_SCOPES.has(input.scope as ActionScope)) errors.push(`invalid scope: ${String(input.scope)}`)
  if (!ACTION_ACCESSES.has(input.access as ActionAccess)) errors.push(`invalid access: ${String(input.access)}`)
  if (!ACTION_RISKS.has(input.risk_level as ActionRiskLevel)) errors.push(`invalid risk_level: ${String(input.risk_level)}`)
  if (!TARGET_BINDINGS.has(input.target_binding as ActionTargetBinding)) {
    errors.push(`invalid target_binding: ${String(input.target_binding)}`)
  }
  if (!CONFIRM_POLICIES.has(input.confirmation_policy as ActionConfirmationPolicy)) {
    errors.push(`invalid confirmation_policy: ${String(input.confirmation_policy)}`)
  }
  if (input.access === 'read' && input.confirmation_policy !== 'none') {
    errors.push('read action must have confirmation_policy=none')
  }
  if (input.access === 'read' && input.risk_level !== 'L1') {
    errors.push('read action must have risk_level=L1')
  }
  if ((input.access === 'write' || input.access === 'hybrid') && input.confirmation_policy === 'none') {
    errors.push('write/hybrid action must not have confirmation_policy=none')
  }
  if (!isPlainObject(input.param_schema) || input.param_schema.type !== 'object' || !isPlainObject(input.param_schema.properties)) {
    errors.push('param_schema must be an object schema with properties')
  } else if (Array.isArray(input.condition_order)) {
    const props = input.param_schema.properties
    for (const f of input.condition_order) {
      if (typeof f !== 'string' || !(f in props)) {
        errors.push(`condition_order field not in param_schema.properties: ${String(f)}`)
      }
    }
  }
  if (!Array.isArray(input.condition_order)) errors.push('condition_order must be an array')
  if (!isPlainObject(input.adapters)) {
    errors.push('adapters is required')
  } else {
    for (const k of ['preflight', 'execute', 'verify']) {
      if (typeof input.adapters[k] !== 'string' || !input.adapters[k].trim()) errors.push(`adapters.${k} is required`)
    }
    if (!RECOVERY_MODES.has(input.adapters.recovery as ActionRecoveryMode)) {
      errors.push(`invalid adapters.recovery: ${String(input.adapters.recovery)}`)
    }
  }
  if (!isPlainObject(input.legacy_mappings)) errors.push('legacy_mappings is required')
  return { valid: errors.length === 0, errors }
}

export function validateInteractionStep(input: unknown): ValidationResult {
  const errors: string[] = []
  if (!isPlainObject(input)) return { valid: false, errors: ['interaction step must be an object'] }
  if (input.schema_version !== ACTION_SCHEMA_VERSION) {
    errors.push(`unsupported schema_version: ${String(input.schema_version)}`)
  }
  if (typeof input.step_id !== 'string' || !input.step_id.trim()) errors.push('step_id is required')
  if (typeof input.revision !== 'number' || !Number.isInteger(input.revision) || input.revision < 1) {
    errors.push('revision must be integer >= 1')
  }
  if (!STEP_KINDS.has(input.kind as InteractionStepKind)) errors.push(`invalid kind: ${String(input.kind)}`)
  if (Array.isArray(input.field)) {
    errors.push('field must be a single field name or null; multi-field arrays are forbidden')
  } else if (input.kind === 'question' && (typeof input.field !== 'string' || !input.field.trim())) {
    errors.push('question step requires a single non-empty field name')
  } else if (input.field !== null && typeof input.field !== 'string') {
    errors.push('field must be string or null')
  }
  if (typeof input.purpose_zh !== 'string' || !input.purpose_zh.trim()) errors.push('purpose_zh is required')
  if (typeof input.consequence_zh !== 'string' || !input.consequence_zh.trim()) errors.push('consequence_zh is required')
  if (!Array.isArray(input.options)) errors.push('options must be an array')
  if (!isPlainObject(input.constraints)) errors.push('constraints must be an object')
  if (input.selected_summary !== null && typeof input.selected_summary !== 'string') {
    errors.push('selected_summary must be string or null')
  }
  if (
    !Array.isArray(input.allowed_next) ||
    input.allowed_next.length === 0 ||
    input.allowed_next.some((a) => !NEXT_ACTIONS.has(a as InteractionNextAction))
  ) {
    errors.push('allowed_next must be a non-empty array of valid next actions')
  }
  return { valid: errors.length === 0, errors }
}

export function validateOperation(input: unknown): ValidationResult {
  const errors: string[] = []
  if (!isPlainObject(input)) return { valid: false, errors: ['operation must be an object'] }
  if (input.schema_version !== ACTION_SCHEMA_VERSION) {
    errors.push(`unsupported schema_version: ${String(input.schema_version)}`)
  }
  for (const key of ['operation_id', 'actor_id', 'session_id', 'idempotency_key']) {
    if (typeof input[key] !== 'string' || !input[key].trim()) errors.push(`${key} is required`)
  }
  if (typeof input.revision !== 'number' || !Number.isInteger(input.revision) || input.revision < 1) {
    errors.push('revision must be integer >= 1')
  }
  if (!isPlainObject(input.target_identity) || !TARGET_BINDINGS.has(input.target_identity.binding as ActionTargetBinding)) {
    errors.push('target_identity.binding is invalid')
  }
  if (typeof input.action_id !== 'string' || !ACTION_ID_RE.test(input.action_id)) {
    errors.push(`invalid action_id: ${String(input.action_id)}`)
  }
  if (typeof input.normalized_params_digest !== 'string' || !SHA256_RE.test(input.normalized_params_digest)) {
    errors.push('normalized_params_digest must be 64-hex SHA-256')
  }
  if (typeof input.expires_at !== 'string' || !RFC3339_RE.test(input.expires_at)) {
    errors.push('expires_at must be RFC3339 date-time')
  }
  if (!OP_STATES.has(input.state as OperationState)) errors.push(`invalid state: ${String(input.state)}`)
  if (
    NONCE_REQUIRED_STATES.has(input.state as OperationState) &&
    (typeof input.confirmation_nonce !== 'string' || input.confirmation_nonce.length < 16)
  ) {
    errors.push(`state=${String(input.state)} requires confirmation_nonce (>=16 chars)`)
  }
  if (!isPlainObject(input.redacted_evidence)) errors.push('redacted_evidence must be an object')
  if (!isPlainObject(input.recovery_spec)) {
    errors.push('recovery_spec is required')
  } else {
    if (!RECOVERY_MODES.has(input.recovery_spec.mode as ActionRecoveryMode)) {
      errors.push(`invalid recovery_spec.mode: ${String(input.recovery_spec.mode)}`)
    }
    if (
      input.state === 'rolled_back' &&
      (typeof input.recovery_spec.parent_operation_id !== 'string' || !input.recovery_spec.parent_operation_id.trim())
    ) {
      errors.push('rolled_back operation requires recovery_spec.parent_operation_id')
    }
  }
  return { valid: errors.length === 0, errors }
}
