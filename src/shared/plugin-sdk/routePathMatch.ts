// 把插件 manifest 中声明的 route_path 模式（含 :param 和通配 *）匹配到 vue-router 解析后的真实路径。
// 用于 router guard 和 PluginPage 在 component_type=page 时找到对应的组件 manifest。
// 设计要点：
// 1. 完全静态字符串相等 → fast-path（绝大多数 plugin route 不带参数）
// 2. 单段动态参数 :name → 匹配 [^/]+
// 3. 通配 :rest* / :rest(.*)* → 匹配 .*
// 4. 不支持复杂正则约束（如 :id(\\d+)）— plugin manifest 不暴露这种语法
interface CompiledPluginRoute {
  parameterNames: string[]
  regex: RegExp
}

function compilePluginRoute(pattern: string): CompiledPluginRoute {
  const parameterNames: string[] = []
  const segments = pattern.split('/')
  const regexParts = segments.map((segment) => {
    if (!segment) return ''
    if (segment === '*' || segment.startsWith(':')) {
      // 通配段：支持 ":rest(.*)*" / ":rest*" / ":id"
      const isCatchAll = segment.endsWith('*') || segment.includes('(.*)*')
      if (segment.startsWith(':')) {
        const parameterName = segment.slice(1).split(/[(*]/, 1)[0]
        if (parameterName) parameterNames.push(parameterName)
      }
      return isCatchAll ? '(.*)' : '([^/]+)'
    }
    return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  })
  return {
    parameterNames,
    regex: new RegExp('^' + regexParts.join('/') + '$'),
  }
}

export function matchPluginRoutePath(pattern: string, actualPath: string): boolean {
  if (!pattern || !actualPath) return false
  if (pattern === actualPath) return true
  if (!pattern.includes(':') && !pattern.includes('*')) return false
  return compilePluginRoute(pattern).regex.test(actualPath)
}

/**
 * 从插件声明的动态路由中提取具名参数，供宿主注入远程页面组件。
 */
export function extractPluginRouteParams(pattern: string, actualPath: string): Record<string, string> {
  if (!pattern || !actualPath || (!pattern.includes(':') && !pattern.includes('*'))) return {}
  const compiled = compilePluginRoute(pattern)
  const match = actualPath.match(compiled.regex)
  if (!match) return {}

  return compiled.parameterNames.reduce<Record<string, string>>((params, parameterName, index) => {
    const rawValue = match[index + 1]
    if (rawValue === undefined) return params
    try {
      params[parameterName] = decodeURIComponent(rawValue)
    } catch {
      params[parameterName] = rawValue
    }
    return params
  }, {})
}

/**
 * 用当前页面上下文填充插件菜单中的具名动态段。
 * 任一参数缺失时返回 null，避免把字面量 :param 暴露成可点击链接。
 */
export function resolvePluginRoutePath(
  pattern: string,
  params: Record<string, string>,
): string | null {
  if (!pattern) return null
  let unresolved = false
  const resolved = pattern.split('/').map((routeSegment) => {
    if (!routeSegment.startsWith(':')) return routeSegment
    const parameterName = routeSegment.slice(1).split(/[(*]/, 1)[0]
    const rawValue = parameterName ? params[parameterName] : undefined
    if (rawValue === undefined || rawValue === '') {
      unresolved = true
      return ''
    }
    const isCatchAll = routeSegment.endsWith('*') || routeSegment.includes('(.*)*')
    if (isCatchAll) return rawValue.split('/').map(encodeURIComponent).join('/')
    return encodeURIComponent(rawValue)
  }).join('/')
  return unresolved ? null : resolved
}
