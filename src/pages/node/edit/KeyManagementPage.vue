<template>
  <div class="key-management-page q-pa-md">
    <div class="text-h6 q-mb-sm">{{ $t('nodes.edit.keys.title') }}</div>

    <q-banner rounded class="bg-blue-1 text-blue-10 q-mb-md">
      <template #avatar>
        <q-icon name="shield" color="primary" />
      </template>
      <div class="text-body2">
        <strong>安全红线：私钥一律在本机生成与保管，永不上传云端。</strong>
        云端仅保存与交换节点<strong>公钥</strong>用于对端身份验证。推荐使用本机客户端「节点配置 → 密钥工具」或一次性装机 Token 自动生成密钥并同步公钥；如需手动维护，请在下方仅上传本机公钥。
      </div>
      <template v-if="localMode" #action>
        <q-btn flat color="primary" label="前往本机密钥工具" @click="goLocalKeys" />
      </template>
    </q-banner>

    <div class="row q-gutter-md">
      <!-- 左侧：公钥列表 -->
      <div class="col-12 col-md-5">
        <q-card>
          <q-card-section>
            <div class="text-h6 q-mb-md">{{ $t('nodes.edit.keys.keyList') }}</div>

            <q-skeleton-loader v-if="loading" type="QCard" />
            <div v-else>
              <q-list separator>
                <q-item
                  v-for="key in keys"
                  :key="key.id"
                  clickable
                  @click="selectKey(key)"
                  :class="{ 'bg-blue-1': selectedKey?.id === key.id }"
                >
                  <q-item-section avatar>
                    <q-avatar
                      :icon="getKeyTypeIcon(key.key_type)"
                      :color="getKeyTypeColor(key.key_type)"
                      text-color="white"
                    />
                  </q-item-section>

                  <q-item-section>
                    <q-item-label>{{ key.id }}</q-item-label>
                    <q-item-label caption>
                      {{ key.key_type }} | {{ formatDate(key.created_at) }}
                    </q-item-label>
                  </q-item-section>

                  <q-item-section side>
                    <q-chip
                      :color="getStatusColor(key.is_active)"
                      text-color="white"
                      size="sm"
                    >
                      {{ getStatusText(key.is_active) }}
                    </q-chip>
                  </q-item-section>
                </q-item>
              </q-list>

              <div v-if="keys.length === 0" class="text-center text-grey-6 q-pa-md">
                暂无已登记公钥，请在本机生成密钥后同步或点击下方上传公钥。
              </div>
            </div>
          </q-card-section>

          <q-card-actions>
            <q-btn
              color="primary"
              @click="handleUploadOrUpdateKey"
              :disable="loading"
            >
              <q-icon :name="hasKeys ? 'update' : 'upload'" class="q-mr-sm" />
              {{ hasKeys ? '替换公钥' : '上传公钥' }}
            </q-btn>

            <q-btn
              color="secondary"
              outline
              @click="refreshKeys"
              :disable="loading"
            >
              <q-icon name="refresh" class="q-mr-sm" />
              {{ $t('common.refresh') }}
            </q-btn>
          </q-card-actions>
        </q-card>
      </div>

      <!-- 右侧：公钥详情 -->
      <div class="col-12 col-md-6">
        <q-card>
          <q-card-section>
            <div class="text-h6 q-mb-md">{{ $t('nodes.edit.keys.keyDetails') }}</div>

            <div v-if="selectedKey" class="q-gutter-md">
              <q-field :label="$t('nodes.edit.keys.keyId')" stack-label>
                <template #control>
                  <div class="self-center full-width no-outline">
                    {{ selectedKey.id }}
                  </div>
                </template>
              </q-field>

              <q-field :label="$t('nodes.edit.keys.keyType')" stack-label>
                <template #control>
                  <div class="self-center full-width no-outline">
                    {{ selectedKey.key_type }}
                  </div>
                </template>
              </q-field>

              <q-field :label="$t('nodes.edit.keys.publicKey')" stack-label>
                <template #control>
                  <div class="self-center full-width no-outline">
                    <q-input
                      v-model="selectedKey.public_key"
                      type="textarea"
                      readonly
                      rows="4"
                      outlined
                      class="text-mono"
                    />
                  </div>
                </template>
              </q-field>
            </div>

            <div v-else class="text-center text-grey-6 q-pa-md">
              {{ $t('node.keyManagement.selectKeyToViewDetails') }}
            </div>
          </q-card-section>

          <q-card-actions v-if="selectedKey">
            <q-btn
              color="primary"
              outline
              @click="copyPublicKey"
              :disable="loading"
            >
              <q-icon name="content_copy" class="q-mr-sm" />
              复制公钥
            </q-btn>
            <q-btn
              color="primary"
              outline
              @click="downloadPublicKey"
              :disable="loading"
            >
              <q-icon name="download" class="q-mr-sm" />
              下载公钥
            </q-btn>
          </q-card-actions>
        </q-card>
      </div>
    </div>

    <!-- 上传 / 替换公钥对话框（仅接受公钥，严禁私钥入云） -->
    <q-dialog v-model="showUploadDialog" persistent>
      <q-card style="min-width: 440px">
        <q-card-section>
          <div class="text-h6">
            {{ isUpdateMode ? '替换节点公钥' : '上传节点公钥' }}
          </div>
          <div class="text-caption text-grey-7 q-mt-xs">
            请仅粘贴本机生成的公钥（GNB/Ed25519 为 64 位十六进制；WireGuard 为 44 字符 Base64）。切勿粘贴私钥。
          </div>
        </q-card-section>

        <q-card-section>
          <q-form class="q-gutter-md">
            <q-input
              v-model="publicKeyInput"
              label="节点公钥"
              :placeholder="$t('node.keyManagement.publicKeyContent')"
              type="textarea"
              rows="4"
              outlined
              class="text-mono"
              required
              :rules="[val => !!val?.trim() || $t('node.keyManagement.publicKeyRequired')]"
            />
          </q-form>
        </q-card-section>

        <q-card-actions align="right">
          <q-btn flat :label="$t('common.cancel')" @click="showUploadDialog = false" />
          <q-btn
            color="primary"
            :label="isUpdateMode ? '确认替换公钥' : '保存公钥'"
            @click="submitPublicKey"
            :loading="creating"
            :disable="!publicKeyInput.trim()"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <!-- 替换公钥风险警告对话框 -->
    <q-dialog v-model="showRiskWarningDialog" persistent>
      <q-card style="min-width: 480px">
        <q-card-section>
          <div class="row items-center q-mb-md">
            <q-avatar icon="warning" color="negative" text-color="white" />
            <div class="text-h6 q-ml-sm">替换公钥风险提示</div>
          </div>

          <div class="text-body2 q-mb-sm">
            替换云端公钥后，系统会自动向所有对端重发拓扑配置：
          </div>
          <ul class="q-pl-md text-body2">
            <li>若本机私钥与新公钥不匹配，节点将暂时无法建立隧道；</li>
            <li>请确保已在本机「节点配置 → 密钥工具」生成或写入对应的私钥。</li>
          </ul>
        </q-card-section>

        <q-card-actions align="right">
          <q-btn flat label="取消" @click="showRiskWarningDialog = false" />
          <q-btn
            color="negative"
            label="我了解风险，继续替换"
            @click="proceedWithKeyUpdate"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { errorMessage as displayError, feedback } from 'src/utils/feedback'
import { ref, computed, onMounted, inject, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useNodeKeys, useNotify } from '../../../composables'
import { NodeKey, KeyType } from '../../../types/nodeKeys'
import { isLocalMode } from '../../../config/localMode'

const route = useRoute()
const router = useRouter()
const { success: notifySuccess, error: notifyError } = useNotify()

const nodeId = computed(() => route.params.id as string)
const localMode = computed(() => isLocalMode())
const injectedNodeData = inject<any>('nodeData', null)

const {
  keys,
  loading,
  loadKeys,
  uploadKeyPair
} = useNodeKeys(nodeId.value)

if (injectedNodeData?.refreshVersion) {
  watch(injectedNodeData.refreshVersion, () => {
    if (nodeId.value) {
      loadKeys(nodeId.value)
    }
  })
}

const selectedKey = ref<NodeKey | null>(null)
const showUploadDialog = ref(false)
const showRiskWarningDialog = ref(false)
const creating = ref(false)
const isUpdateMode = ref(false)
const publicKeyInput = ref('')

const hasKeys = computed(() => keys.value && keys.value.length > 0)

watch(keys, (list) => {
  if (list.length > 0 && !selectedKey.value) {
    selectedKey.value = list[0] ?? null
  } else if (list.length === 0) {
    selectedKey.value = null
  }
})

const getKeyTypeIcon = (type: KeyType) => {
  switch (type) {
    case 'ed25519': return 'security'
    case 'wireguard': return 'vpn_key'
    case 'gnb': return 'key'
    default: return 'key'
  }
}

const getKeyTypeColor = (type: KeyType) => {
  switch (type) {
    case 'ed25519': return 'green'
    case 'wireguard': return 'blue'
    case 'gnb': return 'purple'
    default: return 'grey'
  }
}

const getStatusColor = (isActive?: boolean) => (isActive ? 'positive' : 'grey')
const getStatusText = (isActive?: boolean) => (isActive ? '活跃' : '未激活')
const formatDate = (dateString: string) => new Date(dateString).toLocaleString('zh-CN')

const selectKey = (key: NodeKey) => {
  selectedKey.value = key
}

const refreshKeys = async () => {
  await loadKeys(nodeId.value)
}

const goLocalKeys = () => {
  router.push('/local/node').catch(() => undefined)
}

const handleUploadOrUpdateKey = () => {
  if (hasKeys.value) {
    isUpdateMode.value = true
    showRiskWarningDialog.value = true
  } else {
    isUpdateMode.value = false
    showUploadDialog.value = true
  }
}

const proceedWithKeyUpdate = () => {
  showRiskWarningDialog.value = false
  showUploadDialog.value = true
}

const submitPublicKey = async () => {
  const pub = publicKeyInput.value.trim()
  if (!pub) return

  try {
    creating.value = true
    const nodeVpnType = injectedNodeData?.node?.value?.vpn_type
    const primaryType = Array.isArray(nodeVpnType) ? nodeVpnType[0] : nodeVpnType
    const keyType: KeyType = primaryType === 'wireguard' ? 'wireguard' : 'ed25519'
    const uploaded = await uploadKeyPair({
      public_key: pub,
      key_type: keyType,
      force_regenerate: isUpdateMode.value
    })
    if (!uploaded) return

    if (injectedNodeData?.loadNode && nodeId.value) {
      await injectedNodeData.loadNode(nodeId.value, true)
    }

    showUploadDialog.value = false
    publicKeyInput.value = ''
    isUpdateMode.value = false
  } catch (error: any) {
    const errorMsg = displayError(error, feedback('upload'))
    notifyError(errorMsg)
  } finally {
    creating.value = false
  }
}

const copyPublicKey = async () => {
  if (!selectedKey.value?.public_key) return
  try {
    await navigator.clipboard.writeText(selectedKey.value.public_key)
    notifySuccess('已复制公钥')
  } catch {
    notifyError('复制公钥失败')
  }
}

const downloadPublicKey = () => {
  if (!selectedKey.value) return
  const filename = `${selectedKey.value.id}_public.txt`
  const blob = new Blob([selectedKey.value.public_key], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

onMounted(async () => {
  if (nodeId.value) {
    await loadKeys(nodeId.value)
  }
})
</script>

<style scoped>
.key-management-page {
  max-width: 1200px;
  margin: 0 auto;
}

.text-mono {
  font-family: 'Courier New', monospace;
}
</style>
