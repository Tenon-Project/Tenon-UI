import { defineModule } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const settingsModule = defineModule({
  id: 'settings',
  routes: [
    {
      path: '/admin/settings',
      name: 'settings',
      components: {
        default: () => import('../../views/admin/Config.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.settings',
        permission: 'setting.manage',
        pass_bind_two_factor: true,
        menu: { id: 'admin.settings', icon: 'mdi-cog', order: 95, section: 'system' },
      },
    },
    {
      path: '/admin/settings/environment',
      name: 'settings-environment',
      components: {
        default: () => import('../../components/settings/EnvironmentCheck.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.environment',
        permission: 'setting.manage',
        pass_bind_two_factor: true,
      },
    },
  ],
  menuItems: [
    { id: 'admin.settings', label: 'navigation.system.settings', icon: 'mdi-cog', route: '/admin/settings', permission: 'setting.manage', order: 95 },
    { id: 'admin.settings.environment', label: 'navigation.system.environment', icon: 'mdi-test-tube', route: '/admin/settings/environment', permission: 'setting.manage', order: 96 },
  ],
  permissions: ['setting.manage'],
})
