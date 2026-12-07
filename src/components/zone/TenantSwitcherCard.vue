<template>
  <div class="tenant-switcher-wrap">
    <button
      type="button"
      class="tenant-switcher-card"
      :disabled="loading"
      :aria-label="$t('zones.switchZone')"
    >
      <span class="tenant-avatar">{{ tenantInitial }}</span>
      <span class="tenant-meta">
        <span class="tenant-name ellipsis">{{ currentTenant?.name || $t('zones.selectZone') }}</span>
        <span class="tenant-sub ellipsis">{{ tenantSubtitle }}</span>
      </span>
      <q-icon name="unfold_more" size="18px" class="tenant-chevron" />

      <q-menu
        fit
        anchor="bottom left"
        self="top left"
        :offset="[0, 6]"
        class="tenant-switcher-menu"
      >
        <q-list dense style="min-width: 224px; padding: 6px;">
          <q-item-label header class="menu-header">
            切换网络区
          </q-item-label>

          <q-item
            v-for="tenant in availableTenants"
            :key="tenant.tenant_id"
            clickable
            v-close-popup
            class="tenant-option"
            :class="{ 'tenant-option--active': tenant.tenant_id === currentTenant?.tenant_id }"
            @click="handleSwitch(tenant.tenant_id)"
          >
            <q-item-section avatar style="min-width: 34px">
              <span class="tenant-avatar tenant-avatar--sm">
                {{ getInitial(tenant.name) }}
              </span>
            </q-item-section>
            <q-item-section>
              <q-item-label class="text-weight-medium ellipsis">{{ tenant.name }}</q-item-label>
              <q-item-label caption class="ellipsis">
                {{ tenant.gateway_domain || tenant.slug || `ID ${tenant.tenant_id}` }}
              </q-item-label>
            </q-item-section>
            <q-item-section side>
              <q-icon
                v-if="tenant.tenant_id === currentTenant?.tenant_id"
                name="check"
                color="primary"
                size="16px"
              />
            </q-item-section>
          </q-item>

          <q-item v-if="availableTenants.length === 0" class="text-grey-6">
            <q-item-section>暂无可用网络区</q-item-section>
          </q-item>

          <q-separator class="q-my-xs" />

          <q-item clickable v-close-popup class="tenant-option" @click="router.push('/cloud/tenants')">
            <q-item-section avatar style="min-width: 34px">
              <q-icon name="tune" size="17px" color="grey-7" />
            </q-item-section>
            <q-item-section>
              <q-item-label class="text-caption text-weight-medium">查看全部网络区</q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useTenants } from '../../composables/useTenants'
import { useZoneWorkspaceStore } from '../../stores/zoneWorkspace'

const router = useRouter()
const { loading, currentTenant, availableTenants, switchTenant } = useTenants()
const zoneWorkspaceStore = useZoneWorkspaceStore()

function getInitial(name?: string): string {
  const clean = (name || '').trim()
  if (!clean) return 'M'
  return clean.slice(0, 1).toUpperCase()
}

const tenantInitial = computed(() => getInitial(currentTenant.value?.name))

const tenantSubtitle = computed(() => {
  const t = currentTenant.value
  if (!t) return '请选择网络区'
  return t.gateway_domain || t.slug || `ID ${t.tenant_id}`
})

async function handleSwitch(tenantId: number) {
  if (currentTenant.value?.tenant_id === tenantId) return
  const switched = await switchTenant(tenantId)
  if (switched) {
    await zoneWorkspaceStore.refreshSummary(true)
  }
}
</script>

<style lang="scss" scoped>
.tenant-switcher-wrap {
  padding: 12px 12px 6px;
}

.tenant-switcher-card {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 12px;
  background: var(--cloud-surface, #ffffff);
  border: 1px solid var(--cloud-border, #e2e8f0);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease;

  &:hover {
    border-color: #93c5fd;
    box-shadow: 0 2px 8px rgba(37, 99, 235, 0.08);
  }

  &:disabled {
    opacity: 0.65;
    cursor: wait;
  }
}

.tenant-avatar {
  width: 30px;
  height: 30px;
  border-radius: 999px;
  background: linear-gradient(135deg, #2563eb, #1d4ed8);
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  &--sm {
    width: 24px;
    height: 24px;
    font-size: 11px;
  }
}

.tenant-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}

.tenant-name {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--cloud-text, #0f172a);
}

.tenant-sub {
  font-size: 11px;
  color: var(--cloud-text-muted, #64748b);
  margin-top: 1px;
}

.tenant-chevron {
  color: var(--cloud-text-muted, #64748b);
  flex-shrink: 0;
}

.menu-header {
  font-size: 11px;
  font-weight: 600;
  color: var(--cloud-text-muted, #64748b);
  padding: 6px 10px 4px;
}

.tenant-option {
  border-radius: 8px;
  margin-bottom: 2px;

  &--active {
    background: var(--cloud-primary-soft, #eff6ff);
  }
}

.body--dark {
  .tenant-switcher-card {
    background: #0f172a;
    border-color: #1e293b;

    &:hover {
      border-color: #3b82f6;
    }
  }

  .tenant-option--active {
    background: rgba(59, 130, 246, 0.16);
  }
}
</style>
