/**
 * 插件 SDK 公共门面 — 所有插件相关的对外 API 都从这里导出。
 *
 * 实现拆在同目录下：
 * - ``./index``           ：``createPluginSDK`` 工厂、``PluginSDK`` 接口
 * - ``./runtimeLoader``   ：插件 SFC 加载、CSS/i18n 注入、组件目录拉取
 * - ``./pluginHttpClient``：插件 HTTP 客户端（路径前缀化、路径穿越保护）
 * - ``./routePathMatch``  ：路由 path 模式匹配
 * - ``./hostSlotApi``     ：宿主插槽 API
 * - ``./HostSlot.vue``    ：插槽渲染组件
 *
 * 历史路径 ``@/scripts/plugins/*`` 已降级为 re-export shim，仅为兼容存量调用。
 */
export {
  createPluginSDK,
  providePluginSDK,
  usePluginHost,
  usePluginCapabilities,
  usePluginDebug,
  usePluginDownload,
  usePluginFeature,
  usePluginForm,
  usePluginHttp,
  usePluginI18n,
  usePluginInfiniteQuery,
  usePluginLazyComponent,
  usePluginLazyVisible,
  usePluginLocalState,
  usePluginNotification,
  usePluginPagedQuery,
  usePluginPermission,
  usePluginPersistentState,
  usePluginPolling,
  usePluginPreferences,
  usePluginRealtime,
  usePluginRouter,
  usePluginSDK,
  usePluginSSE,
  usePluginSessionState,
  usePluginSettings,
  usePluginState,
  usePluginStorage,
  usePluginStream,
  usePluginTask,
  usePluginTheme,
  usePluginTime,
  usePluginUpload,
  usePluginUserPreference,
  usePluginWebSocket,
  validateDependency,
} from './index'
export type {
  PluginSDK,
  PluginRealtime,
  PluginStorage,
  PluginLogger,
  NotifyType,
  HostHttpClient,
  PluginHttpClient,
  RealtimeClient,
  WebSocketConfig,
} from './index'
export * from './plugin-ui'
export { PluginStreamClient, mountGuardCardBridge } from '@/shared/plugin-sdk/index'
export type {
  StreamEvent,
  StreamTicket,
  PluginStreamClientStatus,
  GuardCardReadyMessage,
  GuardCardRenderMessage,
  GuardCardResizeMessage,
  MountGuardCardBridgeOptions,
} from '@/shared/plugin-sdk/index'
export {
  loadPluginVueComponent,
  listPluginFrontendComponents,
  unloadPluginFrontend,
  loadPluginPage,
} from './runtimeLoader'
export type { ComponentMeta, PluginFrontendHost } from './runtimeLoader'
export {
  createPluginHttpClient,
  resolvePluginApiUrl,
} from './pluginHttpClient'
export type { PresignedUploadOptions } from './presignedUpload'
export {
  fetchSlotContributions,
  isReservedHostSlotId,
  RESERVED_HOST_SLOT_IDS,
} from './hostSlotApi'
export type { HostSlotContribution, ReservedHostSlotId } from './hostSlotApi'
export { matchPluginRoutePath } from './routePathMatch'
export { resolvePluginPageComponent } from './pageResolver'
export type {
  PluginPageComponentMeta,
  PluginPageRequiredPermission,
  ResolvePluginPageOptions,
} from './pageResolver'
export { default as HostSlot } from './HostSlot.vue'
