import { createApp, h } from 'vue'
import { VApp, VMain } from 'vuetify/components'
import NodeTerminal from '@/components/nodeControl/nodeTerminal.vue'
import vuetify from '@/plugins/vuetify'
import pinia from '@/plugins/pinia'
import { i18n } from '@/i18n'

createApp({
  render: () => h(VApp, {}, { default: () => h(VMain, {}, {
    default: () => h(NodeTerminal, {
      node_uuid: '11111111-1111-1111-1111-111111111111',
      online: true,
      os: 'Linux',
    }),
  }) }),
}).use(pinia).use(vuetify).use(i18n).mount('#app')
