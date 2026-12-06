import { defineModule } from '../../app/modules'

export const screenModule = defineModule({
  id: 'screen',
  routes: [
    {
      path: '/screen',
      name: 'screen',
      component: () => import('../../views/Screen.vue'),
      meta: {
        titleKey: 'routes.screen',
        permission: 'screen.read',
        menu: { id: 'screen', icon: 'mdi-monitor-dashboard', order: 5, section: 'main' },
        hide_sidebar: true,
        hide_app_bar: true,
      },
    },
  ],
  menuItems: [
    { id: 'screen', label: 'navigation.main.screen', icon: 'mdi-monitor-dashboard', route: '/screen', permission: 'screen.read', order: 5 },
  ],
  permissions: ['screen.read'],
})
