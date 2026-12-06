import { defineModule, canAny } from '../../app/modules'
import appbar_default from '../../components/header/AppBar_Btn/default.vue'

export const nodesModule = defineModule({
  id: 'nodes',
  routes: [
    {
      path: '/node_manager/nodeList',
      name: 'nodeList',
      components: {
        default: () => import('../../views/node/NodeList.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.nodeList',
        permission: canAny('node.view', 'node.edit'),
        menu: { id: 'nodes.list', icon: 'mdi-server', order: 10, section: 'operations' },
      },
    },
    {
      path: '/node_manager/node',
      name: 'nodeControl',
      components: {
        default: () => import('../../views/node/NodeControl.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.nodeControl',
        permission: canAny('node.view', 'node.edit'),
      },
    },
  ],
  menuItems: [
    { id: 'nodes.list', label: 'navigation.operations.nodeList', icon: 'mdi-server', route: '/node_manager/nodeList', permission: 'node.view', order: 10 },
  ],
  permissions: ['node.view', 'node.edit', 'node.remote_desktop'],
})
