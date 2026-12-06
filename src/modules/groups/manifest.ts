import appbarDefault from '../../components/header/AppBar_Btn/default.vue'
import { defineModule } from '../../app/modules/defineModule'
import { canAny } from '../../app/modules/permissions'

const workspacePermission = canAny('cluster.group.read', 'cluster.group.edit')
const scopedCapability = (...permissions: string[]) => {
  const canReadTarget = canAny('cluster.group.read', 'cluster.group.edit')
  const canUseCapability = canAny(...permissions)
  return (to: Parameters<ReturnType<typeof canAny>>[0]) => canReadTarget(to) && canUseCapability(to)
}

export const groupsModule = defineModule({
  id: 'groups',
  routes: [
    {
      path: '/node_manager/cluster/workspace',
      name: 'clusterWorkspace',
      components: {
        default: () => import('./workspace/ClusterWorkspaceFrame.vue'),
        appBarBtn: appbarDefault,
      },
      meta: {
        titleKey: 'clusterWorkspace.title',
        permission: workspacePermission,
      },
      children: [
        { path: '', name: 'clusterWorkspaceDefault', redirect: { name: 'clusterWorkspaceOverview' } },
        {
          path: 'overview',
          name: 'clusterWorkspaceOverview',
          component: () => import('./workspace/ClusterWorkspaceOverview.vue'),
          meta: {
            titleKey: 'clusterWorkspace.sections.overview.label',
            permission: canAny('cluster.group.read', 'cluster.group.edit'),
            // 侧栏通过带 menu 的命名路由导航。菜单必须指向默认子页，
            // 否则按父路由名跳转时不会匹配空路径 redirect，主画布会为空。
            menu: {
              id: 'groups.workspace',
              titleKey: 'clusterWorkspace.title',
              icon: 'mdi-server-network-outline',
              order: 20,
              section: 'operations',
            },
          },
        },
        {
          path: 'groups',
          name: 'nodeGroupEdit',
          component: () => import('../../views/node/NodeGroupEdit.vue'),
          meta: { titleKey: 'routes.nodeGroupEdit', permission: canAny('cluster.group.read', 'cluster.group.edit') },
        },
        {
          path: 'execution',
          name: 'clusterExecution',
          component: () => import('../../layouts/Node/cluster_run_layout.vue'),
          meta: {
            titleKey: 'routes.clusterExecution',
            permission: scopedCapability('cluster.command.read', 'cluster.command.execute', 'cluster.task.manage', 'cluster.group.edit'),
          },
        },
        {
          path: 'tasks',
          name: 'clusterTask',
          component: () => import('../../views/node/ClusterTask.vue'),
          meta: { titleKey: 'routes.clusterTask', permission: scopedCapability('cluster.task.manage', 'cluster.group.edit') },
        },
        {
          path: 'maintenance',
          name: 'clusterMaintenance',
          component: () => import('../../views/node/ClusterMaintenance.vue'),
          meta: {
            titleKey: 'routes.clusterMaintenance',
            permission: scopedCapability('cluster.maintenance.read', 'cluster.maintenance.execute'),
          },
        },
        {
          path: 'files',
          name: 'clusterFileSend',
          component: () => import('../../views/node/clusterFileSend.vue'),
          meta: { titleKey: 'routes.clusterFileSend', permission: scopedCapability('cluster.file_send.execute') },
        },
        {
          path: 'playbooks',
          name: 'playbooks',
          component: () => import('../../views/node/Playbooks.vue'),
          meta: { titleKey: 'routes.playbooks', permission: scopedCapability('playbook.read') },
        },
        {
          path: 'drift',
          name: 'driftDetection',
          component: () => import('../../views/node/DriftDetection.vue'),
          meta: { titleKey: 'routes.driftDetection', permission: scopedCapability('drift.read') },
        },
        {
          path: 'federations',
          name: 'federations',
          component: () => import('../../views/node/Federations.vue'),
          meta: {
            titleKey: 'routes.federations',
            permission: scopedCapability('cluster.federation.read', 'cluster.federation.write', 'cluster.federation.execute'),
          },
        },
        {
          path: 'actions',
          name: 'clusterActions',
          component: () => import('../../views/node/ClusterActions.vue'),
          meta: {
            titleKey: 'routes.clusterActions',
            permission: scopedCapability('cluster.action.execute', 'cluster.command.execute', 'cluster.group.edit'),
          },
        },
      ],
    },
    { path: '/node_manager/groupEdit', redirect: to => ({ name: 'nodeGroupEdit', query: to.query }) },
    { path: '/node_manager/cluster/Execution', redirect: to => ({ name: 'clusterExecution', query: to.query }) },
    { path: '/node_manager/cluster/Task', redirect: to => ({ name: 'clusterTask', query: to.query }) },
    { path: '/node_manager/cluster/maintenance', redirect: to => ({ name: 'clusterMaintenance', query: to.query }) },
    { path: '/node_manager/cluster/FileSend', redirect: to => ({ name: 'clusterFileSend', query: to.query }) },
    { path: '/node_manager/playbooks', redirect: to => ({ name: 'playbooks', query: to.query }) },
    { path: '/node_manager/drift', redirect: to => ({ name: 'driftDetection', query: to.query }) },
    { path: '/node_manager/federations', redirect: to => ({ name: 'federations', query: to.query }) },
    { path: '/node_manager/cluster/actions', redirect: to => ({ name: 'clusterActions', query: to.query }) },
  ],
  menuItems: [
    {
      id: 'groups.workspace',
      label: 'clusterWorkspace.title',
      icon: 'mdi-server-network-outline',
      route: '/node_manager/cluster/workspace/overview',
      permission: ['cluster.group.read', 'cluster.group.edit'],
      order: 20,
    },
  ],
  permissions: [
    'cluster.group.read',
    'cluster.group.edit',
    'cluster.command.read',
    'cluster.command.execute',
    'cluster.task.manage',
    'cluster.file_send.execute',
    'playbook.read',
    'playbook.edit',
    'playbook.run',
    'drift.read',
    'drift.write',
    'cluster.federation.read',
    'cluster.federation.execute',
    'cluster.federation.write',
    'cluster.action.execute',
    'cluster.maintenance.read',
    'cluster.maintenance.execute',
    'cluster.maintenance.release',
  ],
})
