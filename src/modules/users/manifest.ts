import { defineModule, canAny } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const usersModule = defineModule({
  id: 'users',
  routes: [
    {
      path: '/admin/users',
      name: 'userManagement',
      components: {
        default: () => import('../../views/admin/User.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.userManagement',
        permission: 'user.manage',
        menu: { id: 'admin.users', icon: 'mdi-account-group', order: 90, section: 'system' },
      },
    },
  ],
  menuItems: [
    { id: 'admin.users', label: 'navigation.system.users', icon: 'mdi-account-group', route: '/admin/users', permission: 'user.manage', order: 90 },
  ],
  permissions: ['user.manage'],
})
