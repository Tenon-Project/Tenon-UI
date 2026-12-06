import { hasPermission, type PermissionInput } from '@/shared/session/user'

const scopedCapability = (...permissions: string[]): PermissionInput => () => (
  hasPermission(['cluster.group.read', 'cluster.group.edit'])
  && hasPermission(permissions)
)

export type ClusterWorkspaceGroupId = 'topology' | 'operations' | 'automation' | 'governance'

export interface ClusterWorkspaceGroup {
  id: ClusterWorkspaceGroupId
  labelKey: string
}

export interface ClusterWorkspaceSection {
  id: string
  group: ClusterWorkspaceGroupId
  labelKey: string
  descriptionKey: string
  icon: string
  routeName: string
  permission: PermissionInput
}

export const CLUSTER_WORKSPACE_GROUPS: readonly ClusterWorkspaceGroup[] = Object.freeze([
  { id: 'topology', labelKey: 'clusterWorkspace.groups.topology' },
  { id: 'operations', labelKey: 'clusterWorkspace.groups.operations' },
  { id: 'automation', labelKey: 'clusterWorkspace.groups.automation' },
  { id: 'governance', labelKey: 'clusterWorkspace.groups.governance' },
])

export const CLUSTER_WORKSPACE_SECTIONS: readonly ClusterWorkspaceSection[] = Object.freeze([
  {
    id: 'overview',
    group: 'topology',
    labelKey: 'clusterWorkspace.sections.overview.label',
    descriptionKey: 'clusterWorkspace.sections.overview.description',
    icon: 'mdi-view-dashboard-outline',
    routeName: 'clusterWorkspaceOverview',
    permission: ['cluster.group.read', 'cluster.group.edit'],
  },
  {
    id: 'groups',
    group: 'topology',
    labelKey: 'clusterWorkspace.sections.groups.label',
    descriptionKey: 'clusterWorkspace.sections.groups.description',
    icon: 'mdi-server-network',
    routeName: 'nodeGroupEdit',
    permission: ['cluster.group.read', 'cluster.group.edit'],
  },
  {
    id: 'execution',
    group: 'operations',
    labelKey: 'clusterWorkspace.sections.execution.label',
    descriptionKey: 'clusterWorkspace.sections.execution.description',
    icon: 'mdi-console-line',
    routeName: 'clusterExecution',
    permission: scopedCapability('cluster.command.read', 'cluster.command.execute', 'cluster.task.manage', 'cluster.group.edit'),
  },
  {
    id: 'actions',
    group: 'operations',
    labelKey: 'clusterWorkspace.sections.actions.label',
    descriptionKey: 'clusterWorkspace.sections.actions.description',
    icon: 'mdi-lightning-bolt-outline',
    routeName: 'clusterActions',
    permission: scopedCapability('cluster.action.execute', 'cluster.command.execute', 'cluster.group.edit'),
  },
  {
    id: 'playbooks',
    group: 'automation',
    labelKey: 'clusterWorkspace.sections.playbooks.label',
    descriptionKey: 'clusterWorkspace.sections.playbooks.description',
    icon: 'mdi-book-play-outline',
    routeName: 'playbooks',
    permission: scopedCapability('playbook.read'),
  },
  {
    id: 'files',
    group: 'automation',
    labelKey: 'clusterWorkspace.sections.files.label',
    descriptionKey: 'clusterWorkspace.sections.files.description',
    icon: 'mdi-file-send-outline',
    routeName: 'clusterFileSend',
    permission: scopedCapability('cluster.file_send.execute'),
  },
  {
    id: 'tasks',
    group: 'automation',
    labelKey: 'clusterWorkspace.sections.tasks.label',
    descriptionKey: 'clusterWorkspace.sections.tasks.description',
    icon: 'mdi-calendar-clock-outline',
    routeName: 'clusterTask',
    permission: scopedCapability('cluster.task.manage', 'cluster.group.edit'),
  },
  {
    id: 'maintenance',
    group: 'automation',
    labelKey: 'clusterWorkspace.sections.maintenance.label',
    descriptionKey: 'clusterWorkspace.sections.maintenance.description',
    icon: 'mdi-wrench-clock-outline',
    routeName: 'clusterMaintenance',
    permission: scopedCapability('cluster.maintenance.read', 'cluster.maintenance.execute'),
  },
  {
    id: 'drift',
    group: 'governance',
    labelKey: 'clusterWorkspace.sections.drift.label',
    descriptionKey: 'clusterWorkspace.sections.drift.description',
    icon: 'mdi-file-compare',
    routeName: 'driftDetection',
    permission: scopedCapability('drift.read'),
  },
  {
    id: 'federations',
    group: 'governance',
    labelKey: 'clusterWorkspace.sections.federations.label',
    descriptionKey: 'clusterWorkspace.sections.federations.description',
    icon: 'mdi-vector-link',
    routeName: 'federations',
    permission: scopedCapability('cluster.federation.read', 'cluster.federation.write', 'cluster.federation.execute'),
  },
])

const SECTION_BY_ROUTE = new Map(CLUSTER_WORKSPACE_SECTIONS.map(section => [section.routeName, section]))

export function clusterWorkspaceSectionForRoute(routeName: unknown): ClusterWorkspaceSection | null {
  return typeof routeName === 'string' ? SECTION_BY_ROUTE.get(routeName) ?? null : null
}
