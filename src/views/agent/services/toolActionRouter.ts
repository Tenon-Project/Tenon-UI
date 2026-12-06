import type { ToolCallEvent, ToolCardAction } from '../types/events.ts'

/** 工具卡片动作解析出的目标路由；errorKey 有值时表示缺少必要上下文。 */
export interface ToolActionRouteResolution {
  route?: Record<string, unknown>
  /** i18n key（agent.workspace.routeError.*），由调用方翻译后展示。 */
  errorKey?: string
}

/**
 * 从动作定义或其 data 载荷里读取字符串参数。
 *
 * @param action 工具卡片动作。
 * @param key 参数名。
 * @returns trim 后的字符串，缺失时返回空串。
 */
export function readActionText(action: ToolCardAction, key: string): string {
  const direct = (action as unknown as Record<string, unknown>)[key]
  const nested = action.data?.[key]
  if (typeof direct === 'string' && direct.trim()) return direct.trim()
  if (typeof nested === 'string' && nested.trim()) return nested.trim()
  return ''
}

/**
 * 从工具调用入参里读取字符串。
 *
 * @param event 工具调用事件。
 * @param key 参数名。
 * @returns trim 后的字符串，缺失时返回空串。
 */
export function readEventText(event: ToolCallEvent, key: string): string {
  const value = event.args?.[key]
  return typeof value === 'string' && value.trim() ? value.trim() : ''
}

/**
 * 从工具调用结果对象顶层读取字符串。
 *
 * @param event 工具调用事件。
 * @param key 参数名。
 * @returns trim 后的字符串，缺失时返回空串。
 */
export function readResultText(event: ToolCallEvent, key: string): string {
  const result = event.result
  if (!result || typeof result !== 'object' || Array.isArray(result)) return ''
  const value = (result as Record<string, unknown>)[key]
  return typeof value === 'string' && value.trim() ? value.trim() : ''
}

/**
 * 在工具结果中按广度优先查找任意层级的字符串字段。
 *
 * 节点与任务类工具常把 id 埋在 `data` / `output` 等嵌套结构里，
 * 这里做有界遍历以避免死循环（用 seen 集合去重引用）。
 *
 * @param event 工具调用事件。
 * @param keys 候选字段名，按顺序优先。
 * @returns 首个命中的非空字符串，否则空串。
 */
export function readNestedResultText(event: ToolCallEvent, keys: string[]): string {
  const seen = new Set<unknown>()
  const queue: unknown[] = [event.result]
  while (queue.length) {
    const item = queue.shift()
    if (!item || typeof item !== 'object' || Array.isArray(item) || seen.has(item)) continue
    seen.add(item)
    const record = item as Record<string, unknown>
    for (const key of keys) {
      const value = record[key]
      if (typeof value === 'string' && value.trim()) return value.trim()
    }
    for (const value of Object.values(record)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) queue.push(value)
    }
  }
  return ''
}

/**
 * 解析后台任务 ID，覆盖动作参数与多层结果的常见字段名。
 *
 * @param event 工具调用事件。
 * @param action 工具卡片动作。
 * @returns 任务 ID，缺失时为空串。
 */
export function readTaskId(event: ToolCallEvent, action: ToolCardAction): string {
  return readActionText(action, 'taskId')
    || readActionText(action, 'task_id')
    || readActionText(action, 'task_uuid')
    || readResultText(event, 'task_id')
    || readResultText(event, 'task_uuid')
    || readNestedResultText(event, ['task_id', 'task_uuid', 'id'])
}

/** 去掉空值的查询参数对象，避免把 undefined / '' 拼进 URL。 */
function compactQuery(query: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(query).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  )
}

/**
 * 按动作类型推导目标页面路由。
 *
 * 动作可显式携带 `route`，此时由 {@link resolveToolActionRoute} 优先使用；
 * 本函数只处理"从事件与动作里提取 id 再拼路由"的场景。
 *
 * @param event 工具调用事件。
 * @param action 工具卡片动作。
 * @returns 路由或缺失必要上下文时的错误信息。
 */
export function routeForToolAction(event: ToolCallEvent, action: ToolCardAction): ToolActionRouteResolution {
  const nodeUuid = readActionText(action, 'nodeUuid')
    || readActionText(action, 'node_uuid')
    || readActionText(action, 'uuid')
    || readEventText(event, 'node_uuid')
    || readEventText(event, 'nodeUuid')
    || readEventText(event, 'uuid')
    || readEventText(event, 'node')
    || readNestedResultText(event, ['node_uuid', 'uuid'])
  const requestId = readActionText(action, 'requestId')
    || readActionText(action, 'request_id')
    || readResultText(event, 'request_id')
    || readNestedResultText(event, ['request_id'])
  const taskId = readActionText(action, 'taskId')
    || readActionText(action, 'task_uuid')
    || readResultText(event, 'task_uuid')
    || readResultText(event, 'task_id')
    || readResultText(event, 'id')
    || readNestedResultText(event, ['task_uuid', 'task_id', 'id'])
  const path = readActionText(action, 'path') || readEventText(event, 'path') || readEventText(event, 'remote_path')

  switch (action.type) {
    case 'open-node-list':
      return { route: { name: 'nodeList' } }
    case 'open-node-status':
    case 'open-node-control':
      if (!nodeUuid) return { errorKey: 'agent.workspace.routeError.nodeUuidRequired' }
      return { route: { name: 'nodeControl', query: compactQuery({ uuid: nodeUuid }) } }
    case 'open-node-files':
      action.data = { ...(action.data || {}), nodeControlTab: 'Files' }
      if (!nodeUuid) return { errorKey: 'agent.workspace.routeError.nodeFilesUuidRequired' }
      return {
        route: {
          name: 'nodeControl',
          query: compactQuery({ uuid: nodeUuid, tab: 'Files', path, request_id: requestId }),
        },
      }
    case 'open-node-docker':
      action.data = { ...(action.data || {}), nodeControlTab: 'Docker' }
      if (!nodeUuid) return { errorKey: 'agent.workspace.routeError.nodeDockerUuidRequired' }
      return {
        route: {
          name: 'nodeControl',
          query: compactQuery({ uuid: nodeUuid, tab: 'Docker', request_id: requestId }),
        },
      }
    case 'open-node-alarms':
      action.data = { ...(action.data || {}), nodeControlTab: 'Rules' }
      if (!nodeUuid) return { errorKey: 'agent.workspace.routeError.nodeAlarmsUuidRequired' }
      return { route: { name: 'nodeControl', query: compactQuery({ uuid: nodeUuid, tab: 'Rules' }) } }
    case 'open-node-maintenance':
      action.data = { ...(action.data || {}), nodeControlTab: 'SystemMaintenance' }
      if (!nodeUuid) return { errorKey: 'agent.workspace.routeError.nodeMaintenanceUuidRequired' }
      return {
        route: {
          name: 'nodeControl',
          query: compactQuery({
            uuid: nodeUuid,
            tab: 'SystemMaintenance',
            operation_id: readActionText(action, 'operationId'),
            preview_id: readActionText(action, 'previewId') || readActionText(action, 'preview_id'),
          }),
        },
      }
    case 'open-command-task':
    case 'open-command-log':
      if (!taskId) return { errorKey: 'agent.workspace.routeError.taskIdRequired' }
      return { route: { name: 'clusterExecution', query: compactQuery({ uuid: taskId }) } }
    case 'open-file-distribution':
      if (!taskId) return { errorKey: 'agent.workspace.routeError.fileTaskIdRequired' }
      return { route: { name: 'clusterFileSend', query: compactQuery({ task_uuid: taskId }) } }
    case 'open-node-result':
      if (!nodeUuid) return { errorKey: 'agent.workspace.routeError.nodeResultUuidRequired' }
      if (!requestId) return { errorKey: 'agent.workspace.routeError.nodeResultRequestIdRequired' }
      return {
        route: { name: 'nodeControl', query: compactQuery({ uuid: nodeUuid, request_id: requestId }) },
      }
    default:
      return {}
  }
}

/**
 * 解析动作目标路由：动作显式声明的 route 优先，其次按类型推导。
 *
 * @param event 工具调用事件。
 * @param action 工具卡片动作。
 * @returns 路由解析结果。
 */
export function resolveToolActionRoute(
  event: ToolCallEvent,
  action: ToolCardAction,
): ToolActionRouteResolution {
  if (action.route) return { route: action.route }
  return routeForToolAction(event, action)
}
