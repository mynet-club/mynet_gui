<template>
  <div class="extreme-shell">
    <div class="extreme-body">
      <router-view />
    </div>
    <ScopedByokAssistant v-model="showLocalAi" ui-mode="lite" />
  </div>
</template>

<script setup lang="ts">
import { useAssistantDrawer } from '../services/ai/assistantSessionController'
import ScopedByokAssistant from '../components/ai/ScopedByokAssistant.vue'

const showLocalAi = useAssistantDrawer('byo')
</script>

<style scoped>
.extreme-shell {
  height: 100vh;
  width: 100vw;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.extreme-body {
  flex: 1;
  min-height: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
</style>
