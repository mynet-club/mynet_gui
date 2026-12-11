# MyNet GUI 极致版（Extreme Edition）架构与实施规划

> 日期：2026-12-11  
> 适用仓库：`mynet_api`（云端控制面）、`mynet_agent`（`mynet` / `mynetd` 本机执行与通信层）、`mynet_gui`（统一单壳前端）  
> 参考原型：`MyNet(1).html`  
> 状态：**规划定稿，待确认后按 M1 → M4 启动编码**

---

## 1. 产品定位与已确认边界

以 `MyNet(1).html` 为交互蓝本，在现有 `mynet_gui` 中增加**「极致版（Extreme Mode）」**视图（与现有 `/local/*` + `/cloud/*` 专业控制台共存，可一键切换），面向日常 C 端与轻量办公场景，将复杂的网络区、好友关系、路由表和代理策略收口为「**设备列表 + 场景卡片**」。

### 已确认的 7 项核心裁定
1. **自有设备默认全量加载**：同账号名下设备直接从 `GET /api/v1/nodes` 加载并沿用现有 `mesh-peers` 自动互联，无需配对。
2. **一次性配对码专攻好友间节点匹配**：5 分钟有效、单次消费即焚，同意后原子完成「建立好友关系 + 建立双向组网路由 + 触发 bundle 发布」；配对默认只开放组网互通，不自动开放公网出口。
3. **无“断开保留配对”中间态**：对朋友设备只保留「已配对」与「解除配对（直接删除路由 `DELETE /api/v1/route/{id}`）」，解除时自动将指向该设备的出口配置回退为本机直连。
4. **单出口 + 域名/服务包分流**：复用现有 `mynet proxy dns-hook` 单出口架构。Windows / macOS 作为消费端正常选出口；出口候选列表仅展示「已授权给当前用户的 Linux / OpenWrt 在线节点」。原型中的「按软件」收敛为「应用/服务预设域名包（如 AI 工具、GitHub、YouTube、Steam、Slack 等）」，去掉无专属域名的通用浏览器项。
5. **共享文件夹 = 命令开 Samba（SMB）+ 远程挂载**：利用组网虚拟 IP（`100.64.x.x`）天然穿透运营商 445 封锁，通过节点指令开启受控 SMB 共享，对端直接拉起原生 Finder / 资源管理器挂载。
6. **远程桌面 = 命令开原生屏幕共享/RDP + 逐次批准**：复用节点指令通道，由被控端逐次弹窗同意后临时放行组网内屏幕共享/RDP 并返回会话参数，主控端直接拉起原生 `vnc://` 或 `mstsc`。
7. **Agent 接入（MCP / CLI）与 BYO 工具层统一**：直接复用 `mynetd` 现有的 `127.0.0.1:8096` Web 监听，新增 `POST /mcp`（Streamable HTTP）端点，并附极薄的 `mynet mcp serve --stdio` 桥接命令；对齐并复用现有 BYO Client（`localToolBridge.ts`）的本机工具体系，后续统一收口消除双份维护。

---

## 2. 跨仓 API 与模块规划

### 2.1 `mynet_api`（云端控制面）

#### A. 好友节点一次性配对码（新增 `NodePairingController`）
复用 `Cache`（5 分钟 TTL + `Cache::pull` 原子防重放）、`Friendship`、`RouteDomainService` 与 `BundleInvalidator`：

| 端点 | 方法 | 作用与核心逻辑 |
|---|---|---|
| `/api/v1/pairing/codes` | `POST` | 为当前用户指定本机节点生成 5 分钟短码（格式如 `MTB-7K4P`，去混淆字符集 `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`），存入 Cache（含 `node_id`、`user_id`、`tenant_id`、`expires_at`）。支持 `renew=true` 主动换码。 |
| `/api/v1/pairing/requests` | `POST` | 发起方提交 `{ code, source_node_id }`：校验短码有效、非本人节点、未超过发起方「主动关联上限（outbound limit，对方发起不计入名额）」，创建 5 分钟有效待确认记录，推送/供轮询给被配对端。 |
| `/api/v1/pairing/requests` | `GET` | 拉取当前用户收到的待确认配对请求（`incoming`）与发出的待确认请求（`outgoing`）。 |
| `/api/v1/pairing/requests/{id}/respond` | `POST` | 被配对端提交 `{ action: "accept" \| "reject" }`：`accept` 时在同一事务中幂等建立双方 `Friendship` + 调用 `RouteDomainService` 建立双向节点路由 + 触发双方 `BundleInvalidator`，消费销毁短码。 |
| `/api/v1/pairing/settings` | `GET` / `PUT` | 读取/更新用户「最多可主动关联设备数」（受平台/租户配额门禁约束）及当前已用计数。 |

> **主动关联配额口径**：统计当前用户作为发起方创建的有效跨账号节点路由数（`source_user_id == auth_id && target_user_id != auth_id`）；被动接受的不占名额。

#### B. 跨设备会话信令与命令下发（新增 `PeerSessionController`）
现有 `NodeActionController` 强绑定 `OwnerGuard`（仅允许本人操作自己节点），不可直接放宽。朋友间的「打开共享文件夹」与「请求远程桌面」独立收口至 `PeerSessionController`，**严格校验双方存在有效活跃路由**并记录审计日志：

| 端点 | 方法 | 作用与安全边界 |
|---|---|---|
| `/api/v1/peer-sessions/share/open` | `POST` | 请求打开对端（自有或已配对朋友）共享文件夹：校验双方活跃路由 + 对端允许共享 → 下发 `share_open` 指令到对端 `mynetd` → 对端返回 `{ vip, share_name, username, temp_password, protocol: "smb" }`。 |
| `/api/v1/peer-sessions/remote/request` | `POST` | 发起远程桌面申请 `{ source_node_id, target_node_id }`：校验双方活跃路由 → 创建 60 秒有效的一次性审批会话（`pending`）→ 推送给被控端 GUI 弹窗审批。 |
| `/api/v1/peer-sessions/remote/{sessionId}` | `GET` | 主控端查询审批状态（`pending` / `approved` / `rejected` / `expired` / `ended`）；`approved` 时返回 `{ vip, port, protocol: "vnc" \| "rdp", one_time_password }`。 |
| `/api/v1/peer-sessions/remote/{sessionId}/respond` | `POST` | 被控端提交 `{ action: "approve" \| "reject" \| "end" }`：`approve` 下发 `remote_desktop_start`（仅放行组网 VIP + 一次性口令）；`end` 下发 `remote_desktop_stop` 立即收回临时端口放行。 |

---

### 2.2 `mynet_agent`（`mynetd` 通信壳 + `mynet` 执行器）

继续严格遵守既有分层边界：**`mynetd` 只做通信与 HTTP 壳，系统级配置/服务/防火墙启停一律由 `mynet` 执行器落地**。

#### A. 共享文件夹（`localapi/share_api.go` + `mynet/cmd_share.go`）
- **本机管理接口**：`GET/PUT /api/v1/share/config`（读写共享目录路径，默认 `~/MyNet 共享`，及共享总开关 / 是否允许朋友访问）。
- **本机挂载接口**：`POST /api/v1/share/mount` 接收 `{ vip, share_name, username, password }`，调用 `mynet share mount`：
  - **macOS**：`open "smb://<user>:<pass>@<vip>/<share>"` 拉起 Finder 原生挂载；
  - **Windows**：`net use` 建立凭据会话后 `explorer \\<vip>\<share>` 打开资源管理器；
  - **Linux**：挂载至 `~/MyNet/<peer_name>` 或通过 `gio mount` 挂载。
- **被访问端执行器 `mynet share serve start/stop`**：
  - **接口安全红线**：SMB 必须仅绑定组网虚拟接口/VIP（`bind interfaces only = yes`）或由本机防火墙仅放行组网网段，绝不暴露至局域网/公网；无法限制时 fail-closed 拒绝开启。
  - **凭据隔离**：自动生成专用共享账号与随机口令，不暴露系统登录密码。
  - **平台差异**：Windows 走 `net share`；Linux / OpenWrt 托管 `smbd`（`samba4-server`）；macOS 优先调用系统文件共享配置，首次受 TCC/SIP 权限约束时返回引导码 `MACOS_SHARING_PERMISSION_REQUIRED`。

#### B. 远程桌面（`localapi/remote_desktop_api.go` + `mynet/cmd_remote_desktop.go`）
- **被控端（仅在用户点击“同意本次访问”后触发 `remote_desktop_start`）**：
  - **macOS**：临时放行组网 VIP 访问 5900（系统屏幕共享 VNC），若系统未开屏幕共享返回引导码；
  - **Windows**：临时放行组网 VIP 访问 3389（RDP）；
  - **Linux**：放行组网 VIP 访问本地 VNC/RDP（`xrdp` / `wayvnc` / `x11vnc`）；
  - 会话结束（`remote_desktop_stop`）或超时后自动收回组网端口放行规则。
- **主控端 `POST /api/v1/remote-desktop/open`**：
  - **macOS**：`open "vnc://<vip>:<port>"` 拉起原生“屏幕共享”；
  - **Windows**：拉起 `mstsc /v:<vip>:<port>`；
  - **Linux**：拉起 `xdg-open vnc://...` 或 `xfreerdp`。

#### C. Agent 接入与 BYO 工具层复用（`localapi/mcp_api.go` + `mynet/cmd_mcp.go`）
- **复用策略与边界**：
  - 现有 BYO Client 的工具桥接（`mynet_gui/src/services/ai/localToolBridge.ts`）写在前端 TS 层，依赖浏览器存活；而外部 Agent 调 MCP 时 GUI 窗口可能未打开，因此 MCP Server 必须落在常驻 Go 进程 `mynetd`（`127.0.0.1:8096`）上。
  - `LOCAL_BYO_TOOLS` 中已有的 **12 个本机工具**（`get_local_status`、`get_local_acceleration_status`、`set_local_acceleration`、`run_local_check`、`run_local_parity`、`run_local_repair`、`get_local_logs`、`get_local_utc_relay_status`、`set_local_utc_relay`、`get_local_remote_monitor_policy` 等）底层均对应 `mynetd` 进程内已有方法（`s.Ops`、`s.loadProxyState`、`s.UTCStatus` 等）。在 `mynetd/localapi/mcp_api.go` 中直接按同一套工具名、JSON Schema 与脱敏规则暴露，无需经过 HTTP 回环，实现成本极低（约 200~300 行 Go 代码）。
  - **鉴权边界**：`mynetd` 严格遵守“不持久化用户会话 JWT”的安全红线，不直接暴露依赖 JWT 的云端只读工具；但 `mynetd` 本地已具备 `bundle`（已配对设备与 VIP）、`peers/names`、加速配置与本机共享目录，可零依赖云端登录态直接提供设备与文件能力。
  - **长期红利**：后续前端 `localToolBridge.ts` 可直接把本机工具转发至 `POST /mcp`，前端仅保留云端只读工具与 HITL 确认卡片，彻底消除 TS / Go 双份工具维护。
- **接入形态**：
  - **Streamable HTTP**：直接挂在 `http://127.0.0.1:8096/mcp`（沿用现有 `checkHost` 防 DNS Rebinding 校验）。
  - **Stdio 桥接**：`mynet mcp serve --stdio` 将 stdin/stdout JSON-RPC 轻量转发至 `http://127.0.0.1:8096/mcp`，兼容 Claude Desktop / Cursor 等纯 stdio 客户端。
- **首批暴露 Tools**：
  - 复用现有 BYO 本机工具集（状态、健康检查、一致性检查、日志、加速开关、域名分流、中转启停、修复白名单）；
  - 新增极致版工具：`mynet_list_devices`（读本地 bundle + 在线状态 + 名称缓存）、`mynet_list_share_files` / `mynet_read_share_file` / `mynet_write_share_file`（严格限制在授权共享目录内，防 `../` 越权路径遍历）；
  - **安全红线**：MCP 严禁绕过远程桌面逐次审批，严禁自动同意配对请求。

---

### 2.3 `mynet_gui`（极致版路由与交互结构）

- **路由策略**：在 `mynet_gui/src/router/routes.ts` 新增顶层轻壳路由 `/lite`（独立 `ExtremeLayout.vue`），与现有 `/local/*` 和 `/cloud/*` 共存；在设置/顶栏提供「极致版 ↔ 专业控制台」一键切换（`localStorage` 记忆），不改动任何既有页面与 OpenWrt 兼容行为。
- **左侧栏（固定）**：
  1. 顶部「设备 + 添加设备」按钮（弹出配对码输入/生成弹窗）
  2. 本机 5 分钟配对码卡片（实时倒计时、一键复制、换码）
  3. 分组设备列表：
     - **我的设备**：本机（置顶）+ 同账号其余设备（默认全量加载）
     - **朋友的设备**：通过配对码关联的对端设备
  4. 底部入口：「Agent 接入（MCP / CLI）」+「主动关联配额（`x / limit`）与设置」+「切换专业版」
- **右侧详情区**：
  - **选中本机时**：设备信息 → 本机共享文件夹（路径、打开、修改位置、SMB 状态）→ 网络出口（**单出口选择** + 直连/全局/服务包与自定义域名，对接现有 `acceleration` / `plugin/proxy`）→ 网络加速（一键开关 UTC 加速 + 复用 `CapabilityGateBanner`）。
  - **选中对端设备时**：设备信息 → 共享文件夹「打开文件夹」→ 远程桌面「打开电脑」→ 朋友设备底部「解除配对」。
- **全局实时弹窗**：收到好友配对请求弹窗（同意 / 拒绝）、收到远程桌面访问请求弹窗（60s 倒计时，同意本次访问 / 拒绝，会话中支持随时强制结束）。

---

## 3. 分阶段实施顺序与验收标准

| 里程碑 | 涉及仓库 | 交付内容与验收标准 |
|---|---|---|
| **M1 · 配对码 + 极致版主干** | `mynet_api` + `mynet_gui` | 落地 `NodePairingController` + 单元测试；落地 `mynet_gui` `/lite` 双栏主干；自有设备默认加载；两台不同账号设备通过 5 分钟短码配对并自动组网；解除配对闭环；本机单出口 + 域名/服务包分流 + UTC 一键加速真实生效。 |
| **M2 · Agent MCP 接入** | `mynet_agent` + `mynet_gui` | 在 `127.0.0.1:8096` 挂 `POST /mcp` 并复现现有 BYO 本机工具集 + 设备列表工具；落地 `mynet mcp serve --stdio` 桥接；接通 GUI「Agent 接入」弹窗真实配置（移除原型中的“暂未实现”提示）。 |
| **M3 · 共享文件夹 SMB** | `mynet_api` + `mynet_agent` + `mynet_gui` | 落地 `PeerSessionController` 共享信令；落地 `mynet share`（SMB 启停 + 组网接口绑定 + 本机 Finder/Explorer 挂载）；接通 GUI 目录配置与「打开文件夹」；补充 MCP 共享目录受控文件读写工具。 |
| **M4 · 远程桌面命令闭环** | `mynet_api` + `mynet_agent` + `mynet_gui` | 落地 `PeerSessionController` 远程桌面 60s 一次性审批会话；落地 `mynet remote-desktop`（组网端口临时放行 + 原生 `vnc://` / `mstsc` 拉起 + 结束回收）；接通 GUI 等待态与被控端审批弹窗。 |

---

## 4. 关键风险与防呆检查点

1. **SMB 严禁裸露局域网**：必须只绑组网接口或由本机防火墙仅放行组网网段，无法限制时 fail-closed 拒绝开启。
2. **macOS 系统权限引导**：首次开启文件共享（SMB）与屏幕共享（VNC）受 TCC/SIP 限制，GUI 收到对应错误码后必须提供清晰的「系统设置 → 共享」引导，不静默失败。
3. **跨账号指令严格验路由**：`PeerSessionController` 每次调用均实时校验活跃路由与节点在线态，解除配对后旧凭证/会话立即失效。
4. **零破坏现有控制台**：极致版作为独立路由嵌入 `/gui/`，不影响现有 `/local/*`、`/cloud/*` 及 OpenWrt LuCI 流程。

