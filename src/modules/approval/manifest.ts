import { defineModule } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const approvalModule = defineModule({
  id: 'approval',
  routes: [
    {
      path: '/admin/approval',
      name: 'approvalCenter',
      components: {
        default: () => import('../../views/admin/Approval.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.approvalCenter',
        permission: 'approval.review',
        menu: { id: 'admin.approval', icon: 'mdi-clipboard-check-outline', order: 93, section: 'system' },
      },
    },
  ],
  menuItems: [
    { id: 'admin.approval', label: 'navigation.system.approval', icon: 'mdi-clipboard-check-outline', route: '/admin/approval', permission: 'approval.review', order: 93 },
  ],
  permissions: ['approval.review'],
})
