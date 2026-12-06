import { defineModule } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const workersModule = defineModule({
  id: 'workers',
  routes: [
    {
      path: '/admin/workers/dlq',
      name: 'workerDLQ',
      components: {
        default: () => import('../../views/admin/WorkerDLQ.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.workerDLQ',
        permission: 'plugin.manage',
        menu: { id: 'admin.workerDLQ', icon: 'mdi-alert-octagon-outline', order: 94, section: 'system' },
      },
    },
  ],
  menuItems: [
    { id: 'admin.workerDLQ', label: 'navigation.system.workerDLQ', icon: 'mdi-alert-octagon-outline', route: '/admin/workers/dlq', permission: 'plugin.manage', order: 94 },
  ],
  permissions: ['plugin.manage'],
})
