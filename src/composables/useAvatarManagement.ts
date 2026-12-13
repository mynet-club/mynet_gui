import { useNotify } from 'src/composables/useNotify'
import { errorMessage } from '../utils/feedback'
import { ref } from 'vue'
import debug from '../utils/debug'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import { apiService } from '../services/api'
import { useAuthStore } from '../stores/auth'

export function useAvatarManagement() {
  const { error: notifyError } = useNotify()
  const $q = useQuasar()
  const { t } = useI18n()
  const authStore = useAuthStore()

  // 加载状态
  const loading = ref({
    avatar: false
  })

  // 文件上传限制
  const MAX_FILE_SIZE = 1024 * 1024 // 1MB
  const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp']

  // 验证文件
  const validateFile = (file: File): boolean => {
    if (file.size > MAX_FILE_SIZE) {
      notifyError(t('user.validation.fileTooLarge'))
      return false
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      notifyError(t('user.validation.invalidFileType'))
      return false
    }

    return true
  }

  // 更改头像
  const changeAvatar = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.onchange = async (event) => {
      const file = (event.target as HTMLInputElement).files?.[0]
      if (file && validateFile(file)) {
        await uploadAvatar(file)
      }
    }
    input.click()
  }

  // 上传头像
  const uploadAvatar = async (file: File) => {
    try {
      loading.value.avatar = true

      // 获取当前用户ID
      const userId = authStore.user?.user_id || authStore.user?.id
      if (!userId) {
        throw new Error('User not authenticated')
      }

      // 调用API上传头像
      const response = await apiService.uploadAvatar(file, String(userId))

      if (response.data.success) {
        debug.log('🔧 [Avatar] Upload response:', response.data)

        $q.notify({
          type: 'positive',
          message: response.data.message || t('user.avatarUpdated')
        })

        return true
      } else {
        throw new Error(response.data.message || t('user.avatarUpdateFailed'))
      }
    } catch (error: any) {
      debug.error('头像上传失败:', error)

      const message = errorMessage(error, t('user.avatarUpdateFailed'))
      notifyError(message)

      return false
    } finally {
      loading.value.avatar = false
    }
  }

  return {
    loading,
    changeAvatar,
    uploadAvatar,
    validateFile
  }
}
