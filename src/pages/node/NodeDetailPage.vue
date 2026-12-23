<template>
  <q-page class="cloud-page-pad">
    <div class="ui-page-shell">
      <AppPageHeader
        :title="node?.node_name || $t('nodes.detail.title')"
        :subtitle="node ? `设备 ID：${node.node_id}` : $t('common.loading')"
        :badge="node ? getStatusText(node.node_status ?? node.status) : ''"
        :badge-tone="node && (node.node_status === NODE_STATUS.ONLINE || String(node.status) === 'online') ? 'ok' : 'muted'"
        :badge-dot="Boolean(node)"
      >
        <template #actions>
          <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" :disabled="!node || isLoading">
            <q-icon name="edit" size="15px" />
            <span>{{ $t('common.edit') }}</span>
            <q-icon name="expand_more" size="15px" />
            <q-menu anchor="bottom right" self="top right">
              <q-list dense style="min-width: 156px; padding: 4px">
                <q-item clickable v-close-popup @click="goToEditBasic">
                  <q-item-section>{{ $t('nodes.detail.basicInfo') }}</q-item-section>
                </q-item>
                <q-item clickable v-close-popup @click="goToEditConfig">
                  <q-item-section>{{ $t('nodes.detail.nodeConfig') }}</q-item-section>
                </q-item>
                <q-item clickable v-close-popup @click="goToEditNetwork">
                  <q-item-section>{{ $t('nodes.detail.networkConfig') }}</q-item-section>
                </q-item>
                <q-item clickable v-close-popup @click="goToEditKeys">
                  <q-item-section>{{ $t('nodes.detail.keyManagement') }}</q-item-section>
                </q-item>
              </q-list>
            </q-menu>
          </button>
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" :disabled="isLoading || isRefreshing" @click="refreshData">
            <q-spinner v-if="isRefreshing" size="13px" />
            <q-icon v-else name="refresh" size="15px" />
            <span>{{ $t('common.refresh') }}</span>
          </button>
          <button type="button" class="ui-btn ui-btn--danger-ghost ui-btn--sm" :disabled="!node || isLoading" @click="showDeleteDialog = true">
            {{ $t('common.delete') }}
          </button>
          <router-link to="/cloud/nodes" class="ui-btn ui-btn--ghost ui-btn--sm">
            <q-icon name="arrow_back" size="15px" />
            <span>{{ $t('common.back') }}</span>
          </router-link>
        </template>
      </AppPageHeader>

    <div class="row q-gutter-md">
      <!-- 左侧：基本信息和应用信息 -->
      <div class="col-12 col-md-6">
        <!-- 基本信息 - 紧凑布局 -->
        <q-card class="q-mb-md">
          <q-card-section>
            <div class="row items-center q-mb-md">
              <q-icon name="info" class="q-mr-sm text-primary" size="sm" />
              <div class="text-h6">{{ $t('nodes.detail.basicInfo') }}</div>
            </div>
            <q-skeleton-loader v-if="isLoading" type="QCard" />
            <div v-else-if="node" class="row q-col-gutter-md">
              <!-- 第一行 -->
              <div class="col-6 col-sm-6">
                <div class="text-caption text-grey-6">{{ $t('nodes.detail.nodeName') }}</div>
                <div class="text-body1 text-weight-medium">{{ node.node_name }}</div>
              </div>
              <div class="col-6 col-sm-6">
                <div class="text-caption text-grey-6">{{ $t('nodes.detail.nodeId') }}</div>
                <div class="text-body2">
                  <q-chip color="blue-grey-2" text-color="dark" square size="sm">
                    {{ node.node_id }}
                  </q-chip>
                </div>
              </div>
              
              <!-- 第二行 -->
              <div class="col-6 col-sm-6">
                <div class="text-caption text-grey-6">{{ $t('nodes.detail.status') }}</div>
                <div class="text-body2">
                  <q-chip
                    :color="getStatusColor(node.node_status ?? node.status)"
                    text-color="white"
                    :icon="getStatusIcon(node.node_status ?? node.status)"
                    size="sm"
                  >
                    {{ getStatusText(node.node_status ?? node.status) }}
                  </q-chip>
                </div>
              </div>
              <div class="col-6 col-sm-6">
                <div class="text-caption text-grey-6">{{ $t('nodes.detail.lastOnline') }}</div>
                <div class="text-body2">{{ node.last_seen ? formatDate(node.last_seen) : $t('common.unknown') }}</div>
              </div>
              
              <!-- 第三行 -->
              <div class="col-6 col-sm-6">
                <div class="text-caption text-grey-6">{{ $t('nodes.detail.createdAt') }}</div>
                <div class="text-body2">{{ formatDate(node.created_at) }}</div>
              </div>
              <div class="col-6 col-sm-6">
                <div class="text-caption text-grey-6">{{ $t('nodes.detail.updatedAt') }}</div>
                <div class="text-body2">{{ formatDate(node.updated_at) }}</div>
              </div>
              
              <!-- 第四行 - 节点类型 -->
              <div class="col-12" v-if="getNodeTypeNames(node.node_type).length > 0">
                <div class="text-caption text-grey-6">{{ $t('nodes.detail.nodeType') }}</div>
                <div class="text-body2 q-pt-xs">
                  <q-chip
                    v-for="typeName in getNodeTypeNames(node.node_type)"
                    :key="typeName"
                    color="blue"
                    text-color="white"
                    size="sm"
                    class="q-mr-xs"
                  >
                    {{ typeName }}
                  </q-chip>
                </div>
              </div>
              
              <!-- 第五行 - 描述 -->
              <div class="col-12" v-if="node.description || node.node_remarks">
                <div class="text-caption text-grey-6">{{ $t('nodes.fields.description') }}</div>
                <div class="text-body2">{{ node.description || node.node_remarks || $t('common.noDescription') }}</div>
              </div>
            </div>
          </q-card-section>
        </q-card>

        <!-- 设备信息 - 详细展示 -->
        <q-card class="q-mb-md">
          <q-card-section>
            <div class="row items-center q-mb-md">
              <q-icon name="computer" class="q-mr-sm text-secondary" size="sm" />
              <div class="text-h6">{{ $t('nodes.detail.deviceInfo') }}</div>
            </div>
            <q-skeleton-loader v-if="isLoading || loadingDeviceInfo" type="QCard" />
            <div v-else-if="deviceInfo || node" class="column q-gutter-md">
              
              <!-- 应用信息 -->
              <div class="q-pa-sm rounded-borders" style="background-color: rgba(33, 150, 243, 0.1);">
                <div class="text-subtitle2 text-primary q-mb-sm">
                  <q-icon name="apps" class="q-mr-xs" />
                  {{ $t('nodes.detail.appInfo') }}
                </div>
                <div class="row q-col-gutter-md">
                  <div class="col-6 col-sm-3">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.vpnType') }}</div>
                    <div class="text-body2">
                      <q-chip 
                        :color="getVpnTypeColor(node?.vpn_type)" 
                        text-color="white"
                        size="sm"
                      >
                        {{ getVpnTypeText(node?.vpn_type) }}
                      </q-chip>
                    </div>
                  </div>
                  <div class="col-6 col-sm-3">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.appVersion') }}</div>
                    <div class="text-body2">{{ displayAppVersion }}</div>
                  </div>
                  <div class="col-6 col-sm-3">
                    <div class="text-caption text-grey-6">GNB 版本</div>
                    <div class="text-body2">{{ displayGnbVersion }}</div>
                  </div>
                  <div class="col-6 col-sm-3">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.listenPort') }}</div>
                    <div class="text-body2">{{ (networkConfig as any)?.listen_port || node?.node_port || node?.port || $t('common.notSet') }}</div>
                  </div>
                </div>
              </div>

              <!-- 硬件信息 -->
              <div v-if="deviceInfo" class="q-pa-sm rounded-borders" style="background-color: rgba(76, 175, 80, 0.1);">
                <div class="text-subtitle2 text-green q-mb-sm">
                  <q-icon name="memory" class="q-mr-xs" />
                  {{ $t('nodes.detail.hardwareInfo') }}
                </div>
                <div class="row q-col-gutter-md">
                  <div class="col-6 col-sm-4">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.cpuModel') }}</div>
                    <div class="text-body2">{{ deviceInfo.cpu_model || $t('common.unknown') }}</div>
                  </div>
                  <div class="col-6 col-sm-4">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.cpuArch') }}</div>
                    <div class="text-body2">{{ deviceInfo.cpu_arch || $t('common.unknown') }}</div>
                  </div>
                  <div class="col-6 col-sm-4">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.cpuCores') }}</div>
                    <div class="text-body2">
                      {{ deviceInfo.cpu_cores || $t('common.unknown') }} {{ $t('common.cores') }}
                      <span v-if="deviceInfo.cpu_threads && deviceInfo.cpu_threads !== deviceInfo.cpu_cores">
                        / {{ deviceInfo.cpu_threads }}{{ $t('nodes.detail.threads') }}
                      </span>
                    </div>
                  </div>
                  <div class="col-6 col-sm-4">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.totalMemory') }}</div>
                    <div class="text-body2">{{ formatMemory(deviceInfo.memory_total_mb) }}</div>
                  </div>
                  <div class="col-6 col-sm-4">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.availableMemory') }}</div>
                    <div class="text-body2">{{ formatMemory(deviceInfo.memory_free_mb) }}</div>
                  </div>
                  <div class="col-6 col-sm-4" v-if="deviceInfo.virtualization">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.virtualization') }}</div>
                    <div class="text-body2">{{ deviceInfo.virtualization }}</div>
                  </div>
                </div>
              </div>

              <!-- 系统信息 -->
              <div v-if="deviceInfo" class="q-pa-sm rounded-borders" style="background-color: rgba(255, 152, 0, 0.1);">
                <div class="text-subtitle2 text-orange q-mb-sm">
                  <q-icon name="desktop_windows" class="q-mr-xs" />
                  {{ $t('nodes.detail.systemInfo') }}
                </div>
                <div class="row q-col-gutter-md">
                  <div class="col-6 col-sm-4">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.operatingSystem') }}</div>
                    <div class="text-body2">{{ formatOSInfo(deviceInfo) }}</div>
                  </div>
                  <div class="col-6 col-sm-4">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.kernelVersion') }}</div>
                    <div class="text-body2">{{ deviceInfo.kernel_version || $t('common.unknown') }}</div>
                  </div>
                  <div class="col-6 col-sm-4">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.systemArch') }}</div>
                    <div class="text-body2">{{ deviceInfo.system_arch || $t('common.unknown') }}</div>
                  </div>
                  <div class="col-6 col-sm-4" v-if="deviceInfo.libc_type">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.cLibrary') }}</div>
                    <div class="text-body2">{{ formatLibcInfo(deviceInfo) }}</div>
                  </div>
                  <div class="col-6 col-sm-4" v-if="deviceInfo.container_type">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.containerType') }}</div>
                    <div class="text-body2">{{ deviceInfo.container_type }}</div>
                  </div>
                  <div class="col-6 col-sm-4" v-if="deviceInfo.collected_at">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.infoCollectedAt') }}</div>
                    <div class="text-body2">{{ formatDate(deviceInfo.collected_at) }}</div>
                  </div>
                </div>
              </div>

              <!-- 网络设备信息 -->
              <div v-if="deviceInfo" class="q-pa-sm rounded-borders" style="background-color: rgba(156, 39, 176, 0.1);">
                <div class="text-subtitle2 text-purple q-mb-sm">
                  <q-icon name="router" class="q-mr-xs" />
                  {{ $t('nodes.detail.networkDevice') }}
                </div>
                <div class="row q-col-gutter-md">
                  <div class="col-6 col-sm-4" v-if="deviceInfo.nic_count">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.nicCount') }}</div>
                    <div class="text-body2">{{ deviceInfo.nic_count }} {{ $t('nodes.detail.units') }}</div>
                  </div>
                  <div class="col-6 col-sm-4" v-if="deviceInfo.firewall_type">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.firewall') }}</div>
                    <div class="text-body2">
                      {{ deviceInfo.firewall_type }}
                      <q-chip 
                        :color="deviceInfo.firewall_enabled ? 'positive' : 'negative'" 
                        text-color="white" 
                        size="xs"
                        class="q-ml-xs"
                      >
                        {{ deviceInfo.firewall_enabled ? $t('common.enabled') : $t('common.disabled') }}
                      </q-chip>
                    </div>
                  </div>
                  <div v-if="deviceInfo.ip_forwarding != null" class="col-6 col-sm-4">
                    <div class="text-caption text-grey-6">{{ $t('nodes.detail.ipForwarding') }}</div>
                    <div class="text-body2">
                      <q-chip 
                        :color="deviceInfo.ip_forwarding ? 'positive' : 'negative'" 
                        text-color="white" 
                        size="xs"
                      >
                        {{ deviceInfo.ip_forwarding ? $t('common.enabled') : $t('common.disabled') }}
                      </q-chip>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 无设备信息时的占位 -->
              <div v-if="!deviceInfo" class="text-center q-pa-lg text-grey-6">
                <q-icon name="device_unknown" size="md" class="q-mb-sm" />
                <div>{{ $t('nodes.detail.noDeviceInfo') }}</div>
                <div class="text-caption">{{ $t('nodes.detail.deviceInfoNote') }}</div>
              </div>
            </div>
          </q-card-section>
        </q-card>

        <!-- 网络信息 + 快速操作 -->
        <q-card class="q-mb-md">
          <q-card-section>
            <div class="row items-center justify-between q-mb-md">
              <div class="row items-center">
                <q-icon name="network_check" class="q-mr-sm text-green" size="sm" />
                <div class="text-h6">{{ $t('nodes.detail.networkInfo') }}</div>
              </div>
              <q-btn
                color="green"
                outline
                size="sm"
                icon="settings"
                :label="$t('nodes.networkConfig')"
                @click="goToNetworkConfig"
                :disable="!node || isLoading"
              />
            </div>
            <q-skeleton-loader v-if="isLoading || loadingNetworkConfig" type="QCard" />
            <div v-else class="row q-col-gutter-md">
              <div class="col-6 col-sm-6">
                <div class="text-caption text-grey-6">{{ $t('nodes.detail.virtualInterface') }}</div>
                <div class="text-body2">{{ networkConfig?.ifname || $t('common.notSet') }}</div>
              </div>
              <div class="col-6 col-sm-6">
                <div class="text-caption text-grey-6">{{ $t('nodes.detail.virtualIpAddress') }}</div>
                <div class="text-body2">
                  {{ getVirtualIPWithSequence() }}
                </div>
              </div>
              <div class="col-6 col-sm-6">
                <div class="text-caption text-grey-6">{{ $t('nodes.detail.endpointAddress') }}</div>
                <div class="text-body2">{{ getEndpointAddress() }}</div>
              </div>
              <div class="col-6 col-sm-6">
                <div class="text-caption text-grey-6">{{ $t('nodes.detail.ipGroupSequence') }}</div>
                <div class="text-body2">{{ networkConfig?.ip_group_sequence_number || node?.ip_group_sequence_number || $t('common.notSet') }}</div>
              </div>
              
              <!-- LAN IPs -->
              <div v-if="getLanIPs().length > 0" class="col-12">
                <div class="text-caption text-grey-6">{{ $t('nodes.detail.lanIpAddress') }}</div>
                <div class="text-body2 q-pt-xs">
                  <q-chip 
                    v-for="(lanIp, index) in getLanIPs()" 
                    :key="index"
                    color="blue-2" 
                    text-color="dark"
                    size="sm"
                    class="q-mr-xs q-mb-xs"
                  >
                    {{ lanIp }}
                  </q-chip>
                </div>
              </div>
              
              <!-- Public IPs -->
              <div v-if="(networkConfig?.public_ips && networkConfig.public_ips.length > 0) || node?.public_ip" class="col-12">
                <div class="text-caption text-grey-6">{{ $t('nodes.detail.publicIpAddress') }}</div>
                <div class="text-body2 q-pt-xs">
                  <q-chip 
                    v-for="(publicIp, index) in getPublicIPs()" 
                    :key="index"
                    color="green-2" 
                    text-color="dark"
                    size="sm"
                    :icon="isIPv6(publicIp) ? 'language' : 'public'"
                    class="q-mr-xs q-mb-xs"
                  >
                    {{ publicIp }}
                    <q-tooltip v-if="isIPv6(publicIp)">{{ $t('nodes.detail.ipv6Address') }}</q-tooltip>
                  </q-chip>
                </div>
              </div>
            </div>
          </q-card-section>
        </q-card>

        <!-- IP分组信息 -->
        <q-card class="q-mb-md" v-if="indexServices.length > 0">
          <q-card-section>
            <div class="row items-center justify-between q-mb-md">
              <div class="row items-center">
                <q-icon name="dns" class="q-mr-sm text-secondary" size="sm" />
                <div class="text-h6">{{ $t('nodes.detail.ipGrouping') }}</div>
              </div>
              <q-btn
                color="secondary"
                outline
                size="sm"
                icon="settings"
                :label="$t('nodes.fields.ipManagement')"
                @click="goToIPManagement"
                :disable="!node || isLoading"
              />
            </div>
            <q-skeleton-loader v-if="loadingIndexServices" type="QCard" />
            <div v-else class="q-gutter-sm">
              <div 
                v-for="(service, index) in indexServices" 
                :key="index"
                class="row items-center q-py-xs"
              >
                <q-icon 
                  :name="service.is_active ? 'check_circle' : 'radio_button_unchecked'" 
                  :color="service.is_active ? 'positive' : 'grey'" 
                  size="sm" 
                  class="q-mr-sm" 
                />
                <div class="col-grow">
                  <div class="text-body2 text-weight-medium">{{ service.service_name }}</div>
                  <div class="text-caption text-grey-6">{{ service.endpoint }}</div>
                </div>
                <div class="text-right">
                  <q-chip 
                    v-if="service.is_default" 
                    color="orange" 
                    text-color="white" 
                    size="xs"
                  >
                    {{ $t('nodes.detail.defaultGroup') }}
                  </q-chip>
                  <q-chip 
                    :color="service.is_active ? 'positive' : 'grey'" 
                    text-color="white" 
                    size="xs"
                    class="q-ml-xs"
                  >
                    {{ service.is_active ? $t('common.active') : $t('common.inactive') }}
                  </q-chip>
                </div>
              </div>
            </div>
          </q-card-section>
        </q-card>

        <!-- 统计信息占位 -->
        <q-card class="q-mb-md">
          <q-card-section>
            <div class="row items-center q-mb-md">
              <q-icon name="analytics" class="q-mr-sm text-purple" size="sm" />
              <div class="text-h6">{{ $t('nodes.detail.statistics') }}</div>
            </div>
            <div class="text-center q-pa-lg text-grey-6">
              <q-icon name="construction" size="md" class="q-mb-sm" />
              <div>{{ $t('nodes.detail.statisticsInDevelopment') }}</div>
            </div>
          </q-card-section>
        </q-card>
      </div>

      <!-- 右侧操作面板 -->
      <div class="col-12 col-lg-4">
        <!-- 快速操作 -->
        <q-card class="q-mb-md">
          <q-card-section>
            <div class="row items-center q-mb-md">
              <q-icon name="flash_on" class="q-mr-sm text-orange" size="sm" />
              <div class="text-h6">{{ $t('nodes.detail.quickActions') }}</div>
            </div>
            <div class="column q-gutter-sm">
              <div class="row q-gutter-xs">
                <q-btn
                  color="positive"
                  outline
                  size="sm"
                  icon="play_arrow"
                  label="启动"
                  :loading="runningAction === 'start'"
                  :disable="!node || isLoading || !!runningAction"
                  @click="runNodeAction('start')"
                />
                <q-btn
                  color="negative"
                  outline
                  size="sm"
                  icon="stop"
                  label="停止"
                  :loading="runningAction === 'stop'"
                  :disable="!node || isLoading || !!runningAction"
                  @click="runNodeAction('stop')"
                />
                <q-btn
                  color="warning"
                  outline
                  size="sm"
                  icon="restart_alt"
                  label="重启"
                  :loading="runningAction === 'restart'"
                  :disable="!node || isLoading || !!runningAction"
                  @click="runNodeAction('restart')"
                />
              </div>
              <div class="row q-gutter-xs">
                <q-btn
                  color="primary"
                  outline
                  size="sm"
                  icon="sync"
                  label="重载配置"
                  :loading="runningAction === 'reload'"
                  :disable="!node || isLoading || !!runningAction"
                  @click="runNodeAction('reload')"
                />
                <q-btn
                  color="secondary"
                  outline
                  size="sm"
                  icon="alt_route"
                  label="应用路由"
                  :loading="runningAction === 'apply'"
                  :disable="!node || isLoading || !!runningAction"
                  @click="runNodeAction('apply')"
                />
                <q-btn
                  color="grey-7"
                  outline
                  size="sm"
                  icon="refresh"
                  :label="$t('nodes.refreshData')"
                  @click="refreshData"
                  :loading="isRefreshing"
                />
              </div>
              <div class="row q-gutter-xs q-pt-xs">
                <q-btn
                  color="primary"
                  unelevated
                  size="sm"
                  icon="vpn_key"
                  label="生成装机 Token"
                  :loading="issuingClaimToken"
                  :disable="!node || isLoading"
                  @click="openClaimTokenDialog"
                />
              </div>
            </div>
          </q-card-section>
        </q-card>

        <!-- 最近远程指令与回执 -->
        <q-card class="q-mb-md">
          <q-card-section>
            <div class="row items-center justify-between q-mb-sm">
              <div class="row items-center">
                <q-icon name="terminal" class="q-mr-sm text-primary" size="sm" />
                <div class="text-subtitle1 text-weight-medium">远程指令回执</div>
              </div>
              <q-btn
                flat
                dense
                round
                size="sm"
                icon="refresh"
                :loading="loadingCommands"
                @click="loadRecentCommands"
              />
            </div>
            <div v-if="recentCommands.length === 0" class="text-caption text-grey-6 q-py-sm">
              暂无远程指令记录
            </div>
            <q-list v-else dense separator>
              <q-item v-for="cmd in recentCommands" :key="cmd.command_id" class="q-px-none">
                <q-item-section>
                  <q-item-label class="row items-center justify-between">
                    <span class="text-body2 text-weight-medium">{{ cmd.command }}</span>
                    <q-chip
                      dense
                      size="xs"
                      :color="getCommandStatusColor(cmd.status)"
                      text-color="white"
                    >
                      {{ cmd.status_name }}
                    </q-chip>
                  </q-item-label>
                  <q-item-label caption>
                    {{ cmd.executed_at ? formatDate(cmd.executed_at) : (cmd.created_at ? formatDate(cmd.created_at) : '') }}
                  </q-item-label>
                  <q-item-label v-if="cmd.error_message || cmd.result" caption class="ellipsis text-grey-8">
                    {{ cmd.error_message || (typeof cmd.result === 'string' ? cmd.result : JSON.stringify(cmd.result)) }}
                  </q-item-label>
                </q-item-section>
              </q-item>
            </q-list>
          </q-card-section>
        </q-card>
      </div>
    </div>

    <!-- 一次性装机引导 Token 对话框 -->
    <q-dialog v-model="showClaimTokenDialog">
      <q-card style="min-width: 480px; max-width: 94vw">
        <q-card-section class="row items-center justify-between">
          <div>
            <div class="text-h6">设备装机扫码 / 引导 Token</div>
            <div v-if="claimTokenInfo" class="text-caption text-grey-7">
              {{ claimTokenInfo.node_name || node?.node_name }} · 网关 {{ claimGatewayHost }}
            </div>
          </div>
          <q-btn icon="close" flat round dense v-close-popup />
        </q-card-section>
        <q-card-section class="q-pt-none q-gutter-md">
          <q-banner dense rounded class="bg-blue-1 text-blue-10">
            此凭证仅在 10 分钟内单次有效，用完即焚，不含账号登录态 JWT。二维码在浏览器本地生成，手机/终端认领时在本地生成私钥，仅上传公钥完成绑定。
          </q-banner>
          <div v-if="claimTokenInfo">
            <div class="column items-center q-pa-md rounded-borders bg-grey-1 q-mb-md" style="border: 1px solid #e5e7eb">
              <img
                v-if="claimQrDataUri"
                :src="claimQrDataUri"
                alt="设备认领二维码"
                width="208"
                height="208"
                style="display: block; border-radius: 8px; background: #ffffff; padding: 6px; border: 1px solid #e5e7eb"
              />
              <div class="text-body2 text-weight-medium q-mt-sm">使用 MyNet 手机 App 扫码绑定</div>
              <div class="text-caption text-grey-7">设置 → 设备绑定 → 扫码（纯本地生成）</div>
            </div>

            <div class="text-caption text-grey-7 q-mb-xs">扫码深链（可直接复制粘贴至手机端）</div>
            <q-input
              :model-value="claimQrPayload"
              readonly
              outlined
              dense
              input-class="text-mono"
            >
              <template #append>
                <q-btn flat dense icon="content_copy" @click="copyText(claimQrPayload, '认领链接已复制')" />
              </template>
            </q-input>

            <div class="text-caption text-grey-7 q-mt-md q-mb-xs">一次性 Token（供 OpenWrt LuCI 或终端粘贴）</div>
            <q-input
              :model-value="claimTokenInfo.claim_token"
              readonly
              outlined
              dense
              input-class="text-mono"
            >
              <template #append>
                <q-btn flat dense icon="content_copy" @click="copyText(claimTokenInfo.claim_token, 'Token 已复制')" />
              </template>
            </q-input>

            <div class="text-caption text-grey-7 q-mt-md q-mb-xs">终端免登录认领命令</div>
            <q-input
              :model-value="claimCommandText"
              readonly
              outlined
              dense
              type="textarea"
              autogrow
              input-class="text-mono"
            >
              <template #append>
                <q-btn flat dense icon="content_copy" @click="copyText(claimCommandText, '命令已复制')" />
              </template>
            </q-input>
          </div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="重新签发" color="primary" :loading="issuingClaimToken" @click="openClaimTokenDialog" />
          <q-btn flat label="关闭" v-close-popup />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <!-- 删除确认对话框 -->
    <q-dialog v-model="showDeleteDialog" persistent>
      <q-card>
        <q-card-section class="row items-center">
          <q-avatar icon="warning" color="negative" text-color="white" />
          <span class="q-ml-sm">{{ $t('nodes.deleteConfirm', { name: node?.node_name }) }}</span>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat :label="$t('common.cancel')" v-close-popup />
          <q-btn
            flat
            :label="$t('common.delete')"
            color="negative"
            @click="deleteNode"
            :loading="isDeleting"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { errorMessage as displayError, feedback } from 'src/utils/feedback'
import { ref, onMounted, onUnmounted, computed } from 'vue'
import debug from 'src/utils/debug'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import { useNode, useNotify } from '../../composables'
import { NodeStatus, VpnType, NODE_STATUS, NODE_TYPE, NODE_TYPE_NAMES, type NodeIndexService, type NodeDeviceInfo } from '../../types/node'
import { nodeService } from '../../services/node/nodeService'
import { localApi } from '../../services/local/localApi'
import { isLocalMode } from '../../config/localMode'
import { buildClaimQrPayload, normalizeGatewayHost, renderQrDataUri } from '../../utils/qrCode'
import type { NodeNetworkConfig } from '../../types/node'
import AppPageHeader from '../../components/ui/AppPageHeader.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const $q = useQuasar()
const { success: notifySuccess, error: notifyError } = useNotify()

// 获取节点ID
const nodeId = computed(() => route.params.id as string)

// 使用组合式函数
const { node, loading: isLoading, loadNode, deleteNode: removeNode } = useNode()

// 新增状态
const showDeleteDialog = ref(false)
const isDeleting = ref(false)
const isRefreshing = ref(false)
const showClaimTokenDialog = ref(false)
const issuingClaimToken = ref(false)
const claimGatewayHost = ref(normalizeGatewayHost(typeof window !== 'undefined' ? window.location.hostname : ''))
const claimTokenInfo = ref<{
  node_id: number
  node_name: string
  claim_token: string
  expires_in: number
  back_pub_hex: string
} | null>(null)
const claimQrPayload = computed(() => {
  if (!claimTokenInfo.value?.claim_token) return ''
  return buildClaimQrPayload(
    claimGatewayHost.value,
    claimTokenInfo.value.claim_token,
    claimTokenInfo.value.node_id,
  )
})
const claimQrDataUri = computed(() => {
  if (!claimQrPayload.value) return ''
  try {
    return renderQrDataUri(claimQrPayload.value, { size: 208, margin: 3 })
  } catch (err) {
    debug.error('本地渲染认领二维码失败:', err)
    return ''
  }
})
const claimCommandText = computed(() => {
  if (!claimTokenInfo.value) return ''
  return `mynet node claim --token ${claimTokenInfo.value.claim_token}`
})

const resolveClaimGatewayHost = async (): Promise<string> => {
  if (isLocalMode()) {
    try {
      const cfg = await localApi.getGatewayConfig()
      if (cfg?.gateway) {
        return normalizeGatewayHost(cfg.gateway)
      }
    } catch {
      /* 本机未配置时回退默认网关 */
    }
  }
  return normalizeGatewayHost(typeof window !== 'undefined' ? window.location.hostname : '')
}

const openClaimTokenDialog = async () => {
  if (!nodeId.value || issuingClaimToken.value) return
  issuingClaimToken.value = true
  try {
    const [resp, gwHost] = await Promise.all([
      nodeService.issueNodeClaimToken(nodeId.value),
      resolveClaimGatewayHost(),
    ])
    claimGatewayHost.value = gwHost
    if (resp?.success && resp.data?.claim_token) {
      claimTokenInfo.value = resp.data
      showClaimTokenDialog.value = true
    } else {
      notifyError('签发引导 Token 失败')
    }
  } catch (error: any) {
    debug.error('签发引导 Token 失败:', error)
    notifyError(displayError(error, feedback('bootstrap')))
  } finally {
    issuingClaimToken.value = false
  }
}

const copyText = async (text: string, okMsg: string) => {
  try {
    await navigator.clipboard.writeText(text)
    notifySuccess(okMsg)
  } catch {
    notifyError('复制失败，请手动复制')
  }
}
const indexServices = ref<NodeIndexService[]>([])
const loadingIndexServices = ref(false)
const networkConfig = ref<NodeNetworkConfig | null>(null)
const loadingNetworkConfig = ref(false)
const routeCount = ref(0)
const loadingRoutes = ref(false)
const deviceInfo = ref<NodeDeviceInfo | null>(null)
const loadingDeviceInfo = ref(false)

interface RemoteCommandItem {
  command_id: number | string
  command: string
  status: number
  status_name: string
  result?: unknown
  error_message?: string | null
  created_at?: string | null
  executed_at?: string | null
}

const runningAction = ref<string | null>(null)
const recentCommands = ref<RemoteCommandItem[]>([])
const loadingCommands = ref(false)
let commandPollTimer: ReturnType<typeof setInterval> | null = null

const stopCommandPoll = () => {
  if (commandPollTimer) {
    clearInterval(commandPollTimer)
    commandPollTimer = null
  }
}

const getCommandStatusColor = (status: number) => {
  switch (status) {
    case 0: return 'orange'
    case 1: return 'primary'
    case 2: return 'positive'
    case 3: return 'negative'
    default: return 'grey'
  }
}

// 状态相关工具函数
const getStatusColor = (status?: NodeStatus | string | number) => {
  // 处理数字状态码
  if (typeof status === 'number') {
    switch (status) {
      case NODE_STATUS.UNCONFIGURED: return 'warning'
      case NODE_STATUS.DISABLED: return 'grey'
      case NODE_STATUS.ENABLED: return 'orange'
      case NODE_STATUS.ONLINE: return 'positive'
      case NODE_STATUS.MAINTENANCE: return 'info'
      default: return 'grey'
    }
  }
  
  // 处理字符串状态
  switch (status) {
    case 'online': return 'positive'
    case 'active': return 'positive'
    case 'inactive': return 'negative'
    case 'pending': return 'warning'
    case 'unconfigured': return 'warning'
    case 'maintenance': return 'info'
    default: return 'grey'
  }
}

const getStatusIcon = (status?: NodeStatus | string | number) => {
  // 处理数字状态码
  if (typeof status === 'number') {
    switch (status) {
      case NODE_STATUS.UNCONFIGURED: return 'settings'
      case NODE_STATUS.DISABLED: return 'cancel'
      case NODE_STATUS.ENABLED: return 'check_circle_outline'
      case NODE_STATUS.ONLINE: return 'check_circle'
      case NODE_STATUS.MAINTENANCE: return 'build'
      default: return 'help'
    }
  }
  
  // 处理字符串状态
  switch (status) {
    case 'online': return 'check_circle'
    case 'active': return 'check_circle'
    case 'inactive': return 'cancel'
    case 'pending': return 'schedule'
    case 'unconfigured': return 'settings'
    case 'maintenance': return 'build'
    default: return 'help'
  }
}

const getStatusText = (status?: NodeStatus | string | number) => {
  // 处理数字状态码
  if (typeof status === 'number') {
    switch (status) {
      case NODE_STATUS.UNCONFIGURED: return t('nodes.status.unconfigured')
      case NODE_STATUS.DISABLED: return t('nodes.status.disabled')
      case NODE_STATUS.ENABLED: return t('nodes.status.enabled')
      case NODE_STATUS.ONLINE: return t('nodes.status.online')
      case NODE_STATUS.MAINTENANCE: return t('nodes.status.maintenance')
      default: return t('common.unknown')
    }
  }
  
  // 处理字符串状态
  switch (status) {
    case 'online': return t('nodes.status.online')
    case 'active': return t('nodes.status.active')
    case 'inactive': return t('nodes.status.inactive')
    case 'pending': return t('nodes.status.pending')
    case 'unconfigured': return t('nodes.status.unconfigured')
    case 'maintenance': return t('nodes.status.maintenance')
    default: return t('common.unknown')
  }
}

// VPN类型相关工具函数（兼容数组形态 ["gnb"] 与字符串形态 "gnb"）
const primaryVpnType = (vpnType?: VpnType | string | string[]): string => {
  if (Array.isArray(vpnType)) return String(vpnType[0] || '').toLowerCase()
  return String(vpnType || '').toLowerCase()
}

const getVpnTypeColor = (vpnType?: VpnType | string | string[]) => {
  switch (primaryVpnType(vpnType)) {
    case 'gnb': return 'purple'
    case 'wireguard': return 'blue'
    case 'openvpn': return 'green'
    default: return 'grey'
  }
}

const getVpnTypeText = (vpnType?: VpnType | string | string[]) => {
  switch (primaryVpnType(vpnType)) {
    case 'gnb': return 'GNB'
    case 'wireguard': return 'WireGuard'
    case 'openvpn': return 'OpenVPN'
    default: return t('common.unknown')
  }
}

// mynetd 应用版本（优先设备上报，回退节点表字段）
const displayAppVersion = computed(() => {
  const ver = (deviceInfo.value?.mynetd_version || node.value?.node_app_version || '').trim()
  const commit = (deviceInfo.value?.mynetd_commit || '').trim()
  const shortCommit = commit && commit !== 'unknown' ? commit.slice(0, 7) : ''
  if (ver && ver !== 'dev') {
    return shortCommit && !ver.includes(shortCommit) ? `${ver} (${shortCommit})` : ver
  }
  if (shortCommit) return `v0.0.0-${shortCommit}`
  return ver || t('common.unknown')
})

// GNB 版本
const displayGnbVersion = computed(() => {
  const raw = (deviceInfo.value?.gnb_version || '').trim()
  if (!raw) return t('common.unknown')
  const m = raw.match(/GNB\s+version\s+(?:Dev\s+)?([0-9][^\s,;]*)/i)
  return m && m[1] ? `GNB ${m[1]}` : raw
})

const parseLocalIpList = (raw?: string[] | string): string[] => {
  if (!raw) return []
  if (Array.isArray(raw)) return raw.map(v => String(v).trim()).filter(Boolean)
  let cur: unknown = raw
  for (let i = 0; i < 2 && typeof cur === 'string'; i++) {
    const s = cur.trim()
    if (!s) return []
    if (s.startsWith('[') || s.startsWith('"')) {
      try {
        cur = JSON.parse(s)
        continue
      } catch {
        break
      }
    }
    return s.split(',').map(v => v.trim()).filter(Boolean)
  }
  return Array.isArray(cur) ? cur.map(v => String(v).trim()).filter(Boolean) : []
}

const getLanIPs = () => {
  const ips: string[] = []
  if (networkConfig.value?.lan_ips?.length) {
    ips.push(...networkConfig.value.lan_ips.filter(ip => ip.trim()))
  }
  for (const ip of parseLocalIpList(deviceInfo.value?.local_ips)) {
    if (!ips.includes(ip)) ips.push(ip)
  }
  return ips
}

// 节点类型相关工具函数
const getNodeTypeNames = (nodeType?: number | string | string[]): string[] => {
  if (!nodeType) return []
  
  // 如果是字符串数组，直接返回
  if (Array.isArray(nodeType)) {
    return nodeType
  }
  
  // 如果是字符串，返回单个元素数组
  if (typeof nodeType === 'string') {
    return [nodeType]
  }
  
  // 如果是数字，解析位掩码
  if (typeof nodeType === 'number') {
    const typeNames: string[] = []
    Object.entries(NODE_TYPE).forEach(([key, value]) => {
      if (nodeType & value) {
        typeNames.push(NODE_TYPE_NAMES[value as keyof typeof NODE_TYPE_NAMES])
      }
    })
    return typeNames
  }
  
  return []
}

// 网络相关工具函数
const getPublicIPs = () => {
  const ips: string[] = []
  if (networkConfig.value?.public_ips?.length) {
    ips.push(...networkConfig.value.public_ips.filter(ip => ip.trim()))
  }
  if (node.value?.public_ip && !ips.includes(node.value.public_ip)) {
    ips.push(node.value.public_ip)
  }
  if (deviceInfo.value?.public_ip && !ips.includes(deviceInfo.value.public_ip)) {
    ips.push(deviceInfo.value.public_ip)
  }
  return ips
}

const isIPv6 = (ip: string) => {
  return ip.includes(':')
}

// 格式化工具函数
const formatDate = (dateString: string) => {
  return new Date(dateString).toLocaleString('zh-CN')
}

const formatBytes = (bytes?: number) => {
  if (!bytes) return '0 B'
  
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

const formatUptime = (seconds?: number) => {
  if (!seconds) return `0 ${t('common.seconds')}`
  
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  
  if (days > 0) {
    return `${days}${t('common.days')} ${hours}${t('common.hours')}`
  } else if (hours > 0) {
    return `${hours}${t('common.hours')} ${minutes}${t('common.minutes')}`
  } else {
    return `${minutes}${t('common.minutes')}`
  }
}

// 设备信息格式化函数
const formatMemory = (mb?: number) => {
  if (!mb) return t('common.unknown')
  
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(1)} GB`
  } else {
    return `${mb} MB`
  }
}

const formatOSInfo = (deviceInfo: NodeDeviceInfo) => {
  const parts: string[] = []
  
  if (deviceInfo.os_name) {
    parts.push(deviceInfo.os_name)
  }
  
  if (deviceInfo.os_version) {
    parts.push(deviceInfo.os_version)
  }
  
  return parts.length > 0 ? parts.join(' ') : t('common.unknown')
}

const formatLibcInfo = (deviceInfo: NodeDeviceInfo) => {
  const parts: string[] = []
  
  if (deviceInfo.libc_type) {
    parts.push(deviceInfo.libc_type)
  }
  
  if (deviceInfo.libc_version) {
    parts.push(deviceInfo.libc_version)
  }
  
  return parts.length > 0 ? parts.join(' ') : t('common.unknown')
}

// 数据加载函数
const loadIndexServices = async (forceRefresh = false) => {
  if (!nodeId.value) return
  
  try {
    loadingIndexServices.value = true
    const response = await nodeService.getNodeIndexServices(nodeId.value, forceRefresh)
    indexServices.value = response.data?.index_services || []
  } catch (error) {
    debug.error('加载索引服务器失败:', error)
    indexServices.value = []
  } finally {
    loadingIndexServices.value = false
  }
}

const loadNetworkConfig = async (forceRefresh = false) => {
  if (!nodeId.value) return
  
  try {
    loadingNetworkConfig.value = true
    const response = await nodeService.getNodeNetworkConfig(nodeId.value, forceRefresh)
    networkConfig.value = response.data
  } catch (error) {
    debug.error('加载网络配置失败:', error)
    networkConfig.value = null
  } finally {
    loadingNetworkConfig.value = false
  }
}

const loadDeviceInfo = async (forceRefresh = false) => {
  if (!nodeId.value) return

  loadingDeviceInfo.value = true
  try {
    const response = await nodeService.getNodeDeviceInfo(nodeId.value, forceRefresh)
    debug.log('设备信息获取成功:', response)
    // ⚠️ response 必须在同一作用域内用 —— 此前它在内层 try 里声明、
    // 外层引用，作用域断裂 → ReferenceError: response is not defined
    // （实测：进节点详情就报）。
    if (response?.success && response?.data?.exists) {
      deviceInfo.value = response.data.device_info
    } else {
      deviceInfo.value = null
    }
  } catch (error: any) {
    // deviceinfo API 可能不存在，404 静默；其它错误仍记日志
    if (error?.response?.status !== 404) {
      debug.error('加载设备信息失败:', error)
    }
    deviceInfo.value = null
  } finally {
    loadingDeviceInfo.value = false
  }
}

const loadRouteCount = async () => {
  if (!nodeId.value) return
  
  try {
    loadingRoutes.value = true
    // TODO: 这里需要实际的路由数量API
    // const response = await routeService.getNodeRoutes(nodeId.value)
    // routeCount.value = response.data?.length || 0
    routeCount.value = 0 // 临时设置为0
  } catch (error) {
    debug.error('加载路由数量失败:', error)
    routeCount.value = 0
  } finally {
    loadingRoutes.value = false
  }
}

// 操作函数
const goToEdit = () => {
  router.push(`/cloud/nodes/${nodeId.value}/edit`)
}

// 新增的编辑操作方法
const goToEditBasic = () => {
  router.push(`/cloud/nodes/${nodeId.value}/edit/basic`)
}

const goToEditConfig = () => {
  router.push(`/cloud/nodes/${nodeId.value}/edit/config`)
}

const goToEditNetwork = () => {
  router.push(`/cloud/nodes/${nodeId.value}/edit/network`)
}

const goToEditKeys = () => {
  router.push(`/cloud/nodes/${nodeId.value}/edit/keys`)
}

// 网络信息显示方法
const getVirtualIPWithSequence = () => {
  const virtualIP = networkConfig.value?.node_ip || node.value?.node_ip || node.value?.ip_address
  const sequence = networkConfig.value?.ip_group_sequence_number || node.value?.ip_group_sequence_number
  
  if (!virtualIP) return t('common.notAllocated')
  if (!sequence) return virtualIP
  
  return `${virtualIP}@${sequence}`
}

const getEndpointAddress = () => {
  // 如果有端点地址，直接返回
  if (node.value?.endpoint) {
    return node.value.endpoint
  }
  
  // 如果端点地址为空，显示公网地址
  const publicIPs = getPublicIPs()
  if (publicIPs.length > 0) {
    return publicIPs[0] // 取第一个公网IP
  }
  
  return t('common.notSet')
}

// 新增的快速操作方法
const goToNetworkConfig = () => {
  router.push(`/cloud/nodes/${nodeId.value}/edit/network`)
}

const goToIPManagement = () => {
  router.push(`/cloud/nodes/${nodeId.value}/ips`)
}

const loadRecentCommands = async () => {
  if (!nodeId.value) return
  loadingCommands.value = true
  try {
    const response = await nodeService.getNodeCommands(nodeId.value, { limit: 6 })
    recentCommands.value = response?.data?.commands || []
  } catch (error) {
    debug.error('加载远程指令记录失败:', error)
  } finally {
    loadingCommands.value = false
  }
}

const pollCommandUntilDone = (commandId: string | number) => {
  stopCommandPoll()
  let attempts = 0
  commandPollTimer = setInterval(async () => {
    attempts += 1
    try {
      const resp = await nodeService.getNodeCommands(nodeId.value, { id: commandId })
      const item = resp?.data as RemoteCommandItem | undefined
      if (item) {
        const idx = recentCommands.value.findIndex(c => String(c.command_id) === String(commandId))
        if (idx >= 0) {
          recentCommands.value[idx] = item
        } else {
          recentCommands.value = [item, ...recentCommands.value].slice(0, 6)
        }
        if (item.status === 2 || item.status === 3) {
          stopCommandPoll()
          if (item.status === 2) {
            notifySuccess(`指令 ${item.command} 执行成功`)
          } else {
            notifyError(`指令 ${item.command} 执行失败: ${item.error_message || '请检查节点日志'}`)
          }
          await loadNode(nodeId.value)
          return
        }
      }
    } catch (error) {
      debug.error('轮询指令状态失败:', error)
    }
    if (attempts >= 15) {
      stopCommandPoll()
    }
  }, 2000)
}

const runNodeAction = async (action: 'start' | 'stop' | 'restart' | 'reload' | 'apply') => {
  if (!nodeId.value || runningAction.value) return
  runningAction.value = action
  try {
    let resp: any
    if (action === 'start') resp = await nodeService.startNode(nodeId.value)
    else if (action === 'stop') resp = await nodeService.stopNode(nodeId.value)
    else if (action === 'restart') resp = await nodeService.restartNode(nodeId.value)
    else if (action === 'reload') resp = await nodeService.reloadNode(nodeId.value)
    else resp = await nodeService.applyNodeRoutes(nodeId.value)

    const cmdId = resp?.data?.command_id
    notifySuccess(resp?.message || '操作指令已下发，等待节点执行')
    await loadRecentCommands()
    if (cmdId) {
      pollCommandUntilDone(cmdId)
    }
  } catch (error: any) {
    debug.error('节点远程操作失败:', error)
    notifyError(displayError(error, feedback('command')))
  } finally {
    runningAction.value = null
  }
}

const refreshData = async () => {
  isRefreshing.value = true
  try {
    await Promise.all([
      loadNode(nodeId.value, true),
      loadIndexServices(true),
      loadNetworkConfig(true),
      loadDeviceInfo(true),
      loadRouteCount(),
      loadRecentCommands()
    ])
    notifySuccess(t('nodes.dataRefreshed'))
  } catch (error) {
    debug.error('刷新数据失败:', error)
    notifyError(t('nodes.refreshFailed'))
  } finally {
    isRefreshing.value = false
  }
}

const confirmDelete = () => {
  showDeleteDialog.value = true
}

const deleteNode = async () => {
  if (!node.value) return
  
  try {
    isDeleting.value = true
    const success = await removeNode()
    if (success) {
      notifySuccess(t('nodes.deleteSuccess'))
      router.push('/cloud/nodes')
    }
  } catch (error) {
    debug.error('删除节点失败:', error)
    notifyError(t('node.detail.deleteNodeFailed'))
  } finally {
    isDeleting.value = false
    showDeleteDialog.value = false
  }
}

// 组件挂载时加载数据
onMounted(async () => {
  if (nodeId.value) {
    await Promise.all([
      loadNode(nodeId.value),
      loadIndexServices(),
      loadNetworkConfig(),
      loadDeviceInfo(),
      loadRouteCount(),
      loadRecentCommands()
    ])
  }
})

onUnmounted(() => {
  stopCommandPoll()
})
</script>

<style scoped>
.q-page {
  min-height: calc(100vh - 150px);
}

.q-field {
  margin-bottom: 16px;
}
</style>
