# 共享文件夹双 Tab 与状态登记 TODO（2026-12-16）

## 背景与已完成（前端界面先行）

已在 `mynet_gui/src/pages/extreme/ExtremePage.vue` 与 `extreme.css` 完成界面改版：
- 前端默认共享目录占位与兜底值已改为无空格、无中文的 `~/MyNetShare`。
- 本机「共享文件夹」卡片改为紧凑单区块布局：
  - 头部增加「**我共享的** / **共享给我的**」双 Tab 切换。
  - 「我共享的」第 1 行展示 `共享目录` + 轻量幽灵操作（`打开` / `更换`），第 2 行展示 `分享链接` + `允许已配对好友访问` 勾选 + `复制链接`。
  - 「共享给我的」每页最多显示 **3 个**，超过 3 个通过底部 `上一页 / 下一页` 翻页，**不产生滚动条**；支持直接「复制链接」与「打开文件夹」。
- 当前「共享给我的」先基于已关联的对端设备列表渲染占位，待今晚补齐 `node_shares` 状态登记表与接口后切换为真实数据源。

---

## 今晚实现清单

### 1. `mynet_api`：共享状态表与接口（零扫描）

- [ ] **新增迁移 `node_shares` 表**
  - 字段：`id`, `tenant_id`, `user_id`, `node_id`（唯一索引）, `running` (bool), `allow_friends` (bool), `share_name` (varchar 64, default `MyNetShare`), `protocol` (varchar 16, default `smb`), `port` (int, default `445`), `updated_at`, `created_at`。
  - 注意：**不存储**本机目录路径（如 `/Users/xxx/MyNetShare`），本地路径仅保留在 `mynetd`。
- [ ] **新增状态上报接口**
  - 建议：`PUT /api/v1/peer-sessions/share/status`（或 `PUT /api/v1/nodes/{nodeId}/share-status`），仅允许节点属主或本机节点 token 上报。
  - 入参：`node_id`, `running`, `allow_friends`, `share_name?`, `port?`。
  - 行为：Upsert `node_shares` 记录。
- [ ] **新增可用共享查询接口**
  - 建议：`GET /api/v1/peer-sessions/share/available`
  - 查询规则（不临时扫 445 端口）：
    1. **自有设备**：`node_shares.user_id = 当前用户` 且 `running = true` 且 `node_id != source_node_id`。
    2. **好友设备**：与当前用户节点存在有效活跃 `Route`（`Route::STATUS_ENABLED`），且 `node_shares.running = true` 且 `node_shares.allow_friends = true`。
    3. 关联节点在线状态、VIP、OS、属主昵称，按「在线优先 + 最近更新」排序返回。
- [ ] **补充 Feature Test**
  - 覆盖：开启/停止上报、好友权限关闭后不可见、解除配对（Route 删除）后立即不可见、跨租户隔离。

### 2. `mynet_agent`：默认目录统一 + 状态自动上报

- [ ] **默认共享目录改为 `MyNetShare`（无空格、无中文）**
  - `mynet_agent/mynet/cmd_share.go`（L45, L48, L56, L61, L650）
  - `mynet_agent/mynetd/localapi/share_api.go`（L194）
  - 兼容规则：**仅对未配置或空路径生效**，老用户已保存的自定义路径不做破坏性迁移。
  - 同步更新 `mynet/cmd_share_test.go`、`mynetd/localapi/share_api_test.go`、`share_contract_v1.json`。
- [ ] **状态变更同步上报云端**
  - `POST /api/v1/share/serve`（start / stop）成功后异步上报 `running` 状态到 `mynet_api`。
  - `PUT /api/v1/share/config` 修改 `allow_friends` 或 `share_name` 后同步上报。
  - 节点心跳周期可顺带携带 `share_running` / `share_allow_friends` 作为最终一致性兜底（防止进程异常退出后云端残留 `running = true`）。

### 3. `mynet_gui`：切换真实数据源与联调

- [ ] 在 `src/services/peer/peerSessionService.ts` 新增：
  - `listAvailablePeerShares()` -> `GET /api/v1/peer-sessions/share/available`
  - `reportLocalShareStatus()` -> 若由前端兜底触发（优先由 `mynetd` 上报，前端可在开关成功时顺带刷新）
- [ ] 在 `ExtremePage.vue` 中将「共享给我的」列表 `sharedWithMePeers` 切换为 `listAvailablePeerShares()` 返回的真实数据，仅展示已开启共享且有权限访问的设备。
- [ ] 端到端验证：
  - 设备 A 开启共享 + 勾选允许好友 -> 设备 B「共享给我的」出现设备 A（每页 3 条分页正常）。
  - 设备 A 取消「允许已配对好友访问」或停止共享 -> 设备 B 刷新后设备 A 消失。
  - 新节点首次打开共享目录默认为 `~/MyNetShare`。
