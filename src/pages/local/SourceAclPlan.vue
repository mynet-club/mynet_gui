<template>
  <q-expansion-item
    class="source-plan q-mb-md"
    icon="alt_route"
    label="来源访问控制（ACL） · 匹配说明"
    caption="适用于 Linux / OpenWrt 网关的 IPv4 转发。示例不会写入配置。"
  >
    <div class="q-px-md q-pb-md">
      <p>
        网关先判断流量来自谁，再按该来源的策略处理目标。目标沿用现有区域、名单和域名规则。
        网关自身和 PC 本机流量不参与匹配。「加速设备与 ACL」仍负责决定哪些节点有权使用加速设备。
      </p>
      <h3>来源条件如何组合</h3>
      <p>
        同一字段的多个值满足任意一个即可，不同字段需要同时满足。多个条件组之间满足任意一组即可。
        IP 和网段属于同一地址字段。空条件不代表所有设备，全部 LAN 来源需要显式选择。
      </p>
      <p>
        规则从上到下匹配，首条命中即停止。未命中任何来源时沿用全局策略。
        MAC 仅限同一二层网络。节点 ID 按隧道入口和当前节点地址匹配，不用于身份认证。找不到唯一地址时拒绝应用。
      </p>
      <div class="source-plan__example">
        <strong>示例 · 哪些设备会命中这条白名单规则？</strong>
        <p class="q-mt-sm">
          A 组要求来源属于 <code>192.168.10.0/24</code>，且 MAC 是办公电脑或平板的地址。
          B 组只要求来源是MyNet 节点「工作手机」。
        </p>
        <div class="row q-gutter-sm" role="group" aria-label="选择示例来源">
          <q-btn
            v-for="sample in samples" :key="sample.label" type="button"
            dense no-caps color="primary" class="q-px-sm"
            :outline="sample.label !== selected.label"
            :aria-pressed="sample.label === selected.label"
            :label="sample.label" @click="selected = sample"
          />
        </div>
        <div class="q-mt-md" aria-live="polite">{{ selected.result }}</div>
      </div>
      <h3>命中来源后如何处理</h3>
      <dl>
        <template v-for="mode in modes" :key="mode.name">
          <dt>{{ mode.name }}</dt>
          <dd>{{ mode.detail }}</dd>
        </template>
      </dl>
      <p>
        「全量」只覆盖该来源受管的转发流量。网关管理、隧道控制和必要的本地服务保留原有路径。
        全量代理不切换主表默认路由，也不自动开启「全隧道」。
      </p>
      <details>
        <summary>策略路由与启停、刷新</summary>
        <ol>
          <li>启用时先准备专用路由表、加速设备和标记规则。就绪后再在地址转换前的 PREROUTING 入口分类，只给需要代理的流量打标。禁止规则由转发防火墙执行。</li>
          <li>刷新时先校验新规则，再整体切换。只更新目标名单时保留来源顺序。应用失败保留上次有效配置，重复刷新不重复添加规则。</li>
          <li>新连接使用新策略。MyNet 已标记的连接保留原路径，改为禁止时阻断后续匹配包。加速设备异常时需加速的流量不自动改走直连。</li>
          <li>停用来源控制时恢复全局分流。停用代理时先停止打标，再清理 MyNet 管理的规则和专用路由。网关重启或防火墙重载后按已保存状态恢复。</li>
        </ol>
      </details>
    </div>
  </q-expansion-item>
</template>

<script setup lang="ts">
import { ref } from 'vue'

const samples = [
  { label: '办公电脑', result: '192.168.10.21 在指定网段内，MAC 也符合。命中 A 组，按白名单分流。' },
  { label: '访客手机', result: '192.168.10.35 在指定网段内，但 MAC 不符合。继续匹配下一条来源规则。' },
  { label: '工作手机', result: '隧道入口和来源地址符合工作手机的节点记录。命中 B 组，无需匹配 A 组的网段和 MAC。' }
] as const
const selected = ref<(typeof samples)[number]>(samples[0])
const modes = [
  { name: '全量直连', detail: '跳过代理，按正常路由转发。已有防火墙限制仍然有效。' },
  { name: '全量代理', detail: '全部经已授权的加速设备转发。' },
  { name: '白名单', detail: '命中现有目标名单的流量走代理，其余直连。' },
  { name: '黑名单', detail: '命中现有目标名单的流量直连，其余走代理。' },
  { name: '禁止', detail: '阻断该来源的受管转发流量，不回退到直连。' }
]
</script>

<style scoped>
.source-plan { border: 1px solid var(--ui-border); border-radius: 10px; }
.source-plan h3 { font-size: 16px; font-weight: 600; line-height: 1.5; margin: 18px 0 8px; }
.source-plan p, .source-plan li, .source-plan dd { line-height: 1.7; }
.source-plan__example { padding: 16px; border-radius: 8px; background: var(--ui-accent-soft); }
.source-plan dl { display: grid; grid-template-columns: max-content 1fr; gap: 8px 18px; }
.source-plan dt { font-weight: 600; }
.source-plan dd { margin: 0; }
.source-plan summary { cursor: pointer; color: var(--q-primary); }
.source-plan ol { padding-inline-start: 20px; margin-bottom: 0; }
</style>
