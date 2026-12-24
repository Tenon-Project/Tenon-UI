import { defineModule } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const workspaceRuntimeModule = defineModule({
  id: 'workspace-runtime',
  routes: [{
    path: '/admin/settings/workspace-runtime', name: 'workspace-runtime',
    components: { default: () => import('../../views/admin/WorkspaceRuntime.vue'), appBarBtn: appbar_default },
    meta: {
      titleKey: 'workspaceRuntime.title',
      permission: 'runtime.manage',
      pass_bind_two_factor: true,
      // 声明该路由作为设置中心的嵌入分区：设置中心按此元数据自动
      // 生成导航项并内嵌渲染，无需在设置布局里硬编码任何路由/组件。
      // component 指向内嵌专用组件（不含页面级标题/外壳），避免嵌套双层页面。
      settingsEmbed: {
        order: 75,
        section: 'host',
          group: 'runtime_resources',
          preferred: true,
          contributionSlot: 'settings.workspace-runtime.environment-images',
        titleKey: 'workspaceRuntime.title',
        permission: 'runtime.manage',
        component: () => import('../../components/workspaceRuntime/WorkspaceRuntimeManager.vue'),
      },
    },
  }],
  menuItems: [],
  permissions: ['runtime.manage'],
})
