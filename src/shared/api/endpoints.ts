import {
  apiAuditPath,
  apiAuthPath,
  apiFilesPath,
  apiGroupTasksPath,
  apiNodesPath,
  apiPermissionsPath,
  apiPluginsPath,
  apiScreenPath,
  apiUsersPath,
} from '@/shared/api/paths'

export const endpoints = {
  auth: {
    login: (): string => apiAuthPath('login'),
    logout: (): string => apiAuthPath('logout'),
    refresh: (): string => apiAuthPath('refresh'),
    status: (): string => apiAuthPath('status'),
    wsTicket: (): string => apiAuthPath('ws-ticket'),
    downloadTicket: (): string => apiAuthPath('download-ticket'),
  },
  users: {
    list: (): string => apiUsersPath('/'),
    me: (): string => apiUsersPath('/me'),
    detail: (userId: string | number): string => apiUsersPath(String(userId)),
  },
  nodes: {
    list: (): string => apiNodesPath('/'),
    detail: (nodeUuid: string): string => apiNodesPath(nodeUuid),
    overview: (nodeUuid: string): string => apiNodesPath(`/${encodeURIComponent(nodeUuid)}/overview`),
    wsTicket: (nodeUuid: string): string => apiNodesPath(`/${encodeURIComponent(nodeUuid)}/ws-ticket`),
    files: (nodeUuid: string): string => apiNodesPath(`/${encodeURIComponent(nodeUuid)}/files`),
    fileAction: (nodeUuid: string, action: string): string =>
      apiNodesPath(`/${encodeURIComponent(nodeUuid)}/files/actions/${encodeURIComponent(action)}`),
    processes: (nodeUuid: string): string => apiNodesPath(`/${encodeURIComponent(nodeUuid)}/processes`),
    processKill: (nodeUuid: string): string => apiNodesPath(`/${encodeURIComponent(nodeUuid)}/processes/kill`),
    performanceRecords: (nodeUuid: string): string => apiNodesPath(`/${encodeURIComponent(nodeUuid)}/performance/records`),
  },
  permissions: {
    roles: (): string => apiPermissionsPath('roles'),
    list: (): string => apiPermissionsPath('list'),
  },
  audit: {
    operations: (): string => apiAuditPath('operations'),
    export: (): string => apiAuditPath('export/'),
  },
  groupTasks: {
    names: (): string => apiGroupTasksPath('names'),
    resultDetail: (): string => apiGroupTasksPath('results/detail'),
    nodes: (): string => apiGroupTasksPath('nodes'),
    results: (): string => apiGroupTasksPath('results'),
  },
  files: {
    presign: (): string => apiFilesPath('upload/presign'),
    complete: (): string => apiFilesPath('upload/complete'),
  },
  plugins: {
    detail: (pluginId: string): string => apiPluginsPath(pluginId),
    route: (pluginId: string, path = ''): string => apiPluginsPath(`/${encodeURIComponent(pluginId)}${path.startsWith('/') ? path : `/${path}`}`),
  },
  screen: {
    data: (): string => apiScreenPath('data'),
    stream: (): string => apiScreenPath('stream'),
  },
}

export default endpoints
