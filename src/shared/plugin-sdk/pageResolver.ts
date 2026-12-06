import { matchPluginRoutePath } from './routePathMatch'

export type PluginPageRequiredPermission = string | string[]

export interface PluginPageComponentMeta {
  plugin_id?: string
  component_type?: string
  component_name?: string
  route_path?: string
  entry_file?: string
  menu_title?: string
  title?: string
  required_permission?: PluginPageRequiredPermission
  menu_order?: number
  menu_active_route?: string
  [key: string]: unknown
}

export interface ResolvePluginPageOptions {
  pluginId: string
  path: string
  isDefaultPluginPage?: boolean
  canAccess?: (permission: PluginPageRequiredPermission, component: PluginPageComponentMeta) => boolean
}

interface PageCandidate {
  component: PluginPageComponentMeta
  index: number
  score: number
}

function cleanString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function routeSpecificityScore(pattern: string, actualPath: string, isDefaultPluginPage: boolean): number {
  if (!pattern) return isDefaultPluginPage ? 1 : -1
  if (!matchPluginRoutePath(pattern, actualPath)) return -1
  if (pattern === actualPath) return 10000 + pattern.length

  const segments = pattern.split('/').filter(Boolean)
  const staticSegments = segments.filter((segment) => !segment.startsWith(':') && segment !== '*' && !segment.includes('*'))
  const dynamicSegments = segments.length - staticSegments.length
  const catchAllSegments = segments.filter((segment) => segment === '*' || segment.endsWith('*') || segment.includes('(.*)*')).length
  const literalLength = staticSegments.join('/').length

  return 1000 + staticSegments.length * 100 + literalLength - dynamicSegments * 10 - catchAllSegments * 100
}

/**
 * 从插件前端 manifest 中解析当前路由唯一应该渲染的 page 组件。
 *
 * 插件可以声明详情页、参数页和兜底页；这里按路由具体程度排序，只返回一个组件，
 * 避免宿主进入单个页面时把同插件下所有匹配 page SFC 都拉进浏览器内存。
 */
export function resolvePluginPageComponent(
  components: PluginPageComponentMeta[],
  options: ResolvePluginPageOptions,
): PluginPageComponentMeta | null {
  const pluginId = cleanString(options.pluginId)
  const path = cleanString(options.path)
  if (!pluginId || !path) return null

  const candidates: PageCandidate[] = []
  components.forEach((component, index) => {
    if (!component || typeof component !== 'object') return
    if (cleanString(component.component_type) !== 'page') return

    const componentPluginId = cleanString(component.plugin_id)
    if (componentPluginId && componentPluginId !== pluginId) return

    const requiredPermission = component.required_permission
    if (requiredPermission && options.canAccess && !options.canAccess(requiredPermission, component)) return

    const score = routeSpecificityScore(
      cleanString(component.route_path),
      path,
      Boolean(options.isDefaultPluginPage),
    )
    if (score < 0) return

    candidates.push({ component, index, score })
  })

  candidates.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score
    const leftOrder = Number(left.component.menu_order ?? 0)
    const rightOrder = Number(right.component.menu_order ?? 0)
    if (leftOrder !== rightOrder) return leftOrder - rightOrder
    return left.index - right.index
  })

  return candidates[0]?.component ?? null
}
