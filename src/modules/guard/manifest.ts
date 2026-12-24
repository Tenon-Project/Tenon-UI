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
      // 完整页深链入口；主侧栏不声明独立菜单，由系统设置中心扫描
      // meta.settingsEmbed 自动生成内嵌分区。
      path: '/guard/settings',
      name: 'guardSettings',
      components: {
        default: () => import('../../views/guard/GuardSettings.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.guardSettings',
        permission: 'guard.policy.manage',
        pass_bind_two_factor: true,
        settingsEmbed: {
          order: 70,
          section: 'host',
          group: 'approval',
          preferred: true,
          titleKey: 'routes.guardSettings',
          permission: 'guard.policy.manage',
          component: () => import('../../views/guard/GuardSettingsEmbed.vue'),
        },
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
  ],
  permissions: ['guard.center.access', 'guard.policy.manage'],
})
