<template>
  <section class="ex-card ex-rows" aria-label="好友共享文件夹">
    <div class="ex-row-item">
      <span class="ex-glyph k-folder"><ExtremeIcon name="folder" :size="18" /></span>
      <div class="ex-row-main">
        <div class="ex-row-title">
          <span>共享文件夹</span>
          <span v-if="mounted" class="ex-tag">已挂载</span>
        </div>
        <div class="ex-row-sub">{{ reason || '已向本机共享' }}</div>
      </div>
      <button type="button" class="ex-btn tonal ex-sm" :disabled="busy" @click="emit('refresh')">
        刷新
      </button>
    </div>
    <div v-if="share" class="ex-rows">
      <button
        type="button"
        class="ex-row-item ex-friend-device hoverable"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        <div class="ex-row-main">
          <div class="ex-row-title">
            <span>{{ share.share_name }}</span>
            <span class="ex-tag">SMB</span>
          </div>
          <div class="ex-row-sub">{{ expanded ? '共享详情' : '查看共享详情' }}</div>
        </div>
        <span class="ex-tag">{{ expanded ? '收起' : '展开' }}</span>
      </button>
      <div v-if="expanded" class="q-pa-sm">
        <div class="ex-row-main">
          <div class="ex-row-title">
            <span>{{ share.share_name }}</span>
            <span class="ex-tag">SMB</span>
          </div>
          <div class="ex-row-sub">本机：{{ localName }}</div>
          <div class="ex-row-sub">对方：{{ peer.name }}（{{ peer.vip }}）</div>
          <p class="ex-hint">通过 SMB 在访达或系统文件管理器中浏览文件。</p>
        </div>
        <div class="ex-row-item">
          <button type="button" class="ex-btn ex-sm" :disabled="busy || !enabled" @click="emit('open')">
            {{ mounted ? '打开目录' : '挂载并打开' }}
          </button>
          <button
            v-if="mounted"
            type="button"
            class="ex-btn tonal ex-sm"
            :disabled="busy"
            @click="emit('eject')"
          >
            推出
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import ExtremeIcon from './ExtremeIcon.vue'
import type { ExtremeDevice } from './extremePresets'
defineProps<{
  peer: ExtremeDevice
  localName: string
  share: { share_name: string } | undefined
  mounted: boolean
  busy: boolean
  enabled: boolean
  reason: string
}>()
const emit = defineEmits<{ refresh: []; open: []; eject: [] }>()
const expanded = ref(false)
</script>
