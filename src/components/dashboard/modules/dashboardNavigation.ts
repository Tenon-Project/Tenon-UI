import type { RouteLocationRaw, Router } from 'vue-router'
import { hasPermission } from '@/shared/session/user'

/** 仪表盘模块可跳转的节点状态筛选，与节点列表搜索语法 `status:*` 对应。 */
export type DashboardNodeStatus = 'online' | 'offline' | 'warning'

/** 节点列表，可按状态预筛选。 */
export function nodeListLocation(status?: DashboardNodeStatus): RouteLocationRaw {
  return status
    ? { name: 'nodeList', query: { search: `status:${status}` } }
    : { name: 'nodeList' }
}

/** 节点工作台，默认落在总览，可直接打开终端面板。 */
export function nodeControlLocation(uuid: string, panel?: 'terminal'): RouteLocationRaw {
  if (panel) return { name: 'nodeControl', query: { panel, uuid } }
  return { name: 'nodeControl', hash: `#${uuid}` }
}

/** 集群任务页，可按任务名搜索。 */
export function clusterTaskLocation(search?: string): RouteLocationRaw {
  return search ? { name: 'clusterTask', query: { search } } : { name: 'clusterTask' }
}

/** 集群命令执行页。 */
export function clusterExecutionLocation(): RouteLocationRaw {
  return { name: 'clusterExecution' }
}

/** 集群文件分发页。 */
export function clusterFileSendLocation(): RouteLocationRaw {
  return { name: 'clusterFileSend' }
}

/** 集群滚动维护页。 */
export function clusterMaintenanceLocation(): RouteLocationRaw {
  return { name: 'clusterMaintenance' }
}

/** 配置漂移页。 */
export function driftDetectionLocation(): RouteLocationRaw {
  return { name: 'driftDetection' }
}

/** 任务剧本页。 */
export function playbooksLocation(): RouteLocationRaw {
  return { name: 'playbooks' }
}

/** 集群工作区总览，可定位到指定集群。 */
export function clusterWorkspaceLocation(groupId?: number | string): RouteLocationRaw {
  return groupId !== undefined && groupId !== null && groupId !== ''
    ? { name: 'clusterWorkspaceOverview', query: { group_id: String(groupId) } }
    : { name: 'clusterWorkspaceOverview' }
}

/** 消息中心。 */
export function messageLocation(): RouteLocationRaw {
  return { name: 'message' }
}

/** 审计与日志。 */
export function auditLocation(): RouteLocationRaw {
  return { name: 'audit' }
}

/** 站点监控插件页面。 */
export function siteWatchLocation(): RouteLocationRaw {
  return { path: '/plugins/site_watch/page' }
}

/**
 * 判断当前用户能否打开目标路由。
 *
 * 路由不存在或权限不足时返回 false，避免按钮可点击却无响应或抛出异常。
 */
export function canNavigate(router: Router | null | undefined, location: RouteLocationRaw): boolean {
  if (!router) return false
  try {
    const resolved = router.resolve(location)
    if (!resolved.matched.length) return false
    const permission = resolved.meta?.permission as Parameters<typeof hasPermission>[0]
    return hasPermission(permission, resolved as any)
  } catch {
    return false
  }
}

/**
 * 安全跳转：目标不存在、无权限或导航被取消时静默忽略。
 *
 * @returns 是否已发起导航
 */
export function navigateTo(router: Router | null | undefined, location: RouteLocationRaw): boolean {
  if (!router || !canNavigate(router, location)) return false
  router.push(location).catch(() => undefined)
  return true
}
