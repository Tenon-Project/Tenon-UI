import { defineModule } from '../../app/modules/defineModule'
import { canAny } from '../../app/modules/permissions'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const pluginsModule = defineModule({
  id: 'plugins',
  routes: [
    {
      path: '/plugins',
      name: 'plugins',
      components: {
        default: () => import('../../views/plugin/Plugins.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.plugins',
        permission: 'plugin.manage',
        menu: { id: 'admin.plugins', icon: 'mdi-puzzle', order: 93, section: 'system' },
      },
    },
    {
      path: '/plugins/devtools',
      name: 'pluginDevtools',
      components: {
        default: () => import('../../views/plugin/PluginDevtools.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.pluginDevtools',
        permission: canAny('plugin.develop', 'plugin.manage'),
      },
    },
    {
      path: '/plugins/gateway',
      name: 'pluginGateway',
      components: {
        default: () => import('../../views/plugin/PluginGateway.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.pluginGateway',
        permission: 'plugin.gateway.view',
      },
    },
    {
      path: '/gateway/access',
      name: 'gatewayAccess',
      component: () => import('../../views/plugin/GatewayAccess.vue'),
      meta: {
        titleKey: 'routes.gatewayAccess',
        requiresAuth: true,
        pass_bind_two_factor: true,
        hide_sidebar: true,
        hide_app_bar: true,
      },
    },
    {
      path: '/plugins/:pluginId/page',
      name: 'pluginPage',
      components: {
        default: () => import('../../views/plugin/PluginPage.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.pluginPage',
      },
    },
    {
      path: '/plugins/:pluginId/:pageName(.*)*',
      name: 'pluginDynamicPage',
      components: {
        default: () => import('../../views/plugin/PluginPage.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.pluginPage',
        pluginPage: true,
      },
    },
  ],
  menuItems: [
    { id: 'admin.plugins', label: 'navigation.system.plugins', icon: 'mdi-puzzle', route: '/plugins', permission: 'plugin.manage', order: 93 },
  ],
  permissions: [
    'plugin.manage',
    'plugin.develop',
    'plugin.gateway.view',
    'plugin.gateway.manage',
    'plugin.gateway.revoke',
  ],
})
