import type { AppModuleManifest } from './defineModule'
import { authModule } from '../../modules/auth/manifest'
import { dashboardModule } from '../../modules/dashboard/manifest'
import { nodesModule } from '../../modules/nodes/manifest'
import { groupsModule } from '../../modules/groups/manifest'
import { screenModule } from '../../modules/screen/manifest'
import { messageModule } from '../../modules/message/manifest'
import { usersModule } from '../../modules/users/manifest'
import { permissionsModule } from '../../modules/permissions/manifest'
import { auditModule } from '../../modules/audit/manifest'
import { approvalModule } from '../../modules/approval/manifest'
import { pluginsModule } from '../../modules/plugins/manifest'
import { settingsModule } from '../../modules/settings/manifest'
import { workersModule } from '../../modules/workers/manifest'
import { schedulerModule } from '../../modules/scheduler/manifest'
import { helpModule } from '../../modules/help/manifest'
import { workspaceRuntimeModule } from '../../modules/workspace-runtime/manifest'
import { agentModule } from '../../modules/agent/manifest'
import { mcpModule } from '../../modules/mcp/manifest'

const modules: AppModuleManifest[] = []

export function registerModule(mod: AppModuleManifest) {
  modules.push(mod)
}

registerModule(authModule)
registerModule(dashboardModule)
registerModule(nodesModule)
registerModule(groupsModule)
registerModule(screenModule)
registerModule(messageModule)
registerModule(usersModule)
registerModule(permissionsModule)
registerModule(auditModule)
registerModule(approvalModule)
registerModule(pluginsModule)
registerModule(helpModule)
registerModule(workersModule)
registerModule(schedulerModule)
registerModule(workspaceRuntimeModule)
registerModule(agentModule)
registerModule(settingsModule)
registerModule(mcpModule)

export function getModules(): AppModuleManifest[] {
  return [...modules]
}

export function getAllRoutes() {
  return modules.flatMap(m => m.routes)
}

export function getAllMenuItems() {
  return modules.flatMap(m => m.menuItems || []).sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
}

export function getAllPermissions() {
  return [...new Set(modules.flatMap(m => m.permissions || []))]
}
