import { defineModule } from '../../app/modules/defineModule'
import appbarDefault from '../../components/header/AppBar_Btn/default.vue'

export const helpModule = defineModule({
  id: 'help',
  routes: [
    {
      path: '/help',
      name: 'systemHelp',
      components: {
        default: () => import('../../views/help/SystemDocs.vue'),
        appBarBtn: appbarDefault,
      },
      meta: {
        titleKey: 'routes.systemHelp',
        requiresAuth: true,
        menu: { id: 'system.help', icon: 'mdi-book-open-page-variant-outline', order: 92, section: 'other' },
      },
    },
  ],
  menuItems: [
    { id: 'system.help', label: 'navigation.system.help', icon: 'mdi-book-open-page-variant-outline', route: '/help', order: 92 },
  ],
})
