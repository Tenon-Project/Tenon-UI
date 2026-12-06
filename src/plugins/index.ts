/**
 * plugins/index.js
 *
 * Automatically included in `./src/main.js`
 */

import vuetify from './vuetify'
import pinia from './pinia'
import router from '@/app/router'
import i18n from '@/i18n'
import eventBus from 'vue3-eventbus'
import 'viewerjs/dist/viewer.css'
import VueViewer from 'v-viewer'
import type { App } from 'vue'

export function registerPlugins(app: App) {
  app
    .use(vuetify)
    .use(i18n)
    .use(router)
    .use(pinia)
    .use(eventBus)
    .use(VueViewer, {
      defaultOptions: {
        zIndex: 9999, //解决图片放大的层级问题
      }
    })
}
