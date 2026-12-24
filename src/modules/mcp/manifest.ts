import { defineModule } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const mcpModule = defineModule({
  id: 'mcp',
  routes: [
    {
      // 完整页入口（深链 / ?embed 定位）；nav 菜单由设置中心扫描
      // meta.settingsEmbed 自动生成，本模块不声明独立菜单。
      path: '/admin/settings/mcp-open-api',
      name: 'mcp-open-api',
      components: {
        default: () => import('../../views/admin/McpOpenApi.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.mcpOpenApi',
        permission: 'openapi.key.manage',
        pass_bind_two_factor: true,
        // 声明该路由作为设置中心的嵌入分区；宿主按此元数据自动生
        // 成导航项并内嵌渲染（component 指向无页面外壳的内嵌组件）。
        settingsEmbed: {
          order: 80,
          section: 'host',
          group: 'login_security',
          titleKey: 'mcp.openapiKey.pageTitle',
          // 可见性权限门：无 manageOpenApi 的会话隐藏该导航项
          //（深链整页另有 meta.permission 路由守卫 403 兜底）。
          permission: 'openapi.key.manage',
          component: () => import('../../components/mcpKeyManage/McpKeyManage.vue'),
        },
      },
    },
    {
      // OAuth step-up consent 页：登录态（subject 本人，后端 check/approve 再核身份），
      // 全屏无侧栏；pass_bind_two_factor 退出强制双因子中间层（本人就是 subject）。
      path: '/mcp/stepup',
      name: 'mcp-stepup',
      components: {
        default: () => import('../../views/mcp/McpStepUpConsent.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.mcpStepup',
        requiresAuth: true,
        hide_sidebar: true,
        pass_bind_two_factor: true,
      },
    },
  ],
  menuItems: [],
  permissions: ['openapi.key.manage'],
})
