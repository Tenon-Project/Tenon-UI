/**
 * main.js
 *
 * Bootstraps Vuetify and other plugins then mounts the App`
 */

import {registerPlugins} from '@/plugins'
import {permissionDirective} from '@/app/directives/permission'

import App from './App.vue'
import '@/styles/theme.scss'
import '@/styles/motion.scss'
import '@/styles/surfaces.scss'
import '@/styles/dashboard-modules.scss'
import { initMotionPreference } from '@/shared/motion/preference'

import {createApp, watch} from 'vue'
import {useUserStore} from "@/store/userInfo";
import {useWebsiteSettingStore} from "@/store/webSiteSetting";
import { externalAuthenticationRevision, tokenStorage } from "@/shared/auth/tokenStorage";

const app = createApp(App)
initMotionPreference()

registerPlugins(app)
app.directive('permission', permissionDirective)

const userStore = useUserStore()
const web_config = useWebsiteSettingStore()

app.config.globalProperties.$user = userStore
app.config.globalProperties.$web_config = web_config
app.config.globalProperties.$default_title = "Tenon"

watch(externalAuthenticationRevision, () => {
  if (!userStore.init && !userStore.id) return
  // Reset account-specific state before loading the same URL in a new session.
  userStore.$reset()
  window.location.reload()
}, { flush: 'sync' })

void tokenStorage.resumeSharedSession().then(() => {
  if (tokenStorage.getAccess()) return userStore.getUserInfo()
}).catch((error) => console.error('Failed to initialize user info:', error))
web_config.updateServerConfig(true).then(() => {
  if (web_config.serverConfig.init && web_config.serverConfig.webSite_name) {
    app.config.globalProperties.$default_title = web_config.serverConfig.webSite_name
  }
}).catch((error) => {
  console.error('Failed to initialize server config:', error)
})

app.mount('#app')

export default app
