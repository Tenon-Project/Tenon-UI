import { loadPluginVueComponent, registerPluginUnloadHook } from '@/shared/plugin-sdk/runtimeLoader'
import { markRaw } from 'vue'

const componentCache = new Map<string, unknown>()

export function clearPluginDashboardComponentCache(pluginId?: string) {
  if (!pluginId) {
    componentCache.clear()
    return
  }
  const prefix = `${pluginId}:`
  for (const key of [...componentCache.keys()]) {
    if (key.startsWith(prefix)) componentCache.delete(key)
  }
}

registerPluginUnloadHook((pluginId) => {
  clearPluginDashboardComponentCache(pluginId)
})

export async function loadPluginDashboardComponent(definition: Record<string, any>) {
  const pluginId = definition?.pluginId || definition?.plugin_id
  const entryFile = definition?.entryFile || definition?.entry_file
  if (!pluginId || !entryFile) {
    throw new Error('插件模块缺少前端入口')
  }
  const versionTag = String(
    definition?.frontend_build_hash ||
      definition?.frontendBuildHash ||
      definition?.frontend_version ||
      definition?.frontendVersion ||
      '',
  )
  const cacheKey = `${pluginId}:${entryFile}:${versionTag}`
  if (componentCache.has(cacheKey)) return componentCache.get(cacheKey)

  const component = markRaw(await loadPluginVueComponent(pluginId, entryFile, definition))
  componentCache.set(cacheKey, component)
  return component
}
