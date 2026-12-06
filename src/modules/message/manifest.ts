import { defineModule } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const messageModule = defineModule({
  id: 'message',
  routes: [
    {
      path: '/message',
      name: 'message',
      components: {
        default: () => import('../../views/Messages.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.message',
        menu: { id: 'message', icon: 'mdi-bell', order: 80, section: 'other' },
      },
    },
  ],
  menuItems: [
    { id: 'message', label: 'routes.message', icon: 'mdi-bell', route: '/message', order: 80 },
  ],
  permissions: [],
})
