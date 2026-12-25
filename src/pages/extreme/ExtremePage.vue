<template>
  <div class="ex-v2" style="visibility: var(--ex-visibility, hidden)">
    <div v-if="!daemonUnavailable && needsOnboarding && !previewOnly" class="ex-stage">
      <LocalOnboardingPage embedded @completed="onOnboardingCompleted" @close="previewOnly = true" />
    </div>
    <div v-else class="ex-shell" :class="{ 'ex-peer-detail': selectedConfig?.isFriend }" :aria-busy="initializing">
      <!-- ==================== 左栏：我的配置 ==================== -->
      <aside class="ex-sidebar ex-glass" aria-label="我的配置">
        <div class="ex-side-head">
          <span class="ex-brand-mark">
            <ExtremeIcon name="logo" :size="17" :stroke-width="2.1" />
          </span>
          <span class="ex-brand-name">
            MyNet
            <span class="ex-tag accent" style="height: 18px; font-size: 10.5px">极致</span>
          </span>
        </div>

        <div class="ex-side-section">
          <span class="ex-side-section-title">我的配置<template v-if="!initializing"> · {{ myConfigs.length }}</template></span>
          <button
            type="button"
            class="ex-btn ghost icon ex-sm"
            title="添加配置"
            aria-label="添加配置"
            :disabled="initializing || previewOnly" @click="openAddConfigModal"
          >
            <ExtremeIcon name="plus" :size="17" :stroke-width="2.2" />
          </button>
        </div>

        <div v-if="initializing" class="ex-side-list" aria-hidden="true">
          <div class="ex-placeholder" />
        </div>
        <nav v-else class="ex-side-list">
          <button
            v-for="cfg in myConfigs"
            :key="cfg.id"
            type="button"
            class="ex-nav-item"
            :class="{ on: selectedConfig?.id === cfg.id }"
            :aria-current="selectedConfig?.id === cfg.id ? 'true' : 'false'"
            @click="selectConfig(cfg.id)"
          >
            <span class="ex-glyph" :class="deviceIconClass(cfg)" :title="deviceLabels[deviceKind(cfg)]">
              <ExtremeIcon :name="configGlyphKind(cfg)" :size="21" :stroke-width="1.65" />
            </span>
            <span class="ex-nav-text">
              <span class="ex-nav-title">
                <span :title="cfg.name">{{ cfg.name }}</span>
                <span v-if="cfg.isLocal" class="ex-tag accent">本机</span>
              </span>
              <span class="ex-nav-sub">
                <span class="ex-mono">{{ cfg.vip || '等待分配 IP' }}</span>
                <template v-if="!isConfigBound(cfg)"> · {{ waitingExit === cfg.id ? '等待安装' : '未绑定设备' }}</template>
              </span>
            </span>
            <NodeIndicators v-if="isLocalMode() && !cfg.isLocal" :key="liteKey(cfg.id)"
              :device="getDevicePresence(cfg)" :link="getConnectionPresence(cfg)"
              :traffic="traffic[cfg.id]" />
            <span v-else class="ex-sdot" :class="`s-${configStatusKey(cfg)}`" :title="sidebarStatusTooltip(cfg)" />
          </button>

          <div v-if="!loading && myConfigs.length === 0" class="ex-hint" style="padding: 12px 10px">
            还没有配置，点击上方「+」创建第一个配置。
          </div>
        </nav>

        <div v-if="!initializing" class="ex-side-foot">
          <button
            type="button"
            class="ex-account-btn"
            :class="{ on: showAccountMenu }"
            aria-haspopup="menu"
            @click="showAccountMenu = !showAccountMenu"
          >
            <span class="ex-avatar" :style="avatarStyle(accountDisplayName, 32)">
              {{ avatarInitial(accountDisplayName) }}
            </span>
            <span class="ex-account-meta">
              <div class="ex-account-name">{{ accountDisplayName }}</div>
              <div class="ex-account-mail">{{ accountSubtext }}</div>
            </span>
            <span style="color: var(--label-3)">
              <ExtremeIcon name="chevUD" :size="15" />
            </span>
          </button>
        </div>
      </aside>

      <!-- ==================== 中栏：主详情区 ==================== -->
      <main ref="mainScrollEl" class="ex-main">
        <!-- 手机 / 窄屏吸顶栏 -->
        <div v-if="initializing" class="ex-m-nav"><span class="ex-brand-name">MyNet</span></div>
        <div v-else class="ex-m-nav">
          <button
            type="button"
            class="ex-m-switch"
            aria-label="切换配置"
            @click="showConfigPicker = true"
          >
            <span
              class="ex-glyph ex-sm"
              :class="selectedConfig ? deviceIconClass(selectedConfig) : 'k-unknown'"
            >
              <ExtremeIcon :name="selectedConfig ? configGlyphKind(selectedConfig) : 'unknown'" :size="15" />
            </span>
            <span class="ex-nav-text">
              <span class="ex-nav-title">
                <span>{{ selectedConfig ? selectedConfig.name : 'MyNet' }}</span>
                <span style="color: var(--label-3)">
                  <ExtremeIcon name="chevD" :size="15" :stroke-width="2.2" />
                </span>
              </span>
            </span>
          </button>
          <button
            type="button"
            class="ex-btn ghost icon"
            aria-label="账户"
            style="padding: 0"
            @click="showAccountMenu = true"
          >
            <span class="ex-avatar" :style="avatarStyle(accountDisplayName, 30)">
              {{ avatarInitial(accountDisplayName) }}
            </span>
          </button>
        </div>

        <div v-if="initializing" class="ex-main-inner" role="status" aria-label="正在加载设备">
          <div class="ex-placeholder ex-placeholder-title" />
          <div class="ex-placeholder ex-placeholder-card" />
          <div class="ex-placeholder ex-placeholder-card" />
        </div>
        <div v-else class="ex-main-inner">
          <!-- 状态横幅组 -->
          <div
            v-if="daemonUnavailable || cloudAuthMissing || incomingRequests.length > 0 || incomingRemoteActive.length > 0"
            class="ex-stack-sm"
          >
            <div v-if="daemonUnavailable" class="ex-callout warn">
              <span class="callout-ico"><ExtremeIcon name="alert" :size="20" /></span>
              <div class="callout-text">
                本机 MyNet 服务暂未就绪
                <small>请确认后台服务已启动后重新检测。</small>
              </div>
              <button
                type="button"
                class="ex-btn primary ex-sm"
                :disabled="loading"
                @click="refreshAll()"
              >
                {{ loading ? '检测中…' : '重新检测' }}
              </button>
            </div>

            <div v-else-if="cloudAuthMissing && !needsOnboarding" class="ex-callout info">
              <span class="callout-ico"><ExtremeIcon name="info" :size="20" /></span>
              <div class="callout-text">
                未登录云端账号
                <small>当前仅展示本机配置；登录后可同步全部配置并使用好友组网。</small>
              </div>
              <button type="button" class="ex-btn primary ex-sm" @click="goCloudLogin">去登录</button>
            </div>

            <div v-if="!previewOnly && incomingRequests.length > 0" class="ex-callout warn">
              <span class="callout-ico"><ExtremeIcon name="bell" :size="20" /></span>
              <div class="callout-text">
                <b>{{ incomingRequests[0]?.source_user_name || '好友' }}</b>
                <template v-if="incomingRequests.length > 1"> 等 {{ incomingRequests.length }} 人</template>
                想和你组网
                <small>请求连接到「{{ incomingRequests[0]?.target_node_name || '你的配置' }}」</small>
              </div>
              <button
                type="button"
                class="ex-btn ex-sm"
                style="background: var(--surface)"
                @click="openFriendPairModal('requests')"
              >
                查看
              </button>
            </div>

            <div v-for="act in incomingRemoteActive" :key="act.session_id" class="ex-callout danger">
              <span class="callout-ico"><ExtremeIcon name="screen" :size="20" /></span>
              <div class="callout-text">
                <b>{{ act.source_user_name || '对方' }}</b>（{{ act.source_node_name }}）正在远程访问你的设备
                <small>目标配置：{{ act.target_node_name }}</small>
              </div>
              <button
                type="button"
                class="ex-btn danger-solid ex-sm"
                :disabled="endingRemoteId === act.session_id"
                @click="forceStopIncomingRemote(act)"
              >
                {{ endingRemoteId === act.session_id ? '断开中…' : '强制断开' }}
              </button>
            </div>
          </div>

          <div v-if="previewOnly" class="ex-callout info">
            <div class="callout-text">这台设备还没有绑定配置<small>当前为只读浏览，绑定后即可组网、共享和加速。</small></div>
            <button class="ex-btn primary ex-sm" @click="previewOnly = false">去绑定</button>
          </div>
          <template v-if="!daemonUnavailable">
            <div v-if="selectedConfig?.isFriend">
              <button type="button" class="ex-btn ghost ex-sm" @click="backToFriends">
                <ExtremeIcon name="chevR" :size="16" style="transform: rotate(180deg)" />返回好友列表
              </button>
            </div>
            <!-- Hero 配置概览卡 -->
            <section v-if="selectedConfig" class="ex-hero ex-card" aria-label="配置概览">
              <span class="ex-glyph ex-lg" :class="deviceIconClass(selectedConfig)" :title="deviceLabels[deviceKind(selectedConfig)]">
                <ExtremeIcon :name="configGlyphKind(selectedConfig)" :size="26" />
              </span>
              <div class="ex-hero-id">
                <div v-if="selectedConfig.isLocal || !isConfigBound(selectedConfig)" class="ex-hero-eyebrow">
                  <span>{{ heroEyebrow(selectedConfig) }}</span>
                  <span v-if="selectedConfig.isLocal && localDriver">· {{ localDriver }}</span>
                </div>
                <div class="ex-heading">
                  <h1 class="ex-hero-title">{{ selectedConfig.isFriend ? selectedConfig.ownerName + ' · ' : '' }}{{ selectedConfig.name }}</h1>
                  <span v-if="selectedConfig.gateway !== undefined">{{ selectedConfig.gateway ? '网关' : '普通节点' }}</span>
                </div>
                <div v-if="isConfigBound(selectedConfig)" class="ex-spec">{{ deviceSummary(selectedConfig) }}</div>
                <div class="ex-hero-meta">
                  <span v-if="!selectedConfig.vip" class="ex-hint">等待分配组网 IP</span>
                  <span
                    class="ex-status"
                    :class="`s-${configStatusKey(selectedConfig)}`"
                    :title="deviceStatusTooltip(selectedConfig)"
                  >
                    <i />
                    {{ selectedConfig.isLocal || !isConfigBound(selectedConfig) ? configStatusLabel(selectedConfig) : `设备 · ${configStatusLabel(selectedConfig)}` }}
                  </span>

                  <span
                    v-if="!selectedConfig.isLocal && isLocalMode()"
                    class="ex-conn"
                    :class="`c-${getConnectionPresence(selectedConfig).connectionStatus}`"
                    :title="connectionStatusTooltip(selectedConfig)"
                  >
                    <i />
                    连接 · {{ connectionStatusLabel(selectedConfig) }}
                  </span>

                </div>
              </div>

              <div v-if="!previewOnly" class="ex-hero-actions">
                <button v-if="selectedConfig.gateway && !selectedConfig.isFriend && !cloudAuthMissing"
                  type="button" class="ex-btn tonal"
                  @click="router.push({ name: 'node-edit-network', params: { id: selectedConfig.id } })">
                  <ExtremeIcon name="sliders" :size="16" />管理网关
                </button>
                <!-- 本机配置操作 -->
                <template v-if="selectedConfig.isLocal && isLocalMode()">
                  <button v-if="phase === 'stopped' && selectedConfig.machineId"
                    type="button" class="ex-btn" @click="confirmUnbind(selectedConfig)">解绑设备</button>
                  <button
                    v-if="configStatusKey(selectedConfig) !== 'online'"
                    type="button"
                    class="ex-btn tonal"
                    @click="openAssistant()"
                  >
                    <ExtremeIcon name="activity" :size="16" />
                    网络诊断
                  </button>
                  <button
                    type="button"
                    class="ex-btn"
                    :class="action === 'stop' || phase === 'stopping' ? '' : 'primary'"
                    :disabled="busy || refreshingLocal || !action"
                    @click="tunnel.toggle"
                  >
                    <ExtremeIcon name="power" :size="16" />
                    {{ localTunnelButtonText }}
                  </button>
                </template>

                <template v-else-if="selectedConfig.isFriend">
                  <button v-if="selectedConfig.ownerId && isLocalMode()" type="button" class="ex-btn tonal"
                    :disabled="!xferPanel?.available"
                    :title="xferPanel?.available ? '向这台设备发送文件' : '快传不可用，请检查本机登录状态和 Agent 版本'"
                    @click="xferPanel?.openSendDialog({ id: selectedConfig.ownerId, name: selectedConfig.ownerName || selectedConfig.name }, selectedConfig.id)">
                    <ExtremeIcon name="send" :size="16" />文件快传
                  </button>
                  <button v-if="selectedConfig.routeId" type="button" class="ex-btn ghost-danger"
                    :disabled="unlinking" @click="confirmUnlinkFriend(selectedConfig)">解除组网</button>
                </template>
                <!-- 非本机已绑定配置操作 -->
                <template v-else-if="isConfigBound(selectedConfig)">
                  <button v-if="canBind(selectedConfig) && selectedConfig.machineId !== undefined"
                    type="button" class="ex-btn" @click="confirmUnbind(selectedConfig)">解绑设备</button>
                  <button
                    type="button"
                    class="ex-btn"
                    @click="openReplaceDeviceModal(selectedConfig)"
                  >
                    <ExtremeIcon name="replace" :size="16" />
                    更换设备
                  </button>
                  <button
                    v-if="canManagePeer(selectedConfig) && !activeOutgoingForSelected"
                    type="button"
                    class="ex-btn tonal"
                    :disabled="!selectedConfig.vip || requestingRemote"
                    @click="openPeerDesktop(selectedConfig)"
                  >
                    <ExtremeIcon name="screen" :size="16" />
                    {{ requestingRemote ? '发起中…' : '远程桌面' }}
                  </button>
                </template>

                <!-- 未绑定配置操作 -->
                <template v-else>
                  <button
                    type="button"
                    class="ex-btn ghost-danger icon"
                    v-if="canBind(selectedConfig)"
                    title="释放配置"
                    aria-label="释放配置"
                    @click="confirmDeleteConfig(selectedConfig)"
                  >
                    <ExtremeIcon name="trash" :size="17" />
                  </button>
                  <button
                    type="button"
                    class="ex-btn"
                    :disabled="!canBind(selectedConfig)"
                    @click="openBindOtherDevice(selectedConfig)"
                  >
                    {{ waitingExit === selectedConfig.id ? '改绑其他设备' : '绑定其他设备' }}
                  </button>
                  <button v-if="waitingExit === selectedConfig.id" class="ex-btn primary" @click="installExit(selectedConfig)">继续安装</button>
                  <button v-else
                    type="button"
                    class="ex-btn primary"
                    :disabled="bindingLocal || !canBind(selectedConfig)"
                    @click="handleBindToLocal(selectedConfig)"
                  >
                    {{ bindingLocal ? '绑定中…' : '绑定到本机' }}
                  </button>
                </template>

              </div>
              <div class="ex-addresses">
                <div v-for="field in addresses(selectedConfig).filter(f => f.values.length)" :key="field.label">
                  <span><ExtremeIcon :name="field.icon" :size="14" />{{ field.label }}</span>
                  <button v-for="ip in field.values" :key="ip" class="ex-mono" type="button"
                    :title="'复制' + field.label" @click="copyText(ip, '已复制地址')">
                    {{ ip }} <ExtremeIcon name="copy" :size="13" />
                  </button>
                </div>
              </div>
              <div class="ex-info-footer">
                <details v-if="reportDetails(selectedConfig)" :key="selectedConfig.id">
                  <summary>设备详情</summary>
                  {{ reportDetails(selectedConfig) }}
                </details>
                <button v-if="!previewOnly" type="button" :disabled="loading || busy" @click="refreshAll(true)">
                  <ExtremeIcon name="refresh" :size="14" />刷新状态
                </button>
              </div>
            </section>

            <!-- 本机隧道错误提示 -->
            <div v-if="selectedConfig?.isLocal && tunnelError" class="ex-callout danger" role="alert">
              <span class="callout-ico"><ExtremeIcon name="alert" :size="18" /></span>
              <div class="callout-text">{{ tunnelError }}</div>
            </div>

            <!-- 远程桌面出站会话状态条（仅在选中对应配置且正在连接/已授权时显示） -->
            <div v-if="activeOutgoingForSelected" class="ex-card ex-rows">
              <div class="ex-row-item">
                <span class="ex-glyph k-desktop">
                  <ExtremeIcon name="screen" :size="18" />
                </span>
                <div class="ex-row-main">
                  <div class="ex-row-title">
                    <span>远程桌面</span>
                    <span
                      class="ex-tag"
                      :class="activeOutgoingForSelected.status === 'approved' ? 'green' : 'orange'"
                    >
                      {{
                        activeOutgoingForSelected.status === 'approved'
                          ? '已授权'
                          : `等待确认 (${outgoingRemoteCountdown}s)`
                      }}
                    </span>
                  </div>
                  <div class="ex-row-sub">
                    <template v-if="activeOutgoingForSelected.status === 'approved' && activeOutgoingForSelected.one_time_password">
                      一次性口令：<span class="ex-mono" style="font-weight: 700; color: var(--label)">{{ activeOutgoingForSelected.one_time_password }}</span>
                    </template>
                    <template v-else>
                      <span class="ex-mono">{{ desktopAddress }}</span>
                    </template>
                  </div>
                </div>
                <div class="ex-row-trail">
                  <template v-if="activeOutgoingForSelected.status === 'pending'">
                    <button type="button" class="ex-btn danger ex-sm" @click="endOutgoingRemote">取消申请</button>
                  </template>
                  <template v-else>
                    <button
                      v-if="activeOutgoingForSelected.one_time_password"
                      type="button"
                      class="ex-btn ex-sm"
                      @click="copyText(activeOutgoingForSelected.one_time_password || '', '已复制一次性口令')"
                    >
                      复制口令
                    </button>
                    <button
                      type="button"
                      class="ex-btn primary ex-sm"
                      @click="launchNativeRemote(activeOutgoingForSelected)"
                    >
                      打开客户端
                    </button>
                    <button type="button" class="ex-btn danger ex-sm" @click="endOutgoingRemote">结束</button>
                  </template>
                </div>
              </div>
            </div>

            <!-- 无配置空态 -->
            <div v-if="!selectedConfig && !loading" class="ex-card ex-empty">
              <span class="ex-glyph ex-lg k-devices"><ExtremeIcon name="devices" :size="26" /></span>
              <div class="ex-empty-title">{{ myConfigs.length ? '请选择配置' : '还没有配置' }}</div>
              <div class="ex-empty-sub">{{ myConfigs.length ? '从配置列表中选择要查看或绑定的配置。' : '添加第一个配置，把这台设备接入你的私人组网。' }}</div>
              <button type="button" class="ex-btn primary" :disabled="previewOnly" @click="openAddConfigModal">
                <ExtremeIcon name="plus" :size="16" :stroke-width="2.2" />
                添加配置
              </button>
            </div>

            <!-- 中等/窄屏快捷玩法条 -->
            <FriendNetwork v-if="selectedConfig?.isFriend" :key="friendScope" :peer="selectedConfig"
              :devices="friendSources" :data="friendRoutes" :busy="friendSending || loading"
              :can-send="mayRequest" :notice="friendNotice" @request="requestFriendLink" @refresh="refreshFriendDetail" />
            <div v-else class="ex-quick" aria-label="玩法">
              <button
                v-for="p in playItems"
                :key="p.id"
                type="button"
                class="ex-quick-tile"
                :disabled="initializing || previewOnly" @click="p.onClick()"
              >
                <span class="ex-glyph" :class="`k-${p.kind}`">
                  <ExtremeIcon :name="p.kind" :size="18" />
                </span>
                <span style="min-width: 0; max-width: 100%">
                  <div class="q-title">{{ p.short }}</div>
                  <div class="q-sub">
                    {{ p.sub }}
                  </div>
                </span>
                <span v-if="!initializing && p.badge > 0" class="ex-badge">{{ p.badge }}</span>
              </button>
            </div>

            <section v-if="unverifiedPeers.length" class="ex-card">
              <b>其他设备（仅查看）</b>
              <div v-for="peer in unverifiedPeers" :key="peer.id" class="ex-hint">
                {{ peer.name }} · {{ peer.vip || '未分配 IP' }} · 仅查看
              </div>
            </section>

            <section v-if="selectedConfig?.isLocal && isLocalMode()" class="ex-card ex-rows ex-accel" aria-label="UTC 组网加速">
              <div class="ex-share-head">
                <span class="ex-glyph k-devices"><ExtremeIcon name="devices" :size="18" /></span>
                <div class="ex-row-main">
                  <h2 class="ex-row-title">UTC 组网加速</h2>
                  <div class="ex-row-sub" :title="utcSummary">{{ utcSummary }}</div>
                </div>
                <button type="button" class="ex-btn ghost ex-sm" :disabled="previewOnly || togglingUtc"
                  @click="router.push({ name: 'acceleration-utc' })">管理连接</button>
                <button type="button" class="ex-switch" :class="{ on: utcEnabled }" role="switch"
                  :aria-checked="utcEnabled" aria-label="UTC 组网加速"
                  :disabled="previewOnly || !utcAvailable || detailsLoading || togglingUtc || !localNodeId"
                  @click="setUtcEnabled(!utcEnabled)" />
              </div>
            </section>
            <section v-if="selectedConfig?.isLocal" class="ex-card ex-rows ex-accel" aria-label="AI 加速">
              <div class="ex-share-head">
                <span class="ex-glyph k-bolt"><ExtremeIcon name="bolt" :size="18" /></span>
                <div class="ex-row-main">
                  <h2 class="ex-row-title">AI 加速</h2>
                  <div class="ex-row-sub" :title="accelSummary">{{ accelSummary }}</div>
                </div>
                <button type="button" class="ex-switch" :class="{ on: accelOn }" role="switch"
                  :aria-checked="accelOn" :aria-label="selectedConfig.name + ' 的 AI 加速'"
                  :disabled="!canToggleAccel || applyingExit || detailsLoading" @click="toggleAcceleration" />
              </div>
              <button v-if="accelOn || (canEditAccel && waitingExit)" type="button" class="ex-exit"
                :disabled="applyingExit || detailsLoading || !isLoggedIn || !!accelBlockedReason" @click="openAccelModal">
                <ExtremeIcon :name="cardExit ? configGlyphKind(cardExit) : 'server'" :size="20" />
                <span class="ex-row-main">
                  <span class="ex-row-title"><span>{{ cardExit?.name || selectedExitLabel || '更改加速设备' }}</span></span>
                  <span class="ex-row-sub">{{ cardExit ? exitDescription(cardExit) : '加速设备不可用' }}</span>
                </span>
                <span class="ex-link">{{ cardExit ? connectionStatusLabel(cardExit) : '选择加速设备' }}</span>
              </button>
            </section>
            <FriendShare v-if="selectedConfig?.isFriend" :key="friendScope + (friendShare?.share_name || '')"
              :peer="selectedConfig" :local-name="localDevice?.name || '本机'" :share="friendShare"
              :mounted="!!findMountedShare(friendShareTarget)" :reason="friendShareReason"
              :busy="openingShare || !!unmountingShareKey || loading || previewOnly"
              :enabled="!!friendShare && canAttemptPeerNetwork(selectedConfig)"
              @refresh="refreshFriendDetail"
              @open="friendShareTarget && openPeerShareForDevice(friendShareTarget)"
              @eject="friendShareTarget && unmountPeerShareForDevice(friendShareTarget)" />
            <section v-else-if="selectedConfig && isConfigBound(selectedConfig)" class="ex-section" :inert="previewOnly">
              <div class="ex-section-head">
                <h2 class="ex-section-title">共享文件夹</h2>
                <div v-if="selectedConfig.isLocal" class="ex-seg" role="tablist">
                  <button
                    type="button"
                    :class="{ on: shareTab === 'mine' }"
                    role="tab"
                    :aria-selected="shareTab === 'mine'"
                    @click="shareTab = 'mine'"
                  >
                    我共享的
                  </button>
                  <button
                    type="button"
                    :class="{ on: shareTab === 'sharedWithMe' }"
                    role="tab"
                    :aria-selected="shareTab === 'sharedWithMe'"
                    @click="switchShareTab('sharedWithMe')"
                  >
                    共享给我的
                    <span style="color: var(--label-3)">{{ sharedWithMePeers.length }}</span>
                  </button>
                </div>
              </div>

              <!-- 本机：我共享的 -->
              <template v-if="selectedConfig.isLocal && shareTab === 'mine'">
                <div v-if="shareConfig.guidance" class="ex-callout warn">
                  <span class="callout-ico"><ExtremeIcon name="info" :size="18" /></span>
                  <div class="callout-text">{{ shareConfig.guidance }}</div>
                </div>
                <div class="ex-card ex-rows">
                  <div class="ex-share-head">
                    <span class="ex-glyph k-folder"><ExtremeIcon name="folder" :size="18" /></span>
                    <div class="ex-row-main">
                      <div class="ex-row-title">
                        <span>{{ shareConfig.share_name || 'MyNetShare' }}</span>
                      </div>
                      <div class="ex-row-sub">
                        {{ shareConfig.running ? '正在共享' : '已停止共享' }}
                      </div>
                    </div>
                    <button
                      type="button"
                      class="ex-switch"
                      :class="{ on: shareConfig.running }"
                      role="switch"
                      :aria-checked="shareConfig.running"
                      aria-label="共享文件夹开关"
                      :disabled="detailsLoading || editingSharePath || savingShareConfig || togglingShare || (!shareConfig.running && !selectedConfig.vip)"
                      @click="shareConfig.running ? stopSharing() : openSharePicker(true)"
                    />
                  </div>

                  <div class="ex-kv">
                    <span class="ex-kv-k">授权设备</span>
                    <span class="ex-kv-v">{{ shareConfig.allowed_ips?.length || 0 }} 台 · {{ shareConfig.writable ? '可读写' : '只读' }}</span>
                    <button type="button" class="ex-btn tonal ex-sm" :disabled="editingSharePath || togglingShare || detailsLoading" @click="openSharePicker(false)">编辑授权</button>
                  </div>
                  <div v-if="editingSharePath" class="ex-kv">
                    <span class="ex-kv-k">目录</span>
                    <input
                      v-model="sharePathInput"
                      class="ex-input ex-mono"
                      style="height: 36px; font-size: 13px"
                      :placeholder="DEFAULT_SHARE_PATH"
                      @keyup.enter="saveShareConfig"
                    />
                    <span class="ex-kv-act">
                      <button
                        type="button"
                        class="ex-btn ex-sm"
                        :disabled="savingShareConfig"
                        @click="cancelEditSharePath"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        class="ex-btn primary ex-sm"
                        :disabled="savingShareConfig"
                        @click="saveShareConfig"
                      >
                        {{ savingShareConfig ? '保存中…' : '保存' }}
                      </button>
                    </span>
                  </div>
                  <div v-else class="ex-kv">
                    <span class="ex-kv-k">目录</span>
                    <span class="ex-kv-v ex-mono" :title="shareConfig.path || DEFAULT_SHARE_PATH">
                      {{ shareConfig.path || sharePathInput || DEFAULT_SHARE_PATH }}
                    </span>
                    <span class="ex-kv-act">
                      <button
                        type="button"
                        class="ex-btn ghost ex-sm"
                        :disabled="openingShareDir"
                        @click="openLocalShareDir"
                      >
                        {{ openingShareDir ? '打开中…' : '打开' }}
                      </button>
                      <button type="button" class="ex-btn ghost ex-sm" :disabled="shareConfig.running || togglingShare" @click="startEditSharePath">更改</button>
                    </span>
                  </div>

                  <div class="ex-kv">
                    <span class="ex-kv-k">访问地址</span>
                    <span class="ex-kv-v ex-mono" :class="{ muted: !shareConfig.running }">
                      {{ shareConfig.running ? shareAddress : '开启共享后生成' }}
                    </span>
                    <span class="ex-kv-act">
                      <button
                        type="button"
                        class="ex-btn ghost icon ex-sm"
                        title="复制地址"
                        aria-label="复制地址"
                        :disabled="!shareConfig.running || !selectedConfig.vip"
                        @click="copyText(shareAddress, '已复制访问地址')"
                      >
                        <ExtremeIcon name="copy" :size="16" />
                      </button>
                    </span>
                  </div>

                </div>
              </template>

              <!-- 本机：共享给我 -->
              <template v-else-if="selectedConfig.isLocal">
                <div v-if="sharedWithMePeers.length === 0" class="ex-card ex-empty">
                  <span class="ex-glyph ex-lg k-folder"><ExtremeIcon name="folder" :size="26" /></span>
                  <div class="ex-empty-title">暂时没有可打开的共享</div>
                  <div class="ex-empty-sub">你的其他设备或已连接好友开启共享后，会出现在这里。</div>
                </div>
                <div v-else class="ex-card">
                  <div class="ex-rows">
                    <div v-for="peer in pagedSharedWithMePeers" :key="peer.id" class="ex-row-item hoverable">
                      <span class="ex-glyph k-folder"><ExtremeIcon name="folder" :size="18" /></span>
                      <div class="ex-row-main">
                        <div class="ex-row-title">
                          <span>{{ peer.shareName || 'MyNetShare' }}</span>
                          <span class="ex-tag" :class="{ accent: peer.isFriend }">
                            {{ peer.isFriend ? (peer.ownerName || '好友') : `我的 · ${peer.name}` }}
                          </span>
                          <span v-if="findMountedShare(peer)" class="ex-tag green">已挂载</span>
                        </div>
                        <div class="ex-row-sub">
                          <span
                            v-if="!isLocalMode()" class="ex-sdot"
                            :class="`s-${configStatusKey(peer)}`"
                            :title="sidebarStatusTooltip(peer)"
                            style="width: 6px; height: 6px; margin-right: 6px; vertical-align: middle; box-shadow: none"
                          />
                          <template v-if="peer.isFriend">{{ peer.name }} · </template>
                          <span class="ex-mono">{{ buildShareAddress(peer.vip, peer.shareName) }}</span>
                        </div>
                      </div>
                      <div class="ex-row-trail">
                        <button
                          type="button"
                          class="ex-btn ghost icon ex-sm only-wide"
                          title="复制地址"
                          aria-label="复制地址"
                          :disabled="!peer.vip"
                          @click="copyText(buildShareAddress(peer.vip, peer.shareName), '已复制访问地址')"
                        >
                          <ExtremeIcon name="copy" :size="16" />
                        </button>
                        <button
                          type="button"
                          class="ex-btn tonal ex-sm"
                          :disabled="!canAttemptPeerNetwork(peer) || openingSharePeerId === peer.id"
                          @click="openPeerShareForDevice(peer)"
                        >
                          {{ openingSharePeerId === peer.id ? '挂载中…' : findMountedShare(peer) ? '打开' : '挂载并打开' }}
                        </button>
                        <button
                          v-if="findMountedShare(peer)"
                          type="button"
                          class="ex-btn ghost ex-sm"
                          :disabled="unmountingShareKey === shareMountKey(peer.vip, findMountedShare(peer)?.share_name || peer.shareName)"
                          @click="unmountPeerShareForDevice(peer)"
                        >
                          {{ unmountingShareKey === shareMountKey(peer.vip, findMountedShare(peer)?.share_name || peer.shareName) ? '推出中…' : '推出' }}
                        </button>
                      </div>
                      <NodeIndicators v-if="isLocalMode() && !peer.isLocal" :key="liteKey(peer.id)"
                        :device="getDevicePresence(peer)" :link="getConnectionPresence(peer)"
                        :traffic="traffic[peer.id]" />
                    </div>
                  </div>
                  <div v-if="sharedWithMeTotalPages > 1" class="ex-section-foot">
                    <span>共 {{ sharedWithMePeers.length }} 个</span>
                    <span style="display: flex; align-items: center; gap: 4px">
                      <button
                        type="button"
                        class="ex-btn ghost icon ex-sm"
                        aria-label="上一页"
                        :disabled="sharedWithMePage <= 1"
                        @click="sharedWithMePage -= 1"
                      >
                        <span style="transform: rotate(180deg); display: grid">
                          <ExtremeIcon name="chevR" :size="16" />
                        </span>
                      </button>
                      <span class="ex-mono">{{ sharedWithMePage }}/{{ sharedWithMeTotalPages }}</span>
                      <button
                        type="button"
                        class="ex-btn ghost icon ex-sm"
                        aria-label="下一页"
                        :disabled="sharedWithMePage >= sharedWithMeTotalPages"
                        @click="sharedWithMePage += 1"
                      >
                        <ExtremeIcon name="chevR" :size="16" />
                      </button>
                    </span>
                  </div>
                </div>
              </template>

              <!-- 远端设备仅展示对方开放的共享入口 -->
              <template v-else>
                <div class="ex-card ex-rows">
                  <div class="ex-row-item">
                    <span class="ex-glyph k-folder"><ExtremeIcon name="folder" :size="18" /></span>
                    <div class="ex-row-main">
                      <div class="ex-row-title">
                        <span>{{ selectedConfig.shareName || `${selectedConfig.name} 的共享目录` }}</span>
                        <span v-if="findMountedShare(selectedConfig)" class="ex-tag green">已挂载</span>
                      </div>
                      <div class="ex-row-sub">
                        <span class="ex-mono">{{ shareAddress }}</span>
                      </div>
                    </div>
                    <div class="ex-row-trail">
                      <button
                        type="button"
                        class="ex-btn tonal ex-sm"
                        :disabled="!canAttemptPeerNetwork(selectedConfig) || openingShare"
                        @click="openPeerShareForDevice(selectedConfig)"
                      >
                        {{ openingShare ? '挂载中…' : findMountedShare(selectedConfig) ? '打开' : '挂载并打开' }}
                      </button>
                      <button
                        v-if="findMountedShare(selectedConfig)"
                        type="button"
                        class="ex-btn ghost ex-sm"
                        :disabled="unmountingShareKey === shareMountKey(selectedConfig.vip, findMountedShare(selectedConfig)?.share_name || selectedConfig.shareName)"
                        @click="unmountPeerShareForDevice(selectedConfig)"
                      >
                        {{ unmountingShareKey === shareMountKey(selectedConfig.vip, findMountedShare(selectedConfig)?.share_name || selectedConfig.shareName) ? '推出中…' : '推出' }}
                      </button>
                    </div>
                  </div>
                </div>
              </template>
            </section>

            <FriendXferPanel v-if="(selectedConfig?.isLocal || selectedConfig?.isFriend) && isLocalMode() && !previewOnly" ref="xferPanel" />
            <!-- ================= 好友分区 ================= -->
            <section v-if="selectedConfig && !selectedConfig.isFriend && isConfigBound(selectedConfig)" class="ex-section" :inert="previewOnly">
              <div class="ex-section-head">
                <h2 class="ex-section-title">
                  好友
                  <small>{{ displayedFriends.length }}</small>
                </h2>
                <div v-if="displayedFriends.length" class="ex-friend-filter" role="group" aria-label="好友设备状态">
                  <button v-for="opt in friendFilters" :key="opt.id" type="button" :class="opt.id"
                    :aria-pressed="friendFilter === opt.id" @click="friendFilter = opt.id; friendPageNo = 1">
                    {{ opt.label }} {{ friendView.counts[opt.id] }}
                  </button>
                </div>
                <button
                  v-if="selectedConfig.isLocal"
                  type="button"
                  class="ex-btn tonal ex-sm"
                  @click="openFriendPairModal('join')"
                >
                  <ExtremeIcon name="userPlus" :size="15" />
                  添加好友
                </button>
              </div>

              <div v-if="displayedFriends.length === 0 && !selectedConfig.isLocal" class="ex-card ex-empty inline">
                <span class="ex-glyph k-users"><ExtremeIcon name="users" :size="18" /></span>
                <div class="ex-empty-sub">好友组网关系以本机配置为主。切换到本机配置可查看或添加好友。</div>
              </div>

              <div v-else-if="displayedFriends.length === 0" class="ex-card ex-empty">
                <span class="ex-glyph ex-lg k-users"><ExtremeIcon name="users" :size="26" /></span>
                <div class="ex-empty-title">还没有连接好友</div>
                <div class="ex-empty-sub">和好友交换配对码，就能互访设备、共享文件，或借用对方的加速设备。</div>
                <button type="button" class="ex-btn tonal" @click="openFriendPairModal('join')">
                  <ExtremeIcon name="userPlus" :size="16" />
                  和好友组网
                </button>
              </div>

              <div v-else class="ex-card ex-rows">
                <div v-if="!friendView.total" class="ex-empty inline">暂无{{ friendFilters.find(opt => opt.id === friendFilter)?.label }}设备</div>
                <template v-for="fr in friendView.items" :key="fr.id">
                  <div v-if="'emptyFriend' in fr" class="ex-row-item">
                    <span class="ex-glyph k-users"><ExtremeIcon name="users" :size="21" /></span>
                    <div class="ex-row-main">
                      <div class="ex-row-title">{{ fr.name }}</div>
                      <div class="ex-row-sub">{{ friendDirectory?.pairs ? '暂无已组网设备' : '暂时无法获取组网关系' }}</div>
                    </div>
                  </div>
                  <button v-else type="button" class="ex-row-item ex-friend-device hoverable"
                    :data-friend-device="fr.id" @click="selectConfig(fr.id)">
                    <span class="ex-glyph" :class="deviceIconClass(fr)" :title="deviceLabels[deviceKind(fr)]">
                      <ExtremeIcon :name="configGlyphKind(fr)" :size="21" :stroke-width="1.65" />
                    </span>
                    <span class="ex-row-main">
                      <span class="ex-row-title">
                        <span>{{ fr.ownerName ? `${fr.ownerName} · ${fr.name}` : fr.name }}</span>
                      </span>
                      <span class="ex-row-sub">
                        <span
                          v-if="!isLocalMode()" class="ex-sdot"
                          :class="`s-${configStatusKey(fr)}`"
                          :title="sidebarStatusTooltip(fr)"
                          style="width: 6px; height: 6px; margin-right: 6px; vertical-align: middle; box-shadow: none"
                        />
                        <span class="ex-mono">{{ fr.vip || '等待分配 IP' }}</span>
                        <template v-if="fr.os"> · {{ fr.os }}</template>
                      </span>
                    </span>
                    <NodeIndicators v-if="isLocalMode() && !fr.isLocal" :key="liteKey(fr.id)"
                      :device="getDevicePresence(fr)" :link="getConnectionPresence(fr)"
                      :traffic="traffic[fr.id]" />
                    <ExtremeIcon name="chevR" :size="16" />
                  </button>
                </template>
                <div v-if="friendView.pages > 1" class="ex-section-foot">
                  <span>共 {{ friendView.total }} 条</span>
                  <button type="button" class="ex-btn ghost ex-sm" :disabled="friendView.current <= 1" @click="friendPageNo = friendView.current - 1">上一页</button>
                  <span class="ex-mono">{{ friendView.current }} / {{ friendView.pages }}</span>
                  <button type="button" class="ex-btn ghost ex-sm" :disabled="friendView.current >= friendView.pages" @click="friendPageNo = friendView.current + 1">下一页</button>
                </div>
              </div>
            </section>

            <!-- 未绑定配置的说明卡 -->
            <div v-else-if="selectedConfig && !isConfigBound(selectedConfig)" class="ex-card ex-empty inline">
              <div v-if="waitingExit === selectedConfig.id" class="ex-empty-sub">装好上线并开启 Proxy Server 后，就可以选它作为 AI 加速设备。</div>
              <div v-else class="ex-empty-sub">
                <b style="color: var(--label)">绑定设备后可用</b><br />
                共享文件夹、好友组网和远程访问，都需要这个配置先运行在一台设备上。
              </div>
            </div>
          </template>
        </div>
      </main>

      <!-- ==================== 右栏：玩法 ==================== -->
      <aside v-if="!selectedConfig?.isFriend" class="ex-inspector" aria-label="玩法">
        <div class="ex-insp-title">玩法</div>

        <button
          v-for="p in playItems"
          :key="p.id"
          type="button"
          class="ex-play"
          :disabled="initializing || previewOnly" @click="p.onClick()"
        >
          <span class="ex-glyph" :class="`k-${p.kind}`">
            <ExtremeIcon :name="p.kind" :size="18" />
          </span>
          <span style="flex: 1; min-width: 0">
            <div class="ex-play-title">
              {{ p.title }}

              <span v-if="!initializing && p.badge > 0" class="ex-badge">{{ p.badge }}</span>
            </div>
            <div class="ex-play-sub">{{ p.sub }}</div>
          </span>
          <span class="chev"><ExtremeIcon name="chevR" :size="16" /></span>
        </button>

        <div class="ex-insp-spacer" />

      </aside>
    </div>

    <button type="button" class="ex-assistant-fab" aria-label="MyNet 助手" title="MyNet 助手" @click="openAssistant()">
      <ExtremeIcon name="sparkle" :size="24" />
    </button>

    <!-- ==================== 弹层 1：添加配置（2 步） ==================== -->
    <div v-if="showAddConfigModal" class="ex-overlay" role="dialog" aria-modal="true" aria-label="添加配置">
      <div class="ex-scrim" @click="closeAddConfigModal" />
      <div class="ex-dialog">
        <div class="ex-grabber" />

        <!-- 第 1 步：命名 -->
        <template v-if="!addCreatedConfig">
          <div class="ex-dlg-head">
            <div class="ex-dlg-head-text">
              <div class="ex-dlg-title">{{ addingExit ? (exitCandidates.length ? '添加加速设备' : '先准备一台加速设备') : '添加配置' }}</div>
              <div class="ex-dlg-sub">{{ addingExit ? '用于「' + localDevice?.name + '」的 AI 加速' : '一个配置对应一台设备，之后可随时更换设备' }}</div>
              <div v-if="!addingExit" class="ex-steps-pill">
                <i class="on" /><i />第 1 步，共 2 步
              </div>
            </div>
            <button type="button" class="ex-btn icon ex-sm ex-dlg-close" aria-label="关闭" @click="closeAddConfigModal">
              <ExtremeIcon name="x" :size="15" :stroke-width="2.4" />
            </button>
          </div>
          <div class="ex-dlg-body">
            <template v-if="addingExit">
              <p>只有 Linux 和 OpenWrt 两种设备支持。选一台能长期联网、并且能直接访问 claude.ai 等服务的设备。</p>
              <div class="ex-exit-types" role="radiogroup" aria-label="设备类型">
                <button v-for="p in bindingPlatforms" :key="p.id" type="button" role="radio"
                  class="ex-exit" :class="{ on: addTargetPlatform === p.id }"
                  :aria-checked="addTargetPlatform === p.id" @click="addTargetPlatform = p.id">
                  <ExtremeIcon :name="p.kind" :size="20" />{{ p.label }}
                </button>
              </div>
            </template>
            <div class="ex-field">
              <label for="exAddConfigName">配置名称</label>
              <input
                id="exAddConfigName"
                v-model="addConfigName"
                class="ex-input"
                maxlength="64"
                placeholder="例如：办公室 Mac、家里 NAS"
                @keyup.enter="submitCreateConfig"
              />
              <span class="ex-hint">建议用设备的用途或位置命名，方便以后识别。</span>
            </div>
            <button v-if="addingExit" type="button" class="ex-btn ghost ex-sm" :disabled="creatingConfig"
              @click="closeAddConfigModal(); openFriendPairModal('join')">好友有这样的设备？和好友组网 ›</button>
            <div v-else class="ex-box" style="gap: 8px">
              <div class="ex-box-title" style="font-weight: 600; color: var(--label-2); font-size: 12.5px">
                创建后会自动
              </div>
              <div style="display: flex; gap: 10px; align-items: center; font-size: 13px">
                <ExtremeIcon name="globe" :size="16" />分配一个固定的组网 IP
              </div>
              <div style="display: flex; gap: 10px; align-items: center; font-size: 13px">
                <ExtremeIcon name="shield" :size="16" />签发 10 分钟内有效的一次性认领令牌
              </div>
            </div>
          </div>
          <div class="ex-dlg-foot">
            <button v-if="addingExit && exitCandidates.length" type="button" class="ex-btn" :disabled="creatingConfig"
              @click="closeAddConfigModal(); showAccelModal = true">返回</button>
            <button v-else type="button" class="ex-btn" @click="closeAddConfigModal">取消</button>
            <button
              type="button"
              class="ex-btn primary"
              :disabled="creatingConfig || !addConfigName.trim()"
              @click="submitCreateConfig"
            >
              {{ creatingConfig ? '创建中…' : '创建并继续' }}
            </button>
          </div>
        </template>

        <!-- 第 2 步：绑定设备（支持 6 平台 + 二维码 + Agent 指令 + 手动步骤） -->
        <template v-else>
          <div class="ex-dlg-head">
            <div class="ex-dlg-head-text">
              <div class="ex-dlg-title">
                {{ addingExit ? '安装加速设备' : addIsFresh ? '添加配置' : `绑定设备 · ${addCreatedConfig.name}` }}
              </div>
              <div class="ex-dlg-sub">
                {{ addIsFresh ? '在要接入的设备上完成认领' : '保留组网 IP 与好友关系，换到新设备上运行' }}
              </div>
              <div v-if="addIsFresh" class="ex-steps-pill">
                <i class="on" /><i class="on" />第 2 步，共 2 步
              </div>
            </div>
            <button type="button" class="ex-btn icon ex-sm ex-dlg-close" aria-label="关闭" @click="closeAddConfigModal">
              <ExtremeIcon name="x" :size="15" :stroke-width="2.4" />
            </button>
          </div>

          <div class="ex-dlg-body">
            <div class="ex-made">
              <span class="ex-made-ico"><ExtremeIcon name="check" :size="16" :stroke-width="2.6" /></span>
              <div style="flex: 1; min-width: 0">
                <div style="font-weight: 650">{{ addCreatedConfig.name }}</div>
                <div class="ex-mono" style="font-size: 12.5px; color: var(--label-2)">
                  {{ addCreatedConfig.vip || '已分配组网身份' }}
                </div>
              </div>
              <span style="display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--label-2); font-weight: 550">
                <span class="ex-pulse" />
                {{ issuingClaimToken ? '生成令牌中…' : addClaimToken ? '等待设备认领' : '令牌不可用' }}
              </span>
            </div>

            <button v-if="!issuingClaimToken && !addClaimToken" type="button" class="ex-btn tonal"
              @click="issueClaimTokenFor(addCreatedConfig.id)">重新签发认领令牌</button>
            <div v-if="!addIsFresh" class="ex-hint">请先停用旧设备。若提示重建密钥，请确认后再继续，旧设备将失去连接。</div>
            <div class="ex-field">
              <span class="ex-label">要绑定的设备</span>
              <div class="ex-plat" role="tablist">
                <button
                  v-for="p in bindingPlatforms"
                  :key="p.id"
                  type="button"
                  :class="{ on: addTargetPlatform === p.id }"
                  @click="addTargetPlatform = p.id"
                >
                  {{ p.label }}
                </button>
              </div>
            </div>

            <div v-if="(addTargetPlatform === 'iphone' || addTargetPlatform === 'android') && claimQrDataUri" class="ex-qr">
              <span class="ex-qr-img">
                <img :src="claimQrDataUri" width="112" height="112" alt="设备认领二维码" />
              </span>
              <div>
                <div style="font-weight: 650">用手机扫码认领</div>
                <div class="ex-hint" style="margin-top: 4px">
                  打开 MyNet {{ addTargetPlatform === 'iphone' ? 'iPhone' : '安卓' }} 客户端扫一扫，自动完成绑定并上线。
                </div>
              </div>
            </div>

            <div class="ex-box">
              <div class="ex-box-head">
                <span class="ex-box-title">
                  <ExtremeIcon name="sparkle" :size="16" />
                  {{ addTargetPlatform === 'iphone' || addTargetPlatform === 'android' ? '或让 Agent 代劳' : '推荐：交给 AI Agent 完成' }}
                </span>
                <button
                  type="button"
                  class="ex-btn tonal ex-sm"
                  :disabled="!addClaimToken"
                  @click="copyText(currentAgentPrompt, '已复制 Agent 指令')"
                >
                  <ExtremeIcon name="copy" :size="14" />
                  复制指令
                </button>
              </div>
              <details class="ex-more">
                <summary>查看指令</summary>
                <pre class="ex-code">{{ currentAgentPrompt }}</pre>
              </details>
            </div>

            <details open class="ex-more">
              <summary>
                <ExtremeIcon name="chevR" :size="16" :stroke-width="2.2" />
                手动配置步骤
              </summary>
              <ol class="ex-ol">
                <li v-for="(step, idx) in currentManualSteps" :key="idx">
                  <span>{{ step }}<strong v-if="idx === 0 && desktopInstalled" class="ex-tag accent">本机已完成</strong></span>
                </li>
              </ol>
            </details>
          </div>

          <div class="ex-dlg-foot">
            <button type="button" class="ex-btn" @click="closeAddConfigModal">稍后绑定</button>
          </div>
        </template>
      </div>
    </div>

    <!-- ==================== 弹层 2：和好友组网（3 Tab） ==================== -->
    <div v-if="showFriendPairModal" class="ex-overlay" role="dialog" aria-modal="true" aria-label="和好友组网">
      <div class="ex-scrim" @click="showFriendPairModal = false" />
      <div class="ex-dialog">
        <div class="ex-grabber" />
        <div class="ex-dlg-head">
          <div class="ex-dlg-head-text">
            <div class="ex-dlg-title">和好友组网</div>
            <div class="ex-dlg-sub">
              {{ localDevice ? `通过本机配置「${localDevice.name}」与好友直连` : '需要先把本机绑定到一个配置' }}
            </div>
          </div>
          <button type="button" class="ex-btn icon ex-sm ex-dlg-close" aria-label="关闭" @click="showFriendPairModal = false">
            <ExtremeIcon name="x" :size="15" :stroke-width="2.4" />
          </button>
        </div>

        <div style="padding: 6px 24px 0" class="ex-pair-tabs">
          <div class="ex-seg block" role="tablist">
            <button type="button" :class="{ on: pairTab === 'join' }" @click="pairTab = 'join'">输入配对码</button>
            <button type="button" :class="{ on: pairTab === 'invite' }" @click="pairTab = 'invite'">邀请好友</button>
            <button type="button" :class="{ on: pairTab === 'requests' }" @click="pairTab = 'requests'">
              待确认
              <span v-if="incomingRequests.length > 0" class="ex-badge">{{ incomingRequests.length }}</span>
            </button>
          </div>
        </div>

        <div class="ex-dlg-body">
          <!-- Tab 1: 输入配对码 -->
          <template v-if="pairTab === 'join'">
            <div class="ex-field">
              <label for="exPairCodeInput">好友的配对码</label>
              <input
                id="exPairCodeInput"
                v-model="inputCode"
                class="ex-input ex-pair-input"
                maxlength="12"
                placeholder="XXX-XXX"
                autocomplete="off"
                spellcheck="false"
              />
            </div>
            <div class="ex-field">
              <label for="exPairMsgInput">附言（可选）</label>
              <input
                id="exPairMsgInput"
                v-model="inputMessage"
                class="ex-input"
                maxlength="80"
                placeholder="让对方知道你是谁，例如：我是 Arthur"
              />
            </div>
            <div class="ex-box" style="gap: 8px">
              <div class="ex-box-head">
                <span style="font-size: 12.5px; color: var(--label-2); font-weight: 600">主动组网额度</span>
                <span class="ex-mono" style="font-size: 12.5px; font-weight: 650">
                  {{ pairingSettings.outbound_used }} / {{ pairingSettings.outbound_limit }}
                </span>
              </div>
              <div class="ex-meter">
                <i :style="{ width: `${quotaUsagePercent}%` }" />
              </div>
              <div class="ex-hint">接受别人的邀请不占用额度</div>
            </div>
          </template>

          <!-- Tab 2: 邀请好友（配对码 + 同步二维码 + 倒计时） -->
          <template v-else-if="pairTab === 'invite'">
            <div style="display: flex; flex-direction: column; gap: 12px; align-items: stretch">
              <div class="ex-code-display" :class="{ 'empty-code': !pairingCode }">
                {{ pairingCode ? formatPairingCode(pairingCode) : '— — —' }}
              </div>
              <div style="text-align: center; font-size: 13px; color: var(--label-2)">
                <template v-if="pairingCode">
                  有效期剩余
                  <b class="ex-mono" style="color: var(--label)">{{ formatCountdown(codeCountdown) }}</b>
                  · 好友输入或扫码即可发起请求
                </template>
                <template v-else>
                  生成后 5 分钟内有效，好友可以输入配对码或扫码
                </template>
              </div>
              <div v-if="pairingCode && pairingQrDataUri" style="display: flex; justify-content: center">
                <span class="ex-qr-img" style="padding: 12px">
                  <img :src="pairingQrDataUri" width="148" height="148" alt="好友配对二维码" />
                </span>
              </div>
            </div>
          </template>

          <!-- Tab 3: 待确认 -->
          <template v-else>
            <div v-if="incomingRequests.length === 0" class="ex-empty">
              <span class="ex-glyph ex-lg k-users"><ExtremeIcon name="users" :size="26" /></span>
              <div class="ex-empty-title">没有待处理的请求</div>
              <div class="ex-empty-sub">好友用你的配对码发起请求后，会出现在这里。</div>
            </div>
            <div v-for="req in incomingRequests" :key="String(req.id)" class="ex-req">
              <div style="display: flex; align-items: center; gap: 12px">
                <span class="ex-avatar" :style="avatarStyle(req.source_user_name || '友', 38)">
                  {{ avatarInitial(req.source_user_name || '友') }}
                </span>
                <div style="flex: 1; min-width: 0">
                  <div style="font-weight: 650">
                    {{ req.source_user_name || `用户 #${req.source_user_id}` }} ·
                    {{ req.source_node_name || `配置 #${req.source_node_id}` }}
                  </div>
                  <div class="ex-hint">
                    想连接你的「{{ req.target_node_name || `配置 #${req.target_node_id}` }}」
                  </div>
                </div>
              </div>
              <div v-if="req.request_message" class="ex-req-msg">{{ req.request_message }}</div>
              <div class="ex-req-acts">
                <button
                  type="button"
                  class="ex-btn ex-sm"
                  :disabled="respondingId === String(req.id)"
                  @click="respondPairing(req.id, 'reject')"
                >
                  拒绝
                </button>
                <button
                  type="button"
                  class="ex-btn primary ex-sm"
                  :disabled="respondingId === String(req.id)"
                  @click="respondPairing(req.id, 'accept')"
                >
                  同意
                </button>
              </div>
            </div>
          </template>
        </div>

        <div class="ex-dlg-foot">
          <template v-if="pairTab === 'join'">
            <button type="button" class="ex-btn" @click="showFriendPairModal = false">取消</button>
            <button
              type="button"
              class="ex-btn primary"
              :disabled="submittingPair || !inputCode.trim() || !localDevice"
              @click="submitPairingRequest"
            >
              {{ submittingPair ? '发送中…' : '发送组网请求' }}
            </button>
          </template>
          <template v-else-if="pairTab === 'invite'">
            <template v-if="pairingCode">
              <button
                type="button"
                class="ex-btn"
                :disabled="generatingCode || !localDevice"
                @click="generateCode(true)"
              >
                <ExtremeIcon name="replace" :size="15" />
                {{ generatingCode ? '生成中…' : '换一个' }}
              </button>
              <button
                type="button"
                class="ex-btn primary"
                @click="copyText(formatPairingCode(pairingCode), '已复制配对码')"
              >
                <ExtremeIcon name="copy" :size="15" />
                复制配对码
              </button>
            </template>
            <template v-else>
              <button type="button" class="ex-btn" @click="showFriendPairModal = false">取消</button>
              <button
                type="button"
                class="ex-btn primary"
                :disabled="generatingCode || !localDevice"
                @click="generateCode(false)"
              >
                {{ generatingCode ? '生成中…' : '生成配对码' }}
              </button>
            </template>
          </template>
          <template v-else>
            <button type="button" class="ex-btn" @click="showFriendPairModal = false">完成</button>
          </template>
        </div>
      </div>
    </div>

    <!-- ==================== 弹层 3：AI 加速（草稿态） ==================== -->
    <div v-if="showAccelModal" class="ex-overlay" role="dialog" aria-modal="true" aria-label="AI 加速">
      <div class="ex-scrim" @click="!applyingExit && (showAccelModal = false)" />
      <div class="ex-dialog">
        <div class="ex-grabber" />
        <div class="ex-dlg-head">
          <div class="ex-dlg-head-text">
            <div class="ex-dlg-title">AI 加速</div>
            <div class="ex-dlg-sub">「{{ localDevice?.name }}」访问所选域名时经由加速设备转发，无需设为网关。</div>
          </div>
          <button type="button" class="ex-btn icon ex-sm ex-dlg-close" aria-label="关闭" @click="!applyingExit && (showAccelModal = false)">
            <ExtremeIcon name="x" :size="15" :stroke-width="2.4" />
          </button>
        </div>

        <div class="ex-dlg-body">
          <div class="ex-field">
            <div class="ex-box-head">
              <span class="ex-label">加速设备</span>
              <button type="button" class="ex-btn ghost ex-sm" :disabled="applyingExit" @click="addExit">
                <ExtremeIcon name="plus" :size="14" />添加
              </button>
            </div>
            <div class="ex-exits" role="radiogroup" aria-label="加速设备">
              <button v-for="ex in exitCandidates" :key="ex.id" type="button" role="radio"
                class="ex-exit" :class="{ on: pick?.id === ex.id, 'is-disabled': !ex.selectable }"
                :disabled="applyingExit || !ex.selectable"
                :title="!ex.selectable ? (ex.unavailableReason || '当前不可选') : ''"
                :aria-checked="pick?.id === ex.id" @click="ex.selectable && (accelDraft.exitPeer = ex.id)">
                <ExtremeIcon :name="configGlyphKind(ex)" :size="22" />
                <span class="ex-row-main">
                  <span class="ex-row-title"><span>{{ ex.ownerName ? ex.ownerName + ' · ' : '' }}{{ ex.name }}</span></span>
                  <span class="ex-row-sub">{{ exitDescription(ex) }}</span>
                </span>
                <span v-if="!ex.selectable" class="ex-link">{{ ex.unavailableReason || '不可用' }}</span>
                <span v-else-if="isConfigBound(ex)" class="ex-link">{{ connectionStatusLabel(ex) }}</span>
                <span class="ex-pack-check"><ExtremeIcon v-if="pick?.id === ex.id" name="check" :size="12" /></span>
              </button>
            </div>
          </div>
          <div v-if="!pick" class="ex-box">还没有可直接使用的加速设备（需为网关设备、已开启 Proxy Server 且有使用权限）。可点「添加」新建并安装一台加速设备。</div>
          <div v-else-if="!isConfigBound(pick)" class="ex-box">
            {{ waitingExit === pick.id ? '这台加速设备还没装好，装好上线后会提醒你。' : '这个配置还没有绑定设备。把它绑定到一台 Linux 或 OpenWrt 设备，上线后就能用来加速。' }}
          </div>
          <div v-else-if="!exitReady(pick)" class="ex-box">
            这台加速设备现在离线。{{ pick.isFriend ? '请好友检查设备是否开机、联网。' : '请检查那台设备是否开机、联网，也可以换一台设备。' }}
            <button v-if="!pick.isFriend" type="button" class="ex-btn ex-sm" @click="installExit(pick)">换设备</button>
          </div>
          <template v-else>
            <div class="ex-field">
              <span class="ex-label">加速的服务</span>
              <div class="ex-packs">
                <button
                  v-for="pack in SERVICE_PACKS"
                  :key="pack.id"
                  type="button"
                  class="ex-pack"
                  :class="{ on: accelDraft.packIds.includes(pack.id) }"
                  :aria-pressed="accelDraft.packIds.includes(pack.id)"
                  @click="toggleDraftPack(pack.id)"
                >
                  <span class="ex-pack-check">
                    <ExtremeIcon v-if="accelDraft.packIds.includes(pack.id)" name="check" :size="12" :stroke-width="3" />
                  </span>
                  <span>
                    <div class="ex-pack-title">{{ pack.label }}</div>
                    <div class="ex-pack-sub">{{ pack.sub }}</div>
                  </span>
                </button>
              </div>
            </div>
            <button type="button" class="ex-btn ghost ex-more" :aria-expanded="accelMore" @click="accelMore = !accelMore">
              <ExtremeIcon name="chevR" :size="16" />更多选项
            </button>
            <template v-if="accelMore">
            <div class="ex-field">
              <label for="exAccelDomainsInput">自定义域名</label>
              <textarea
                id="exAccelDomainsInput"
                v-model="accelDraft.customDomainsText"
                class="ex-textarea ex-mono"
                rows="3"
                placeholder="每行一个，例如 api.example.com"
              />
            </div>

            </template>
          </template>
        </div>

        <div class="ex-dlg-foot">
          <button type="button" class="ex-btn" :disabled="applyingExit" @click="showAccelModal = false">取消</button>
          <button v-if="pick && !isConfigBound(pick)" type="button" class="ex-btn primary" @click="installExit(pick)">
            {{ waitingExit === pick.id ? '继续安装' : '去绑定设备' }}
          </button>
          <button v-else-if="pick && !exitReady(pick)" type="button" class="ex-btn primary" @click="remindExit(pick)">
            {{ accelOn && selectedExitPeer === pick.id ? '知道了' : '上线后提醒我' }}
          </button>
          <button v-else type="button" class="ex-btn primary" :disabled="!pick || applyingExit || togglingUtc" @click="applyAccelDraft">
            {{ applyingExit ? '应用中…' : accelOn ? '保存' : '开启加速' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ==================== 弹层 4：更换设备 ==================== -->
    <div v-if="replaceTargetConfig" class="ex-overlay" role="dialog" aria-modal="true" aria-label="更换设备">
      <div class="ex-scrim" @click="replaceTargetConfig = null" />
      <div class="ex-dialog ex-sm">
        <div class="ex-grabber" />
        <template v-if="configStatusKey(replaceTargetConfig) === 'online'">
          <div class="ex-dlg-head">
            <div class="ex-dlg-head-text">
              <div class="ex-dlg-title">更换设备</div>
              <div class="ex-dlg-sub">{{ replaceTargetConfig.name }}</div>
            </div>
            <button type="button" class="ex-btn icon ex-sm ex-dlg-close" aria-label="关闭" @click="replaceTargetConfig = null">
              <ExtremeIcon name="x" :size="15" :stroke-width="2.4" />
            </button>
          </div>
          <div class="ex-dlg-body">
            <div class="ex-callout warn" style="align-items: flex-start">
              <span class="callout-ico"><ExtremeIcon name="alert" :size="20" /></span>
              <div class="callout-text">
                该配置正在 <b>{{ replaceTargetConfig.deviceName || replaceTargetConfig.name }}</b> 上运行
                <small>
                  为避免两台设备抢同一个 IP 导致断网，最近 3 分钟在线的配置不能直接更换。请先在原设备上断开连接。
                </small>
              </div>
            </div>
          </div>
          <div class="ex-dlg-foot">
            <button type="button" class="ex-btn primary" @click="replaceTargetConfig = null">知道了</button>
          </div>
        </template>

        <template v-else>
          <div class="ex-dlg-head">
            <div class="ex-dlg-head-text">
              <div class="ex-dlg-title">更换设备</div>
              <div class="ex-dlg-sub">
                组网 IP <span class="ex-mono">{{ replaceTargetConfig.vip || '已保留' }}</span> 与好友关系会完整保留
              </div>
            </div>
            <button type="button" class="ex-btn icon ex-sm ex-dlg-close" aria-label="关闭" @click="replaceTargetConfig = null">
              <ExtremeIcon name="x" :size="15" :stroke-width="2.4" />
            </button>
          </div>
          <div class="ex-dlg-body" style="gap: 8px">
            <button
              type="button"
              class="ex-option"
              @click="handleReplaceToLocal(replaceTargetConfig)"
            >
              <span class="ex-glyph k-laptop"><ExtremeIcon name="laptop" :size="18" /></span>
              <span style="flex: 1">
                <div style="font-weight: 650">换到这台电脑</div>
                <div class="ex-hint">如果本机已在使用其他配置，会先提示你切换</div>
              </span>
              <span class="chev"><ExtremeIcon name="chevR" :size="16" /></span>
            </button>
            <button
              type="button"
              class="ex-option"
              @click="handleReplaceToOther(replaceTargetConfig)"
            >
              <span class="ex-glyph k-devices"><ExtremeIcon name="devices" :size="18" /></span>
              <span style="flex: 1">
                <div style="font-weight: 650">换到另一台设备</div>
                <div class="ex-hint">生成新的认领令牌和 Agent 指令</div>
              </span>
              <span class="chev"><ExtremeIcon name="chevR" :size="16" /></span>
            </button>
          </div>
          <div class="ex-dlg-foot">
            <button type="button" class="ex-btn" @click="replaceTargetConfig = null">取消</button>
          </div>
        </template>
      </div>
    </div>

    <!-- ==================== 弹层 5：确认切换本机配置 ==================== -->
    <div v-if="switchLocalTarget" class="ex-overlay" role="dialog" aria-modal="true" aria-label="切换本机配置">
      <div class="ex-scrim" @click="!bindingLocal && (switchLocalTarget = null)" />
      <div class="ex-dialog ex-sm">
        <div class="ex-grabber" />
        <div class="ex-dlg-body" style="padding-top: 24px; gap: 10px">
          <span class="ex-alert-ico accent"><ExtremeIcon name="swap" :size="24" /></span>
          <div class="ex-dlg-title">把本机切换到「{{ switchLocalTarget.name }}」？</div>
          <p style="color: var(--label-2); font-size: 13.5px; line-height: 1.6; margin: 0">
            本机当前使用「{{ localDevice?.name || '' }}」<template v-if="localDevice?.vip">（<span class="ex-mono">{{ localDevice.vip }}</span>）</template>。切换后它会断开并显示离线，但组网 IP 和好友关系都会保留。
          </p>
        </div>
        <div class="ex-dlg-foot">
          <button type="button" class="ex-btn" :disabled="bindingLocal" @click="!bindingLocal && (switchLocalTarget = null)">取消</button>
          <button
            type="button"
            class="ex-btn primary"
            :disabled="bindingLocal"
            @click="executeBindLocal(switchLocalTarget)"
          >
            {{ bindingLocal ? '切换中…' : '切换' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ==================== 弹层 6：危险操作二次确认 ==================== -->
    <div v-if="dangerDialog" class="ex-overlay" role="dialog" aria-modal="true" aria-label="确认操作">
      <div class="ex-scrim" @click="dangerDialog = null" />
      <div class="ex-dialog ex-sm">
        <div class="ex-grabber" />
        <div class="ex-dlg-body" style="padding-top: 24px; gap: 10px">
          <span class="ex-alert-ico red"><ExtremeIcon name="alert" :size="24" /></span>
          <div class="ex-dlg-title">{{ dangerDialog.title }}</div>
          <p style="color: var(--label-2); font-size: 13.5px; line-height: 1.6; margin: 0">
            {{ dangerDialog.desc }}
          </p>
        </div>
        <div class="ex-dlg-foot">
          <button type="button" class="ex-btn" :disabled="dangerBusy" @click="dangerDialog = null">取消</button>
          <button
            type="button"
            class="ex-btn danger-solid"
            :disabled="dangerBusy"
            @click="executeDangerDialog"
          >
            {{ dangerBusy ? '处理中…' : dangerDialog.btnText }}
          </button>
        </div>
      </div>
    </div>

    <!-- ==================== 弹层 7：Agent 接入（MCP / CLI） ==================== -->
    <div v-if="showMcpModal" class="ex-overlay" role="dialog" aria-modal="true" aria-label="Agent 接入">
      <div class="ex-scrim" @click="showMcpModal = false" />
      <div class="ex-dialog">
        <div class="ex-grabber" />
        <div class="ex-dlg-head">
          <div class="ex-dlg-head-text">
            <div class="ex-dlg-title">Agent 接入</div>
            <div class="ex-dlg-sub">让 Claude Code、Cursor 等 Agent 直接管理本机组网</div>
          </div>
          <button type="button" class="ex-btn icon ex-sm ex-dlg-close" aria-label="关闭" @click="showMcpModal = false">
            <ExtremeIcon name="x" :size="15" :stroke-width="2.4" />
          </button>
        </div>
        <div class="ex-dlg-body">
          <div class="ex-toggle-row" style="padding: 12px 14px">
            <span class="ex-sdot" :class="mcpToolsCount !== null ? 's-online' : 's-unbound'" />
            <div class="grow">
              <div class="ex-toggle-title" style="font-size: 13.5px">
                {{ mcpToolsCount !== null ? '本地 MCP Server 运行中' : '等待探测本地 MCP Server' }}
              </div>
              <div class="ex-toggle-sub ex-mono">
                127.0.0.1:8096/mcp
                <template v-if="mcpToolsCount !== null"> · {{ mcpToolsCount }} 个工具</template>
              </div>
            </div>
            <button type="button" class="ex-btn ex-sm" :disabled="probingMcp" @click="probeMcp">
              {{ probingMcp ? '探测中…' : '重新探测' }}
            </button>
          </div>
          <div class="ex-field">
            <span class="ex-label">MCP 配置（HTTP）</span>
            <pre class="ex-code">{{ mcpHttpSnippet }}</pre>
          </div>
          <div class="ex-field">
            <span class="ex-label">或使用 CLI 桥接（stdio）</span>
            <div class="ex-code" style="display: flex; align-items: center; justify-content: space-between; gap: 10px">
              <span>mynet mcp serve --stdio</span>
              <button
                type="button"
                class="ex-btn ex-sm icon"
                style="background: rgba(255, 255, 255, 0.12); color: #ffffff"
                aria-label="复制命令"
                @click="copyText('mynet mcp serve --stdio', '已复制 CLI 命令')"
              >
                <ExtremeIcon name="copy" :size="14" />
              </button>
            </div>
          </div>
        </div>
        <div class="ex-dlg-foot">
          <button type="button" class="ex-btn" @click="showMcpModal = false">关闭</button>
          <button
            type="button"
            class="ex-btn primary"
            @click="copyText(mcpHttpSnippet, '已复制 HTTP 配置')"
          >
            <ExtremeIcon name="copy" :size="15" />
            复制配置
          </button>
        </div>
      </div>
    </div>

    <!-- ==================== 弹层 8：主动组网额度 ==================== -->
    <div v-if="showSettingsModal" class="ex-overlay" role="dialog" aria-modal="true" aria-label="主动组网额度">
      <div class="ex-scrim" @click="showSettingsModal = false" />
      <div class="ex-dialog ex-sm">
        <div class="ex-grabber" />
        <div class="ex-dlg-head">
          <div class="ex-dlg-head-text">
            <div class="ex-dlg-title">主动组网额度</div>
            <div class="ex-dlg-sub">限制本账号最多主动连接多少个好友配置</div>
          </div>
          <button type="button" class="ex-btn icon ex-sm ex-dlg-close" aria-label="关闭" @click="showSettingsModal = false">
            <ExtremeIcon name="x" :size="15" :stroke-width="2.4" />
          </button>
        </div>
        <div class="ex-dlg-body">
          <div class="ex-toggle-row" style="justify-content: space-between">
            <div class="grow">
              <div class="ex-toggle-title">上限</div>
              <div class="ex-toggle-sub">
                已用 {{ pairingSettings.outbound_used }} 个，最多可设 {{ pairingSettings.max_outbound_limit }}
              </div>
            </div>
            <div class="ex-stepper-num">
              <button
                type="button"
                class="ex-btn icon"
                aria-label="减少"
                :disabled="editOutboundLimit <= Math.max(0, pairingSettings.outbound_used)"
                @click="editOutboundLimit = Math.max(pairingSettings.outbound_used, editOutboundLimit - 1)"
              >
                <ExtremeIcon name="minus" :size="16" :stroke-width="2.4" />
              </button>
              <span class="num ex-mono">{{ editOutboundLimit }}</span>
              <button
                type="button"
                class="ex-btn icon"
                aria-label="增加"
                :disabled="editOutboundLimit >= pairingSettings.max_outbound_limit"
                @click="editOutboundLimit = Math.min(pairingSettings.max_outbound_limit, editOutboundLimit + 1)"
              >
                <ExtremeIcon name="plus" :size="16" :stroke-width="2.4" />
              </button>
            </div>
          </div>
          <div class="ex-hint">接受别人的组网邀请不占用额度。上限不能低于已使用的数量。</div>
        </div>
        <div class="ex-dlg-foot">
          <button type="button" class="ex-btn" @click="showSettingsModal = false">取消</button>
          <button
            type="button"
            class="ex-btn primary"
            :disabled="savingSettings"
            @click="savePairingSettings"
          >
            {{ savingSettings ? '保存中…' : '保存' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ==================== 弹层 9：入站远程桌面 60 秒审批 ==================== -->
    <div v-if="currentIncomingRemote" class="ex-overlay" role="dialog" aria-modal="true" aria-label="远程桌面访问请求">
      <div class="ex-scrim" />
      <div class="ex-dialog ex-sm">
        <div class="ex-grabber" />
        <div class="ex-dlg-head">
          <div class="ex-dlg-head-text">
            <div class="ex-dlg-title">远程桌面访问请求</div>
            <div class="ex-dlg-sub">剩余 {{ currentIncomingRemote.expires_in }} 秒</div>
          </div>
        </div>
        <div class="ex-dlg-body">
          <div style="font-size: 14px; line-height: 1.6">
            <b>{{ currentIncomingRemote.source_user_name || '对方用户' }}</b>（{{ currentIncomingRemote.source_node_name }}）请求远程访问你的配置
            <b>{{ currentIncomingRemote.target_node_name }}</b>。
          </div>
          <div v-if="currentIncomingRemote.message" class="ex-req-msg">
            {{ currentIncomingRemote.message }}
          </div>
          <div class="ex-hint">
            仅允许对方通过加密组网（{{ currentIncomingRemote.protocol.toUpperCase() }}:{{ currentIncomingRemote.port }}）建立本次会话，你可随时在顶部横幅一键断开。
          </div>
        </div>
        <div class="ex-dlg-foot">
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
            {{ respondingRemoteId === currentIncomingRemote.session_id ? '处理中…' : '同意本次访问' }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="sharePicker" class="ex-overlay" role="dialog" aria-modal="true" aria-label="共享授权">
      <div class="ex-scrim" @click="closeSharePicker" />
      <div class="ex-dialog">
        <div class="ex-dlg-head">
          <div class="ex-dlg-head-text">
            <div class="ex-dlg-title">{{ sharePicker === 'start' ? '开启共享' : '编辑共享授权' }}</div>
            <div class="ex-dlg-sub">已选 {{ selectedShareIPs.length }} 台 · 仅允许勾选的组网 IP 访问</div>
          </div>
          <button type="button" class="ex-btn icon ex-sm" aria-label="关闭" :disabled="togglingShare" @click="closeSharePicker"><ExtremeIcon name="x" :size="16" /></button>
        </div>
        <div class="ex-dlg-body">
          <label class="ex-share-option"><input v-model="shareWritable" type="checkbox" :disabled="togglingShare" />允许写入和删除（默认只读）</label>
          <div v-if="!pickerGroups.length" class="ex-empty-sub">暂无可授权设备，请先连接其他设备或添加好友。</div>
          <div v-for="group in pickerGroups" :key="group.key">
            <div class="ex-share-group">{{ group.owner }} · {{ group.items.length }}</div>
            <label v-for="device in group.items" :key="device.ip" class="ex-share-option">
              <input v-model="selectedShareIPs" type="checkbox" :value="device.ip" :disabled="togglingShare" />
              <span class="ex-sdot" :class="device.online ? 's-online' : 's-offline'" :title="device.online ? '在线' : '离线'" />
              <span class="ex-row-main">{{ device.name }}</span>
              <span class="ex-mono">{{ device.ip }}</span>
            </label>
          </div>
        </div>
        <div class="ex-dlg-foot">
          <button class="ex-btn ghost" type="button" :disabled="togglingShare" @click="closeSharePicker">取消</button>
          <button class="ex-btn primary" type="button" :disabled="togglingShare || (sharePicker === 'start' && !selectedShareIPs.length)" @click="applyShareSelection">
            {{ togglingShare ? '处理中…' : sharePicker === 'start' ? '开启共享' : shareConfig.running && !selectedShareIPs.length ? '保存并停止共享' : '保存' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ==================== 弹层 9b：共享目录 SMB 凭据输入 ==================== -->
    <div v-if="shareCredModal" class="ex-overlay" role="dialog" aria-modal="true" aria-label="输入共享凭据">
      <div class="ex-scrim" @click="closeShareCredModal" />
      <div class="ex-dialog ex-sm">
        <div class="ex-grabber" />
        <div class="ex-dlg-head">
          <div class="ex-dlg-head-text">
            <div class="ex-dlg-title">输入共享凭据</div>
            <div class="ex-dlg-sub">{{ shareCredModal.target.name }} · {{ shareCredModal.vip }}/{{ shareCredModal.shareName }}</div>
          </div>
          <button type="button" class="ex-btn icon ex-sm" aria-label="关闭" :disabled="submittingShareCreds" @click="closeShareCredModal">
            <ExtremeIcon name="x" :size="15" :stroke-width="2.4" />
          </button>
        </div>
        <div class="ex-dlg-body">
          <div v-if="shareCredModal.message" class="ex-empty-sub" style="margin-bottom: 12px;">{{ shareCredModal.message }}</div>
          <div class="ex-field">
            <label>系统用户名</label>
            <input
              v-model="shareCredUsername"
              class="ex-input"
              type="text"
              autocomplete="username"
              placeholder="目标设备的登录用户名"
              :disabled="submittingShareCreds"
            />
          </div>
          <div class="ex-field">
            <label>密码</label>
            <input
              v-model="shareCredPassword"
              class="ex-input"
              type="password"
              autocomplete="current-password"
              placeholder="目标设备的登录密码"
              :disabled="submittingShareCreds"
              @keyup.enter="submitShareCredentials"
            />
          </div>
        </div>
        <div class="ex-dlg-foot">
          <button class="ex-btn ghost" type="button" :disabled="submittingShareCreds" @click="closeShareCredModal">取消</button>
          <button class="ex-btn primary" type="button" :disabled="submittingShareCreds" @click="submitShareCredentials">
            {{ submittingShareCreds ? '挂载中…' : '连接并挂载' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ==================== 弹层 10：手机端配置选择器 ==================== -->
    <div v-if="showConfigPicker" class="ex-overlay" role="dialog" aria-modal="true" aria-label="我的配置">
      <div class="ex-scrim" @click="showConfigPicker = false" />
      <div class="ex-dialog ex-sm">
        <div class="ex-grabber" />
        <div class="ex-dlg-head">
          <div class="ex-dlg-head-text">
            <div class="ex-dlg-title">我的配置</div>
            <div class="ex-dlg-sub">{{ myConfigs.length }} 个配置</div>
          </div>
          <button type="button" class="ex-btn icon ex-sm ex-dlg-close" aria-label="关闭" @click="showConfigPicker = false">
            <ExtremeIcon name="x" :size="15" :stroke-width="2.4" />
          </button>
        </div>
        <div class="ex-dlg-body" style="padding-top: 4px; gap: 2px">
          <button
            v-for="cfg in myConfigs"
            :key="cfg.id"
            type="button"
            class="ex-nav-item"
            :class="{ on: selectedConfig?.id === cfg.id }"
            @click="selectConfigFromPicker(cfg.id)"
          >
            <span class="ex-glyph" :class="deviceIconClass(cfg)" :title="deviceLabels[deviceKind(cfg)]">
              <ExtremeIcon :name="configGlyphKind(cfg)" :size="21" :stroke-width="1.65" />
            </span>
            <span class="ex-nav-text">
              <span class="ex-nav-title">
                <span :title="cfg.name">{{ cfg.name }}</span>
                <span v-if="cfg.isLocal" class="ex-tag accent">本机</span>
              </span>
              <span class="ex-nav-sub">
                <span class="ex-mono">{{ cfg.vip || '等待分配 IP' }}</span>
                <template v-if="!isConfigBound(cfg)"> · {{ waitingExit === cfg.id ? '等待安装' : '未绑定设备' }}</template>
              </span>
            </span>
            <NodeIndicators v-if="isLocalMode() && !cfg.isLocal" :key="liteKey(cfg.id)"
              :device="getDevicePresence(cfg)" :link="getConnectionPresence(cfg)"
              :traffic="traffic[cfg.id]" />
            <span v-else class="ex-sdot" :class="`s-${configStatusKey(cfg)}`" :title="sidebarStatusTooltip(cfg)" />
          </button>
        </div>
        <div class="ex-dlg-foot">
          <button
            type="button"
            class="ex-btn tonal"
            :disabled="previewOnly"
            @click="showConfigPicker = false; openAddConfigModal()"
          >
            <ExtremeIcon name="plus" :size="16" :stroke-width="2.2" />
            添加配置
          </button>
        </div>
      </div>
    </div>

    <!-- ==================== 弹层 11：账户菜单 ==================== -->
    <div v-if="showAccountMenu" class="ex-overlay is-menu" role="menu" aria-label="账户菜单">
      <div class="ex-scrim" @click="showAccountMenu = false" />
      <div class="ex-dialog">
        <div class="ex-grabber" />
        <div class="ex-menu-user">
          <span class="ex-avatar" :style="avatarStyle(accountDisplayName, 38)">
            {{ avatarInitial(accountDisplayName) }}
          </span>
          <div style="min-width: 0">
            <div style="font-weight: 650">{{ accountDisplayName }}</div>
            <div class="ex-hint" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
              {{ accountSubtext }}
            </div>
          </div>
        </div>

        <div class="ex-menu-list">
          <button
            type="button"
            class="ex-menu-item"
            role="menuitem"
            @click="showAccountMenu = false; showSettingsModal = true"
          >
            <ExtremeIcon name="sliders" :size="17" />
            <span>主动组网额度</span>
            <span class="ex-menu-meta">
              {{ pairingSettings.outbound_used }}/{{ pairingSettings.outbound_limit }}
            </span>
          </button>

          <button
            type="button"
            class="ex-menu-item"
            role="menuitem"
            @click="showAccountMenu = false; openMcpModal()"
          >
            <ExtremeIcon name="terminal" :size="17" />
            <span>Agent 接入</span>
            <span class="ex-menu-meta">
              {{ mcpToolsCount !== null ? `${mcpToolsCount} 工具` : 'MCP / CLI' }}
            </span>
          </button>

          <UpdateEntry v-if="isLocalMode()" />

          <button
            type="button"
            class="ex-menu-item"
            role="menuitem"
            @click="showAccountMenu = false; goConsole()"
          >
            <ExtremeIcon name="swap" :size="17" />
            <span>切换到专家模式</span>
          </button>

          <div class="ex-menu-gap" />

          <button
            v-if="isLoggedIn"
            type="button"
            class="ex-menu-item danger"
            role="menuitem"
            @click="showAccountMenu = false; switchAccount()"
          >
            <ExtremeIcon name="logout" :size="17" />
            <span>退出登录</span>
          </button>
          <button
            v-else
            type="button"
            class="ex-menu-item"
            role="menuitem"
            @click="showAccountMenu = false; goCloudLogin()"
          >
            <ExtremeIcon name="logout" :size="17" />
            <span>登录云端账号</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import FriendNetwork from './FriendNetwork.vue'
import FriendShare from './FriendShare.vue'
import { allowedShare, linkState, friendRequest, matchingSession } from './friendLinks'
import type { RouteDataResponse } from '../../types'
import { computed, nextTick, reactive, toRaw, unref, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { addresses, desktopTarget, deviceSummary, gatewayRole, reportDetails } from './nodeOverview'
import { cloudKernel, deviceKind, deviceLabels } from './deviceKind'
import NodeIndicators from './NodeIndicators.vue'
import { changedPeers, type TrafficSample } from './indicatorActivity'
import { useQuasar } from 'quasar'
import {
  CONNECTION_STATUS_META,
  ConnectionPresenceStore,
  DEVICE_STATUS_META,
  canAttemptNetworkAccess,
  canUseManagementService,
  compareByDualStatus,
  getCombinedStatusTooltip,
  isConnectionActive,
  resolveDevicePresence,
  type ConnectionPresence,
  type DevicePresence,
} from '../../utils/nodePresence'
import { notifyError } from 'src/composables/useNotify'
import { accountLabelFor, errorMessage as displayError, feedback } from 'src/utils/feedback'
import UpdateEntry from '../../components/mynet/UpdateEntry.vue'
import {
  accelerationDeviceService,
  resolveAuthoritativeAccelerationState,
  type AccelerationCapabilityState,
  type AccelerationDevice,
} from '../../services/acceleration/accelerationDeviceService'
import { syncUiModeToLocalApi } from '../../services/uiModeSync'
import { exitReady, availableExits, initialExit, validateAcceleration, accelerationDraft, machineBound, canBind, createdDevice, isOwned, mergeAcceleration } from './liteConfig'
import { bindAndConnect } from '../../services/local/deviceBinding'
import LocalOnboardingPage from '../local/LocalOnboardingPage.vue'
import ExtremeIcon, { type ExtremeIconName } from './ExtremeIcon.vue'
import { isLocalMode } from '../../config/localMode'
import { linkedPeerIds } from '../../utils/linkedPeerIds'
import { shareGroups, friendRows, friendPage, type FriendFilter } from './shareDevices'
import { createTunnelControl } from './tunnelControl'
import { nodeService } from '../../services/node/nodeService'
import { socialService } from '../../services/social/socialService'
import { isTauriDesktopRuntime } from '../../services/ai/trustedExecution'
import { routesService } from '../../services/route/routesService'
import { pairingService, type PairingRequestItem, type PairingSettings } from '../../services/pairing/pairingService'
import {
  parseShareErrorPayload,
  peerSessionService,
  type AvailablePeerShare,
  type LocalShareConfig,
  type LocalShareMountEntry,
  type RemoteDesktopSession,
} from '../../services/peer/peerSessionService'
import { localApi, localGatewayApi, localHttp } from '../../services/local/localApi'
import { tokenManager } from '../../utils/tokenManager'
import { useAuthStore } from '../../stores/auth'
import FriendXferPanel from '../../components/social/FriendXferPanel.vue'
import { useAccelerationSync } from '../../stores/useAccelerationSync'
import { runtimeInterval, metadataInterval, activityInterval, heartbeatInterval } from '../../stores/localRead'
import { useExperienceStore } from '../../stores/experience'
import { resolveOnboardingState } from '../../utils/onboardingState'
import { useAssistantDrawer } from '../../services/ai/assistantSessionController'
import { buildClaimQrPayload, renderQrDataUri } from '../../utils/qrCode'
import {
  SERVICE_PACKS,
  TARGET_PLATFORMS,
  buildAgentPrompt,
  buildDesktopAddress,
  buildMcpHttpSnippet,
  buildPairingQrPayload,
  buildShareAddress,
  formatCountdown,
  formatPairingCode,
  hashHue,
  isLinuxOrRouter,
  manualStepsFor,
  type ExtremeDevice,
  type TargetPlatformId,
} from './extremePresets'

const $q = useQuasar()
const router = useRouter()
const inboxRoute = useRoute()
const authStore = useAuthStore()
const experienceStore = useExperienceStore()
const showLocalAi = useAssistantDrawer('byo')

const mainScrollEl = ref<HTMLElement | null>(null)
const loading = ref(false)
const hasProbed = ref(false)
const detailsLoading = ref(false)
const refreshingLocal = ref(false)
let disposed = false
const cloudAuthMissing = ref(false)
const devices = ref<ExtremeDevice[]>([])
const connectionStore = new ConnectionPresenceStore()
const connectionVersion = ref(0)
const devicePresenceMap = ref<Record<string, DevicePresence>>({})
const selectedId = ref('')
const localNodeId = ref('')
const localMachineId = ref('')
const localDriver = ref('')
const tunnel = createTunnelControl(localGatewayApi, () => localNodeId.value)
const { phase, button, action, busy, error: tunnelError } = tunnel
let tunnelTimer: ReturnType<typeof setInterval> | undefined

// 弹层与菜单状态
const showAddConfigModal = ref(false)
const showFriendPairModal = ref(false)
const xferPanel = ref<InstanceType<typeof FriendXferPanel> | null>(null)
useAccelerationSync(() => {
  if (isLocalMode() && selectedConfig.value?.isLocal && !applyingExit.value && !detailsLoading.value)
    experienceStore.refreshAcceleration(false)
})
const showAccelModal = ref(false)
const showMcpModal = ref(false)
const showSettingsModal = ref(false)
const showAccountMenu = ref(false)
const showConfigPicker = ref(false)

// 添加配置（2 步）
const addConfigName = ref('')
const addCreatedConfig = ref<{ id: string; name: string; vip: string } | null>(null)
const addClaimToken = ref('')
const addTargetPlatform = ref<TargetPlatformId>('macos')
const addIsFresh = ref(true)
const creatingConfig = ref(false)
const issuingClaimToken = ref(false)

// 更换设备 & 切换本机配置 & 危险确认
const replaceTargetConfig = ref<ExtremeDevice | null>(null)
const switchLocalTarget = ref<ExtremeDevice | null>(null)
const bindingLocal = ref(false)
const dangerDialog = ref<{ title: string; desc: string; btnText: string; run: () => Promise<void> } | null>(null)
const dangerBusy = ref(false)

// 共享文件夹状态
const DEFAULT_SHARE_PATH = '~/Documents/MyNet/Share'
const SHARED_WITH_ME_PAGE_SIZE = 4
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
const shareWritable = ref(false)
const selectedShareIPs = ref<string[]>([])
const sharePicker = ref<'start' | 'edit' | null>(null)
const friendFilter = ref<FriendFilter>('all')
const friendPageNo = ref(1)
const friendFilters = [{ id: 'all', label: '全部' }, { id: 'online', label: '在线' }, { id: 'offline', label: '离线' }, { id: 'unmanaged', label: '未托管' }, { id: 'unknown', label: '未知' }] as const
const editingSharePath = ref(false)
const openingShareDir = ref(false)
const savingShareConfig = ref(false)
const togglingShare = ref(false)
const openingShare = ref(false)
const openingSharePeerId = ref('')
const mountedShares = ref<LocalShareMountEntry[]>([])
const unmountingShareKey = ref('')
const shareCredModal = ref<{ target: ExtremeDevice; vip: string; shareName: string; message: string } | null>(null)
const shareCredUsername = ref('')
const shareCredPassword = ref('')
const submittingShareCreds = ref(false)

// 远程桌面状态
const requestingRemote = ref(false)
const outgoingRemoteSession = ref<RemoteDesktopSession | null>(null)
const outgoingRemoteCountdown = ref(0)
const outgoingLaunchedId = ref('')
const incomingRemotePending = ref<RemoteDesktopSession[]>([])
const incomingRemoteActive = ref<RemoteDesktopSession[]>([])
const respondingRemoteId = ref('')
const endingRemoteId = ref('')

// AI 加速 & 加速设备状态
const authoritativeAccelerationDevices = ref<AccelerationDevice[]>([])
const accelerationCapability = ref<AccelerationCapabilityState | null>(null)
const accelerationCapabilityBlocked = ref<string | null>('正在校验云端 AI 加速权限...')
const selectedExitPeer = ref('')
const selectedExitLabel = ref('')
const addingExit = ref(false)
const accelMore = ref(false)
const waitingExit = ref('')
const waitingPlatform = ref<TargetPlatformId>('linux')
const bindingPlatforms = computed(() => addingExit.value
  ? TARGET_PLATFORMS.filter(p => p.id === 'linux' || p.id === 'openwrt')
  : TARGET_PLATFORMS)
const applyingExit = ref(false)
const unlinking = ref(false)

// UTC 加密通道状态
const utcAvailable = ref(false)
const utcEnabled = ref(false)
const utcRunning = ref(false)
const togglingUtc = ref(false)
const utcSummary = computed(() => {
  if (togglingUtc.value) return '正在更新组网加速…'
  if (detailsLoading.value) return '正在读取状态…'
  if (!utcAvailable.value) return '暂时无法读取 UTC 状态'
  if (!utcEnabled.value) return '通过加密 TCP 通道改善设备间连接'
  return utcRunning.value ? '已开启 · 通道运行中' : '已开启 · 通道未运行'
})

// 加速弹层草稿态
const accelDraft = ref({
  enabled: false,
  exitPeer: '',
  packIds: ['ai'] as string[],
  customDomainsText: '',
})

// 好友配对状态
const pairTab = ref<'join' | 'invite' | 'requests'>('join')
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

// MCP 探测状态
const probingMcp = ref(false)
const mcpToolsCount = ref<number | null>(null)
const mcpHttpSnippet = buildMcpHttpSnippet(8096)

let countdownTimer: ReturnType<typeof setInterval> | null = null
let incomingRemoteTimer: ReturnType<typeof setInterval> | null = null
let outgoingRemotePollTimer: ReturnType<typeof setInterval> | null = null
let outgoingRemoteTickTimer: ReturnType<typeof setInterval> | null = null

// 账户展示信息
const isLoggedIn = computed(() => Boolean(authStore.isAuthenticated && authStore.user))
const accountDisplayName = computed(() => {
  if (!isLoggedIn.value) return '本机模式'
  const u = authStore.user
  const raw = u?.name || accountLabelFor(u, true)
  return raw || 'MyNet 用户'
})
const accountSubtext = computed(() => {
  if (!isLoggedIn.value) return '未登录云端账号'
  return authStore.user?.email || '已登录云端'
})

// 自有配置列表（左栏）与好友配置列表（好友分区）
const myConfigs = computed(() => {
  return devices.value.filter(isOwned).sort((a, b) => {
    if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1
    const boundA = isConfigBound(a)
    const boundB = isConfigBound(b)
    if (boundA !== boundB) return boundA ? -1 : 1
    const ca = getConnectionPresence(a)
    const cb = getConnectionPresence(b)
    return compareByDualStatus(
      { deviceStatus: getDevicePresence(a).deviceStatus, connectionStatus: ca.connectionStatus, latencyMs: ca.latencyMs },
      { deviceStatus: getDevicePresence(b).deviceStatus, connectionStatus: cb.connectionStatus, latencyMs: cb.latencyMs },
    )
  })
})

const unverifiedPeers = computed(() => devices.value.filter(d => d.unverified))
const friendConfigs = computed(() => {
  return devices.value.filter((d) => d.isFriend).sort((a, b) => {
    const ca = getConnectionPresence(a)
    const cb = getConnectionPresence(b)
    return compareByDualStatus(
      { deviceStatus: getDevicePresence(a).deviceStatus, connectionStatus: ca.connectionStatus, latencyMs: ca.latencyMs },
      { deviceStatus: getDevicePresence(b).deviceStatus, connectionStatus: cb.connectionStatus, latencyMs: cb.latencyMs },
    )
  })
})

const localDevice = computed(() => myConfigs.value.find((d) => d.isLocal) || null)

const friendDirectory = ref<{
  scope: string
  groups: Parameters<typeof friendRows>[1]
  routes: RouteDataResponse | undefined
  shares: AvailablePeerShare[] | undefined
  pairs: Parameters<typeof friendRows>[2]
}>()
const localFriends = computed(() => {
  const directory = friendDirectory.value
  if (!localDevice.value || directory?.scope !== liteKey('cloud')) return []
  return friendRows(friendConfigs.value, directory.groups, directory.pairs, localDevice.value.id)
})

const selectedConfig = computed(() => {
  const own = myConfigs.value.find(d => d.id === selectedId.value)
  if (own) return own
  const friend = localFriends.value.find(d => d.id === selectedId.value)
  return friend && !('emptyFriend' in friend) ? friend : localDevice.value
})
const displayedFriends = computed(() => selectedConfig.value?.isLocal ? localFriends.value : [])
const friendView = computed(() => friendPage(localFriends.value, friendFilter.value, friendPageNo.value,
  d => 'emptyFriend' in d ? null : getDevicePresence(d).deviceStatus))
watch(() => friendView.value.pages, pages => { friendPageNo.value = Math.min(friendPageNo.value, pages) })
const pickerGroups = computed(() => shareGroups([...myConfigs.value, ...friendConfigs.value], localDevice.value?.vip || '', shareConfig.value.allowed_ips || []))

const onboardingResolution = computed(() =>
  resolveOnboardingState({
    isLocalMode: isLocalMode(),
    loading: refreshingLocal.value,
    daemonError: experienceStore.error,
    experience: experienceStore.experience,
    authAuthenticated: authStore.isAuthenticated,
    localNodeId: localNodeId.value,
    hasConfirmedLocalDevice: Boolean(localDevice.value),
    localDeviceOnline: Boolean(localDevice.value?.online),
  }),
)
const initializing = computed(() => !hasProbed.value || onboardingResolution.value.needsLogin)
const daemonUnavailable = computed(() => hasProbed.value && onboardingResolution.value.daemonUnavailable)
const previewOnly = ref(false)
const needsOnboarding = computed(
  () => hasProbed.value && onboardingResolution.value.needsOnboarding && !onboardingResolution.value.needsLogin,
)

const sharedWithMePeers = computed<ExtremeDevice[]>(() => {
  return availablePeerShares.value.map((item) => ({
    id: item.node_id,
    name: item.node_name || `配置 ${item.node_id}`,
    vip: item.vip || '',
    os: formatPlatform(item.os || ''),
    online: Boolean(item.online),
    bound: true,
    isLocal: false,
    isFriend: Boolean(item.is_friend),
    isExitCandidate: false,
    shareRunning: true,
    ...(item.owner_name ? { ownerName: item.owner_name } : {}),
    ...(item.share_name ? { shareName: item.share_name } : {}),
  }))
})
const sharedWithMeTotalPages = computed(() =>
  Math.max(1, Math.ceil(sharedWithMePeers.value.length / SHARED_WITH_ME_PAGE_SIZE)),
)
const pagedSharedWithMePeers = computed(() => {
  const safePage = Math.min(Math.max(1, sharedWithMePage.value), sharedWithMeTotalPages.value)
  const start = (safePage - 1) * SHARED_WITH_ME_PAGE_SIZE
  return sharedWithMePeers.value.slice(start, start + SHARED_WITH_ME_PAGE_SIZE)
})
watch(sharedWithMeTotalPages, (total) => {
  if (sharedWithMePage.value > total) sharedWithMePage.value = total
})

const exitCandidates = computed(() => availableExits(authoritativeAccelerationDevices.value.map(d => ({
  id: String(d.node_id),
  name: d.access_source === 'friend' && d.owner_name ? `${d.owner_name} · ${d.node_name}` : d.node_name,
  vip: d.overlay_ip || '',
  os: formatPlatform(d.platform_os || ''),
  online: Boolean(d.online),
  bound: Boolean(d.bound),
  isLocal: String(d.node_id) === localNodeId.value,
  isFriend: d.access_source === 'friend',
  isExitCandidate: true,
  authoritativeExit: true,
  accessSource: d.access_source,
  accessSourceLabel: d.access_source_label,
  proxyServerState: d.proxy_server_state,
  selectable: Boolean(d.selectable),
  unavailableReason: d.unavailable_reason,
  ...(d.owner_name ? { ownerName: d.owner_name } : {}),
})), waitingExit.value))
const pick = computed(() => exitCandidates.value.find(d => d.id === accelDraft.value.exitPeer))
const accelBlockedReason = computed<string | null>(() => {
  if (!isLoggedIn.value) return '请先登录云端账号后再开启 AI 加速'
  return accelerationCapabilityBlocked.value
})
const canEditAccel = computed(() => !previewOnly.value && isLoggedIn.value && !accelBlockedReason.value && !!selectedConfig.value?.isLocal && !!experienceStore.acceleration)
const accelOn = computed(() => !previewOnly.value && !!selectedConfig.value?.isLocal && !!experienceStore.acceleration?.enabled)
const canToggleAccel = computed(() => !previewOnly.value && !!selectedConfig.value?.isLocal && !!experienceStore.acceleration && (accelOn.value || (isLoggedIn.value && !accelBlockedReason.value)))
const cardExit = computed(() => exitCandidates.value.find(d =>
  d.id === (accelOn.value ? selectedExitPeer.value : waitingExit.value)))

function exitDescription(d: ExtremeDevice) {
  const sourceLabel = d.accessSourceLabel || (d.isFriend ? '好友共享' : '我的设备')
  const state = !d.selectable ? (d.unavailableReason || '当前不可选') : (d.online ? '在线' : '离线')
  return [sourceLabel, d.os, state].filter(Boolean).join(' · ')
}

const accelSummary = computed(() => {
  if (!selectedConfig.value?.isLocal) return '请在该设备上设置 AI 加速。使用加速无需设为网关。'
  if (!isLoggedIn.value) return '请先登录云端账号后再开启 AI 加速'
  const acc = experienceStore.acceleration
  if (!acc) return '暂时无法读取 AI 加速设置'
  if (!acc.enabled && accelBlockedReason.value) return accelBlockedReason.value
  const ex = cardExit.value
  if (!acc.enabled) return !ex ? '未开启' : '未开启 · 加速设备' +
    (ex.online ? '已就绪' : '离线')
  if (!ex || !isConfigBound(ex)) return '加速设备不可用，请重新选择'
  if (!ex.online) return '加速设备离线，AI 加速未生效'
  if (configStatusKey(selectedConfig.value) !== 'online') return '设备离线，上线后生效'
  if (!acc.runtime?.active) return acc.message || '已开启，等待生效'
  const draft = accelerationDraft(acc)
  const names = SERVICE_PACKS.filter(p => draft.packIds.includes(p.id)).map(p => p.label)
  if (draft.customDomainsText) names.push(draft.customDomainsText.split('\n').length + ' 个自定义域名')
  return names.length ? '正在加速：' + names.join('、') : '正在加速'
})

const shareAddress = computed(() => {
  const dev = selectedConfig.value
  const name = dev?.isLocal ? shareConfig.value.share_name : dev?.shareName
  return buildShareAddress(dev?.vip || '', name)
})

const desktopAddress = computed(() => buildDesktopAddress(selectedConfig.value?.vip || ''))

const currentIncomingRemote = computed(() => incomingRemotePending.value[0] || null)
const activeOutgoingForSelected = computed(() => {
  const s = outgoingRemoteSession.value
  if (!s || !selectedConfig.value) return null
  if (s.target_node_id !== selectedConfig.value.id) return null
  if (s.status !== 'pending' && s.status !== 'approved') return null
  return s
})

const localTunnelButtonText = computed(() => {
  if (busy.value) return button.value
  if (action.value === 'stop') return '断开连接'
  if (action.value === 'start') return phase.value === 'failed' ? '重新连接' : '连接'
  return '暂不可用'
})

const quotaUsagePercent = computed(() => {
  const lim = pairingSettings.value.outbound_limit
  if (!lim) return 100
  return Math.min(100, Math.round((pairingSettings.value.outbound_used / lim) * 100))
})

const claimQrDataUri = computed(() => {
  if (!addCreatedConfig.value || !addClaimToken.value) return ''
  try {
    const payload = buildClaimQrPayload('gw.mynet.club', addClaimToken.value, addCreatedConfig.value.id)
    return renderQrDataUri(payload, { size: 112, margin: 2 })
  } catch {
    return ''
  }
})

const pairingQrDataUri = computed(() => {
  if (!pairingCode.value) return ''
  try {
    return renderQrDataUri(buildPairingQrPayload(pairingCode.value), { size: 148, margin: 2 })
  } catch {
    return ''
  }
})

const currentAgentPrompt = computed(() =>
  buildAgentPrompt(
    addCreatedConfig.value,
    addClaimToken.value || '正在生成令牌…',
    addTargetPlatform.value,
  ),
)

const desktopInstalled = computed(() => isTauriDesktopRuntime() && (
  (addTargetPlatform.value === 'macos' && /Macintosh|Mac OS X/.test(navigator.userAgent)) ||
  (addTargetPlatform.value === 'windows' && /Windows/.test(navigator.userAgent))
))
const currentManualSteps = computed(() =>
  manualStepsFor(
    addTargetPlatform.value,
    addClaimToken.value || '<claim-token>',
    authStore.user?.email,
    undefined,
    addCreatedConfig.value?.id,
  ),
)

const friendScope = computed(() => {
  const peer = selectedConfig.value
  return peer?.isFriend ? JSON.stringify([liteKey('cloud'), peer.id, peer.ownerId, peer.vip]) : ''
})
const friendSources = computed(() => myConfigs.value.filter(isConfigBound))
const friendRoutes = computed(() => friendDirectory.value?.scope === liteKey('cloud') ? friendDirectory.value.routes : undefined)
const friendSending = ref(false)
const friendNotice = ref('')
let friendEpoch = 0
watch(friendScope, () => {
  friendEpoch++
  friendNotice.value = ''
  if (shareCredModal.value?.target.isFriend) {
    shareCredModal.value = null
    shareCredPassword.value = ''
    shareCredUsername.value = ''
  }
}, { flush: 'sync' })

const mayRequest = computed(() => !cloudAuthMissing.value && !previewOnly.value &&
  !!selectedConfig.value?.ownerId && !!localDevice.value &&
  linkState(friendRoutes.value, localDevice.value.id, selectedConfig.value.id) === 'linked')

async function requestFriendLink(source: ExtremeDevice) {
  const peer = selectedConfig.value
  const epoch = friendEpoch
  if (!mayRequest.value || !peer?.isFriend || !peer.ownerId || friendSending.value ||
      source.isLocal || !friendSources.value.some(d => d.id === source.id && !d.isLocal) ||
      linkState(friendRoutes.value, source.id, peer.id) !== 'available') return
  friendSending.value = true
  friendNotice.value = '正在核对组网关系…'
  try {
    const fresh = await routesService.getOverview(true)
    if (disposed || epoch !== friendEpoch || !mayRequest.value) return
    const request = friendRequest(fresh, localNodeId.value, source.id, peer,
      friendSources.value.filter(d => !d.isLocal).map(d => d.id))
    if (!request) {
      friendNotice.value = '组网关系已变化，请刷新后查看。'
      return
    }
    const result = await routesService.createRouteRequest(request)
    if (!result.success) throw new Error(result.message)
    if (!disposed && epoch === friendEpoch) friendNotice.value = '申请已发送，等待好友同意。'
  } catch (err) {
    if (!disposed && epoch === friendEpoch) friendNotice.value = displayError(err, '未确认申请结果，请刷新后查看。')
  } finally {
    try {
      if (!disposed && epoch === friendEpoch) await refreshCloudChanges('routes', 'requests')
    } finally { friendSending.value = false }
  }
}

const friendShare = computed(() => {
  const local = localDevice.value
  const peer = selectedConfig.value
  const dir = friendDirectory.value
  if (!peer?.isFriend || !local || local.id !== localNodeId.value || cloudAuthMissing.value ||
      !dir?.shares || dir.scope !== liteKey('cloud')) return
  return allowedShare(dir.routes, local.id, dir.shares, peer.id, peer.vip)
})
const friendShareTarget = computed(() => {
  const peer = selectedConfig.value
  const share = friendShare.value
  return peer?.isFriend && share ? { ...peer, shareName: share.share_name, shareRunning: true } : undefined
})
const friendShareReason = computed(() => {
  const peer = selectedConfig.value
  if (!localDevice.value || !peer || linkState(friendRoutes.value, localNodeId.value, peer.id) !== 'linked')
    return '请先将本机配置与这台好友设备组网'
  if (cloudAuthMissing.value || !friendDirectory.value?.shares) return '无法确认共享权限，请刷新'
  if (!friendShare.value) return '这台设备暂无向本机开放的 SMB 目录'
  return canAttemptPeerNetwork(peer) ? '已向本机共享' : '已共享，等待设备连接'
})
function refreshFriendDetail() {
  friendNotice.value = ''
  return refreshCloudChanges('routes', 'shares', 'nodes')
}

// 右栏与中屏快捷玩法配置
const playItems = computed(() => [
  {
    id: 'add-config',
    kind: 'devices' as ExtremeIconName,
    short: '添加设备',
    title: '和另一台设备组网',
    sub: '绑定 Windows、macOS、手机、Linux 或 OpenWrt',
    badge: 0,
    onClick: () => openAddConfigModal(),
  },
  {
    id: 'friend-pair',
    kind: 'users' as ExtremeIconName,
    short: '好友组网',
    title: '和好友组网',
    sub: '配对码或扫码，5 分钟内直连',
    badge: incomingRequests.value.length,
    onClick: () => openFriendPairModal(incomingRequests.value.length > 0 ? 'requests' : 'join'),
  },

])

// ======================== 视觉与状态辅助函数 ========================
function isConfigBound(dev: ExtremeDevice): boolean {
  if (dev.isLocal || dev.isFriend) return true
  return dev.bound === true || dev.legacyBinding === true
}

function deviceIconClass(dev: ExtremeDevice) {
  return ['k-' + deviceKind(dev), { 'device-offline': getDevicePresence(dev).deviceStatus === 'offline' }]
}

function configGlyphKind(dev: ExtremeDevice): ExtremeIconName {
  return deviceKind(dev)
}

function getDevicePresence(dev: ExtremeDevice): DevicePresence {
  const stored = devicePresenceMap.value[dev.id]
  if (stored) return stored
  return {
    nodeId: dev.id,
    deviceStatus: !dev.isLocal && dev.online ? 'online' : 'unknown',
    lastHeartbeatAt: null,
    managementSupported: null,
  }
}

function getConnectionPresence(dev: ExtremeDevice): ConnectionPresence {
  // 依赖 connectionVersion 以在快照刷新后触发响应式重算
  unref(connectionVersion)
  return connectionStore.get(dev.id, dev.vip)
}

function configStatusKey(dev: ExtremeDevice): 'online' | 'waiting' | 'offline' | 'unmanaged' | 'unknown' | 'unbound' {
  if (!isConfigBound(dev)) return 'unbound'
  if (dev.isLocal && isLocalMode()) {
    if (phase.value === 'running') return 'online'
    if (phase.value === 'stopped' || phase.value === 'failed') return 'offline'
    return 'waiting'
  }
  return getDevicePresence(dev).deviceStatus
}

function configStatusLabel(dev: ExtremeDevice): string {
  const key = configStatusKey(dev)
  if (key === 'unbound') return dev.id === waitingExit.value ? '等待安装' : '未绑定'
  if (dev.isLocal && isLocalMode()) return tunnel.label.value
  if (key === 'online' || key === 'offline' || key === 'unmanaged' || key === 'unknown') {
    return DEVICE_STATUS_META[key].label
  }
  return dev.cloudLabel || '待连接'
}

function connectionStatusLabel(dev: ExtremeDevice): string {
  const cp = getConnectionPresence(dev)
  const meta = CONNECTION_STATUS_META[cp.connectionStatus]
  if (cp.connectionStatus === 'direct' && cp.latencyMs != null) {
    return `${meta.label} ${cp.latencyMs}ms`
  }
  return meta.label
}

function deviceStatusTooltip(dev: ExtremeDevice): string {
  const ds = getDevicePresence(dev).deviceStatus
  if (!dev.isLocal && isLocalMode()) {
    return getCombinedStatusTooltip(ds, getConnectionPresence(dev).connectionStatus)
  }
  return DEVICE_STATUS_META[ds].tooltip
}

function connectionStatusTooltip(dev: ExtremeDevice): string {
  const ds = getDevicePresence(dev).deviceStatus
  const cs = getConnectionPresence(dev).connectionStatus
  if (ds === 'offline' && isConnectionActive(cs)) {
    return '设备管理服务当前离线，网络连接仍然可用。'
  }
  return CONNECTION_STATUS_META[cs].tooltip
}

function sidebarStatusTooltip(dev: ExtremeDevice): string {
  if (!dev.isLocal && isLocalMode()) {
    return `设备状态：${configStatusLabel(dev)} · 连接状态：${connectionStatusLabel(dev)}（${deviceStatusTooltip(dev)}）`
  }
  return `设备状态：${configStatusLabel(dev)}`
}

function canAttemptPeerNetwork(dev: ExtremeDevice): boolean {
  const dp = getDevicePresence(dev)
  const cp = getConnectionPresence(dev)
  return canAttemptNetworkAccess({
    hasVirtualIp: Boolean(dev.vip),
    authorized: true,
    deviceStatus: dp.deviceStatus,
    connectionStatus: cp.connectionStatus,
  }).allowed
}

function canManagePeer(dev: ExtremeDevice): boolean {
  return desktopTarget(dev) && canUseManagementService(getDevicePresence(dev)).allowed
}

function heroEyebrow(dev: ExtremeDevice): string {
  if (dev.isLocal) return '本机正在使用'
  return isConfigBound(dev) ? '我的配置' : dev.id === waitingExit.value ? '加速设备' : '未绑定的配置'
}

function avatarStyle(name: string, size = 34): Record<string, string> {
  return {
    '--h': String(hashHue(name || '?')),
    '--s': `${size}px`,
    fontSize: `${Math.round(size * 0.42)}px`,
  }
}

function avatarInitial(name: string): string {
  return (name || '?').trim().slice(0, 1).toUpperCase()
}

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

function openAssistant() {
  showLocalAi.value = true
}

function goCloudLogin() {
  router.push('/auth/login?redirect=/lite')
}

async function switchAccount() {
  try {
    await authStore.logout()
  } catch {
    /* ignore */
  }
  router.push('/auth/login?redirect=/lite')
}

function goConsole() {
  void syncUiModeToLocalApi('expert', 'gui', true)
  router.push(isLocalMode() ? '/local/home' : '/cloud/dashboard')
}

function selectConfig(id: string) {
  selectedId.value = id
  editingSharePath.value = false
  if (mainScrollEl.value) mainScrollEl.value.scrollTop = 0
}

async function backToFriends() {
  const id = selectedId.value
  selectConfig(localDevice.value?.id || '')
  await nextTick()
  const row = mainScrollEl.value?.querySelector<HTMLElement>(`[data-friend-device="${CSS.escape(id)}"]`)
  row?.focus({ preventScroll: true })
  row?.scrollIntoView({ block: 'center' })
}

function selectConfigFromPicker(id: string) {
  showConfigPicker.value = false
  selectConfig(id)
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

function formatPlatform(raw: string): string {
  const s = (raw || '').toLowerCase()
  if (s.includes('ipad')) return 'iPadOS'
  if (s.includes('darwin') || s.includes('mac')) return 'macOS'
  if (s.includes('win')) return 'Windows'
  if (s.includes('immortalwrt')) return 'ImmortalWrt'
  if (s.includes('openwrt')) return 'OpenWrt'
  if (s.includes('ios') || s.includes('iphone')) return 'iOS'
  if (s.includes('android')) return 'Android'
  if (s.includes('linux')) return 'Linux'
  return raw
}

// ======================== 数据加载（本地层 + 云端层） ========================
async function loadLocalLayer(): Promise<Map<string, ExtremeDevice>> {
  const map = new Map<string, ExtremeDevice>()
  const local = isLocalMode()
  const seq = connectionStore.nextRequestSeq()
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

  tunnel.sync(nodeStatusRes.status === 'fulfilled' && !(local && experienceStore.nodeStale)
    ? nodeStatusRes.value : undefined)
  if (nodeStatusRes.status === 'fulfilled') {
    const ns = nodeStatusRes.value
    localMachineId.value = ns.machine_id || ''
    const id = String(ns.node_id || localNodeId.value || '')
    if (id) {
      localNodeId.value = id
    }
    const hasGnbPeers = (ns.peers || []).some((p) => 'link' in p || 'connection_status' in p)
    localDriver.value = ns.driver === 'wireguard' ? 'WireGuard' : ns.driver || hasGnbPeers ? 'OpenGNB' : ''
    const online = ns.state === 'RUNNING' || ns.tun_up === true || ns.process_up === true
    if (id || ns.overlay_ip) {
      const devId = id || 'local-config'
      map.set(devId, {
        id: devId,
        name: identityName || `本机配置 ${id ? id.slice(-4) : ''}`.trim(),
        vip: String(ns.overlay_ip || ''),
        os: localPlatform || '本机',
        online,
        bound: true,
        isLocal: true,
        isFriend: false,
        isExitCandidate: isLinuxOrRouter(localPlatform),
      })
    }

    if (connectionStore.applyLocalNodeStatus(seq, local && experienceStore.nodeStale ? null : ns)) {
      connectionVersion.value += 1
    }
    const peers = (ns.peers || []).filter((p) => !p.is_self && p.node_id)
    if (peers.length > 0) {
      let peerNames: Record<string, string> = {}
      try {
        const res = local
          ? { names: experienceStore.nodeNames }
          : await localApi.getNodeNames(peers.map((p) => String(p.node_id)))
        peerNames = res.names || {}
      } catch {
        /* 忽略缓存缺失 */
      }
      for (const p of peers) {
        const pid = String(p.node_id)
        if (!pid || map.has(pid)) continue
        const pName = peerNames[pid] || p.node_name || `配置 ${pid.slice(-4)}`
        map.set(pid, {
          id: pid,
          name: pName,
          vip: String(p.overlay || ''),
          os: '',
          online: false,
          unverified: true,
          bound: true,
          isLocal: false,
          isFriend: false,
          isExitCandidate: false,
        })
      }
    }
  } else {
    if (connectionStore.markLocalApiFailure(seq)) {
      connectionVersion.value += 1
    }
  }

  if (accRes.status === 'fulfilled' && accRes.value) {
    const acc = accRes.value
    selectedExitPeer.value = acc.exit_peer || ''
    selectedExitLabel.value = acc.exit_label || ''

  }

  return map
}

function liteKey(name: string) {
  return JSON.stringify([
    'lite',
    authStore.user?.user_id || authStore.user?.email,
    authStore.currentTenant?.tenant_id,
    localNodeId.value,
    name,
  ])
}

function liteRead<T>(name: string, fetchValue: () => Promise<T>, force: boolean, ttl = Infinity) {
  return experienceStore.readSetting(liteKey(name), fetchValue, force, ttl)
}

async function loadDetails(force: boolean) {
  const scope = liteKey('details')
  const [utcRes, shareRes] = await Promise.allSettled([
    liteRead('utc', () => localApi.getUtcStatus(), force, metadataInterval),
    liteRead('share', () => peerSessionService.getLocalShareConfig(), force),
  ])
  detailsLoading.value = false
  if (disposed || scope !== liteKey('details')) return
  utcAvailable.value = utcRes.status === 'fulfilled'
  if (utcRes.status === 'fulfilled') {
    utcEnabled.value = !!utcRes.value.enabled
    utcRunning.value = !!utcRes.value.running
  }
  if (shareRes.status === 'fulfilled' && shareRes.value) {
    shareConfig.value = shareRes.value
    sharePathInput.value = shareRes.value.path || DEFAULT_SHARE_PATH
  }
  refreshMountedShares().catch(() => undefined)
}

async function refreshMountedShares() {
  if (!isLocalMode()) return
  try {
    mountedShares.value = await peerSessionService.listMountedPeerShares()
  } catch {
    /* 兼容旧版 mynetd（尚未提供 /share/mounts） */
  }
}

async function refreshAvailablePeerShares() {
  if (!authStore.isAuthenticated && !tokenManager.getAccessToken()) {
    availablePeerShares.value = []
    return
  }
  try {
    availablePeerShares.value = await liteRead(
      'shares',
      () => peerSessionService.listAvailablePeerShares(localNodeId.value || undefined),
      true,
      metadataInterval,
    )
  } catch {
    /* 保留当前缓存 */
  }
}

function switchShareTab(tab: 'mine' | 'sharedWithMe') {
  shareTab.value = tab
  if (tab === 'sharedWithMe') {
    refreshAvailablePeerShares().catch(() => undefined)
    refreshMountedShares().catch(() => undefined)
  }
}

function nodeRows(response: unknown) {
    const raw = response as unknown as {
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

    return arr as Record<string, unknown>[]
}

async function fetchFriends() {
      const res = await socialService.getAllFriendNodes()
      const groups = res?.data?.friends_nodes ?? res?.data?.data?.friends_nodes ?? res?.friends_nodes
      if (!Array.isArray(groups) || res?.success === false) throw new Error('好友设备获取失败')
      return groups
}

const traffic = ref<Record<string, number>>({})
let previousSample: TrafficSample | undefined
let activityTimer: ReturnType<typeof setInterval> | undefined
let heartbeatTimer: ReturnType<typeof setInterval> | undefined
let sampling = false
let readingHeartbeats = false
let activityEpoch = 0

function resetActivity() {
  activityEpoch++
  previousSample = undefined
  traffic.value = {}
}

watch(() => liteKey('activity'), resetActivity)

async function sampleActivity() {
  if (sampling || document.hidden || !localNodeId.value || !connectionStore.isLocalApiHealthy() ||
      !connectionStore.isLocalRunning()) return
  const epoch = activityEpoch
  sampling = true
  try {
    const { data } = await localHttp.get('/node-status?activity=1', { timeout: 3000 })
    if (disposed || epoch !== activityEpoch || document.hidden) return
    const sample = data?.data as TrafficSample
    for (const id of changedPeers(previousSample, sample, localNodeId.value)) {
      traffic.value[id] = (traffic.value[id] || 0) + 1
    }
    previousSample = sample
  } catch {
    previousSample = undefined
  } finally {
    sampling = false
  }
}

async function refreshHeartbeats() {
  if (document.hidden || loading.value || readingHeartbeats || cloudAuthMissing.value) return
  readingHeartbeats = true
  const current = devicePresenceMap.value
  const epoch = activityEpoch
  try {
    const [own, friends] = await Promise.allSettled([
      nodeService.getNodes({ per_page: 100 }, true),
      devices.value.some(d => d.isFriend) ? fetchFriends() : Promise.resolve([])
    ])
    if (disposed || document.hidden || epoch !== activityEpoch || current !== devicePresenceMap.value) return
    const rows = own.status === 'fulfilled' ? nodeRows(own.value) : []
    const groups = friends.status === 'fulfilled' ? friends.value : []
    const updates = new Map<string, DevicePresence>()
    for (const row of rows) updates.set(String(row.node_id ?? row.id), resolveDevicePresence(row))
    for (const group of groups) {
      if (!Array.isArray(group.nodes)) continue
      for (const row of group.nodes) {
        const id = String(row.id ?? row.node_id)
        if (!updates.has(id)) updates.set(id, resolveDevicePresence(row))
      }
    }
    for (const d of devices.value) {
      const dp = updates.get(d.id)
      if (!dp || !current[d.id]) continue
      if ((dp.lastHeartbeatAt ?? 0) < (current[d.id]?.lastHeartbeatAt ?? 0)) continue
      current[d.id] = dp
      if (!d.isLocal) d.online = dp.deviceStatus === 'online'
    }
  } finally {
    readingHeartbeats = false
  }
}

async function mergeCloudLayer(map: Map<string, ExtremeDevice>, force: boolean) {
  if (!authStore.isAuthenticated && !tokenManager.getAccessToken()) {
    friendDirectory.value = undefined
    cloudAuthMissing.value = true
    devicePresenceMap.value = {}
    availablePeerShares.value = []
    authoritativeAccelerationDevices.value = []
    accelerationCapability.value = null
    accelerationCapabilityBlocked.value = '请先登录云端账号后再开启 AI 加速'
    return
  }

  const scope = liteKey('cloud')
  const [nodesRes, routesRes, reqRes, setRes, sharesRes, friendsRes, accelDevicesRes] = await Promise.allSettled([
    liteRead('nodes', () => nodeService.getNodes({ per_page: 100 }, force), force, 5 * metadataInterval),
    liteRead('routes', () => routesService.getOverview(true), force, metadataInterval),
    liteRead('requests', () => pairingService.listRequests(), force, metadataInterval),
    liteRead('pairing', () => pairingService.getSettings(), force),
    liteRead(
      'shares',
      () => peerSessionService.listAvailablePeerShares(localNodeId.value || undefined),
      force,
      metadataInterval,
    ),
    liteRead('friends', fetchFriends, force),
    liteRead(
      'acceleration-devices',
      () => accelerationDeviceService.listDevices({ consumerNodeId: localNodeId.value || undefined, includeOffline: true }),
      force,
      metadataInterval,
    ),
  ])
  if (disposed || scope !== liteKey('cloud')) return
  const resolvedAccel = accelDevicesRes.status === 'fulfilled'
    ? resolveAuthoritativeAccelerationState(accelDevicesRes.value, true, false)
    : resolveAuthoritativeAccelerationState(null, true, true)
  authoritativeAccelerationDevices.value = resolvedAccel.devices
  accelerationCapability.value = resolvedAccel.capability
  accelerationCapabilityBlocked.value = resolvedAccel.blockedReason

  const nextPresence: Record<string, DevicePresence> = {}
  const peerShareById = new Map<string, AvailablePeerShare>()
  if (sharesRes.status === 'fulfilled') {
    availablePeerShares.value = sharesRes.value
    for (const s of sharesRes.value) {
      if (!s.running) continue
      peerShareById.set(String(s.node_id), s)
    }
  }

  const anyCloudOk =
    nodesRes.status === 'fulfilled' ||
    routesRes.status === 'fulfilled' ||
    reqRes.status === 'fulfilled'
  cloudAuthMissing.value = !anyCloudOk

  const ownNodeIds = new Set<string>()
  if (localNodeId.value) ownNodeIds.add(localNodeId.value)

  if (nodesRes.status === 'fulfilled') {
    const arr = nodeRows(nodesRes.value)
    for (const item of arr as Record<string, unknown>[]) {
      const id = String(item.node_id ?? item.id ?? '')
      if (!id) continue
      if (item.user_id && authStore.user?.user_id && String(item.user_id) !== String(authStore.user.user_id)) continue
      ownNodeIds.add(id)
      const existing = map.get(id)
      const os = formatPlatform(
        String(item.os_type ?? item.os_name ?? item.os ?? item.platform ?? existing?.os ?? ''),
      )
      const cachedLocal = existing?.isLocal || (localNodeId.value !== '' && id === localNodeId.value)
      const isLocal = cachedLocal && machineBound(item) &&
        (!localMachineId.value || !('machine_id' in item) || item.machine_id === localMachineId.value)
      if (cachedLocal && !isLocal) localNodeId.value = ''
      const dp = resolveDevicePresence(item)
      const deviceName = String(item.device_name ?? item.hostname ?? item.machine_name ?? '').trim()
      nextPresence[id] = dp
      const shareInfo = peerShareById.get(id)
      map.set(id, {
        id,
        gateway: gatewayRole(item.node_type),
        name: String(item.node_name ?? item.name ?? existing?.name ?? `配置 ${id}`),
        vip: existing?.vip || formatOverlayIp(item.virtual_ip ?? item.node_ip ?? item.vip ?? item.ip),
        os,
        online: isLocal && existing ? existing.online : dp.deviceStatus === 'online',
        bound: machineBound(item),
        legacyBinding: (item.legacy_binding === true || dp.deviceStatus === 'unmanaged') && !machineBound(item),
        machineId: String(item.machine_id ?? '').trim() || null,
        cloudLabel: ({ '-1': '未完成配置', '0': '已禁用', '1': '已启用', '99': '维护中' } as Record<string, string>)[String(item.node_status)] || '',
        hardware: [item.hardware_model, item.device_model, item.device_type, item.cloud_provider && 'cloud host', item.os_name].filter(Boolean).join(' '),
        ...(deviceName ? { deviceName } : {}),
        isLocal,
        isFriend: false,
        isExitCandidate: false,
        ...(shareInfo?.share_name ? { shareName: shareInfo.share_name, shareRunning: true } : {}),
      })
    }
  }

  const linked = linkedPeerIds(routesRes.status === 'fulfilled' ? routesRes.value.connected_pairs : undefined, localNodeId.value)
  if (routesRes.status === 'fulfilled') {
    const ov = routesRes.value
    const details = ov.routes ?? ('active_routes' in ov ? ov.active_routes : undefined)
    const routes = Array.isArray(details)
      ? details.filter((item: unknown): item is Record<string, unknown> => !!item && typeof item === 'object')
      : []
    for (const r of routes) {
      const targetId = String(r.target_node_id ?? r.peer_node_id ?? '')
      const sourceId = String(r.source_node_id ?? r.node_id ?? '')
      const peerId = targetId && targetId !== localNodeId.value ? targetId : sourceId
      const attachedToLocal = !!localNodeId.value &&
        (sourceId === localNodeId.value || targetId === localNodeId.value)
      if (!peerId) continue
      const existing = map.get(peerId)
      const owner = String(r.peer_user_name ?? r.target_user_name ?? r.owner_name ?? '')
      if (ownNodeIds.has(peerId)) continue
      const isCrossUser = r.is_friend === true || owner !== '' || peerShareById.get(peerId)?.is_friend === true
      if (attachedToLocal) linked.add(peerId)
      const exitDenied = existing?.exitDenied === true || (attachedToLocal && r.allow_exit === false)
      const os = formatPlatform(String(r.peer_os ?? r.target_os ?? r.os ?? existing?.os ?? ''))
      const rawRouteId = r.route_id !== undefined && r.route_id !== null ? String(r.route_id).trim() : ''
      const rawId = r.id !== undefined && r.id !== null ? String(r.id).trim() : ''
      const routeId = rawRouteId && (!rawId || rawId === rawRouteId) ? rawRouteId : ''
      const dp = resolveDevicePresence(r)
      if (!nextPresence[peerId]) {
        nextPresence[peerId] = dp
      }
      const shareInfo = peerShareById.get(peerId)
      map.set(peerId, {
        id: peerId,
        name: String(r.peer_node_name ?? r.target_node_name ?? existing?.name ?? `配置 ${peerId}`),
        vip: existing?.vip || String(r.peer_virtual_ip ?? r.target_virtual_ip ?? r.virtual_ip ?? ''),
        os,
        online: nextPresence[peerId]?.deviceStatus === 'online',
        bound: true,
        isLocal: false,
        isFriend: isCrossUser,
        unverified: !isCrossUser,
        exitDenied,
        isExitCandidate: false,
        ...(owner ? { ownerName: owner } : {}),
        ...(routeId ? { routeId } : {}),
        ...(shareInfo?.share_name ? { shareName: shareInfo.share_name, shareRunning: true } : {}),
      })
    }
  }

  friendDirectory.value = {
    scope,
    groups: friendsRes.status === 'fulfilled' ? friendsRes.value : [],
    routes: routesRes.status === 'fulfilled' ? routesRes.value : undefined,
    shares: sharesRes.status === 'fulfilled' && localNodeId.value ? sharesRes.value : undefined,
    pairs: routesRes.status === 'fulfilled' ? routesRes.value.connected_pairs : undefined,
  }
  if (friendsRes.status === 'fulfilled') {
    for (const group of friendsRes.value) {
      if (!Array.isArray(group?.nodes)) continue
      for (const node of group.nodes) {
        const id = String(node?.id ?? node?.node_id ?? '')
        if (!id || ownNodeIds.has(id)) continue
        const peer = map.get(id)
        const share = peerShareById.get(id)
        const dp = resolveDevicePresence(node as unknown as Record<string, unknown>)
        nextPresence[id] = dp
        const online = dp.deviceStatus === 'online'
        map.set(id, {
          ...peer, id, online, isFriend: true, isLocal: false, unverified: false, bound: true,
          ownerId: String(group.friend_id || node.owner_id || ''),
          ownerName: String(node.friend_alias || group.friend_alias || node.owner_name || group.friend_name || '好友'),
          name: String(node.name || node.node_name || peer?.name || '设备'),
          vip: formatOverlayIp(node.vpn_ip) || peer?.vip || '',
          os: formatPlatform(node.os_name || node.platform || node.os || peer?.os || ''),
          hardware: [node.hardware_model, node.device_model, node.device_type, node.cloud_provider && 'cloud host'].filter(Boolean).join(' '),
          exitDenied: peer?.exitDenied === true || node.allow_exit === false,
          isExitCandidate: false,
          ...(share?.share_name ? { shareName: share.share_name, shareRunning: true } : {}),
        })
      }
    }
  }

  const ids = [...ownNodeIds].filter(id => map.has(id))
  if (ids.length) {
    const platforms = liteRead('platforms-' + ids.join(','), () => nodeService.getBatchNodeDeviceInfo(ids), force, metadataInterval)
    // Update the in-flight map before display, or its reactive rows if the list is already visible.
    platforms.then(res => {
      if (disposed || scope !== liteKey('cloud') || toRaw(devicePresenceMap.value) !== nextPresence) return
      for (const info of res.data?.devices ?? []) {
        const id = String(info.node_id)
        const row = map.get(id)
        if (!row || row.isFriend) continue
        const dev = reactive(row)
        if (info.network) {
          dev.network = info.network
          dev.gateway = info.network.is_gateway
        }
        if (!info.exists || !info.device_info) continue
        const data = info.device_info
        dev.info = data
        if (data.os_name) dev.os = formatPlatform(data.os_name)
        dev.hardware = [dev.hardware, cloudKernel(data.kernel_version) && 'cloud host', data.virtualization, data.os_name].filter(Boolean).join(' ')
      }
    }).catch(() => { /* 设备平台缺失时保留名称和已有平台信息 */ })
  }
  devicePresenceMap.value = nextPresence
  if (reqRes.status === 'fulfilled') {
    incomingRequests.value = (reqRes.value.incoming || []).filter((r) => r.status === 'pending')
  }
  if (setRes.status === 'fulfilled') {
    pairingSettings.value = setRes.value
    editOutboundLimit.value = setRes.value.outbound_limit
  }
}

watch(() => experienceStore.acceleration, acc => {
  if (!isLocalMode() || !acc) return
  selectedExitPeer.value = acc.exit_peer || ''
  selectedExitLabel.value = acc.exit_label || ''
})

watch(() => [experienceStore.nodeStatus, experienceStore.nodeStale] as const, ([status, stale]) => {
  if (!isLocalMode() || disposed) return
  const ns = stale ? undefined : status
  tunnel.sync(ns)
  if (connectionStore.applyLocalNodeStatus(connectionStore.nextRequestSeq(), ns ?? null)) {
    connectionVersion.value++
  }
  const local = localDevice.value
  if (local && ns && (!ns.node_id || String(ns.node_id) === local.id)) {
    local.online = ns.state === 'RUNNING' || ns.tun_up === true || ns.process_up === true
  }
})

function displayDevices(map: Map<string, ExtremeDevice>) {
  const list = Array.from(map.values())
  devices.value = list
  selectedId.value = selectedConfig.value?.id || ''
}

// 云端写操作只淘汰受影响的数据，避免连带重读本机配置和无关的云端信息。
function refreshCloudChanges(...keys: string[]) {
  if (keys.includes('routes')) keys.push('friends')
  for (const name of keys) experienceStore.invalidateSettings(liteKey(name))
  return refreshAll(false, true)
}

watch(() => authStore.currentTenant?.tenant_id, () => {
  if (!disposed && isLocalMode()) refreshAll(false, true)
})

let pendingCloud = false
let pendingRefresh = false
async function refreshAll(force = true, cloudChange = false) {
  if (busy.value && !cloudChange) return
  if (loading.value) {
    if (cloudChange) pendingCloud = true
    if (force) pendingRefresh = true
    return
  }
  tunnelError.value = ''
  loading.value = true
  refreshingLocal.value = true
  detailsLoading.value = true
  try {
    if (isLocalMode()) {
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
    // 归属尚未核对的对端不能提前展示。
    if (!hasProbed.value && isLocalMode()) {
      const own = new Map([...map].filter(([, device]) => device.isLocal))
      if (own.size && !experienceStore.nodeStale) {
        displayDevices(own)
        hasProbed.value = true
      }
    }
    const tenant = authStore.currentTenant?.tenant_id
    const owner = authStore.user?.user_id || authStore.user?.email
    await Promise.all([loadDetails(force), mergeCloudLayer(map, force)])
    if (!disposed && tenant === authStore.currentTenant?.tenant_id &&
        owner === (authStore.user?.user_id || authStore.user?.email)) {
      const own = map.get(localNodeId.value)
      const ns = experienceStore.nodeStatus
      if (own?.isLocal && isLocalMode() && !experienceStore.nodeStale && String(ns.node_id || own.id) === own.id) {
        own.online = ns.state === 'RUNNING' || ns.tun_up === true || ns.process_up === true
      }
      displayDevices(map)
    }
  } finally {
    refreshingLocal.value = false
    detailsLoading.value = false
    loading.value = false
    hasProbed.value = true
    if ((pendingRefresh || pendingCloud) && !disposed) {
      const forceNext = pendingRefresh
      pendingRefresh = pendingCloud = false
      refreshAll(forceNext, !forceNext).catch(() => undefined)
    }
  }
}

async function onOnboardingCompleted() {
  await refreshAll()
}

watch(needsOnboarding, (need, prevNeed) => {
  if (!need) previewOnly.value = false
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
  },
)

// ======================== 添加配置 & 认领令牌 ========================
function openAddConfigModal() {
  if (previewOnly.value) return
  if (cloudAuthMissing.value) {
    notify('请先登录云端账号后再添加配置', 'info')
    return
  }
  addConfigName.value = `我的第 ${myConfigs.value.length + 1} 台设备`
  addCreatedConfig.value = null
  addClaimToken.value = ''
  addingExit.value = false
  addTargetPlatform.value = 'windows'
  addIsFresh.value = true
  showAddConfigModal.value = true
}

let claimGeneration = 0
let expiryTimer: ReturnType<typeof setTimeout> | undefined
function closeAddConfigModal() {
  if (creatingConfig.value && !addCreatedConfig.value) return
  claimGeneration++
  clearTimeout(expiryTimer)
  issuingClaimToken.value = false
  if (addingExit.value && addCreatedConfig.value?.id === waitingExit.value) waitingPlatform.value = addTargetPlatform.value
  const shouldRefresh = Boolean(addCreatedConfig.value && addIsFresh.value)
  showAddConfigModal.value = false
  addCreatedConfig.value = null
  addClaimToken.value = ''
  if (shouldRefresh) {
    refreshCloudChanges('nodes').catch(() => undefined)
  }
}

async function issueClaimTokenFor(configId: string) {
  if (issuingClaimToken.value) return
  const gen = ++claimGeneration
  clearTimeout(expiryTimer)
  issuingClaimToken.value = true
  addClaimToken.value = ''
  try {
    if (!addIsFresh.value) {
      const detail = await nodeService.getNode(configId, true)
      if (gen !== claimGeneration || disposed) return
      if (!detail.success || String(detail.data?.node_id) !== configId) throw new Error('无法核实设备状态，请刷新后重试')
      if (resolveDevicePresence({ ...detail.data }).deviceStatus === 'online') throw new Error('设备仍在线，请先在原设备断开连接')
    }
    const res = await nodeService.issueNodeClaimToken(configId)
    if (disposed || gen !== claimGeneration) return
    if (!res.data?.claim_token || String(res.data.node_id) !== configId) throw new Error('认领信息不匹配，请重新签发')
    addClaimToken.value = res.data.claim_token
    expiryTimer = setTimeout(() => { addClaimToken.value = '' }, (res.data.expires_in || 600) * 1000)
  } catch (err) {
    if (gen === claimGeneration) notify(displayError(err, '生成认领令牌失败'), 'negative')
  } finally {
    if (gen === claimGeneration) issuingClaimToken.value = false
  }
}

async function submitCreateConfig() {
  const name = addConfigName.value.trim()
  if (!name || creatingConfig.value || addCreatedConfig.value) return
  creatingConfig.value = true
  try {
    const res = await nodeService.quickCreateNode(name, 'gnb')
    const created = createdDevice(res)
    addCreatedConfig.value = created
    if (addingExit.value) {
      waitingPlatform.value = addTargetPlatform.value
      waitingExit.value = created.id
    }
    addIsFresh.value = true
    experienceStore.invalidateSettings(liteKey('nodes'))
    notify(`已创建配置「${name}」`, 'positive')
    if (!disposed) await issueClaimTokenFor(created.id)
  } catch (err) {
    notify(displayError(err, '创建配置失败'), 'negative')
  } finally {
    creatingConfig.value = false
  }
}

async function openBindOtherDevice(cfg: ExtremeDevice, forExit = false) {
  if (!canBind(cfg)) return
  if (cloudAuthMissing.value) {
    notify('请先登录云端账号后再生成认领令牌', 'info')
    return
  }
  addCreatedConfig.value = { id: cfg.id, name: cfg.name, vip: cfg.vip }
  addIsFresh.value = false
  if (!forExit && waitingExit.value === cfg.id) waitingExit.value = ''
  addingExit.value = forExit
  addTargetPlatform.value = !forExit ? 'windows' : cfg.id === waitingExit.value && !isConfigBound(cfg)
    ? waitingPlatform.value : cfg.os === 'OpenWrt' ? 'openwrt' : 'linux'
  showAddConfigModal.value = true
  await issueClaimTokenFor(cfg.id)
}

// ======================== 更换设备 / 绑定本机 / 释放配置 ========================
function openReplaceDeviceModal(cfg: ExtremeDevice) {
  replaceTargetConfig.value = cfg
}

function handleReplaceToLocal(cfg: ExtremeDevice) {
  replaceTargetConfig.value = null
  handleBindToLocal(cfg)
}

async function handleReplaceToOther(cfg: ExtremeDevice) {
  replaceTargetConfig.value = null
  await openBindOtherDevice(cfg)
}

function handleBindToLocal(cfg: ExtremeDevice) {
  if (!canBind(cfg)) return
  if (!isLocalMode()) {
    notify('请在目标电脑的 MyNet 客户端中绑定本机，或点击「绑定其他设备」生成指令', 'info')
    return
  }
  if (localDevice.value && localDevice.value.id !== cfg.id) {
    switchLocalTarget.value = cfg
    return
  }
  executeBindLocal(cfg)
}

async function executeBindLocal(cfg: ExtremeDevice) {
  if (bindingLocal.value || !canBind(cfg)) return
  bindingLocal.value = true
  try {
    const online = await bindAndConnect(cfg.id, () => disposed)
    if (disposed) return
    selectedId.value = cfg.id
    notify(online ? `「${cfg.name}」已绑定到本机并上线` : '连接已启动，尚未确认目标设备在线，请刷新查看', online ? 'positive' : 'info')
  } catch (err) {
    notify(displayError(err, '绑定到本机失败'), 'negative')
  } finally {
    bindingLocal.value = false
    switchLocalTarget.value = null
    await refreshAll(true)
  }
}

function confirmUnbind(cfg: ExtremeDevice) {
  const stoppedHere = isOwned(cfg) && cfg.isLocal && phase.value === 'stopped'
  if ((!stoppedHere && !canBind(cfg)) || !isConfigBound(cfg) || cfg.machineId === undefined) return
  const expected = cfg.machineId
  dangerDialog.value = {
    title: '解除「' + cfg.name + '」的设备绑定？',
    desc: '保留配置和组网 IP，撤销原设备凭据。原设备需要重新绑定才能再次接入。',
    btnText: '解绑设备',
    run: async () => {
      const result = await nodeService.unbindMachine(cfg.id, expected)
      if (!result.success) throw new Error(result.message || '解绑失败')
      experienceStore.invalidateSettings(liteKey('nodes'))
      await refreshCloudChanges('nodes', 'routes', 'shares')
      notify('已解绑设备，配置和组网 IP 已保留', 'positive')
    },
  }
}

function confirmDeleteConfig(cfg: ExtremeDevice) {
  if (!canBind(cfg) || isConfigBound(cfg)) return
  dangerDialog.value = {
    title: `释放配置「${cfg.name}」？`,
    desc: `组网 IP ${cfg.vip || ''} 将被回收，其他节点的路由将同步更新。此操作不可撤销。`,
    btnText: '释放配置',
    run: async () => {
      const result = await nodeService.deleteNode(cfg.id)
      if (!result.success) throw new Error(result.message || '释放配置失败')
      experienceStore.invalidateSettings(liteKey('nodes'))
      notify(`已释放配置「${cfg.name}」`, 'positive')
      if (selectedId.value === cfg.id) selectedId.value = ''
      await refreshCloudChanges('nodes', 'routes', 'shares')
    },
  }
}

function confirmUnlinkFriend(fr: ExtremeDevice) {
  if (!fr.routeId) return
  const friendLabel = fr.ownerName ? `${fr.ownerName} · ${fr.name}` : fr.name
  dangerDialog.value = {
    title: `解除与「${friendLabel}」的组网？`,
    desc: '解除后将立即断开双向组网，无法继续访问对方的共享目录或发送文件。',
    btnText: '解除组网',
    run: async () => {
      await unlinkFriend(fr)
    },
  }
}

async function executeDangerDialog() {
  if (!dangerDialog.value) return
  dangerBusy.value = true
  try {
    await dangerDialog.value.run()
    dangerDialog.value = null
  } catch (err) {
    notify(displayError(err, '操作失败'), 'negative')
  } finally {
    dangerBusy.value = false
  }
}

// ======================== AI 加速 & UTC ========================
let originalDraft: ReturnType<typeof accelerationDraft>
function prepareAcceleration(allowDisableWhenBlocked = false) {
  const current = experienceStore.acceleration
  if (!current || applyingExit.value || detailsLoading.value) return false
  if (previewOnly.value || !selectedConfig.value?.isLocal) return false
  if (accelBlockedReason.value && !(allowDisableWhenBlocked && current.enabled)) {
    notify(accelBlockedReason.value, 'info')
    return false
  }
  originalDraft = accelerationDraft(current)
  accelMore.value = false
  accelDraft.value = { ...originalDraft, packIds: [...originalDraft.packIds] }
  return true
}

function openAccelModal() {
  if (!prepareAcceleration(false)) return
  const d = accelDraft.value
  d.exitPeer = initialExit(exitCandidates.value, d.enabled, d.exitPeer, waitingExit.value)
  d.enabled = true
  if (!d.packIds.length && !d.customDomainsText) d.packIds = ['ai']
  if (!exitCandidates.value.length) addExit()
  else showAccelModal.value = true
}

function toggleAcceleration() {
  if (!prepareAcceleration(true)) return
  const d = accelDraft.value
  if (!d.enabled && accelBlockedReason.value) {
    notify(accelBlockedReason.value, 'info')
    return
  }
  if (!d.enabled && (waitingExit.value || !exitReady(pick.value) ||
    (!d.packIds.length && !d.customDomainsText))) return openAccelModal()
  d.enabled = !d.enabled
  return applyAccelDraft()
}

function addExit() {
  openAddConfigModal()
  if (!showAddConfigModal.value) return
  showAccelModal.value = false
  addingExit.value = true
  addConfigName.value = '我的加速设备'
  addTargetPlatform.value = 'linux'
}

async function installExit(d: ExtremeDevice) {
  if (!canBind(d)) return
  showAccelModal.value = false
  await openBindOtherDevice(d, true)
  if (showAddConfigModal.value) {
    waitingPlatform.value = addTargetPlatform.value
    waitingExit.value = d.id
  }
}

function remindExit(d: ExtremeDevice) {
  showAccelModal.value = false
  if (accelOn.value && selectedExitPeer.value === d.id) return
  waitingExit.value = d.id
  notify('停留在此页面，加速设备上线后会提醒你')
}

watch(waitingExit, (id, _, cleanup) => {
  if (!id) return
  const timer = setInterval(() => {
    if (!document.hidden && !loading.value && !applyingExit.value &&
        !exitCandidates.value.some(d => d.id === id && d.online))
      refreshCloudChanges('nodes', 'routes').catch(() => undefined)
  }, 30000)
  cleanup(() => clearInterval(timer))
})
watch(() => exitCandidates.value.find(d => d.id === waitingExit.value)?.online, online => {
  if (online) notify('加速设备已就绪，可以开启 AI 加速了', 'positive')
})
watch(() => liteKey('acceleration'), () => {
  waitingExit.value = ''
  showAccelModal.value = false
  previewOnly.value = false
})

function toggleDraftPack(packId: string) {
  if (accelDraft.value.packIds.includes(packId)) {
    accelDraft.value.packIds = accelDraft.value.packIds.filter((id) => id !== packId)
  } else {
    accelDraft.value.packIds = [...accelDraft.value.packIds, packId]
  }
}

async function savePreferredExit(id: string) {
  const proxy = await localGatewayApi.getPluginProxy()
  const policy = proxy.local?.policy || proxy.effective?.policy
  if (!policy) throw new Error('无法读取加速设备策略')
  const exits = policy.exits || []
  const preferred = exits.find(e => String(e.node_id) === id)
  const rest = exits.filter(e => String(e.node_id) !== id)
  await localGatewayApi.postPluginProxy({
    ...policy,
    exits: [{ weight: 10, ...preferred, node_id: id, enabled: true }, ...rest]
      .map((e, i) => ({ ...e, order: i + 1 })),
  })
}

async function applyAccelDraft() {
  if (applyingExit.value || !canToggleAccel.value) return
  const draft = { ...accelDraft.value, packIds: [...accelDraft.value.packIds] }
  if (draft.enabled && accelBlockedReason.value) {
    notify(accelBlockedReason.value, 'info')
    return
  }
  applyingExit.value = true
  let saved = false
  try {
    validateAcceleration(pick.value, draft)
    const cached = experienceStore.acceleration
    if (!cached) throw new Error('请先刷新本机配置')
    const changed = mergeAcceleration(cached, originalDraft, draft)
    if (changed) {
      const current = await localApi.getAcceleration()
      const next = mergeAcceleration(current, originalDraft, draft)
      if (!next) return
      await localApi.putAcceleration(next)
      saved = true
      experienceStore.invalidateSettings('proxy')
      if (draft.exitPeer && draft.exitPeer !== originalDraft.exitPeer) await savePreferredExit(draft.exitPeer)
      await localApi.applyAcceleration()
    }
    if (draft.enabled) waitingExit.value = ''
    showAccelModal.value = false
    if (changed) notify('已应用加速设置', 'positive')
  } catch (err) {
    notify((saved ? '部分设置已保存，请检查运行状态。' : '') + displayError(err, '应用加速配置失败'), 'negative')
  } finally {
    if (saved) {
      await experienceStore.refreshAcceleration().catch(() => notify('加速状态刷新失败，请重新检测', 'negative'))
      const acc = experienceStore.acceleration
      selectedExitPeer.value = acc?.exit_peer || ''
      selectedExitLabel.value = acc?.exit_label || ''
    }
    applyingExit.value = false
  }
}

async function setUtcEnabled(next: boolean) {
  const node = localNodeId.value
  if (togglingUtc.value || !node || !selectedConfig.value?.isLocal || previewOnly.value) return
  const scope = liteKey('utc')
  togglingUtc.value = true
  try {
    const result = next ? await localApi.utcAction({ operation: 'enable', node_id: node }) : null
    const res = next ? await localApi.getUtcStatus() : await localApi.putUtcAcceleration(false)
    if (disposed || scope !== liteKey('utc')) return
    utcEnabled.value = !!res.enabled
    utcRunning.value = !!res.running
    if (result?.message) notify(result.message)
  } catch (err) {
    if (!disposed && scope === liteKey('utc')) {
      notify(displayError(err, '更新 UTC 组网加速失败'), 'negative')
      await loadDetails(true)
    }
  } finally {
    experienceStore.invalidateSettings(scope)
    togglingUtc.value = false
  }
}

// ======================== 共享文件夹操作 ========================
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
      notify('已提交打开请求，请在系统文件管理器中查看', 'info')
    } else {
      notify('未能确认打开共享目录，请手动访问当前路径', 'negative')
    }
  } catch (err) {
    const errInfo = parseShareErrorPayload(err)
    notify(errInfo.message || displayError(err, feedback('openShare')), 'negative')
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
    /* mynetd 已异步上报 */
  }
}

async function saveShareConfig() {
  savingShareConfig.value = true
  try {
    const res = await peerSessionService.updateLocalShareConfig({
      path: sharePathInput.value.trim() || DEFAULT_SHARE_PATH,
    })
    experienceStore.invalidateSettings(liteKey('share'))
    shareConfig.value = res
    sharePathInput.value = res.path || sharePathInput.value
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

function openSharePicker(start: boolean) {
  selectedShareIPs.value = [...(shareConfig.value.allowed_ips || [])]
  shareWritable.value = shareConfig.value.writable === true
  sharePicker.value = start ? 'start' : 'edit'
}

function closeSharePicker() {
  if (!togglingShare.value) sharePicker.value = null
}

function acceptShareState(cfg: LocalShareConfig) {
  experienceStore.invalidateSettings(liteKey('share'))
  shareConfig.value = cfg
}

async function stopSharing() {
  if (togglingShare.value) return
  togglingShare.value = true
  try {
    acceptShareState(await peerSessionService.toggleLocalShareServe('stop'))
    await syncLocalShareStatusToCloud(shareConfig.value)
    notify('已停止共享文件夹', 'positive')
  } catch (err) {
    notify(parseShareErrorPayload(err).message || displayError(err, feedback('share')), 'negative')
  } finally {
    togglingShare.value = false
  }
}

async function applyShareSelection() {
  if (!sharePicker.value || togglingShare.value) return
  const ips = [...new Set(selectedShareIPs.value)]
  if (sharePicker.value === 'start' && !ips.length) return
  const start = ips.length > 0 && (sharePicker.value === 'start' || shareConfig.value.running)
  const vip = localDevice.value?.vip
  if (start && !vip) return notify('请先连接本机组网', 'negative')
  const allowed = new Set(pickerGroups.value.flatMap(g => g.items.map(d => d.ip)))
  if (ips.some(ip => !allowed.has(ip))) return notify('设备地址已变化，请重新选择', 'negative')
  togglingShare.value = true
  try {
    if (shareConfig.value.running) {
      acceptShareState(await peerSessionService.toggleLocalShareServe('stop'))
      if (shareConfig.value.running) throw new Error('未能停止旧共享')
    }
    const friends = pickerGroups.value.some(g => g.key.startsWith('friend:') && g.items.some(d => ips.includes(d.ip)))
    const saved = await peerSessionService.updateLocalShareConfig({
      writable: shareWritable.value, allowed_ips: ips, allow_friends: friends,
    })
    acceptShareState(saved)
    if (saved.writable !== shareWritable.value || (saved.allowed_ips || []).join() !== ips.join()) {
      throw new Error('本机服务未确认共享权限，请升级后重试')
    }
    if (start) {
      acceptShareState(await peerSessionService.toggleLocalShareServe('start', vip))
      if (!shareConfig.value.running) throw new Error(shareConfig.value.guidance || '未能开启共享')
    }
    sharePicker.value = null
    notify(start ? '已应用共享授权' : '授权已保存，共享已关闭', 'positive')
  } catch (err) {
    const info = parseShareErrorPayload(err)
    if (info.config) acceptShareState(info.config)
    if (start && !shareConfig.value.running) sharePicker.value = 'start'
    notify(info.message || displayError(err, feedback('share')), 'negative')
  } finally {
    togglingShare.value = false
    syncLocalShareStatusToCloud(shareConfig.value).catch(() => undefined)
  }
}

function shareMountKey(vip?: string, shareName?: string): string {
  return `${(vip || '').trim()}/${(shareName || 'MyNetShare').trim().toLowerCase()}`
}

function findMountedShare(dev?: ExtremeDevice | null): LocalShareMountEntry | undefined {
  if (!dev?.vip) return undefined
  const vip = dev.vip.trim()
  const targetShare = (dev.shareName || 'MyNetShare').trim().toLowerCase()
  return mountedShares.value.find(
    m => m.vip.trim() === vip && (m.share_name || 'MyNetShare').trim().toLowerCase() === targetShare,
  ) || (dev.isFriend ? undefined : mountedShares.value.find(m => m.vip.trim() === vip))
}

function closeShareCredModal() {
  if (submittingShareCreds.value) return
  shareCredModal.value = null
  shareCredPassword.value = ''
}

async function submitShareCredentials() {
  const modal = shareCredModal.value
  if (!modal || submittingShareCreds.value) return
  const username = shareCredUsername.value.trim()
  const password = shareCredPassword.value
  if (!username) {
    notify('请输入目标设备的系统用户名', 'info')
    return
  }
  submittingShareCreds.value = true
  try {
    const ok = await openPeerShareForDevice(modal.target, { username, password })
    if (ok) {
      shareCredModal.value = null
      shareCredPassword.value = ''
    }
  } finally {
    submittingShareCreds.value = false
  }
}

async function unmountPeerShareForDevice(target: ExtremeDevice) {
  if (!target.vip) return
  const mounted = findMountedShare(target)
  const key = shareMountKey(target.vip, mounted?.share_name || target.shareName)
  unmountingShareKey.value = key
  try {
    const res = await peerSessionService.unmountPeerShare({
      vip: target.vip,
      share_name: mounted?.share_name || target.shareName || 'MyNetShare',
      ...(mounted?.path ? { path: mounted.path } : {}),
    })
    if (res.unmounted) {
      notify(res.guidance || '已推出共享目录', 'positive')
    } else {
      notify(res.guidance || '推出共享目录未完成，请稍后重试', 'negative')
    }
    await refreshMountedShares()
  } catch (err) {
    const errInfo = parseShareErrorPayload(err)
    notify(errInfo.message || '推出共享目录失败', 'negative')
  } finally {
    if (unmountingShareKey.value === key) unmountingShareKey.value = ''
  }
}

async function openPeerShareForDevice(
  target: ExtremeDevice,
  creds?: { username: string; password: string },
): Promise<boolean> {
  if (!target.vip) return false
  const epoch = friendEpoch
  const focused = target.isFriend && !!friendScope.value
  const stillAllowed = () => !disposed && epoch === friendEpoch && friendShareTarget.value?.id === target.id &&
    friendShareTarget.value.vip === target.vip && friendShareTarget.value.shareName === target.shareName
  if (focused && !stillAllowed()) return false
  openingSharePeerId.value = target.id
  if (selectedConfig.value?.id === target.id) openingShare.value = true
  let vip = target.vip
  let shareName = target.shareName || 'MyNetShare'
  try {
    let username = creds?.username?.trim() || ''
    const password = creds?.password ?? ''

    if (!cloudAuthMissing.value && localDevice.value?.id && target.id !== localDevice.value.id) {
      const session = await peerSessionService.openShare({
        source_node_id: localDevice.value.id,
        target_node_id: target.id,
        ...(target.shareName ? { share_name: target.shareName } : {}),
      })
      if (focused && (!stillAllowed() || !matchingSession(localNodeId.value, target, session))) {
        notify('共享信息已变化，请刷新后重试', 'info')
        return false
      }
      vip = session.vip || vip
      shareName = session.share_name || shareName
      if (!username && session.username && session.username !== 'mynetshare') {
        username = session.username
      }
    }

    const mountRes = await peerSessionService.mountPeerShare({
      vip,
      share_name: shareName,
      ...(username ? { username } : {}),
      ...(password ? { password } : {}),
    })
    if (mountRes.mounted && mountRes.path) {
      notify(mountRes.guidance || `已挂载到 ${mountRes.path}`, 'positive')
      refreshMountedShares().catch(() => undefined)
      return true
    }
    notify(mountRes.guidance || '未确认挂载位置，请检查本机服务版本', 'negative')
    return false
  } catch (err) {
    if (focused && !stillAllowed()) return false
    const errInfo = parseShareErrorPayload(err)
    if (errInfo.error_code === 'SHARE_AUTH_REQUIRED' || errInfo.error_code === 'SHARE_AUTH_DENIED') {
      shareCredPassword.value = ''
      shareCredModal.value = {
        target,
        vip,
        shareName,
        message: errInfo.message || '请输入目标设备的系统账号密码以挂载共享目录',
      }
      return false
    }
    if (errInfo.error_code === 'SHARE_SESSION_CONFLICT') {
      refreshMountedShares().catch(() => undefined)
    }
    notify(errInfo.message || '挂载失败，请检查共享权限和系统 SMB 凭据', 'negative')
    return false
  } finally {
    if (openingSharePeerId.value === target.id) openingSharePeerId.value = ''
    openingShare.value = false
  }
}

// ======================== 远程桌面 ========================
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
    if (outgoingRemoteCountdown.value > 0) outgoingRemoteCountdown.value -= 1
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
    /* 轮询瞬时失败忽略 */
  }
}

async function openPeerDesktop(target: ExtremeDevice) {
  if (!target.vip || !canManagePeer(target)) return
  if (cloudAuthMissing.value || !localDevice.value?.id) {
    notify('请先登录云端账号后再发起远程桌面', 'info')
    return
  }
  requestingRemote.value = true
  try {
    const session = await peerSessionService.requestRemoteDesktop({
      source_node_id: localDevice.value.id,
      target_node_id: target.id,
    })
    outgoingRemoteSession.value = session
    outgoingLaunchedId.value = ''
    startOutgoingRemotePolling(session)
    notify('远程桌面请求已发送，等待对方 60 秒内确认', 'positive')
  } catch (err) {
    notify(displayError(err, feedback('desktop')), 'negative')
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
    /* ignore */
  }
}

async function pollIncomingRemote() {
  if (!authStore.isAuthenticated && !tokenManager.getAccessToken()) return
  try {
    const res = await peerSessionService.listIncomingRemote()
    incomingRemotePending.value = res.pending || []
    incomingRemoteActive.value = res.active || []
  } catch {
    /* 忽略轮询异常 */
  }
}

async function respondIncomingRemote(session: RemoteDesktopSession, op: 'approve' | 'reject') {
  respondingRemoteId.value = session.session_id
  try {
    if (op === 'approve') {
      try {
        const localRes = await peerSessionService.startLocalRemoteDesktop({
          ...(session.source_vip ? { peer_vip: session.source_vip } : {}),
          session_id: session.session_id,
          port: session.port,
        })
        if (localRes?.guidance) notify(localRes.guidance, 'info')
      } catch (localErr: unknown) {
        const guidance = (
          localErr as { response?: { data?: { data?: { guidance?: string } } } }
        )?.response?.data?.data?.guidance
        if (guidance) notify(guidance, 'info')
      }
    }
    await peerSessionService.respondRemoteDesktop(session.session_id, op)
    notify(op === 'approve' ? '已同意本次远程桌面访问' : '已拒绝该远程桌面请求', 'positive')
    await pollIncomingRemote()
  } catch (err) {
    notify(displayError(err, '处理远程桌面请求失败'), 'negative')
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
      /* 继续吊销云端会话 */
    }
    await peerSessionService.respondRemoteDesktop(session.session_id, 'end')
    notify('已强制结束远程桌面会话并收回一次性口令', 'positive')
    await pollIncomingRemote()
  } catch (err) {
    notify(displayError(err, '断开远程桌面会话失败'), 'negative')
  } finally {
    endingRemoteId.value = ''
  }
}

// ======================== 好友组网与配对 ========================
function openFriendPairModal(tab: 'join' | 'invite' | 'requests' = 'join') {
  pairTab.value = tab
  showFriendPairModal.value = true
}

async function unlinkFriend(dev: ExtremeDevice) {
  if (!dev.routeId) return
  unlinking.value = true
  try {
    const result = await routesService.disconnectRoute(dev.routeId)
    if (!result.success) throw new Error(result.message || '解除组网失败')
    if (selectedExitPeer.value === dev.id) {
      selectedExitPeer.value = ''
      try {
        const current = await localApi.getAcceleration()
        await localApi.putAcceleration({ ...current, enabled: false, dns_enabled: false, exit_peer: '' })
        await localApi.applyAcceleration()
        await experienceStore.refreshAcceleration()
      } catch {
        notify('已解除组网，但加速设备回退失败，请检查加速设置', 'negative')
      }
    }
    notify(`已解除与 ${dev.name} 的好友组网`, 'positive')
    await refreshCloudChanges('routes', 'shares', 'pairing', 'requests')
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
    notify(displayError(err, '生成配对码失败'), 'negative')
  } finally {
    generatingCode.value = false
  }
}

async function submitPairingRequest() {
  if (!localDevice.value || !inputCode.value.trim()) return
  submittingPair.value = true
  try {
    const cleanCode = inputCode.value.replace(/[\s-]+/g, '').toUpperCase()
    await pairingService.createRequest({
      code: cleanCode,
      source_node_id: localDevice.value.id,
      ...(inputMessage.value.trim() ? { message: inputMessage.value.trim() } : {}),
    })
    inputCode.value = ''
    inputMessage.value = ''
    notify('组网请求已发送，等待对方确认', 'positive')
    await refreshCloudChanges('requests', 'routes', 'shares', 'pairing')
  } catch (err) {
    notify(displayError(err, '发送组网请求失败'), 'negative')
  } finally {
    submittingPair.value = false
  }
}

async function respondPairing(reqId: string | number, op: 'accept' | 'reject') {
  respondingId.value = String(reqId)
  try {
    await pairingService.respondRequest(reqId, op)
    notify(op === 'accept' ? '已同意组网，配置即将互通' : '已拒绝该组网请求', 'positive')
    await refreshCloudChanges('requests', 'routes', 'shares', 'pairing')
  } catch (err) {
    notify(displayError(err, '处理组网请求失败'), 'negative')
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
    notify('主动组网额度已更新', 'positive')
  } catch (err) {
    notify(displayError(err, '保存设置失败'), 'negative')
  } finally {
    savingSettings.value = false
  }
}

// ======================== MCP 探测 ========================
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
      { baseURL: '', timeout: 8000 },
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

// ======================== 键盘 ESC 关闭弹层 ========================
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  if (shareCredModal.value) { closeShareCredModal(); return }
  if (sharePicker.value) { closeSharePicker(); return }
  if (showAccountMenu.value) { showAccountMenu.value = false; return }
  if (dangerDialog.value && !dangerBusy.value) { dangerDialog.value = null; return }
  if (switchLocalTarget.value && !bindingLocal.value) { switchLocalTarget.value = null; return }
  if (replaceTargetConfig.value) { replaceTargetConfig.value = null; return }
  if (showConfigPicker.value) { showConfigPicker.value = false; return }
  if (showSettingsModal.value) { showSettingsModal.value = false; return }
  if (showMcpModal.value) { showMcpModal.value = false; return }
  if (showAccelModal.value) { if (!applyingExit.value) showAccelModal.value = false; return }
  if (showFriendPairModal.value) { showFriendPairModal.value = false; return }
  if (showAddConfigModal.value) { closeAddConfigModal(); return }
}

watch(() => inboxRoute.query.pairing, stamp => {
  if (!stamp) return
  openFriendPairModal('requests')
  refreshAll(true)
})

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  if (inboxRoute.query.pairing) openFriendPairModal('requests')
  refreshAll(!!inboxRoute.query.pairing)
  if (isLocalMode()) {
    document.addEventListener('visibilitychange', resetActivity)
    activityTimer = setInterval(sampleActivity, activityInterval)
    heartbeatTimer = setInterval(refreshHeartbeats, heartbeatInterval)
    tunnelTimer = setInterval(() => {
      if (!document.hidden && !busy.value && !refreshingLocal.value) experienceStore.refreshNode(false)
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
  clearTimeout(expiryTimer)
  window.removeEventListener('keydown', onKeydown)
  tunnel.dispose()
  document.removeEventListener('visibilitychange', resetActivity)
  clearInterval(activityTimer)
  clearInterval(heartbeatTimer)
  clearInterval(tunnelTimer)
  if (countdownTimer) clearInterval(countdownTimer)
  if (incomingRemoteTimer) clearInterval(incomingRemoteTimer)
  clearOutgoingRemoteTimers()
})
</script>
