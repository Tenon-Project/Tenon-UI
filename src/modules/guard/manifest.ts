import { defineModule } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const guardModule = defineModule({
  id: 'guard',
  routes: [
    {
      path: '/guard',
      name: 'guardCenter',
      components: {
        default: () => import('../../views/guard/GuardCenter.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.guardCenter',
        permission: 'guard.center.access',
        menu: { id: 'system.guard', icon: 'mdi-shield-check-outline', order: 92, section: 'system' },
      },
    },
    {
      path: '/guard/settings',
      name: 'guardSettings',
      components: {
        default: () => import('../../views/guard/GuardSettings.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.guardSettings',
        permission: 'guard.policy.manage',
        menu: { id: 'system.guard.settings', icon: 'mdi-shield-edit-outline', order: 93, section: 'system' },
      },
    },
    {
      path: '/guard/act/:ticket',
      name: 'guardOfflineConfirm',
      components: {
        default: () => import('../../views/guard/GuardOfflineConfirm.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.guardOfflineConfirm',
        permission: 'guard.center.access',
      },
    },
  ],
  menuItems: [
    {
      id: 'system.guard',
      label: 'navigation.system.guard',
      icon: 'mdi-shield-check-outline',
      route: '/guard',
      permission: 'guard.center.access',
      order: 92,
    },
    {
      id: 'system.guard.settings',
      label: 'navigation.system.guardSettings',
      icon: 'mdi-shield-edit-outline',
      route: '/guard/settings',
      permission: 'guard.policy.manage',
      order: 93,
    },
  ],
  permissions: ['guard.center.access', 'guard.policy.manage'],
})
