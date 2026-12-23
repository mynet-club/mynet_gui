<template>
  <q-card class="auth-card">
    <!-- Logo区域（仅窄屏单栏显示，宽屏左侧已有品牌区） -->
    <div class="auth-logo">
      <img :src="iconUrl" alt="MyNet" class="logo-icon" />
      <div class="logo-text">MyNet</div>
      <div class="logo-tagline">{{ $t('app.tagline') }}</div>
    </div>

    <q-card-section class="auth-header">
      <div class="auth-title">{{ $t('auth.loginTitle') }}</div>
      <div class="auth-subtitle">{{ $t('auth.loginSubtitle') }}</div>
    </q-card-section>

    <q-card-section>
      <q-form @submit="!oauthBusy && login()" class="auth-form">
        <!-- 错误提示区域 -->
        <q-banner
          v-if="loginError"
          class="text-white bg-negative q-mb-sm"
          dense
          rounded
          inline-actions
        >
          <template v-slot:avatar>
            <q-icon name="warning" />
          </template>
          {{ loginError }}
          <template v-slot:action>
            <q-btn
              flat
              dense
              icon="close"
              @click="clearError"
              color="white"
            />
          </template>
        </q-banner>

        <!-- 当前网络区：单行紧凑栏，避免 banner 换行错位与概念混用 -->
        <div
          v-if="zoneName"
          class="zone-bar row items-center justify-between no-wrap q-mb-md"
          :class="isDefaultZone ? 'zone-bar--default' : 'zone-bar--custom'"
        >
          <div class="row items-center no-wrap zone-bar__left">
            <q-icon name="public" size="16px" class="q-mr-xs shrink-0" :color="isDefaultZone ? 'grey-7' : 'primary'" />
            <span class="zone-bar__name ellipsis">网络区：{{ zoneName }}</span>
            <span v-if="zoneGatewayHost" class="zone-bar__host ellipsis">{{ zoneGatewayHost }}</span>
          </div>
          <q-btn
            flat
            dense
            no-caps
            size="sm"
            color="primary"
            class="zone-bar__btn shrink-0"
            :label="showManualZoneInput ? '取消' : '切换'"
            @click="toggleManualZone"
          />
        </div>
        <div
          v-else-if="zoneContextLoading"
          class="zone-bar zone-bar--default row items-center no-wrap q-mb-sm"
        >
          <q-spinner size="14px" color="grey-6" class="q-mr-xs" />
          <span class="text-caption text-grey-6">正在识别网络区…</span>
        </div>

        <!-- 切换网络区或未自动识别时：支持即时识别预览 -->
        <div v-if="showManualZoneInput || (!zoneContextLoading && !zoneContext?.resolved)" class="q-mb-sm">
          <div class="row items-start no-wrap q-gutter-xs">
            <q-input
              v-model="loginForm.zone"
              dense
              outlined
              class="col"
              placeholder="输入网络区域名（如 team.mynet.club）"
              :error="Boolean(zoneResolveError)"
              :error-message="zoneResolveError || undefined"
              :disable="zoneContextLoading"
              @update:model-value="zoneResolveError = null"
              @keydown.enter.prevent="onApplyZone"
            >
              <template v-slot:prepend>
                <q-icon name="public" color="grey-6" size="16px" />
              </template>
            </q-input>
            <q-btn
              outline
              color="primary"
              label="识别"
              class="zone-apply-btn shrink-0"
              :loading="zoneContextLoading"
              :disable="!loginForm.zone.trim()"
              @click="onApplyZone"
            />
          </div>
          <GatewayProxyGuide :gateway-origin="zoneContext?.gateway_origin" :zone-name="zoneContext?.name" />
          <div v-if="!zoneResolveError" class="text-caption text-grey-6 q-mt-xs">
            平台默认入口 {{ zoneContext?.default_gateway?.host || 'gw.mynet.club' }}。输入网络区域名后点击「识别」
          </div>
        </div>

        <q-input
          v-model="loginForm.email"
          :placeholder="$t('auth.email')"
          type="email"
          outlined
          class="form-field"
          :rules="[val => !!val || $t('auth.emailRequired')]"
        />

        <q-input
          v-model="loginForm.password"
          :placeholder="$t('auth.password')"
          type="password"
          outlined
          class="form-field"
          :rules="[val => !!val || $t('auth.passwordRequired')]"
        />

        <div class="form-actions">
          <q-checkbox v-model="loginForm.rememberMe" :label="$t('auth.rememberMe')" />
          <q-btn
            flat
            dense
            :label="$t('auth.forgotPassword')"
            color="primary"
            to="/auth/forgot-password"
          />
        </div>

        <q-btn
          type="submit"
          color="primary"
          :label="$t('auth.loginButton')"
          class="submit-btn"
          :loading="isLoading"
          :disable="oauthBusy"
        />
      </q-form>
      <DesktopOAuth
        v-if="!showManualZoneInput && zoneContext?.resolved"
        :tenant="String(zoneContext.tenant_id || '')"
        :disabled="isLoading"
        @busy="oauthBusy = $event"
        @success="onOAuthSuccess"
      />
    </q-card-section>

    <q-card-section class="auth-footer">
      <div class="text-caption">
        {{ $t('auth.noAccount') }}
        <q-btn
          flat
          dense
          :label="$t('auth.registerLink')"
          color="primary"
          to="/auth/register"
        />
      </div>
    </q-card-section>
  </q-card>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { resolveInternalRedirect } from '../../utils/callbackGuard'
import DesktopOAuth from './DesktopOAuth.vue'
import GatewayProxyGuide from 'src/components/mynet/GatewayProxyGuide.vue'
// 图标跟着 publicPath 走 —— 收进 /gui/ 后写死 /icons/ 会 404
const oauthBusy = ref(false)
const router = useRouter()
const route = useRoute()
const onOAuthSuccess = () => router.push(resolveInternalRedirect(route.query.redirect) ?? '/cloud/nodes')
const iconUrl = (import.meta.env.BASE_URL || '/') + 'icons/icon.png'
import { useAuth } from '../../composables/useAuth'

const {
  loginForm,
  isLoading,
  loginError,
  zoneContext,
  zoneContextLoading,
  zoneResolveError,
  showManualZoneInput,
  zoneName,
  zoneGatewayHost,
  isDefaultZone,
  applyManualZone,
  login,
  clearError
} = useAuth()

const toggleManualZone = () => {
  zoneResolveError.value = null
  showManualZoneInput.value = !showManualZoneInput.value
  if (!showManualZoneInput.value) {
    loginForm.zone = ''
  } else if (!loginForm.zone) {
    loginForm.zone = zoneContext.value?.gateway_host || zoneContext.value?.default_gateway?.host || 'gw.mynet.club'
  }
}

const onApplyZone = async () => {
  await applyManualZone()
}
</script>

<style lang="scss" scoped>
@import '../../styles/auth.scss';

.zone-bar {
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 13px;
  line-height: 1.3;
  user-select: none;
  gap: 8px;

  &--default {
    background: #f5f7fa;
    border: 1px solid #e6e9ef;
    color: #3d4757;
  }

  &--custom {
    background: #eef6ff;
    border: 1px solid #cce2ff;
    color: #1664d9;
  }

  &__left {
    min-width: 0;
    gap: 6px;
  }

  &__name {
    font-weight: 500;
  }

  &__host {
    font-size: 12px;
    opacity: 0.72;
  }

  &__btn {
    font-size: 12px;
    padding: 0 6px;
    min-height: 24px;
  }
}

.zone-apply-btn {
  height: 40px;
  padding: 0 12px;
}
</style>
