import { defineModule, canAny } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

/**
 * Agent 模块的宿主路由与菜单。
 *
 * 静态化之前 Agent 是插件：页面由插件前端动态编译，菜单由插件清单注册。
 * 迁入宿主后路由与菜单由本 manifest 声明，与其它宿主模块一致。
 *
 * 权限沿用后端 `apps/agent/permissions.py` 的 code：
 * - 对话页：`useAgent`
 * - 配置页（供应商/Skill/MCP/审计）：`manageAgent` 或对应细项权限
 */
export const agentModule = defineModule({
  id: 'agent',
  routes: [
    {
      path:'/agent/share/:shareId',name:'agent-share',
      components:{default:()=>import('@/views/agent/AgentSharedSession.vue'),appBarBtn:appbar_default},
      meta:{titleKey:'agent.sessions.sharedTitle',hide_sidebar:true,requiresAuth:true},
    },
    {
      path: '/agent',
      name: 'agent',
      components: {
        default: () => import('../../views/agent/AgentPage.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.agent',
        permission: 'agent.use',
        menu: { id: 'agent.chat', icon: 'mdi-robot-outline', order: 5, section: 'main' },
      },
    },
    {
      path: '/agent/settings',
      name: 'agent-settings',
      components: {
        default: () => import('../../views/agent/AIConfig.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.agentSettings',
        permission: canAny('agent.use','agent.manage', 'agent.skill.manage', 'agent.mcp.manage'),
        // 管理面入口放「系统」分组，与设置中心、审计、插件管理同组：
        // 供应商凭据与 Skill/MCP 都是全局配置，不属于日常运维主流程。
        menu: { id: 'admin.agentSettings', icon: 'mdi-robot-confused-outline', order: 94, section: 'system' },
      },
    },
  ],
  menuItems: [
    {
      id: 'agent.chat',
      label: 'navigation.main.agent',
      icon: 'mdi-robot-outline',
      route: '/agent',
      permission: 'agent.use',
      order: 5,
    },
    {
      id: 'admin.agentSettings',
      label: 'routes.agentSettings',
      icon: 'mdi-robot-confused-outline',
      route: '/agent/settings',
      // 数组语义是「任一命中即可」，与路由 meta 的 canAny 保持一致。
      permission: ['agent.manage', 'agent.skill.manage', 'agent.mcp.manage'],
      order: 94,
    },
  ],
  permissions: ['agent.use', 'agent.manage'],
})
