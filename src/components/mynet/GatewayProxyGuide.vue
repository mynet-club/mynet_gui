<template>
  <details class="gateway-guide">
    <summary>如何用自己的域名反向代理网关？</summary>
    <div class="gateway-guide__body">
      <p>平台公共入口为 <code>gw.mynet.club</code>。每个网络区使用自己的官方回源域名。</p>
      <p v-if="!origin">请先识别网络区，或向管理员确认官方回源地址。</p>
      <template v-else>
        <p>{{ zoneName || '当前网络区' }} 的回源地址为 <code>https://{{ origin }}</code></p>
        <ol>
          <li>将自有域名解析到反代服务器并配置 HTTPS 证书。同一网络区可使用多个入口，无需逐个登记。</li>
          <li>将下方示例放入该域名的 Nginx HTTPS server 块。按系统调整 CA 路径，保留 WebSocket 升级头和 HTTPS 请求参数。</li>
          <li>执行 <code>nginx -t</code>，通过后重载 Nginx。在 MyNet 中填写入口域名。登录按回源 Host 识别租户，请核对网络区名称。</li>
        </ol>
        <div class="row items-center justify-between">
          <strong>{{ zoneName || origin }} · Nginx 示例</strong>
          <q-btn flat dense no-caps color="primary" label="复制配置" @click="copyConfig" />
        </div>
        <pre>{{ snippet }}</pre>
      </template>
      <p>仅使用你信任的反代服务器。它会终止 TLS，可读取转发的 HTTP 内容。</p>
    </div>
  </details>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { copyToClipboard, useQuasar } from 'quasar'

const $q = useQuasar()
const props = defineProps<{ gatewayOrigin?: string | null | undefined; zoneName?: string | null | undefined }>()
const origin = computed(() => {
  const host = props.gatewayOrigin || ''
  return /^gw-[a-z0-9][a-z0-9-]{0,59}\.mynet\.club$/.test(host) ? host : ''
})
const snippet = computed(() => `location = /v1/node/connect {
    proxy_pass https://${origin.value};
    proxy_set_header Host ${origin.value};
    proxy_ssl_server_name on;
    proxy_ssl_name ${origin.value};
    proxy_ssl_verify on;
    proxy_ssl_verify_depth 3;
    proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;

    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_buffering off;
    proxy_read_timeout 3600s;
    proxy_send_timeout 3600s;
}

location = /v1/relay {
    proxy_pass https://${origin.value};
    proxy_set_header Host ${origin.value};
    proxy_ssl_server_name on;
    proxy_ssl_name ${origin.value};
    proxy_ssl_verify on;
    proxy_ssl_verify_depth 3;
    proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_read_timeout 120s;
}`)

async function copyConfig() {
  try {
    await copyToClipboard(snippet.value)
    $q.notify({ type: 'positive', message: '已复制 Nginx 配置' })
  } catch {
    $q.notify({ type: 'warning', message: '请手动选中并复制配置' })
  }
}
</script>

<style scoped>
.gateway-guide { min-width: 0; max-width: 100%; margin-top: 8px; font-size: 13px; line-height: 1.65; }
summary { color: var(--q-primary); cursor: pointer; }
.gateway-guide__body { padding: 10px 0 2px; overflow-wrap: anywhere; }
p { margin: 4px 0; }
ol { margin: 8px 0; padding-left: 20px; }
pre { padding: 12px; overflow: auto; background: #152239; color: #e6efff; border-radius: 8px; font-size: 12px; }
</style>
