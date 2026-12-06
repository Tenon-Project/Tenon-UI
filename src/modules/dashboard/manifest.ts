import { defineModule } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const dashboardModule = defineModule({
  id: 'dashboard',
  routes: [
    {
      path: '/',
      name: 'dashboard',
      components: {
        default: () => import('../../views/Dashboard.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.dashboard',
        menu: { id: 'dashboard', icon: 'mdi-view-dashboard', order: 1, section: 'main' },
      },
    },
  ],
  menuItems: [
    { id: 'dashboard', label: 'navigation.main.dashboard', icon: 'mdi-view-dashboard', route: '/', order: 1 },
  ],
  permissions: [],
})
