<template>
  <svg
    class="ex-ico"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    v-html="pathMarkup"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'

export type ExtremeIconName =
  | 'plus'
  | 'chevR'
  | 'chevD'
  | 'chevUD'
  | 'copy'
  | 'check'
  | 'x'
  | 'windows' | 'android' | 'cloudHost'
  | 'macMini' | 'mac' | 'imac' | 'tablet' | 'linux' | 'nas' | 'mobile'
  | 'laptop'
  | 'desktop'
  | 'phone'
  | 'server'
  | 'router'
  | 'unknown'
  | 'folder'
  | 'users'
  | 'userPlus'
  | 'devices'
  | 'bolt'
  | 'sparkle'
  | 'download'
  | 'terminal'
  | 'sliders'
  | 'swap'
  | 'logout'
  | 'unlink'
  | 'scan'
  | 'power'
  | 'alert'
  | 'info'
  | 'trash'
  | 'activity'
  | 'send'
  | 'screen'
  | 'external'
  | 'edit'
  | 'bell'
  | 'replace'
  | 'link'
  | 'minus'
  | 'globe'
  | 'shield'
  | 'qr'
  | 'logo'
  | 'refresh'

const ICON_PATHS: Record<ExtremeIconName, string> = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevR: '<path d="m9 6 6 6-6 6"/>',
  chevD: '<path d="m6 9 6 6 6-6"/>',
  chevUD: '<path d="m8 9 4-4 4 4M8 15l4 4 4-4"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  windows: '<path stroke="none" fill="currentColor" d="M2 4l9-1.3V11H2zm11-1.6L22 1v10h-9zM2 13h9v8.3L2 20zm11 0h9v10l-9-1.4z"/>',
  android: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M1.5 17A10.5 10.5 0 0 1 22.5 17ZM7 11a1.2 1.2 0 1 0 .01 0Zm10 0a1.2 1.2 0 1 0 .01 0Z"/><path d="m7 8-2.5-4M17 8l2.5-4"/>',
  cloudHost: '<path d="M4.5 14a4 4 0 0 1 1-7.8A6 6 0 0 1 17 7a4.3 4.3 0 0 1 2.5 7.8" fill="currentColor" fill-opacity=".12"/><rect x="5" y="13.5" width="14" height="7" rx="2"/><path d="M8 17h.2m3 0h4.8"/>',
  macMini: '<path fill="currentColor" fill-opacity=".12" d="M3.5 6.8Q4.1 5 6 5h12q1.9 0 2.5 1.8L22 13H2Z"/><rect x="2" y="13" width="20" height="6" rx="2"/><path d="M5.7 16h1m2 0h1m8.3 0h.1M11 9h2"/>',
  laptop: '<rect x="3.5" y="4.5" width="17" height="12.5" rx="1.9" fill="currentColor" fill-opacity=".09"/><path d="M10.8 5.4h2.4M1.5 17h21l-1.7 2H3.2z"/><path stroke-width="1.1" d="m6.5 13 3.5-3.5"/>',
  mac: '<path fill="currentColor" stroke="none" d="M17.1 12.7c0-2 1.1-3.5 2.7-4.4C18.5 6.6 17 6 15.4 6c-1.4 0-2.7.9-3.5.9-.9 0-2.1-.8-3.3-.8C5.4 6.1 3 8.8 3 12.4c0 2.7 1.3 5.6 2.8 7.5 1.1 1.4 2 2.1 3.1 2.1 1.2 0 2-.8 3.5-.8s2.1.8 3.5.8c1.3 0 2.3-1.2 3.1-2.4.7-1 1.3-2.1 1.6-3.2-2.1-.9-3.5-2.1-3.5-3.7ZM16 1c-2.7.3-4.6 2.1-4.6 4.7C14 5.8 16 3.6 16 1Z"/>',
  imac: '<rect x="2" y="3" width="20" height="14.5" rx="2"/><path d="M2 14h20M11 18l-1 3h4l-1-3M8 21h8"/>',
  tablet: '<rect x="4" y="2" width="16" height="20" rx="2.8"/><path d="M10 19.2h4"/>',
  mobile: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 19h2"/>',
  nas: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 7v10m4-10v10m5-9h1m-1 4h1"/>',
  linux: '<rect x="2" y="3.5" width="20" height="17" rx="3" fill="currentColor" fill-opacity=".08"/><path d="m6 9 3 3-3 3m6 0h5"/>',
  desktop: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  phone: '<rect x="6" y="1.8" width="12" height="20.4" rx="3.2" fill="currentColor" fill-opacity=".08"/><path d="M11 4.5h2m-3 15h4"/>',
  server: '<rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/><path d="M8 7.5h.01M8 16.5h.01"/>',
  router: '<path d="M4 14V6m16 8V6M8 6a6 6 0 0 1 8 0m-6 3a3 3 0 0 1 4 0"/><rect x="2" y="14" width="20" height="6" rx="2"/><path d="M6 17h.1m3 0h.1m5 0H18"/>',
  unknown: '<rect x="3" y="4" width="18" height="14" rx="3"/><path d="M9 21h6M10 9a2.1 2.1 0 1 1 3.4 1.65Q12 11.5 12 12m0 2.5h.01"/>',
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6 6 0 0 1 3.5 5.8"/>',
  userPlus: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6"/>',
  devices: '<rect x="2" y="5" width="13" height="10" rx="2"/><rect x="15" y="9" width="7" height="11" rx="2"/><path d="M6 19h5"/>',
  bolt: '<path d="M13 2.5 4.5 13.5h6.5l-1 8 8.5-11h-6.5z"/>',
  sparkle: '<path d="M12 3.5l1.9 5 5 1.9-5 1.9-1.9 5-1.9-5-5-1.9 5-1.9z"/><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7.5 9.5l3 2.5-3 2.5M13 15h4"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  swap: '<path d="M7 7h12l-3.5-3.5M17 17H5l3.5 3.5"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>',
  unlink: '<path d="M18.8 13.4 20 12.2a4 4 0 0 0-5.7-5.7L13 7.8M5.2 10.6 4 11.8a4 4 0 0 0 5.7 5.7L11 16.2M8 3v2M3 8h2M16 21v-2M21 16h-2"/>',
  scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M4 12h16"/>',
  power: '<path d="M12 3.5v8M6.6 7a7.5 7.5 0 1 0 10.8 0"/>',
  alert: '<path d="M10.3 4.2 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z"/><path d="M12 10v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5"/>',
  activity: '<path d="M3 12h4l3 7 4-14 3 7h4"/>',
  send: '<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>',
  screen: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M9 21h6M12 17v4M9.5 11 12 8.5l2.5 2.5M12 8.5v5"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 21h4"/>',
  replace: '<path d="M4 9a8 8 0 0 1 14.5-3.5L20 7M20 3v4h-4M20 15a8 8 0 0 1-14.5 3.5L4 17M4 21v-4h4"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  minus: '<path d="M5 12h14"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>',
  qr: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.5"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.5"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.5"/><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM14 20.5h.01M20.5 14h.01"/>',
  logo: '<circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="6" r="2.4"/><circle cx="18" cy="18" r="2.4"/><path d="M8.2 11l7.6-4M8.2 13l7.6 4"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6L20 8.5"/><path d="M20 4v4.5h-4.5"/>',
}

const props = withDefaults(
  defineProps<{
    name: ExtremeIconName
    size?: number
    strokeWidth?: number
  }>(),
  {
    size: 18,
    strokeWidth: 1.9,
  },
)

const pathMarkup = computed(() => ICON_PATHS[props.name] || '')
</script>
