import { loadPluginVueComponent } from '@/scripts/plugins/runtimeLoader'
import { markRaw } from 'vue'

const componentCache = new Map<string, unknown>()

export async function loadPluginDashboardComponent(definition: Record<string, any>) {
  const pluginId = definition?.pluginId
  const entryFile = definition?.entryFile
  if (!pluginId || !entryFile) {
    throw new Error('插件模块缺少前端入口')
  }
  const cacheKey = `${pluginId}:${entryFile}`
  if (componentCache.has(cacheKey)) return componentCache.get(cacheKey)

  const component = markRaw(await loadPluginVueComponent(pluginId, entryFile, definition))
  componentCache.set(cacheKey, component)
  return component
}
