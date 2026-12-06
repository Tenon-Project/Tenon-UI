import { createApp } from 'vue'
import { createVuetify } from 'vuetify'
import App from '../App.vue'
import { createAppRouter } from './router'

export function createAppInstance() {
  const app = createApp(App)
  const vuetify = createVuetify()
  const router = createAppRouter()

  app.use(vuetify)
  app.use(router)

  return { app, router, vuetify }
}
