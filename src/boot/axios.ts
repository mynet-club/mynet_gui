import { errorMessage } from '../utils/feedback'
import { boot } from 'quasar/wrappers'
import debug from 'src/utils/debug'

export default boot(({ app }) => {
  // Configure global error handling
  const handleApiError = (error: any) => {
    debug.error('API Error:', error)
    
    if (error?.response?.status === 401) {
      localStorage.removeItem('auth_token')
      localStorage.removeItem('user_info')
      return
    }
    app.config.globalProperties.$showError(errorMessage(error))
  }

  // Mount to global properties
  app.config.globalProperties.$handleApiError = handleApiError
  
  debug.log('🌐 [Boot] Axios configuration initialized')
}) 
