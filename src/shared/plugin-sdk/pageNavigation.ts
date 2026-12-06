import {
  resolvePluginPageComponent,
  type PluginPageComponentMeta,
  type PluginPageRequiredPermission,
} from '@/shared/plugin-sdk/pageResolver'
import { readonly, ref, watch, type Ref } from 'vue'

/** 将授权上下文变化转换为同步递增的页面版本。 */
export function createAuthorizationRevision(scope: () => string): Readonly<Ref<number>> {
  const revision = ref(0)
  watch(scope, () => { revision.value++ }, { flush: 'sync' })
  return readonly(revision)
}

interface PageLocation {
  pluginId: string
  path: string
  isDefaultPluginPage?: boolean
}

interface ResolvedPage {
  location: PageLocation
  scope: string
  component: PluginPageComponentMeta
  revision: number
}

let catalogRevision = 0

/** 使既有页面声明缓存随插件目录变更失效。 */
export function invalidatePluginPageNavigation(): void {
  catalogRevision++
}

type PluginPageNavigationResolver = (target: PageLocation, previous: PageLocation) => Promise<PluginPageComponentMeta | null>

/** 复用同资源页面声明，并隔离失效授权或目录版本的迟到响应。 */
export function createPluginPageNavigationResolver(options: {
  loadComponents: (pluginId: string) => Promise<PluginPageComponentMeta[]>
  authorizationScope: () => string
  canAccess: (permission: PluginPageRequiredPermission) => boolean
}): PluginPageNavigationResolver {
  let resolved: ResolvedPage | null = null
  return async (target: PageLocation, previous: PageLocation): Promise<PluginPageComponentMeta | null> => {
    const scope = options.authorizationScope()
    const revision = catalogRevision
    const reusable = resolved && resolved.scope === scope && resolved.revision === revision
      && target.pluginId === previous.pluginId && target.path === previous.path
      && target.pluginId === resolved.location.pluginId && target.path === resolved.location.path
      && Boolean(target.isDefaultPluginPage) === Boolean(resolved.location.isDefaultPluginPage)
    const candidates = reusable ? [resolved!.component] : await options.loadComponents(target.pluginId)
    if (scope !== options.authorizationScope() || revision !== catalogRevision) return null
    const selected = resolvePluginPageComponent(candidates, {
      ...target,
      canAccess: options.canAccess,
    })
    resolved = selected ? { location: { ...target }, scope, component: selected, revision } : null
    return selected
  }
}
