<template>
  <div id="q-app">
    <router-view />
    <RequestInbox v-if="isLocalMode()" />
  </div>
</template>

<script setup lang="ts">
import RequestInbox from './components/social/RequestInbox.vue'
import { isLocalMode } from './config/localMode'
</script>
