import { defineModule, canAny } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const permissionsModule = defineModule({
  id: 'permissions',
  routes: [
    {
      path: '/admin/permission',
      name: 'permissionManagement',
      components: {
        default: () => import('../../views/admin/Permission.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.permissionManagement',
        permission: 'permission.manage',
        menu: { id: 'admin.permissions', icon: 'mdi-shield-key', order: 91, section: 'system' },
      },
    },
  ],
  menuItems: [
    { id: 'admin.permissions', label: 'navigation.system.permissions', icon: 'mdi-shield-key', route: '/admin/permission', permission: 'permission.manage', order: 91 },
  ],
  permissions: ['permission.manage'],
})
