import { defineModule } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const schedulerModule = defineModule({
  id: 'scheduler',
  routes: [
    {
      path: '/admin/scheduler/jobs',
      name: 'schedulerJobs',
      components: {
        default: () => import('../../views/admin/SchedulerJobs.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.schedulerJobs',
        permission: 'plugin.manage',
        menu: { id: 'admin.schedulerJobs', icon: 'mdi-calendar-clock', order: 95, section: 'system' },
      },
    },
  ],
  menuItems: [
    { id: 'admin.schedulerJobs', label: 'navigation.system.schedulerJobs', icon: 'mdi-calendar-clock', route: '/admin/scheduler/jobs', permission: 'plugin.manage', order: 95 },
  ],
  permissions: ['plugin.manage'],
})
