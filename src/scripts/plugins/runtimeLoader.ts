/**
 * @deprecated 历史路径，统一插件 SDK 已迁移至 ``@/shared/plugin-sdk``。
 *
 * 本文件仅作为 re-export shim 兼容旧 import 路径，新代码请：
 *
 *   import { loadPluginVueComponent, ... } from '@/shared/plugin-sdk/runtimeLoader'
 *
 * 或通过 ``@/shared/plugin-sdk`` 门面导入。
 */
export {
  loadPluginVueComponent,
  listPluginFrontendComponents,
  listPluginMenuComponents,
  invalidatePluginComponentsCatalog,
  preloadPluginStaticText,
  unloadPluginFrontend,
  loadPluginPage,
  pluginI18nRevision,
  preloadPluginMenuI18n,
} from '@/shared/plugin-sdk/runtimeLoader'
export type { ComponentMeta, PluginFrontendHost } from '@/shared/plugin-sdk/runtimeLoader'
