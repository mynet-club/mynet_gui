<template>
  <div class="ex-page">
    <!-- 左侧栏：添加设备 + 本机配对码 + 设备分组 + 底部 MCP/配额入口 -->
    <aside class="ex-sidebar">
      <div class="ex-sidebar-head">
        <span class="ex-sidebar-title">设备</span>
        <button type="button" class="ex-add-btn" @click="showPairModal = true">
          <span>+ 添加设备</span>
          <span v-if="incomingRequests.length > 0" class="ex-badge-count">
            {{ incomingRequests.length }}
          </span>
        </button>
      </div>

      <!-- 本机 5 分钟一次性配对码卡片 -->
      <div class="ex-code-card">
        <div class="ex-code-card-head">
          <span>本机配对码</span>
          <span v-if="codeCountdown > 0" class="ex-pill accent">
            {{ formatCountdown(codeCountdown) }}
          </span>
          <span v-else class="ex-hint">5 分钟有效</span>
        </div>
        <div class="ex-code-value">
          {{ pairingCode ? formatPairingCode(pairingCode) : '--- ---' }}
        </div>
        <div class="ex-code-actions">
          <button
            type="button"
            class="ex-btn primary"
            :disabled="generatingCode || !localDevice"
            @click="generateCode(!!pairingCode)"
          >
            {{ generatingCode ? '生成中...' : pairingCode ? '换码' : '生成配对码' }}
          </button>
          <button
            v-if="pairingCode"
            type="button"
            class="ex-btn"
            @click="copyText(pairingCode, '已复制配对码')"
          >
            复制
          </button>
        </div>
      </div>

      <!-- 设备列表（扁平单列表，对齐原型，不区分我的/朋友） -->
      <div class="ex-sidebar-scroll">
        <div class="ex-dev-list">
          <button
            v-for="dev in sortedDevices"
            :key="dev.id"
            type="button"
            class="ex-dev-item"
            :class="{ active: selectedDevice?.id === dev.id }"
            @click="selectDevice(dev.id)"
          >
            <span class="ex-dev-emoji">{{ deviceEmoji(dev) }}</span>
            <div class="ex-dev-meta">
              <div class="ex-dev-name">
                <span class="ex-dev-name-text">{{ dev.name }}</span>
                <span v-if="dev.isLocal" class="ex-pill accent">本机</span>
              </div>
              <div class="ex-dev-sub">
                {{ deviceStatusText(dev) }}{{ dev.vip ? ` · ${dev.vip}` : '' }}
              </div>
            </div>
            <span class="ex-dot" :class="deviceDotClass(dev)" />
          </button>
          <div v-if="!loading && sortedDevices.length === 0" class="ex-hint" style="padding: 6px 4px">
            未检测到节点，请先在右侧完成节点初始化或点击“+ 添加设备”
          </div>
        </div>
      </div>

      <!-- 底部工具入口 -->
      <div class="ex-sidebar-foot">
          <UpdateEntry v-if="isLocalMode()" />
        <button type="button" class="ex-foot-btn" @click="openMcpModal">
          <span>🤖 Agent 接入（MCP / CLI）</span>
          <span class="ex-hint">{{ mcpToolsCount !== null ? `${mcpToolsCount} 工具` : '配置' }}</span>
        </button>
        <button type="button" class="ex-foot-btn" @click="showSettingsModal = true">
          <span>⚙️ 主动关联设置</span>
          <span class="ex-hint">{{ pairingSettings.outbound_used }} / {{ pairingSettings.outbound_limit }}</span>
        </button>
      </div>
    </aside>

    <!-- 右侧主详情区（无顶部 Tab，随左侧选中设备切换本机 / 对端视图） -->
    <main class="ex-main">
      <!-- 本机服务不可用时的明确可恢复提示 -->
      <div v-if="daemonUnavailable" class="ex-banner-warn" style="margin: 12px 0">
        <span>本机 MyNet 服务暂未就绪或不可访问，请确认后台服务已启动后重试。</span>
        <button type="button" class="ex-btn primary" :disabled="loading" @click="refreshAll()">
          {{ loading ? '检测中...' : '重新检测' }}
        </button>
      </div>

      <!-- 未初始化本机节点时，直接在 Lite / 极致版内嵌初始化向导，完成后自动刷新并留在极致版 -->
      <div v-else-if="needsOnboarding" style="padding: 8px 0">
        <LocalOnboardingPage embedded @completed="onOnboardingCompleted" @close="router.replace('/local/home')" />
      </div>

      <!-- 未登录云端时的温和提示（不阻塞已初始化本机节点与本机分流操作） -->
      <div v-else-if="cloudAuthMissing" class="ex-banner-warn">
        <span>当前仅展示本机节点与已组网对端；登录云端账号后可同步全部自有设备并使用好友配对码。</span>
        <button type="button" class="ex-btn" @click="goCloudLogin">去登录</button>
      </div>

      <!-- 待确认配对请求横幅 -->
      <div v-if="incomingRequests.length > 0" class="ex-banner-warn">
        <span>收到 {{ incomingRequests.length }} 条新的好友设备配对请求，等待你的确认。</span>
        <button type="button" class="ex-btn primary" @click="showPairModal = true">去处理</button>
      </div>

      <!-- 正在进行的入站远程桌面会话横幅（可随时强制断开） -->
      <div v-for="act in incomingRemoteActive" :key="act.session_id" class="ex-banner-warn">
        <span>
          🖥️ {{ act.source_user_name || '对方' }}（{{ act.source_node_name }}）正在远程访问你的设备
          {{ act.target_node_name }}
        </span>
        <button
          type="button"
          class="ex-btn danger"
          :disabled="endingRemoteId === act.session_id"
          @click="forceStopIncomingRemote(act)"
        >
          {{ endingRemoteId === act.session_id ? '断开中...' : '强制结束远程桌面' }}
        </button>
      </div>

      <!-- 1. 顶部设备概览卡（初始化向导进行中不展示远端设备卡片干扰主流程） -->
      <section v-if="!needsOnboarding && !daemonUnavailable && selectedDevice" class="ex-card ex-header-card">
        <div class="ex-header-left">
          <div class="ex-header-icon">{{ deviceEmoji(selectedDevice) }}</div>
          <div>
            <div class="ex-header-title">
              <span>{{ selectedDevice.name }}</span>
              <span class="ex-pill" :class="deviceDotClass(selectedDevice) === 'waiting' ? 'warn' : deviceDotClass(selectedDevice)">
                <span class="ex-dot" :class="{ online: deviceDotClass(selectedDevice) === 'online' }" />
                {{ deviceStatusText(selectedDevice) }}
              </span>
              <span v-if="selectedDevice.isLocal" class="ex-pill accent">本机</span>
              <span v-else-if="selectedDevice.isFriend" class="ex-pill accent">朋友的设备</span>
            </div>
            <div class="ex-header-sub">
              <button
                v-if="selectedDevice.vip"
                type="button"
                class="ex-ip-chip"
                title="点击复制虚拟 IP"
                @click="copyText(selectedDevice.vip, '已复制 Overlay IP')"
              >
                {{ selectedDevice.vip }}
              </button>
              <span v-else>等待分配 Overlay IP</span>
              <span v-if="selectedDevice.os">· {{ selectedDevice.os }}</span>
              <span v-if="selectedDevice.isLocal && localDriver">· {{ localDriver }}</span>
              <span v-if="selectedDevice.ownerName">· 来自 {{ selectedDevice.ownerName }}</span>
              <span v-if="selectedDevice.isExitCandidate">· 可用作出口</span>
            </div>
          </div>
        </div>

        <div class="ex-row">
          <button
            v-if="selectedDevice.isLocal && isLocalMode()"
            type="button"
            class="ex-btn"
            :class="action === 'stop' || phase === 'stopping' ? 'danger' : 'primary'"
            :disabled="busy || refreshingLocal || !action"
            :aria-busy="busy"
            aria-live="polite"
            @click="tunnel.toggle"
          >
            {{ button }}
          </button>
          <button type="button" class="ex-btn" :disabled="loading || busy" @click="refreshAll()">
            {{ refreshingLocal ? '刷新中...' : '刷新' }}
          </button>
          <span v-if="selectedDevice.isLocal && tunnelError" class="text-negative" role="alert">
            {{ tunnelError }}
          </span>
        </div>
      </section>

      <!-- ================= 视图 A：选中本机设备 ================= -->
      <template v-if="!needsOnboarding && !daemonUnavailable && selectedDevice?.isLocal">
        <!-- 卡片 2：本机共享文件夹（M3） -->
        <section class="ex-card">
          <div class="ex-card-head">
            <div>
              <div class="ex-card-title-row">
                <div class="ex-card-title">共享文件夹</div>
                <div class="ex-card-tabs" role="tablist">
                  <button
                    type="button"
                    class="ex-card-tab"
                    :class="{ active: shareTab === 'mine' }"
                    role="tab"
                    :aria-selected="shareTab === 'mine'"
                    @click="shareTab = 'mine'"
                  >
                    <span class="ex-dot" :class="shareConfig.running ? 'online' : 'offline'" />
                    我共享的
                  </button>
                  <button
                    type="button"
                    class="ex-card-tab"
                    :class="{ active: shareTab === 'sharedWithMe' }"
                    role="tab"
                    :aria-selected="shareTab === 'sharedWithMe'"
                    @click="switchShareTab('sharedWithMe')"
                  >
                    共享给我的
                    <span v-if="sharedWithMePeers.length > 0" class="ex-tab-badge">
                      {{ sharedWithMePeers.length }}
                    </span>
                  </button>
                </div>
              </div>
              <div class="ex-hint">
                {{ shareTab === 'mine' ? '仅通过组网虚拟 IP 提供共享访问，同时开放给本地 MCP 文件工具' : '通过加密内网一键挂载自有设备或已授权好友的共享目录' }}
              </div>
            </div>
            <div v-if="shareTab === 'mine'" class="ex-row">
              <span class="ex-pill" :class="shareConfig.running ? 'online' : shareConfig.enabled ? 'warn' : 'offline'">
                {{ shareConfig.running ? '共享运行中' : shareConfig.enabled ? '已配置' : '未开启' }}
              </span>
              <button
                type="button"
                class="ex-btn"
                :class="shareConfig.running ? 'danger' : 'primary'"
                :disabled="detailsLoading || togglingShare || (!shareConfig.running && !selectedDevice.vip)"
                @click="toggleShareServe"
              >
                {{ togglingShare ? '处理中...' : shareConfig.running ? '停止共享' : '开启共享' }}
              </button>
            </div>
          </div>

          <div v-if="shareTab === 'mine' && shareConfig.guidance" class="ex-banner-warn">
            <span>{{ shareConfig.guidance }}</span>
          </div>

          <!-- Tab 1：我共享的（单一紧凑区块） -->
          <div v-if="shareTab === 'mine'" class="ex-share-panel">
            <div v-if="!editingSharePath" class="ex-share-row">
              <div class="ex-share-row-left">
                <span class="ex-share-label">共享目录</span>
                <span
                  class="ex-share-path"
                  :title="shareConfig.path || sharePathInput || DEFAULT_SHARE_PATH"
                >
                  {{ shareConfig.path || sharePathInput || DEFAULT_SHARE_PATH }}
                </span>
              </div>
              <div class="ex-share-actions">
                <button
                  type="button"
                  class="ex-ghost-btn"
                  :disabled="openingShareDir"
                  @click="openLocalShareDir"
                >
                  {{ openingShareDir ? '打开中...' : '打开' }}
                </button>
                <span class="ex-share-sep" />
                <button
                  type="button"
                  class="ex-ghost-btn"
                  @click="startEditSharePath"
                >
                  更换
                </button>
              </div>
            </div>

            <div v-else class="ex-share-row" style="gap: 8px">
              <span class="ex-share-label">共享目录</span>
              <input
                v-model="sharePathInput"
                class="ex-input"
                style="flex: 1; padding: 6px 10px"
                :placeholder="DEFAULT_SHARE_PATH"
                @keyup.enter="saveShareConfig"
              />
              <button
                type="button"
                class="ex-btn primary"
                style="padding: 5px 12px; font-size: 12.5px"
                :disabled="savingShareConfig"
                @click="saveShareConfig"
              >
                {{ savingShareConfig ? '保存中...' : '确定' }}
              </button>
              <button
                type="button"
                class="ex-btn"
                style="padding: 5px 10px; font-size: 12.5px"
                :disabled="savingShareConfig"
                @click="cancelEditSharePath"
              >
                取消
              </button>
            </div>

            <div class="ex-share-row">
              <div class="ex-share-row-left">
                <span class="ex-share-label">分享链接</span>
                <span class="ex-share-url" :class="{ inactive: !shareConfig.running }">
                  {{ shareConfig.running ? shareAddress : '开启共享后生成分享链接' }}
                </span>
              </div>
              <div class="ex-share-right">
                <label class="ex-share-friend-toggle">
                  <input
                    v-model="shareAllowFriends"
                    type="checkbox"
                    @change="saveShareConfig"
                  />
                  允许已配对好友访问
                </label>
                <button
                  type="button"
                  class="ex-btn"
                  style="padding: 5px 11px; font-size: 12.5px"
                  :disabled="!shareConfig.running || !selectedDevice.vip"
                  @click="copyText(shareAddress, '已复制分享链接')"
                >
                  复制链接
                </button>
              </div>
            </div>
          </div>

          <!-- Tab 2：共享给我的（每页最多 3 个 + 分页，无滚动条） -->
          <div v-else class="ex-share-panel">
            <div v-if="sharedWithMePeers.length === 0" class="ex-share-empty">
              暂无其他已关联设备的共享目录
            </div>
            <template v-else>
              <div
                v-for="peer in pagedSharedWithMePeers"
                :key="peer.id"
                class="ex-share-peer-item"
                :class="{ offline: deviceDotClass(peer) !== 'online' }"
              >
                <div class="ex-share-peer-meta">
                  <div class="ex-share-peer-icon">{{ deviceEmoji(peer) }}</div>
                  <div class="ex-share-peer-info">
                    <div class="ex-share-peer-name-row">
                      <span class="ex-share-peer-name">{{ peer.name }}</span>
                      <span class="ex-exit-tag" :class="peer.isFriend ? 'friend' : 'own'">
                        {{ peer.isFriend ? (peer.ownerName ? `来自 ${peer.ownerName}` : '好友设备') : '自有设备' }}
                      </span>
                      <span class="ex-pill" :class="deviceDotClass(peer) === 'online' ? 'online' : 'offline'">
                        {{ deviceStatusText(peer) }}
                      </span>
                    </div>
                    <div class="ex-share-peer-sub">{{ buildShareAddress(peer.vip, peer.shareName) }}</div>
                  </div>
                </div>
                <div class="ex-share-peer-actions">
                  <button
                    type="button"
                    class="ex-ghost-btn"
                    :disabled="!peer.vip"
                    @click="copyText(buildShareAddress(peer.vip, peer.shareName), '已复制分享链接')"
                  >
                    复制链接
                  </button>
                  <button
                    type="button"
                    class="ex-btn primary"
                    style="padding: 5px 11px; font-size: 12.5px"
                    :disabled="!peer.vip || deviceDotClass(peer) !== 'online' || openingSharePeerId === peer.id"
                    @click="openPeerShareForDevice(peer)"
                  >
                    {{ openingSharePeerId === peer.id ? '挂载中...' : '打开文件夹' }}
                  </button>
                </div>
              </div>

              <div v-if="sharedWithMePeers.length > SHARED_WITH_ME_PAGE_SIZE" class="ex-share-pager">
                <span>共 {{ sharedWithMePeers.length }} 台设备 · 每页 {{ SHARED_WITH_ME_PAGE_SIZE }} 个</span>
                <div class="ex-share-pager-controls">
                  <button
                    type="button"
                    class="ex-pager-btn"
                    :disabled="sharedWithMePage <= 1"
                    @click="sharedWithMePage -= 1"
                  >
                    ‹ 上一页
                  </button>
                  <span class="ex-pager-num">{{ sharedWithMePage }} / {{ sharedWithMeTotalPages }}</span>
                  <button
                    type="button"
                    class="ex-pager-btn"
                    :disabled="sharedWithMePage >= sharedWithMeTotalPages"
                    @click="sharedWithMePage += 1"
                  >
                    下一页 ›
                  </button>
                </div>
              </div>
            </template>
          </div>
        </section>

        <!-- 卡片 3：网络出口与域名分流 -->
        <section class="ex-card">
          <div class="ex-card-head">
            <div>
              <div class="ex-card-title">网络出口</div>
              <div class="ex-hint">
                单出口 + 服务包/自定义域名分流（仅展示已授权的 Linux / OpenWrt 出口节点）
              </div>
            </div>
            <span class="ex-pill" :class="accelRuntimeActive ? 'online' : 'offline'">
              {{ accelStatusText }}
            </span>
          </div>

          <div>
            <div class="ex-field-label">当前出口节点</div>
            <div class="ex-exit-bar">
              <button
                type="button"
                class="ex-exit-trigger"
                aria-haspopup="dialog"
                :aria-expanded="showExitModal"
                @click="openExitModal"
              >
                <div class="ex-exit-trigger-main">
                  <div class="ex-exit-trigger-head">
                    <span
                      class="ex-exit-dot"
                      :class="
                        !selectedExitNode
                          ? 'direct'
                          : selectedExitNode.online
                            ? 'online'
                            : 'offline'
                      "
                    />
                    <span class="ex-exit-name">
                      {{ selectedExitNode ? selectedExitNode.name : '本机直连' }}
                    </span>
                    <span
                      v-if="selectedExitNode"
                      class="ex-exit-tag"
                      :class="selectedExitNode.isFriend ? 'friend' : 'own'"
                    >
                      {{ selectedExitNode.isFriend ? '好友' : '自有' }}
                    </span>
                  </div>
                  <div class="ex-exit-trigger-sub">
                    <template v-if="selectedExitNode">
                      <span class="ex-mono">{{ selectedExitNode.vip || '未分配 VIP' }}</span>
                      <span v-if="!selectedExitNode.online"> · 离线</span>
                    </template>
                    <template v-else>不走出口节点</template>
                  </div>
                </div>
                <span class="ex-exit-trigger-btn">切换 ▾</span>
              </button>
              <span v-if="exitCandidates.length > 0" class="ex-hint">
                共 {{ exitCandidates.length }} 个可选出口
              </span>
            </div>
          </div>

          <div>
            <div class="ex-field-label">应用 / 服务预设域名包（点击多选）</div>
            <div class="ex-pack-grid">
              <button
                v-for="pack in SERVICE_PACKS"
                :key="pack.id"
                type="button"
                class="ex-pack-chip"
                :class="{ selected: selectedPackIds.includes(pack.id) }"
                @click="togglePack(pack.id)"
              >
                {{ pack.label }} ({{ pack.domains.length }})
              </button>
            </div>
          </div>

          <div>
            <div class="ex-field-label">自定义分流域名（逗号或换行分隔）</div>
            <textarea
              v-model="customDomainsText"
              rows="3"
              class="ex-textarea"
              placeholder="例如：example.com, internal.corp"
            />
          </div>

          <div class="ex-row-between">
            <div class="ex-hint">
              共 {{ mergedDomains.length }} 条分流域名 · 引擎：本机 DNS Hook
            </div>
            <button
              type="button"
              class="ex-btn primary"
              :disabled="applyingExit"
              @click="applyExitConfig"
            >
              {{ applyingExit ? '应用中...' : '应用出口与分流' }}
            </button>
          </div>
        </section>

        <!-- 卡片 4：网络加速（UTC 一键开关） -->
        <section class="ex-card">
          <div class="ex-card-head">
            <div>
              <div class="ex-card-title">网络加速（UTC）</div>
              <div class="ex-hint">
                UDP 受限或跨运营商丢包时，自动切换至加密 TCP 加速通道
              </div>
            </div>
            <div class="ex-row">
              <span class="ex-pill" :class="utcRunning ? 'online' : utcEnabled ? 'warn' : 'offline'">
                {{ utcRunning ? '加速运行中' : utcEnabled ? '已开启待建链' : '未开启' }}
              </span>
              <button
                type="button"
                class="ex-switch"
                :class="{ on: utcEnabled }"
                :disabled="detailsLoading || togglingUtc"
                aria-label="切换本机 UTC 网络加速"
                @click="toggleUtc"
              >
                <span class="ex-switch-thumb" />
              </button>
            </div>
          </div>
        </section>
      </template>

      <!-- ================= 视图 B：选中对端设备（自有 / 朋友） ================= -->
      <template v-else-if="!needsOnboarding && !daemonUnavailable && selectedDevice">
        <!-- 卡片 2：共享文件夹（M3） -->
        <section class="ex-card">
          <div class="ex-card-head">
            <div>
              <div class="ex-card-title">共享文件夹</div>
              <div class="ex-hint">通过加密内网一键挂载对方共享目录（Finder / 资源管理器）</div>
            </div>
          </div>
          <div class="ex-action-row">
            <div>
              <div style="font-weight: 600; font-size: 13px">{{ selectedDevice.name }} 的共享目录</div>
              <div class="ex-mono">{{ shareAddress }}</div>
            </div>
            <button
              type="button"
              class="ex-btn primary"
              :disabled="!selectedDevice.vip || openingShare"
              @click="openPeerShare"
            >
              {{ openingShare ? '挂载中...' : '打开文件夹' }}
            </button>
          </div>
        </section>

        <!-- 卡片 3：远程桌面（M4） -->
        <section class="ex-card">
          <div class="ex-card-head">
            <div>
              <div class="ex-card-title">远程桌面</div>
              <div class="ex-hint">经由加密组网连接对方桌面，每次连接均需对方 60 秒内确认</div>
            </div>
            <span
              v-if="activeOutgoingForSelected"
              class="ex-pill"
              :class="activeOutgoingForSelected.status === 'approved' ? 'online' : 'warn'"
            >
              {{ activeOutgoingForSelected.status === 'approved' ? '已授权' : `等待确认 (${outgoingRemoteCountdown}s)` }}
            </span>
          </div>
          <div class="ex-action-row">
            <div>
              <div style="font-weight: 600; font-size: 13px">原生屏幕共享 / RDP</div>
              <div class="ex-mono">{{ desktopAddress }}</div>
            </div>
            <div class="ex-row">
              <button
                v-if="!activeOutgoingForSelected"
                type="button"
                class="ex-btn primary"
                :disabled="!selectedDevice.vip || requestingRemote"
                @click="openPeerDesktop"
              >
                {{ requestingRemote ? '发起中...' : '打开电脑' }}
              </button>
              <template v-else-if="activeOutgoingForSelected.status === 'pending'">
                <button
                  type="button"
                  class="ex-btn danger"
                  @click="endOutgoingRemote"
                >
                  取消申请
                </button>
              </template>
              <template v-else-if="activeOutgoingForSelected.status === 'approved'">
                <button
                  type="button"
                  class="ex-btn primary"
                  @click="launchNativeRemote(activeOutgoingForSelected)"
                >
                  打开客户端
                </button>
                <button
                  type="button"
                  class="ex-btn danger"
                  @click="endOutgoingRemote"
                >
                  结束会话
                </button>
              </template>
            </div>
          </div>

          <!-- 获批后展示一次性口令 -->
          <div
            v-if="activeOutgoingForSelected?.status === 'approved' && activeOutgoingForSelected.one_time_password"
            class="ex-action-row"
          >
            <div>
              <div style="font-weight: 600; font-size: 12px; color: #157a42">本次会话一次性口令（结束会话立即作废）</div>
              <div class="ex-mono" style="font-size: 14px; font-weight: 700; letter-spacing: 1px">
                {{ activeOutgoingForSelected.one_time_password }}
              </div>
            </div>
            <button
              type="button"
              class="ex-btn"
              @click="copyText(activeOutgoingForSelected.one_time_password || '', '已复制一次性口令')"
            >
              复制口令
            </button>
          </div>
        </section>

        <!-- 朋友设备底部操作：解除配对 -->
        <section v-if="selectedDevice.isFriend && selectedDevice.routeId" class="ex-card">
          <div class="ex-row-between">
            <div>
              <div class="ex-card-title">解除配对</div>
              <div class="ex-hint">
                解除后立即断开双向组网；若当前出口指向该设备，将自动回退为本机直连
              </div>
            </div>
            <button
              type="button"
              class="ex-btn danger"
              :disabled="unlinking"
              @click="unlinkFriend(selectedDevice)"
            >
              {{ unlinking ? '解除中...' : '解除配对' }}
            </button>
          </div>
        </section>
      </template>
    </main>

    <!-- 弹窗 1：添加设备 / 好友配对 -->
    <div v-if="showPairModal" class="ex-modal-mask" @click.self="showPairModal = false">
      <div class="ex-modal">
        <div class="ex-modal-head">
          <span class="ex-modal-title">添加朋友的设备</span>
          <button type="button" class="ex-modal-close" @click="showPairModal = false">×</button>
        </div>

        <div class="ex-hint">
          输入对方左侧展示的 6 位配对码；对方同意后自动完成好友关系与双向组网（默认不开放公网出口）。
        </div>

        <div>
          <div class="ex-field-label">6 位配对码</div>
          <input
            v-model="inputCode"
            class="ex-input"
            maxlength="12"
            placeholder="例如：MTB 7K4"
          />
        </div>
        <div>
          <div class="ex-field-label">附言（可选）</div>
          <input
            v-model="inputMessage"
            class="ex-input"
            maxlength="80"
            placeholder="例如：我是 Arthur 的 MacBook"
          />
        </div>
        <div class="ex-row-between">
          <span class="ex-hint">
            主动关联额度：{{ pairingSettings.outbound_used }} / {{ pairingSettings.outbound_limit }}
          </span>
          <button
            type="button"
            class="ex-btn primary"
            :disabled="submittingPair || !inputCode.trim() || !localDevice"
            @click="submitPairingRequest"
          >
            {{ submittingPair ? '发送中...' : '发起配对请求' }}
          </button>
        </div>

        <div style="border-top: 1px solid #e9edf4; padding-top: 12px; display: grid; gap: 8px">
          <div class="ex-row-between">
            <span style="font-weight: 700; font-size: 13px">待我确认的配对请求</span>
            <span class="ex-hint">接受被动连接不消耗主动额度</span>
          </div>
          <div v-if="incomingRequests.length === 0" class="ex-hint">暂无待处理的入站配对请求</div>
          <div v-for="req in incomingRequests" :key="String(req.id)" class="ex-req-item">
            <div>
              <div style="font-weight: 600; font-size: 13px">
                {{ req.source_user_name || `用户 #${req.source_user_id}` }} ·
                {{ req.source_node_name || `节点 #${req.source_node_id}` }}
              </div>
              <div class="ex-hint">
                请求连接至 {{ req.target_node_name || `节点 #${req.target_node_id}` }}
                <span v-if="req.request_message"> · “{{ req.request_message }}”</span>
              </div>
            </div>
            <div class="ex-row">
              <button
                type="button"
                class="ex-btn primary"
                :disabled="respondingId === String(req.id)"
                @click="respondPairing(req.id, 'accept')"
              >
                同意
              </button>
              <button
                type="button"
                class="ex-btn danger"
                :disabled="respondingId === String(req.id)"
                @click="respondPairing(req.id, 'reject')"
              >
                拒绝
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 弹窗 2：Agent 接入（MCP / CLI） -->
    <div v-if="showMcpModal" class="ex-modal-mask" @click.self="showMcpModal = false">
      <div class="ex-modal">
        <div class="ex-modal-head">
          <span class="ex-modal-title">Agent 接入（MCP / CLI）</span>
          <button type="button" class="ex-modal-close" @click="showMcpModal = false">×</button>
        </div>
        <div class="ex-row-between">
          <span class="ex-hint">mynetd 内置本地 MCP Server（127.0.0.1:8096/mcp），零依赖云端登录态</span>
          <button type="button" class="ex-btn" :disabled="probingMcp" @click="probeMcp">
            {{ probingMcp ? '探测中...' : mcpToolsCount !== null ? `已就绪 (${mcpToolsCount} 工具)` : '重新探测' }}
          </button>
        </div>
        <div>
          <div class="ex-row-between" style="margin-bottom: 6px">
            <span class="ex-field-label" style="margin: 0">方式一：Streamable HTTP（推荐）</span>
            <button type="button" class="ex-btn" @click="copyText(mcpHttpSnippet, '已复制 HTTP 配置')">
              复制 JSON
            </button>
          </div>
          <pre class="ex-pre">{{ mcpHttpSnippet }}</pre>
        </div>
        <div>
          <div class="ex-row-between" style="margin-bottom: 6px">
            <span class="ex-field-label" style="margin: 0">方式二：Stdio 桥接（Claude / Cursor 本地 CLI）</span>
            <button type="button" class="ex-btn" @click="copyText(mcpStdioSnippet, '已复制 Stdio 配置')">
              复制 JSON
            </button>
          </div>
          <pre class="ex-pre">{{ mcpStdioSnippet }}</pre>
        </div>
      </div>
    </div>

    <!-- 弹窗 3：主动关联设置 -->
    <div v-if="showSettingsModal" class="ex-modal-mask" @click.self="showSettingsModal = false">
      <div class="ex-modal">
        <div class="ex-modal-head">
          <span class="ex-modal-title">主动关联设置</span>
          <button type="button" class="ex-modal-close" @click="showSettingsModal = false">×</button>
        </div>
        <div class="ex-hint">
          限制本账号可主动发起并保持的朋友设备数量；朋友主动连向你时接受不占此额度。
        </div>
        <div>
          <div class="ex-field-label">
            最多可主动关联朋友设备数（已用 {{ pairingSettings.outbound_used }}，平台上限 {{ pairingSettings.max_outbound_limit }}）
          </div>
          <input
            v-model.number="editOutboundLimit"
            type="number"
            min="0"
            :max="pairingSettings.max_outbound_limit"
            class="ex-input"
          />
        </div>
        <div class="ex-row-between">
          <span class="ex-hint">仅影响新增主动配对，不影响已有连接</span>
          <button type="button" class="ex-btn primary" :disabled="savingSettings" @click="savePairingSettings">
            {{ savingSettings ? '保存中...' : '保存设置' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 弹窗 4：入站远程桌面 60 秒逐次审批（M4） -->
    <div v-if="currentIncomingRemote" class="ex-modal-mask">
      <div class="ex-modal">
        <div class="ex-modal-head">
          <span class="ex-modal-title">🖥️ 远程桌面访问请求</span>
          <span class="ex-pill warn">剩余 {{ currentIncomingRemote.expires_in }}s</span>
        </div>
        <div style="font-size: 14px; line-height: 1.6">
          <strong>{{ currentIncomingRemote.source_user_name || '对方用户' }}</strong>
          （{{ currentIncomingRemote.source_node_name }}）请求远程访问你的设备
          <strong>{{ currentIncomingRemote.target_node_name }}</strong>。
        </div>
        <div v-if="currentIncomingRemote.message" class="ex-hint">
          附言：“{{ currentIncomingRemote.message }}”
        </div>
        <div class="ex-hint">
          仅允许对方通过加密组网（{{ currentIncomingRemote.protocol.toUpperCase() }}:{{ currentIncomingRemote.port }}）建立本次会话，你可随时在顶部横幅一键断开。
        </div>
        <div class="ex-row-between">
          <button
            type="button"
            class="ex-btn danger"
            :disabled="respondingRemoteId === currentIncomingRemote.session_id"
            @click="respondIncomingRemote(currentIncomingRemote, 'reject')"
          >
            拒绝
          </button>
          <button
            type="button"
            class="ex-btn primary"
            :disabled="respondingRemoteId === currentIncomingRemote.session_id"
            @click="respondIncomingRemote(currentIncomingRemote, 'approve')"
          >
            {{ respondingRemoteId === currentIncomingRemote.session_id ? '处理中...' : '同意本次访问' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 弹窗 5：选择网络出口节点 -->
    <div v-if="showExitModal" class="ex-modal-mask" @click.self="showExitModal = false">
      <div class="ex-modal ex-exit-modal" role="dialog" aria-modal="true" aria-label="选择出口节点">
        <div class="ex-modal-head">
          <span class="ex-modal-title">选择出口节点</span>
          <button type="button" class="ex-modal-close" @click="showExitModal = false">×</button>
        </div>

        <div class="ex-hint">
          仅展示已授权的 Linux / OpenWrt 出口节点；选择后请点击卡片中的「应用出口与分流」生效。
        </div>

        <input
          v-if="exitCandidates.length > 5"
          v-model="exitSearchQuery"
          type="text"
          class="ex-input"
          placeholder="搜索节点名称、VIP 或来源（自有 / 好友）..."
        />

        <div class="ex-exit-modal-list">
          <div class="ex-exit-grid" role="radiogroup" aria-label="出口节点列表">
            <button
              v-if="!exitSearchQuery.trim()"
              type="button"
              class="ex-exit-card"
              :class="{ selected: !selectedExitPeer }"
              :aria-checked="!selectedExitPeer"
              role="radio"
              @click="selectExitPeer('')"
            >
              <div class="ex-exit-card-top">
                <span class="ex-exit-dot direct" />
                <span class="ex-exit-name">本机直连</span>
                <span v-if="!selectedExitPeer" class="ex-exit-check">✓</span>
              </div>
              <div class="ex-exit-meta">不走出口节点</div>
            </button>

            <button
              v-for="node in filteredExitCandidates"
              :key="node.id"
              type="button"
              class="ex-exit-card"
              :class="{ selected: selectedExitPeer === node.id, offline: !node.online }"
              :aria-checked="selectedExitPeer === node.id"
              role="radio"
              @click="selectExitPeer(node.id)"
            >
              <div class="ex-exit-card-top">
                <span class="ex-exit-dot" :class="node.online ? 'online' : 'offline'" />
                <span class="ex-exit-name" :title="node.name">{{ node.name }}</span>
                <span v-if="selectedExitPeer === node.id" class="ex-exit-check">✓</span>
              </div>
              <div class="ex-exit-meta">
                <span class="ex-mono">{{ node.vip || '未分配 VIP' }}</span>
                <span class="ex-exit-tag" :class="node.isFriend ? 'friend' : 'own'">
                  {{ node.isFriend ? '好友' : '自有' }}
                </span>
              </div>
            </button>
          </div>

          <div v-if="exitCandidates.length === 0" class="ex-hint" style="margin-top: 8px">
            暂无其他已授权的 Linux / OpenWrt 出口节点
          </div>
          <div
            v-else-if="exitSearchQuery.trim() && filteredExitCandidates.length === 0"
            class="ex-hint"
            style="margin-top: 8px"
          >
            未找到匹配的出口节点
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { notifyError } from 'src/composables/useNotify'
import { errorMessage as displayError, feedback } from 'src/utils/feedback'
import UpdateEntry from '../../components/mynet/UpdateEntry.vue'
import { isLocalMode } from '../../config/localMode'

import { createTunnelControl } from './tunnelControl'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import LocalOnboardingPage from '../local/LocalOnboardingPage.vue'
import { useQuasar } from 'quasar'
import { nodeService } from '../../services/node/nodeService'
import { routesService } from '../../services/route/routesService'
import { enrollUtcEndpoint } from '../../utils/utcEnrollment'
import { utcService } from '../../services/utc/utcService'
import { pairingService, type PairingRequestItem, type PairingSettings } from '../../services/pairing/pairingService'
import {
  parseShareErrorPayload,
  peerSessionService,
  type AvailablePeerShare,
  type LocalShareConfig,
  type RemoteDesktopSession,
} from '../../services/peer/peerSessionService'
import { localApi, localGatewayApi, localHttp } from '../../services/local/localApi'
import { tokenManager } from '../../utils/tokenManager'
import { useAuthStore } from '../../stores/auth'
import { runtimeInterval } from '../../stores/localRead'
import { useExperienceStore } from '../../stores/experience'
import { resolveOnboardingState } from '../../utils/onboardingState'
import {
  SERVICE_PACKS,
  buildDesktopAddress,
  buildMcpHttpSnippet,
  buildMcpStdioSnippet,
  buildShareAddress,
  deviceEmoji,
  formatCountdown,
  formatPairingCode,
  isLinuxOrRouter,
  type ExtremeDevice,
} from './extremePresets'
import './extreme.css'

const $q = useQuasar()
const router = useRouter()
const authStore = useAuthStore()
const experienceStore = useExperienceStore()

const loading = ref(false)
const hasProbed = ref(false)
const detailsLoading = ref(false)
const refreshingLocal = ref(false)
let disposed = false
const cloudAuthMissing = ref(false)
const devices = ref<ExtremeDevice[]>([])
const deviceStatusMap = ref<Record<string, 'online' | 'waiting' | 'offline'>>({})
const selectedId = ref('')
const localNodeId = ref('')
const localDriver = ref('')
const tunnel = createTunnelControl(localGatewayApi, () => localNodeId.value)
const { phase, button, action, busy, error: tunnelError } = tunnel
let tunnelTimer: ReturnType<typeof setInterval> | undefined

// Modals
const showPairModal = ref(false)
const showMcpModal = ref(false)
const showSettingsModal = ref(false)
const showExitModal = ref(false)
const exitSearchQuery = ref('')

// M3 Local & Peer Share state
const DEFAULT_SHARE_PATH = '~/MyNetShare'
const SHARED_WITH_ME_PAGE_SIZE = 3
const shareTab = ref<'mine' | 'sharedWithMe'>('mine')
const sharedWithMePage = ref(1)
const availablePeerShares = ref<AvailablePeerShare[]>([])
const shareConfig = ref<LocalShareConfig>({
  enabled: false,
  allow_friends: true,
  path: DEFAULT_SHARE_PATH,
  share_name: 'MyNetShare',
  username: 'mynetshare',
  running: false,
})
const sharePathInput = ref(DEFAULT_SHARE_PATH)
const shareAllowFriends = ref(true)
const savingShareConfig = ref(false)
const togglingShare = ref(false)
const openingShare = ref(false)
const openingSharePeerId = ref('')

// M4 Remote Desktop state
const requestingRemote = ref(false)
const outgoingRemoteSession = ref<RemoteDesktopSession | null>(null)
const outgoingRemoteCountdown = ref(0)
const outgoingLaunchedId = ref('')
const incomingRemotePending = ref<RemoteDesktopSession[]>([])
const incomingRemoteActive = ref<RemoteDesktopSession[]>([])
const respondingRemoteId = ref('')
const endingRemoteId = ref('')

// Exit & DNS split routing state
const selectedExitPeer = ref('')
const lastAppliedExitPeer = ref('')
const selectedExitLabel = ref('')
const dnsSources = ref<string[]>(['peer', 'clean_public'])
const selectedPackIds = ref<string[]>([])
const customDomainsText = ref('')
const accelRuntimeActive = ref(false)
const accelStatusText = ref('未开启')
const applyingExit = ref(false)
const unlinking = ref(false)

// UTC state
const utcEnabled = ref(false)
const utcConfigured = ref(false)
const utcRefsReady = ref(false)
const utcRunning = ref(false)
const togglingUtc = ref(false)

// Pairing state
const pairingCode = ref('')
const codeCountdown = ref(0)
const generatingCode = ref(false)
const inputCode = ref('')
const inputMessage = ref('')
const submittingPair = ref(false)
const respondingId = ref('')
const incomingRequests = ref<PairingRequestItem[]>([])
const pairingSettings = ref<PairingSettings>({
  outbound_used: 0,
  outbound_limit: 5,
  max_outbound_limit: 20,
})
const editOutboundLimit = ref(5)
const savingSettings = ref(false)

// MCP probe state
const probingMcp = ref(false)
const mcpToolsCount = ref<number | null>(null)
const mcpHttpSnippet = buildMcpHttpSnippet(8096)
const mcpStdioSnippet = buildMcpStdioSnippet()

let countdownTimer: ReturnType<typeof setInterval> | null = null
let incomingRemoteTimer: ReturnType<typeof setInterval> | null = null
let outgoingRemotePollTimer: ReturnType<typeof setInterval> | null = null
let outgoingRemoteTickTimer: ReturnType<typeof setInterval> | null = null

const currentIncomingRemote = computed(() => incomingRemotePending.value[0] || null)
const activeOutgoingForSelected = computed(() => {
  const s = outgoingRemoteSession.value
  if (!s || !selectedDevice.value) return null
  if (s.target_node_id !== selectedDevice.value.id) return null
  if (s.status !== 'pending' && s.status !== 'approved') return null
  return s
})

const sortedDevices = computed(() => {
  const rank = (d: ExtremeDevice) => {
    if (d.isLocal) return 0
    const st = deviceStatusMap.value[d.id]
    if (st === 'online' || d.online) return 1
    if (st === 'waiting') return 2
    return 3
  }
  return [...devices.value].sort((a, b) => rank(a) - rank(b))
})

const sharedWithMePeers = computed<ExtremeDevice[]>(() => {
  return availablePeerShares.value.map((item) => ({
    id: item.node_id,
    name: item.node_name || `节点 ${item.node_id}`,
    vip: item.vip || '',
    os: formatPlatform(item.os || ''),
    online: Boolean(item.online),
    isLocal: false,
    isFriend: Boolean(item.is_friend),
    isExitCandidate: false,
    ...(item.owner_name ? { ownerName: item.owner_name } : {}),
    ...(item.share_name ? { shareName: item.share_name } : {}),
  }))
})
const sharedWithMeTotalPages = computed(() =>
  Math.max(1, Math.ceil(sharedWithMePeers.value.length / SHARED_WITH_ME_PAGE_SIZE))
)
const pagedSharedWithMePeers = computed(() => {
  const safePage = Math.min(Math.max(1, sharedWithMePage.value), sharedWithMeTotalPages.value)
  const start = (safePage - 1) * SHARED_WITH_ME_PAGE_SIZE
  return sharedWithMePeers.value.slice(start, start + SHARED_WITH_ME_PAGE_SIZE)
})
watch(sharedWithMeTotalPages, (total) => {
  if (sharedWithMePage.value > total) sharedWithMePage.value = total
})
const localDevice = computed(
  () => sortedDevices.value.find((d) => d.isLocal) || null
)
const onboardingResolution = computed(() =>
  resolveOnboardingState({
    isLocalMode: isLocalMode(),
    loading: loading.value,
    daemonError: experienceStore.error,
    experience: experienceStore.experience,
    authAuthenticated: authStore.isAuthenticated,
    localNodeId: localNodeId.value,
    hasConfirmedLocalDevice: Boolean(localDevice.value),
    localDeviceOnline: Boolean(localDevice.value?.online)
  })
)
const daemonUnavailable = computed(() => hasProbed.value && onboardingResolution.value.daemonUnavailable)
const needsOnboarding = computed(
  () => hasProbed.value && onboardingResolution.value.needsOnboarding && !onboardingResolution.value.needsLogin
)
const selectedDevice = computed(
  () => devices.value.find((d) => d.id === selectedId.value) || localDevice.value
)

const exitCandidates = computed(() => {
  const cands = devices.value.filter((d) => !d.isLocal && d.isExitCandidate)
  // 若本机已配置了一个出口（例如未登录云端时从 localapi 读到），兜底展示在下拉框中，避免显示空白
  if (selectedExitPeer.value && !cands.some((c) => c.id === selectedExitPeer.value)) {
    const matched = devices.value.find((d) => d.id === selectedExitPeer.value)
    if (matched) {
      return [matched, ...cands]
    }
    return [
      {
        id: selectedExitPeer.value,
        name: selectedExitLabel.value || `出口节点 ${selectedExitPeer.value}`,
        vip: '',
        os: 'linux',
        online: true,
        isLocal: false,
        isFriend: false,
        isExitCandidate: true,
      },
      ...cands,
    ]
  }
  return cands
})

const selectedExitNode = computed(() => {
  if (!selectedExitPeer.value) return null
  return exitCandidates.value.find((c) => c.id === selectedExitPeer.value) || null
})

const filteredExitCandidates = computed(() => {
  const q = exitSearchQuery.value.trim().toLowerCase()
  if (!q) return exitCandidates.value
  return exitCandidates.value.filter(
    (node) =>
      node.name.toLowerCase().includes(q) ||
      (node.vip && node.vip.toLowerCase().includes(q)) ||
      (node.isFriend ? '好友' : '自有').includes(q)
  )
})

function openExitModal() {
  exitSearchQuery.value = ''
  showExitModal.value = true
}

function selectExitPeer(peerId: string) {
  selectedExitPeer.value = peerId
  showExitModal.value = false
  exitSearchQuery.value = ''
}

const shareAddress = computed(() => {
  const dev = selectedDevice.value
  const name = dev?.isLocal ? shareConfig.value.share_name : dev?.shareName
  return buildShareAddress(dev?.vip || '', name)
})
const desktopAddress = computed(() => buildDesktopAddress(selectedDevice.value?.vip || ''))

const mergedDomains = computed(() => {
  const set = new Set<string>()
  for (const pack of SERVICE_PACKS) {
    if (selectedPackIds.value.includes(pack.id)) {
      for (const d of pack.domains) set.add(d)
    }
  }
  const extra = customDomainsText.value
    .split(/[\n,;\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  for (const d of extra) set.add(d)
  return Array.from(set)
})

function notify(message: string, type: 'positive' | 'negative' | 'info' = 'info') {
  if (type === 'negative') return notifyError(message)
  $q.notify({ message, type, position: 'top', timeout: 2400 })
}

async function copyText(text: string, okMsg: string) {
  try {
    await navigator.clipboard.writeText(text)
    notify(okMsg, 'positive')
  } catch {
    notify('复制失败，请手动选中复制', 'negative')
  }
}

function goCloudLogin() {
  router.push('/auth/login?redirect=/lite')
}

function selectDevice(id: string) {
  selectedId.value = id
}

function togglePack(packId: string) {
  if (selectedPackIds.value.includes(packId)) {
    selectedPackIds.value = selectedPackIds.value.filter((id) => id !== packId)
  } else {
    selectedPackIds.value = [...selectedPackIds.value, packId]
  }
}

function startCountdown(seconds: number) {
  if (countdownTimer) clearInterval(countdownTimer)
  codeCountdown.value = Math.max(0, Math.floor(seconds))
  countdownTimer = setInterval(() => {
    if (codeCountdown.value <= 1) {
      codeCountdown.value = 0
      pairingCode.value = ''
      if (countdownTimer) {
        clearInterval(countdownTimer)
        countdownTimer = null
      }
      return
    }
    codeCountdown.value -= 1
  }, 1000)
}

function resolveCloudStatusState(item: Record<string, unknown>): 'online' | 'waiting' | 'offline' {
  const ns = item.node_status ?? item.status
  if (ns === 2 || ns === '2' || ns === 'online' || item.is_online === true || item.online === true) {
    return 'online'
  }
  if (ns === 1 || ns === '1' || ns === 'active' || ns === 'enabled') {
    return 'waiting'
  }
  return 'offline'
}

function deviceDotClass(dev: ExtremeDevice): string {
  if (dev.isLocal && isLocalMode()) {
    if (phase.value === 'running') return 'online'
    return phase.value === 'stopped' || phase.value === 'failed' ? 'offline' : 'waiting'
  }
  if (dev.isLocal) return dev.online ? 'online' : 'offline'
  const st = deviceStatusMap.value[dev.id]
  if (st) return st
  return dev.online ? 'online' : 'offline'
}

function deviceStatusText(dev: ExtremeDevice): string {
  if (dev.isLocal && isLocalMode()) return tunnel.label.value
  const st = deviceDotClass(dev)
  if (st === 'online') return '在线'
  if (st === 'waiting') return '待连接'
  return '离线'
}

function formatOverlayIp(raw: unknown): string {
  if (raw === null || raw === undefined) return ''
  const s = String(raw).trim()
  if (!s) return ''
  if (/^\d+$/.test(s)) {
    const n = Number(s)
    if (n > 0 && n <= 0xffffffff) {
      return `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`
    }
  }
  return s
}

function isExitCapableNode(item: Record<string, unknown>, os: string): boolean {
  const nodeType = Number(item.node_type ?? 0)
  // 后端 Node::NODE_TYPE_GATEWAY (4) | Node::NODE_TYPE_PROXY (64)
  if (Number.isFinite(nodeType) && (nodeType & (4 | 64)) !== 0) {
    return true
  }
  return isLinuxOrRouter(os)
}

function formatPlatform(raw: string): string {
  const s = (raw || '').toLowerCase()
  if (s.includes('darwin') || s.includes('mac')) return 'macOS'
  if (s.includes('win')) return 'Windows'
  if (s.includes('openwrt')) return 'OpenWrt'
  if (s.includes('linux')) return 'Linux'
  return raw
}

/**
 * 第一层：无条件从本机 localapi 组装本机节点与已组网对端，
 * 确保即使未登录云端 JWT，本机节点、VIP、在线态与当前出口也 100% 真实可见。
 */
async function loadLocalLayer(): Promise<Map<string, ExtremeDevice>> {
  const map = new Map<string, ExtremeDevice>()

  const local = isLocalMode()
  const [nodeStatusRes, identityRes, capRes, accRes] = await Promise.allSettled([
    local ? experienceStore.nodeStatus : localGatewayApi.getNodeStatus(),
    local ? { data: { data: experienceStore.identityInfo } } : localHttp.get('/config/identity'),
    local ? experienceStore.capabilities : localApi.getCapabilities(),
    local ? experienceStore.acceleration : localApi.getAccelerationStatus(),
  ])

  let identityName = ''
  if (identityRes.status === 'fulfilled') {
    const raw = (identityRes.value.data as { data?: { node_name?: string; node_id?: string } })?.data
    identityName = String(raw?.node_name || '')
    if (!localNodeId.value && raw?.node_id) {
      localNodeId.value = String(raw.node_id)
    }
  }

  let localPlatform = ''
  if (capRes.status === 'fulfilled' && capRes.value) {
    localPlatform = formatPlatform(capRes.value.platform || '')
  }

  tunnel.sync(nodeStatusRes.status === 'fulfilled' ? nodeStatusRes.value : undefined)
  if (nodeStatusRes.status === 'fulfilled') {
    const ns = nodeStatusRes.value
    const id = String(ns.node_id || localNodeId.value || '')
    if (id) localNodeId.value = id
    localDriver.value = ns.driver === 'wireguard' ? 'WireGuard' : ns.driver ? 'OpenGNB' : ''
    const online = ns.state === 'RUNNING' || ns.tun_up === true || ns.process_up === true
    if (id || ns.overlay_ip) {
      const devId = id || 'local-node'
      map.set(devId, {
        id: devId,
        name: identityName || `本机节点 ${id ? id.slice(-4) : ''}`.trim(),
        vip: String(ns.overlay_ip || ''),
        os: localPlatform || '本机',
        online,
        isLocal: true,
        isFriend: false,
        isExitCandidate: isLinuxOrRouter(localPlatform),
      })
    }

    // 同步本机已知对端（先读名字缓存）
    const peers = (ns.peers || []).filter((p) => !p.is_self && p.node_id)
    if (peers.length > 0) {
      let peerNames: Record<string, string> = {}
      try {
        const res = local ? { names: experienceStore.nodeNames } : await localApi.getNodeNames(peers.map((p) => String(p.node_id)))
        peerNames = res.names || {}
      } catch {
        /* 无缓存时回退 peer.node_name / node_id */
      }
      for (const p of peers) {
        const pid = String(p.node_id)
        if (!pid || map.has(pid)) continue
        const pName = peerNames[pid] || p.node_name || `节点 ${pid.slice(-4)}`
        map.set(pid, {
          id: pid,
          name: pName,
          vip: String(p.overlay || ''),
          os: '',
          online: !!p.routed,
          isLocal: false,
          isFriend: false,
          isExitCandidate: false,
        })
      }
    }
  }

  if (accRes.status === 'fulfilled' && accRes.value) {
    const acc = accRes.value
    selectedExitPeer.value = acc.exit_peer || ''
    lastAppliedExitPeer.value = selectedExitPeer.value
    selectedExitLabel.value = acc.exit_label || ''
    if (Array.isArray(acc.dns_sources) && acc.dns_sources.length > 0) {
      dnsSources.value = acc.dns_sources
    }
    accelRuntimeActive.value = !!acc.runtime?.active
    accelStatusText.value = acc.message || (acc.enabled ? '已启用' : '未开启')
    if (Array.isArray(acc.custom_domains) && acc.custom_domains.length > 0) {
      const packDomainSet = new Set(SERVICE_PACKS.flatMap((p) => p.domains))
      const matchedPacks = SERVICE_PACKS.filter((p) =>
        p.domains.every((d) => acc.custom_domains!.includes(d))
      ).map((p) => p.id)
      selectedPackIds.value = matchedPacks
      const extras = acc.custom_domains.filter((d) => !packDomainSet.has(d))
      customDomainsText.value = extras.join('\n')
    }
  }

  return map
}

// Lite 的补充资料不能阻塞本机面板。按用户、网络区和本机节点隔离，切换视图复用在途请求。
function liteKey(name: string) {
  return JSON.stringify(['lite', authStore.user?.user_id || authStore.user?.email,
    authStore.currentTenant?.tenant_id, localNodeId.value, name])
}

function liteRead<T>(name: string, fetchValue: () => Promise<T>, force: boolean, ttl = Infinity) {
  return experienceStore.readSetting(liteKey(name), fetchValue, force, ttl)
}

async function loadDetails(force: boolean) {
  const scope = liteKey('details')
  const [utcRes, shareRes] = await Promise.allSettled([
    liteRead('utc', () => localApi.getUtcStatus(), force, runtimeInterval),
    liteRead('share', () => peerSessionService.getLocalShareConfig(), force),
  ])
  detailsLoading.value = false
  if (disposed || scope !== liteKey('details')) return
  if (utcRes.status === 'fulfilled') {
    utcEnabled.value = !!utcRes.value.enabled
    utcConfigured.value = !!utcRes.value.configured
    utcRefsReady.value = !!utcRes.value.refs_ready
    utcRunning.value = !!utcRes.value.running
  }

  if (shareRes.status === 'fulfilled' && shareRes.value) {
    shareConfig.value = shareRes.value
    sharePathInput.value = shareRes.value.path || DEFAULT_SHARE_PATH
    shareAllowFriends.value = shareRes.value.allow_friends !== false
  }
}

/**
 * 第二层：若已登录云端，叠加完整自有设备、朋友设备、OS/出口资格与配对请求。
 */
async function refreshAvailablePeerShares() {
  if (!authStore.isAuthenticated && !tokenManager.getAccessToken()) {
    availablePeerShares.value = []
    return
  }
  try {
    availablePeerShares.value = await liteRead('shares',
      () => peerSessionService.listAvailablePeerShares(localNodeId.value || undefined), true, runtimeInterval)
  } catch {
    /* 云端共享列表瞬时失败时保留当前缓存 */
  }
}

function switchShareTab(tab: 'mine' | 'sharedWithMe') {
  shareTab.value = tab
  if (tab === 'sharedWithMe') {
    refreshAvailablePeerShares().catch(() => undefined)
  }
}

async function mergeCloudLayer(map: Map<string, ExtremeDevice>, force: boolean) {
  if (!authStore.isAuthenticated && !tokenManager.getAccessToken()) {
    cloudAuthMissing.value = true
    availablePeerShares.value = []
    return
  }

  const scope = liteKey('cloud')
  const [nodesRes, routesRes, reqRes, setRes, sharesRes] = await Promise.allSettled([
    liteRead('nodes', () => nodeService.getNodes({ per_page: 100 }, force), force, 5 * runtimeInterval),
    liteRead('routes', () => routesService.getOverview(), force, 5 * runtimeInterval),
    liteRead('requests', () => pairingService.listRequests(), force, runtimeInterval),
    liteRead('pairing', () => pairingService.getSettings(), force),
    liteRead('shares', () => peerSessionService.listAvailablePeerShares(localNodeId.value || undefined), force, runtimeInterval),
  ])
  if (disposed || scope !== liteKey('cloud')) return

  if (sharesRes.status === 'fulfilled') {
    availablePeerShares.value = sharesRes.value
  }

  const anyCloudOk =
    nodesRes.status === 'fulfilled' ||
    routesRes.status === 'fulfilled' ||
    reqRes.status === 'fulfilled'
  cloudAuthMissing.value = !anyCloudOk

  const ownNodeIds = new Set<string>()
  if (localNodeId.value) ownNodeIds.add(localNodeId.value)

  if (nodesRes.status === 'fulfilled') {
    const raw = nodesRes.value as unknown as {
      data?: { nodes?: unknown[] | { data?: unknown[] }; data?: unknown[] } | unknown[]
    }
    const rawData = raw.data
    const rawNodes = rawData && !Array.isArray(rawData) ? rawData.nodes : undefined
    const arr = Array.isArray(rawData)
      ? rawData
      : Array.isArray(rawNodes)
        ? rawNodes
        : rawNodes && typeof rawNodes === 'object' && Array.isArray((rawNodes as { data?: unknown[] }).data)
          ? (rawNodes as { data: unknown[] }).data
          : rawData && !Array.isArray(rawData) && Array.isArray(rawData.data)
            ? rawData.data
            : []

    for (const item of arr as Record<string, unknown>[]) {
      const id = String(item.node_id ?? item.id ?? '')
      if (!id) continue
      ownNodeIds.add(id)
      const existing = map.get(id)
      const os = formatPlatform(String(item.os_type ?? item.os_name ?? item.os ?? item.platform ?? existing?.os ?? ''))
      const isLocal = existing?.isLocal || (localNodeId.value !== '' && id === localNodeId.value)
      const st = resolveCloudStatusState(item)
      deviceStatusMap.value[id] = isLocal && existing?.online ? 'online' : st
      map.set(id, {
        id,
        name: String(item.node_name ?? item.name ?? existing?.name ?? `节点 ${id}`),
        // 本机实时 VIP / 在线态优先于云端心跳；云端整型 IP 转为点分十进制
        vip: existing?.vip || formatOverlayIp(item.virtual_ip ?? item.node_ip ?? item.vip ?? item.ip),
        os,
        online: isLocal && existing ? existing.online : st === 'online',
        isLocal,
        isFriend: false,
        isExitCandidate: isExitCapableNode(item, os),
      })
    }
  }

  if (routesRes.status === 'fulfilled') {
    const ov = routesRes.value
    // Only legacy servers supply a detail array. Never infer devices from a count.
    const details = ov.routes ?? ('active_routes' in ov ? ov.active_routes : undefined)
    const routes = Array.isArray(details)
      ? details.filter((item: unknown): item is Record<string, unknown> => !!item && typeof item === 'object')
      : []
    for (const r of routes) {
      const targetId = String(r.target_node_id ?? r.peer_node_id ?? '')
      const sourceId = String(r.source_node_id ?? r.node_id ?? '')
      const peerId = targetId && targetId !== localNodeId.value ? targetId : sourceId
      if (!peerId) continue
      const existing = map.get(peerId)
      const owner = String(r.peer_user_name ?? r.target_user_name ?? r.owner_name ?? '')
      const isCrossUser =
        r.is_friend === true ||
        owner !== '' ||
        (ownNodeIds.size > 0 && !ownNodeIds.has(peerId))
      if (existing && !existing.isFriend && !isCrossUser) continue

      const os = formatPlatform(String(r.peer_os ?? r.target_os ?? r.os ?? existing?.os ?? ''))
      const rawRouteId = r.route_id !== undefined && r.route_id !== null ? String(r.route_id).trim() : ''
      const rawId = r.id !== undefined && r.id !== null ? String(r.id).trim() : ''
      const routeId = rawRouteId && (!rawId || rawId === rawRouteId) ? rawRouteId : ''
      const st = resolveCloudStatusState(r)
      if (!deviceStatusMap.value[peerId]) {
        deviceStatusMap.value[peerId] = st
      }
      map.set(peerId, {
        id: peerId,
        name: String(r.peer_node_name ?? r.target_node_name ?? existing?.name ?? `节点 ${peerId}`),
        vip: existing?.vip || String(r.peer_virtual_ip ?? r.target_virtual_ip ?? r.virtual_ip ?? ''),
        os,
        online: st === 'online' || !!existing?.online,
        isLocal: false,
        isFriend: isCrossUser,
        isExitCandidate: isLinuxOrRouter(os) && r.allow_exit !== false,
        ...(owner ? { ownerName: owner } : {}),
        ...(routeId ? { routeId } : {}),
      })
    }
  }

  if (reqRes.status === 'fulfilled') {
    incomingRequests.value = (reqRes.value.incoming || []).filter((r) => r.status === 'pending')
  }
  if (setRes.status === 'fulfilled') {
    pairingSettings.value = setRes.value
    editOutboundLimit.value = setRes.value.outbound_limit
  }
}

function displayDevices(map: Map<string, ExtremeDevice>) {
  const list = Array.from(map.values())
  devices.value = list
  if (!selectedId.value || !map.has(selectedId.value)) {
    selectedId.value = localDevice.value?.id || list[0]?.id || ''
  }
}

async function refreshAll(force = true) {
  if (busy.value || loading.value) return
  tunnelError.value = ''
  loading.value = true
  refreshingLocal.value = true
  detailsLoading.value = true
  try {
    if (isLocalMode()) {
      // 从专业版进入时先展示确认过的本机数据，过期检查和云端请求都不挡首屏。
      if (!force && experienceStore.nodeReady && !experienceStore.nodeStale && experienceStore.experience) {
        const cached = await loadLocalLayer()
        if (disposed) return
        displayDevices(cached)
        hasProbed.value = true
      }
      await experienceStore.refreshAll(force)
      if (!force || !experienceStore.nodeReady) await experienceStore.refreshNode(false)
      if (disposed) return
      const wizard = experienceStore.experience?.wizard as
        | { logged_in?: boolean; user_email?: string; user_id?: string | number; tenant_id?: string | number }
        | undefined
      if (wizard) {
        authStore.syncFromLocalSession(wizard)
      }
    }
    if (disposed) return
    const map = await loadLocalLayer()
    if (disposed) return
    refreshingLocal.value = false
    if ((!devices.value.length || !force) && map.size) {
      displayDevices(map)
      hasProbed.value = true
    }
    const details = loadDetails(force)
    await mergeCloudLayer(map, force)
    if (!disposed) displayDevices(map)
    await details
  } finally {
    refreshingLocal.value = false
    detailsLoading.value = false
    loading.value = false
    hasProbed.value = true
  }
}

async function onOnboardingCompleted() {
  await refreshAll()
}

watch(needsOnboarding, (need, prevNeed) => {
  if (prevNeed && !need && !loading.value) {
    refreshAll().catch(() => undefined)
  }
})

watch(
  () => [hasProbed.value, loading.value, onboardingResolution.value.needsLogin] as const,
  ([probed, isLoading, needLogin]) => {
    if (probed && !isLoading && needLogin && isLocalMode()) {
      router.replace({ path: '/auth/login', query: { redirect: '/lite' } }).catch(() => undefined)
    }
  }
)

async function applyExitConfig() {
  applyingExit.value = true
  const previousExitPeer = lastAppliedExitPeer.value
  try {
    const enabled = selectedExitPeer.value !== ''
    await localApi.putAcceleration({
      enabled,
      dns_enabled: enabled,
      dns_sources: dnsSources.value,
      exit_peer: selectedExitPeer.value,
      custom_domains: mergedDomains.value,
    })
    await localApi.applyAcceleration()
    lastAppliedExitPeer.value = selectedExitPeer.value
    await refreshAll()
    notify(enabled ? '出口与分流规则已生效' : '已切换回本机直连', 'positive')
  } catch (err) {
    selectedExitPeer.value = previousExitPeer
    notify(err instanceof Error ? err.message : '应用出口配置失败', 'negative')
  } finally {
    applyingExit.value = false
  }
}

async function toggleUtc() {
  togglingUtc.value = true
  try {
    const next = !utcEnabled.value
    if (next && !utcConfigured.value) {
      if (!utcRefsReady.value) {
        const installed = await enrollUtcEndpoint(localNodeId.value || undefined, {
          createUtcEnrollCsr: localApi.createUtcEnrollCsr,
          enrollClient: utcService.enrollClient,
          installUtcEnrollBundle: localApi.installUtcEnrollBundle,
        })
        utcRefsReady.value = !!installed.refs_ready
      }
      const remote = await utcService.getClientConfig(
        localNodeId.value ? { node_id: localNodeId.value } : undefined
      )
      if (!remote.peers || remote.peers.length === 0) {
        notify('云端暂无已建立的 UTC 配对，请先在专业控制台建立配对', 'info')
        return
      }
      const synced = await localApi.syncUtcConfig({
        edge_candidates: remote.edge_candidates,
        ...(remote.edge_candidate_pins ? { edge_candidate_pins: remote.edge_candidate_pins } : {}),
        peers: remote.peers.map((p) => ({
          name: p.name,
          transport_id: p.transport_id,
        })),
      })
      utcConfigured.value = !!synced.configured
      utcRefsReady.value = !!synced.refs_ready
    }
    const res = await localApi.putUtcAcceleration(next)
    experienceStore.invalidateSettings(liteKey('utc'))
    utcEnabled.value = !!res.enabled
    utcConfigured.value = !!res.configured
    utcRefsReady.value = !!res.refs_ready
    utcRunning.value = !!res.running
    notify(next ? '已开启本机 UTC 加速' : '已关闭本机 UTC 加速', 'positive')
  } catch (err) {
    notify(displayError(err, '切换 UTC 加速失败'), 'negative')
  } finally {
    togglingUtc.value = false
  }
}

function clearOutgoingRemoteTimers() {
  if (outgoingRemotePollTimer) {
    clearInterval(outgoingRemotePollTimer)
    outgoingRemotePollTimer = null
  }
  if (outgoingRemoteTickTimer) {
    clearInterval(outgoingRemoteTickTimer)
    outgoingRemoteTickTimer = null
  }
}

const editingSharePath = ref(false)
const openingShareDir = ref(false)

function startEditSharePath() {
  sharePathInput.value = shareConfig.value.path || sharePathInput.value || DEFAULT_SHARE_PATH
  editingSharePath.value = true
}

function cancelEditSharePath() {
  sharePathInput.value = shareConfig.value.path || sharePathInput.value
  editingSharePath.value = false
}

async function openLocalShareDir() {
  openingShareDir.value = true
  try {
    const res = await peerSessionService.openLocalShareDir()
    if (res.opened) {
      notify('已在系统文件管理器中打开共享目录', 'positive')
    } else if (res.launch_requested) {
      notify('已提交打开共享目录请求，请在系统文件管理器中查看', 'info')
    } else {
      notify('未能确认打开共享目录，请手动访问当前路径', 'negative')
    }
  } catch (err) {
    const errInfo = parseShareErrorPayload(err)
    if (errInfo.status === 404) {
      const target = shareConfig.value.path || sharePathInput.value
      $q.notify({
        type: 'warning',
        position: 'top',
        timeout: 6000,
        message: target
          ? `当前本机服务版本暂不支持自动打开目录，请升级后重试（路径：${target}）`
          : '当前本机服务版本暂不支持自动打开目录，请升级后重试',
        actions: target
          ? [
              {
                label: '复制路径',
                color: 'white',
                handler: () => {
                  copyText(target, '已复制共享目录路径').catch(() => {})
                },
              },
            ]
          : [],
      })
    } else {
      notify(errInfo.message || displayError(err, feedback('openShare')), 'negative')
    }
  } finally {
    openingShareDir.value = false
  }
}

async function syncLocalShareStatusToCloud(cfg: LocalShareConfig) {
  if (cloudAuthMissing.value || !localNodeId.value) return
  try {
    await peerSessionService.reportLocalShareStatus({
      node_id: localNodeId.value,
      running: cfg.running,
      allow_friends: cfg.allow_friends,
      share_name: cfg.share_name,
    })
  } catch {
    /* mynetd 已异步上报，前端兜底上报失败不阻断操作 */
  }
}

async function saveShareConfig() {
  savingShareConfig.value = true
  try {
    const res = await peerSessionService.updateLocalShareConfig({
      path: sharePathInput.value.trim() || DEFAULT_SHARE_PATH,
      allow_friends: shareAllowFriends.value,
    })
    experienceStore.invalidateSettings(liteKey('share'))
    shareConfig.value = res
    sharePathInput.value = res.path || sharePathInput.value
    shareAllowFriends.value = res.allow_friends !== false
    editingSharePath.value = false
    syncLocalShareStatusToCloud(res).catch(() => undefined)
    notify('共享目录配置已保存', 'positive')
  } catch (err) {
    const errInfo = parseShareErrorPayload(err)
    notify(errInfo.message || displayError(err, feedback('saveShare')), 'negative')
  } finally {
    savingShareConfig.value = false
  }
}

async function toggleShareServe() {
  const action = shareConfig.value.running ? 'stop' : 'start'
  togglingShare.value = true
  try {
    const res = await peerSessionService.toggleLocalShareServe(
      action,
      action === 'start' ? localDevice.value?.vip : undefined
    )
    experienceStore.invalidateSettings(liteKey('share'))
    shareConfig.value = res
    syncLocalShareStatusToCloud(res).catch(() => undefined)
    notify(action === 'start' ? '本机共享文件夹已开启' : '本机共享文件夹已停止', 'positive')
  } catch (err: unknown) {
    const errInfo = parseShareErrorPayload(err)
    notify(errInfo.message || displayError(err, feedback('share')), 'negative')
  } finally {
    togglingShare.value = false
  }
}

async function openPeerShareForDevice(target: ExtremeDevice) {
  if (!target.vip) return
  openingSharePeerId.value = target.id
  if (selectedDevice.value?.id === target.id) {
    openingShare.value = true
  }
  try {
    let vip = target.vip
    let shareName = target.shareName || 'MyNetShare'
    let username = 'mynetshare'

    if (!cloudAuthMissing.value && localDevice.value?.id && target.id !== localDevice.value.id) {
      const session = await peerSessionService.openShare({
        source_node_id: localDevice.value.id,
        target_node_id: target.id,
        ...(target.shareName ? { share_name: target.shareName } : {}),
      })
      vip = session.vip || vip
      shareName = session.share_name || shareName
      username = session.username || username
    }

    const mountRes = await peerSessionService.mountPeerShare({
      vip,
      share_name: shareName,
      username,
    })
    if (mountRes.mounted) {
      notify('已拉起系统文件管理器连接共享目录', 'positive')
    } else {
      notify(mountRes.guidance || '未能拉起系统文件管理器，请手动使用分享链接连接', 'negative')
    }
  } catch (err) {
    const errInfo = parseShareErrorPayload(err)
    notify(errInfo.message || '原生挂载未就绪，请复制分享链接手动连接', 'negative')
  } finally {
    if (openingSharePeerId.value === target.id) {
      openingSharePeerId.value = ''
    }
    openingShare.value = false
  }
}

async function openPeerShare() {
  if (!selectedDevice.value) return
  await openPeerShareForDevice(selectedDevice.value)
}

async function launchNativeRemote(session: RemoteDesktopSession) {
  try {
    await peerSessionService.openNativeRemoteDesktop({
      vip: session.vip,
      port: session.port,
      protocol: session.protocol,
    })
    notify(`已拉起原生远程桌面客户端（${session.protocol.toUpperCase()}）`, 'positive')
  } catch {
    const addr = `${session.protocol}://${session.vip}:${session.port}`
    await copyText(addr, '未能自动拉起客户端，已复制连接地址')
  }
}

function startOutgoingRemotePolling(session: RemoteDesktopSession) {
  clearOutgoingRemoteTimers()
  outgoingRemoteCountdown.value = Math.max(0, session.expires_in || 60)

  outgoingRemoteTickTimer = setInterval(() => {
    if (outgoingRemoteCountdown.value > 0) {
      outgoingRemoteCountdown.value -= 1
    }
  }, 1000)

  outgoingRemotePollTimer = setInterval(() => {
    pollOutgoingRemoteSession(session.session_id)
  }, 2000)
}

async function pollOutgoingRemoteSession(sessionId: string) {
  try {
    const latest = await peerSessionService.getRemoteDesktopSession(sessionId)
    outgoingRemoteSession.value = latest
    if (latest.status === 'pending') {
      outgoingRemoteCountdown.value = Math.max(0, latest.expires_in || 0)
      return
    }
    clearOutgoingRemoteTimers()
    if (latest.status === 'approved') {
      if (outgoingLaunchedId.value !== latest.session_id) {
        outgoingLaunchedId.value = latest.session_id
        notify('对方已同意远程桌面访问，正在打开客户端', 'positive')
        await launchNativeRemote(latest)
      }
    } else if (latest.status === 'rejected') {
      notify(latest.reject_reason || '对方已拒绝本次远程桌面访问', 'negative')
      outgoingRemoteSession.value = null
    } else if (latest.status === 'expired') {
      notify('远程桌面申请已超时（60 秒未确认）', 'info')
      outgoingRemoteSession.value = null
    } else if (latest.status === 'ended') {
      notify('远程桌面会话已结束', 'info')
      outgoingRemoteSession.value = null
    }
  } catch {
    /* 轮询瞬时失败忽略，等待下次重试 */
  }
}

async function openPeerDesktop() {
  if (!selectedDevice.value?.vip) return
  if (cloudAuthMissing.value || !localDevice.value?.id) {
    notify('请先登录云端账号后再发起远程桌面审批', 'info')
    return
  }
  requestingRemote.value = true
  try {
    const session = await peerSessionService.requestRemoteDesktop({
      source_node_id: localDevice.value.id,
      target_node_id: selectedDevice.value.id,
    })
    outgoingRemoteSession.value = session
    outgoingLaunchedId.value = ''
    startOutgoingRemotePolling(session)
    notify('远程桌面申请已发送，等待对方 60 秒内确认', 'positive')
  } catch (err: unknown) {
    const msg = displayError(err, feedback('desktop'))
    notify(msg, 'negative')
  } finally {
    requestingRemote.value = false
  }
}

async function endOutgoingRemote() {
  const s = outgoingRemoteSession.value
  clearOutgoingRemoteTimers()
  outgoingRemoteSession.value = null
  outgoingLaunchedId.value = ''
  if (!s) return
  try {
    await peerSessionService.respondRemoteDesktop(s.session_id, 'end')
    notify('远程桌面会话已结束', 'info')
  } catch {
    /* 已过期或已结束忽略 */
  }
}

async function pollIncomingRemote() {
  if (!authStore.isAuthenticated && !tokenManager.getAccessToken()) return
  try {
    const res = await peerSessionService.listIncomingRemote()
    incomingRemotePending.value = res.pending || []
    incomingRemoteActive.value = res.active || []
  } catch {
    /* 静默忽略轮询异常 */
  }
}

async function respondIncomingRemote(session: RemoteDesktopSession, action: 'approve' | 'reject') {
  respondingRemoteId.value = session.session_id
  try {
    if (action === 'approve') {
      try {
        const localRes = await peerSessionService.startLocalRemoteDesktop({
          ...(session.source_vip ? { peer_vip: session.source_vip } : {}),
          session_id: session.session_id,
          port: session.port,
        })
        if (localRes?.guidance) {
          notify(localRes.guidance, 'info')
        }
      } catch (localErr: unknown) {
        const guidance = (
          localErr as { response?: { data?: { data?: { guidance?: string }; message?: string } } }
        )?.response?.data?.data?.guidance
        if (guidance) {
          notify(guidance, 'info')
        }
      }
    }
    await peerSessionService.respondRemoteDesktop(session.session_id, action)
    notify(action === 'approve' ? '已同意本次远程桌面访问' : '已拒绝该远程桌面请求', 'positive')
    await pollIncomingRemote()
  } catch (err) {
    notify(err instanceof Error ? err.message : '处理远程桌面请求失败', 'negative')
  } finally {
    respondingRemoteId.value = ''
  }
}

async function forceStopIncomingRemote(session: RemoteDesktopSession) {
  endingRemoteId.value = session.session_id
  try {
    try {
      await peerSessionService.stopLocalRemoteDesktop(session.session_id)
    } catch {
      /* 本机停止失败仍继续吊销云端会话 */
    }
    await peerSessionService.respondRemoteDesktop(session.session_id, 'end')
    notify('已强制结束远程桌面会话并收回一次性口令', 'positive')
    await pollIncomingRemote()
  } catch (err) {
    notify(err instanceof Error ? err.message : '断开远程桌面会话失败', 'negative')
  } finally {
    endingRemoteId.value = ''
  }
}

async function unlinkFriend(dev: ExtremeDevice) {
  if (!dev.routeId) return
  unlinking.value = true
  try {
    const result = await routesService.disconnectRoute(dev.routeId)
    if (!result.success) throw new Error(result.message || '解除连接失败')
    if (selectedExitPeer.value === dev.id) {
      selectedExitPeer.value = ''
      try {
        await localApi.putAcceleration({
          enabled: false,
          dns_enabled: false,
          dns_sources: dnsSources.value,
          exit_peer: '',
          custom_domains: mergedDomains.value,
        })
        await localApi.applyAcceleration()
      } catch {
        /* 出口自动回退失败不阻断解绑 */
      }
    }
    notify(`已解除与 ${dev.name} 的好友连接`, 'positive')
    await refreshAll()
  } catch (err) {
    notify(err instanceof Error ? err.message : '解除连接失败', 'negative')
  } finally {
    unlinking.value = false
  }
}

async function generateCode(renew: boolean) {
  if (!localDevice.value) return
  if (cloudAuthMissing.value) {
    notify('请先登录云端账号后再生成配对码', 'info')
    return
  }
  generatingCode.value = true
  try {
    const res = await pairingService.createCode(localDevice.value.id, renew)
    pairingCode.value = res.code
    startCountdown(res.expires_in || 300)
    notify('配对码已生成（5 分钟有效）', 'positive')
  } catch (err) {
    notify(err instanceof Error ? err.message : '生成配对码失败', 'negative')
  } finally {
    generatingCode.value = false
  }
}

async function submitPairingRequest() {
  if (!localDevice.value || !inputCode.value.trim()) return
  submittingPair.value = true
  try {
    const cleanCode = inputCode.value.replace(/\s+/g, '')
    await pairingService.createRequest({
      code: cleanCode,
      source_node_id: localDevice.value.id,
      ...(inputMessage.value.trim() ? { message: inputMessage.value.trim() } : {}),
    })
    inputCode.value = ''
    inputMessage.value = ''
    notify('配对请求已发送，等待对方确认', 'positive')
    await refreshAll()
  } catch (err) {
    notify(err instanceof Error ? err.message : '发送配对请求失败', 'negative')
  } finally {
    submittingPair.value = false
  }
}

async function respondPairing(reqId: string | number, action: 'accept' | 'reject') {
  respondingId.value = String(reqId)
  try {
    await pairingService.respondRequest(reqId, action)
    notify(action === 'accept' ? '已同意连接，节点即将互通' : '已拒绝该配对请求', 'positive')
    await refreshAll()
  } catch (err) {
    notify(err instanceof Error ? err.message : '处理配对请求失败', 'negative')
  } finally {
    respondingId.value = ''
  }
}

async function savePairingSettings() {
  savingSettings.value = true
  try {
    const res = await pairingService.updateSettings(editOutboundLimit.value)
    experienceStore.invalidateSettings(liteKey('pairing'))
    pairingSettings.value = res
    showSettingsModal.value = false
    notify('主动关联配额已更新', 'positive')
  } catch (err) {
    notify(err instanceof Error ? err.message : '保存设置失败', 'negative')
  } finally {
    savingSettings.value = false
  }
}

async function openMcpModal() {
  showMcpModal.value = true
  if (mcpToolsCount.value === null) {
    await probeMcp()
  }
}

async function probeMcp() {
  probingMcp.value = true
  try {
    const base = (localHttp.defaults.baseURL || '/api/v1').replace(/\/api\/v1\/?$/, '')
    const url = `${base}/mcp`
    const res = await localHttp.post(
      url,
      { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
      { baseURL: '', timeout: 8000 }
    )
    const tools = (res.data as { result?: { tools?: unknown[] } })?.result?.tools
    if (Array.isArray(tools)) {
      mcpToolsCount.value = tools.length
    }
  } catch {
    mcpToolsCount.value = null
  } finally {
    probingMcp.value = false
  }
}

onMounted(() => {
  refreshAll(false)
  if (isLocalMode()) {
    tunnelTimer = setInterval(() => {
      if (!loading.value && !document.hidden && selectedDevice.value?.isLocal) tunnel.poll()
    }, runtimeInterval)
  }
  probeMcp()
  pollIncomingRemote()
  incomingRemoteTimer = setInterval(() => {
    pollIncomingRemote()
  }, 5000)
})

onBeforeUnmount(() => {
  disposed = true
  tunnel.dispose()
  clearInterval(tunnelTimer)
  if (countdownTimer) clearInterval(countdownTimer)
  if (incomingRemoteTimer) clearInterval(incomingRemoteTimer)
  clearOutgoingRemoteTimers()
})
</script>
