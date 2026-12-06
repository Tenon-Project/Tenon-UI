import { defineModule, canAny } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const auditModule = defineModule({
  id: 'audit',
  routes: [
    {
      path: '/admin/audit',
      name: 'audit',
      components: {
        default: () => import('../../views/admin/Audit.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.audit',
        permission: canAny('audit.read', 'cluster.task.manage'),
        menu: { id: 'admin.audit', icon: 'mdi-text-box-search', order: 92, section: 'system' },
      },
    },
  ],
  menuItems: [
    { id: 'admin.audit', label: 'navigation.system.audit', icon: 'mdi-text-box-search', route: '/admin/audit', permission: 'audit.read', order: 92 },
  ],
  permissions: ['audit.read'],
})
