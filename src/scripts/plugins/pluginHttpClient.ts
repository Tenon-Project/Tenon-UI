/**
 * @deprecated 历史路径，统一插件 SDK 已迁移至 ``@/shared/plugin-sdk``。
 *
 * 本文件仅作为 re-export shim 兼容旧 import 路径，新代码请：
 *
 *   import { createPluginHttpClient } from '@/shared/plugin-sdk/pluginHttpClient'
 *
 * 或通过 ``@/shared/plugin-sdk`` 门面导入。
 */
export {
  createPluginHttpClient,
  resolvePluginApiUrl,
} from '@/shared/plugin-sdk/pluginHttpClient'
export type {
  HostHttpClient,
  PluginHttpClient,
} from '@/shared/plugin-sdk/pluginHttpClient'
