import axiosplus from "@/shared/api/http";
import * as vueModule from "vue";
import { apiPluginsPath } from "@/shared/api/paths";
import { DEFAULT_LOCALE, i18n, LOCALE_CHANGED_EVENT, normalizeLocale } from "@/i18n";
import {
  closeWebSocket as closeRealtimeWebSocket,
  createWebSocket as createRealtimeWebSocket,
  getWebSocketBaseUrl as getRealtimeWebSocketBaseUrl,
  withAccessToken as withRealtimeAccessToken,
  withDownloadTicket as withRealtimeDownloadTicket,
  withWsTicket as withRealtimeWsTicket,
} from "@/shared/realtime/client";
import message from "@/scripts/utils/message";
import dialogs from "@/scripts/utils/dialogs";
import { openSelfConfirmation, type SelfConfirmationResult } from '@/features/guard-cards/surfaces/selfConfirmation';
import { createPluginHttpClient, type PluginHttpClient } from './pluginHttpClient'
import { createPluginSDK, pluginSDKKey, type PluginSDK } from './index'
import { hasPermission as hasSessionPermission, type PermissionInput } from '@/shared/session/user'
import { ref } from 'vue'
import { invalidatePluginPageNavigation } from '@/shared/plugin-sdk/pageNavigation'
import { tokenStorage } from '@/shared/auth/tokenStorage'
import {
  clearPrebuiltPluginCache,
  executePrebuiltEntry,
  fetchPrebuiltManifest,
  isStrictPrebuiltMode,
  loadPrebuiltPluginI18n,
} from './prebuiltLoader'
import { registerPluginCleanup, setPluginUnloadBridge } from './runtimeSync'

const externalUnloadHooks = new Set<(pluginId: string) => void>()

export function registerPluginUnloadHook(hook: (pluginId: string) => void): () => void {
  externalUnloadHooks.add(hook)
  return () => externalUnloadHooks.delete(hook)
}

/** 插件 i18n 消息合并版本号：每次成功合并后递增，宿主 UI（侧边栏等）以此为依赖重算插件菜单标题。 */
export const pluginI18nRevision = ref(0)

type HostModuleKey = "vue" | "vue-i18n" | "vue-router" | "pinia" | "vuetify" | "@vuetify-components" | "viewerjs" | "moment" | "echarts" | "crypto-js" | "file-saver" | "jszip"

export interface ComponentMeta {
  plugin_id?: string
  pluginId?: string
  component_name?: string
  componentName?: string
  component_type?: string
  componentType?: string
  entry_file?: string
  entryFile?: string
  title?: string
  icon?: string
  menu_title?: string
  menuTitle?: string
  menu_title_key?: string
  menuTitleKey?: string
  menu_icon?: string
  menuIcon?: string
  menu_order?: number
  menuOrder?: number
  menu_section?: string
  menuSection?: string
  menu_parent?: string
  menuParent?: string
  menu_parent_title?: string
  menuParentTitle?: string
  menu_parent_title_key?: string
  menuParentTitleKey?: string
  menu_parent_icon?: string
  menuParentIcon?: string
  menu_parent_order?: number | null
  menuParentOrder?: number | null
  menu_active_route?: string
  menuActiveRoute?: string
  route_path?: string
  routePath?: string
  required_permission?: string | string[]
  requiredPermission?: string | string[]
  props?: Record<string, any>
  styles?: string[] | string
  scripts?: string[] | string
  frontend_dependencies?: string[] | string
  frontendDependencies?: string[] | string
  i18n_locales?: string[]
  i18nLocales?: string[]
  frontend_version?: string
  frontendVersion?: string
}

export interface PluginFrontendHost {
  listComponents: (componentType: string) => Promise<ComponentMeta[]>
  loadComponent: (pluginId: string, fileName: string, componentMeta?: ComponentMeta) => Promise<any>
  /**
   * 预热插件静态文本缓存。
   *
   * 适合在打开某个组件前预热它的共享依赖（如工具卡片共用壳/工具函数），
   * 让后续按需加载的子组件能瞬时显示。失败会被静默吞掉，不影响主流程。
   */
  preloadStaticText: (pluginId: string, fileNames: string[] | readonly string[], frontendVersion?: string) => Promise<void[]>
  /** 显示全局通知提示（success / error / warning / info） */
  notify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void
  /** 通过宿主模态确认操作；关闭或渲染失败时必须拒绝操作。 */
  confirm: (
    title: string,
    description: string,
    level?: 'warning' | 'error' | 'info' | 'success' | 'primary',
  ) => Promise<boolean>
  /** 本人异步确认：仅服务端确认可重签时弹窗，不处理多人审批。 */
  confirmPendingApproval: (id: string, onFailure?: (reason: string) => void) => Promise<SelfConfirmationResult>
  /** 按宿主当前用户权限判断插件内部功能是否可见。 */
  hasPermission: (permission: PermissionInput) => boolean
}

const styleRefs: Record<string, HTMLStyleElement> = {};
const loadedAssetRefs: Record<string, Promise<HTMLStyleElement>> = {};
const loadedStaticTextRefs: Record<string, Promise<string> | undefined> = {};
const loadedI18nRefs: Record<string, Promise<boolean> | undefined> = {};
const loadedComponentRefs: Record<string, Promise<any> | undefined> = {};
const componentCatalogRefs: Record<string, Promise<ComponentMeta[]> | undefined> = {};

/**
 * 组件目录缓存的身份作用域。
 *
 * ``/api/plugins/components`` 的响应按当前用户权限过滤；会话切换后必须换桶，
 * 否则会复用上一个账号的菜单/挂件清单。登录、登出和跨标签页切换都会更新
 * ``authSessionId`` / ``authSessionEpoch``，token 续期保持不变。
 */
function componentCatalogScope(): string {
  return tokenStorage.getSessionId() ?? 'anonymous';
}
/**
 * 插件静态资源缓存击穿键。
 *
 * 历史实现用 ``Date.now()``，每次刷新页面都变，导致浏览器/HTTP 缓存彻底失效，
 * 即使后端 ETag 也救不了（URL 变了就发完整 GET）。改为一个会话级稳定常量：
 * - 同一次页面加载内 URL 稳定 → 浏览器内复用响应、后端 ETag 可命中 304
 * - 跨页面加载也稳定 → 真正命中浏览器磁盘缓存
 * - 插件升级时，后端文件 mtime 变化 → ETag 变化 → 条件请求拿到新内容
 *
 * 单独的插件版本号（``frontend_version``）仍参与 ``loadedStaticTextRefs`` 缓存键，
 * 升级后 manifest 变化会触发新的缓存桶。
 */
const PLUGIN_STATIC_CACHE_BUST = 'v1';

/**
 * 插件 SFC 直接 import 的 vue-i18n 模块包装：useI18n 返回的 t 额外把
 * pluginI18nRevision 读作渲染依赖。宿主语言切换后插件语言包是异步补合并的，
 * 若渲染只跟踪 locale，会在语言包合并完成前就重渲染并停留在旧语言；
 * 跟踪合并版本号后，合并完成即可驱动插件页面二次渲染切换到新语言。
 */
function createVueI18nHostModule(): Promise<Record<string, unknown>> {
  return import("vue-i18n").then((vueI18n) => {
    const rawUseI18n = vueI18n.useI18n as unknown as (options?: unknown) => Record<string, unknown> | null
    const wrappedUseI18n = (options?: unknown) => {
      const context = rawUseI18n(options)
      if (!context || typeof context.t !== "function") return context
      const originalT = context.t as (...args: unknown[]) => string
      return {
        ...context,
        t: (...args: unknown[]) => {
          void pluginI18nRevision.value
          return originalT(...args)
        },
      }
    }
    return { ...vueI18n, useI18n: wrappedUseI18n }
  })
}

const hostModuleLoaders: Record<HostModuleKey, () => Promise<any>> = {
  vue: async () => vueModule,
  "vue-i18n": async () => createVueI18nHostModule(),
  "vue-router": async () => import("vue-router"),
  pinia: async () => import("pinia"),
  vuetify: async () => import("vuetify"),
  "@vuetify-components": async () => import("vuetify/components"),
  viewerjs: async () => import("viewerjs"),
  moment: async () => import("moment"),
  "echarts": async () => import("echarts"),
  "crypto-js": async () => import("crypto-js"),
  "file-saver": async () => import("file-saver"),
  jszip: async () => import("jszip"),
};

function normalizeList(value: unknown): string[] {
  if (!value) return [];
  if (typeof value === "string") return [value];
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim());
}

function hasMetaKey(componentMeta: ComponentMeta, key: keyof ComponentMeta) {
  return Object.prototype.hasOwnProperty.call(componentMeta, key);
}

function optionalMetaList(
  componentMeta: ComponentMeta,
  snakeKey: keyof ComponentMeta,
  camelKey: keyof ComponentMeta,
): string[] | undefined {
  if (hasMetaKey(componentMeta, snakeKey)) return normalizeList(componentMeta[snakeKey]);
  if (hasMetaKey(componentMeta, camelKey)) return normalizeList(componentMeta[camelKey]);
  return undefined;
}

function metaList(
  componentMeta: ComponentMeta,
  snakeKey: keyof ComponentMeta,
  camelKey: keyof ComponentMeta,
): string[] {
  return optionalMetaList(componentMeta, snakeKey, camelKey) ?? [];
}

function metaString(
  componentMeta: ComponentMeta,
  snakeKey: keyof ComponentMeta,
  camelKey: keyof ComponentMeta,
): string {
  const raw = hasMetaKey(componentMeta, snakeKey)
    ? componentMeta[snakeKey]
    : componentMeta[camelKey];
  return String(raw || "").trim();
}

function normalizePluginAssetPath(fileName: string): string {
  const normalized = String(fileName || "").replace(/\\/g, "/").replace(/^\.?\//, "");
  const parts: string[] = [];
  for (const part of normalized.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) {
        throw new Error(`插件前端资源路径不能越过根目录: ${fileName}`);
      }
      parts.pop();
      continue;
    }
    parts.push(part);
  }
  return parts.join("/");
}

function pluginStaticUrl(pluginId: string, fileName: string): string {
  const cleanName = normalizePluginAssetPath(fileName);
  return apiPluginsPath(`/${pluginId}/static/${cleanName}`);
}

function resolvePluginRuntimePath(pluginId: string, requestedUrl: string): string {
  const rawUrl = String(requestedUrl || "");
  if (/^(?:https?:)?\/\//i.test(rawUrl)) {
    throw new Error(`插件 ${pluginId} 不允许加载外部前端资源: ${rawUrl}`);
  }
  if (rawUrl.startsWith("@/")) {
    return normalizePluginAssetPath(rawUrl.slice(2));
  }
  if (rawUrl.startsWith("~/")) {
    return normalizePluginAssetPath(rawUrl.slice(2));
  }
  const staticPrefix = apiPluginsPath(`/${pluginId}/static/`);
  if (rawUrl.startsWith(staticPrefix)) {
    return normalizePluginAssetPath(rawUrl.slice(staticPrefix.length));
  }
  return normalizePluginAssetPath(rawUrl);
}

function resolvePluginRuntimeUrl(pluginId: string, requestedUrl: string): string {
  return pluginStaticUrl(pluginId, resolvePluginRuntimePath(pluginId, requestedUrl));
}

const PLUGIN_RUNTIME_RESOLVE_EXTENSIONS = [".ts", ".tsx", ".vue", ".mjs", ".js", ".jsx", ".json"];

function hasPluginRuntimeExtension(fileName: string): boolean {
  const lastPart = String(fileName || "").split("/").pop() || "";
  return /\.[A-Za-z0-9]+$/.test(lastPart);
}

function pluginRuntimePathCandidates(runtimePath: string): string[] {
  if (hasPluginRuntimeExtension(runtimePath)) return [runtimePath];
  return PLUGIN_RUNTIME_RESOLVE_EXTENSIONS.map((extension) => `${runtimePath}${extension}`);
}

function withPluginStaticCacheBust(url: string): string {
  return `${url}${url.includes("?") ? "&" : "?"}_plugin_v=${PLUGIN_STATIC_CACHE_BUST}`;
}

function unwrapTextResponse(response: any) {
  if (typeof response === "string") return response;
  if (typeof response?.data === "string") return response.data;
  return response;
}

function unwrapJsonResponse(response: any) {
  if (typeof response === "string") return JSON.parse(response);
  if (typeof response?.data === "string") return JSON.parse(response.data);
  if (response?.data && typeof response.data === "object") return response.data;
  return response;
}

function unwrapComponentList(response: any): ComponentMeta[] {
  const payload = response?.data ?? response
  return Array.isArray(payload)
    ? payload.filter((item) => item && typeof item === 'object')
    : []
}

export function listPluginFrontendComponents(componentType: string): Promise<ComponentMeta[]> {
  const normalizedType = String(componentType || '').trim()
  if (!normalizedType) return Promise.resolve([])
  const cacheKey = `${componentCatalogScope()}:${normalizedType}`
  const existing = componentCatalogRefs[cacheKey]
  if (existing) return existing

  const request = axiosplus
    .get(apiPluginsPath('/components'), { params: { placement: normalizedType } })
    .then(unwrapComponentList)
    .catch((error) => {
      delete componentCatalogRefs[cacheKey]
      throw error
    })
  componentCatalogRefs[cacheKey] = request
  return request
}

/**
 * 拉取插件菜单项清单（用于侧边栏）。
 *
 * 与 ``listPluginFrontendComponents`` 共享 ``componentCatalogRefs``，
 * 使用专属缓存桶 ``__menu__``，避免 sidebar / global / app_bar 等多个调用方
 * 各自发起 ``GET /api/plugins/components`` 请求。后端对未识别的 placement
 * 会回退到菜单分支，这里不带 placement 参数保持语义清晰。
 */
export function listPluginMenuComponents(): Promise<ComponentMeta[]> {
  const cacheKey = `${componentCatalogScope()}:__menu__`
  const existing = componentCatalogRefs[cacheKey]
  if (existing) return existing

  const request = axiosplus
    .get(apiPluginsPath('/components'))
    .then(unwrapComponentList)
    .catch((error) => {
      delete componentCatalogRefs[cacheKey]
      throw error
    })
  componentCatalogRefs[cacheKey] = request
  return request
}

/**
 * 清空组件清单缓存。
 *
 * 在插件启用/禁用/重载后通过事件总线触发，强制下次访问重新拉取最新清单。
 */
export function invalidatePluginComponentsCatalog(): void {
  invalidatePluginPageNavigation()
  for (const key of Object.keys(componentCatalogRefs)) {
    delete componentCatalogRefs[key]
  }
}

const pluginFrontendHost: PluginFrontendHost = {
  listComponents: listPluginFrontendComponents,
  loadComponent(pluginId: string, fileName: string, componentMeta: ComponentMeta = {}) {
    return loadPluginVueComponent(pluginId, fileName, componentMeta)
  },
  preloadStaticText(pluginId: string, fileNames: string[] | readonly string[], frontendVersion = '') {
    return preloadPluginStaticText(pluginId, fileNames, frontendVersion)
  },
  notify(msg: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') {
    // 委托宿主统一的 message 工具，避免每个插件重复实现 snackbar
    const text = String(msg ?? '')
    if (!text) return
    switch (type) {
      case 'success': message.showSuccess(null, text); break
      case 'error': message.showError(null, text); break
      case 'warning': message.showWarning(null, text); break
      case 'info':
      default: message.showInfo(null, text); break
    }
  },
  async confirm(
    title: string,
    description: string,
    level: 'warning' | 'error' | 'info' | 'success' | 'primary' = 'warning',
  ) {
    try {
      return Boolean(await dialogs.confirm(title, description, level))
    } catch {
      return false
    }
  },
  confirmPendingApproval: openSelfConfirmation,
  hasPermission(permission: PermissionInput) {
    return hasSessionPermission(permission)
  },
}

async function loadAssetText(pluginId: string, fileName: string): Promise<string> {
  const resp = await axiosplus.get(withPluginStaticAuthUrl(pluginStaticUrl(pluginId, fileName)), { responseType: "text" });
  const text = unwrapTextResponse(resp);
  if (typeof text !== "string") {
    throw new Error(`插件资源内容不是文本: ${fileName}`);
  }
  return text;
}

function withPluginStaticAuthUrl(url: string): string {
  // 插件运行时通过 axios 拉取静态 SFC/TS/CSS/i18n，axios 拦截器会携带 JWT。
  // download_ticket 只保留给无法设置 Authorization 头的浏览器直链下载场景。
  return withPluginStaticCacheBust(url);
}

function loadPluginStaticText(
  pluginId: string,
  fileName: string,
  frontendVersion = "",
): Promise<string> {
  const normalizedFileName = normalizePluginAssetPath(fileName);
  const versionKey = String(frontendVersion || "").trim();
  const cacheKey = `${pluginId}:${versionKey}:${normalizedFileName}`;
  const existing = loadedStaticTextRefs[cacheKey];
  if (existing) return existing;

  // vue3-sfc-loader 可能在同一组件树解析中重复请求同一个 SFC/TS 依赖；
  // 缓存 Promise 可以同时去重并发请求和后续重复请求。
  const request = axiosplus
    .get(withPluginStaticAuthUrl(pluginStaticUrl(pluginId, normalizedFileName)), { responseType: "text" })
    .then((response) => {
      const text = unwrapTextResponse(response);
      if (typeof text !== "string") {
        throw new Error(`插件资源内容不是文本: ${normalizedFileName}`);
      }
      return text;
    })
    .catch((error) => {
      delete loadedStaticTextRefs[cacheKey];
      throw error;
    });
  loadedStaticTextRefs[cacheKey] = request;
  return request;
}

/**
 * 预热插件静态文本缓存。
 *
 * 在首次加载某个插件组件前，把它的共享依赖（如 ToolCardShell、工具卡片工具函数）
 * 提前拉取并缓存，避免首个工具调用渲染时出现 catalog→SFC→共享文件 的串行请求链路，
 * 让首个工具卡片能瞬时显示。重复调用同一文件会命中缓存，不会发起新请求。
 *
 * @param pluginId 插件标识
 * @param fileNames 需要预热的相对路径文件列表
 * @param frontendVersion 可选的插件前端版本，用于缓存分桶
 */
export function preloadPluginStaticText(
  pluginId: string,
  fileNames: string[] | readonly string[],
  frontendVersion = "",
): Promise<void[]> {
  const targets = Array.isArray(fileNames) ? fileNames : Array.from(fileNames);
  return Promise.all(
    targets.map((fileName) =>
      loadPluginStaticText(pluginId, fileName, frontendVersion).then(() => undefined).catch(() => undefined),
    ),
  );
}

async function buildModuleCache(pluginHttpClient: PluginHttpClient, pluginSDK: PluginSDK, frontendDependencies: unknown = []): Promise<Record<string, any>> {
  const moduleCache: Record<string, any> = {
    vue: vueModule,
    axios: pluginHttpClient,
    "@tenon/plugin-sdk": await import("./index"),
    "@tenon/plugin-ui": await import("./plugin-ui"),
    pluginSDK,
    vuetify: await hostModuleLoaders.vuetify(),
    "@vuetify-components": await hostModuleLoaders["@vuetify-components"](),
    "@/shared/two-factor/TwoFactorVerifier.vue": await import("@/shared/two-factor/TwoFactorVerifier.vue"),
    "@/shared/two-factor/model": await import("@/shared/two-factor/model"),
    "@/shared/api/two_factor": await import("@/shared/api/two_factor"),
  };
  const requested = normalizeList(frontendDependencies);
  for (const dependency of requested) {
    if (dependency === 'axios') {
      moduleCache.axios = pluginHttpClient;
      continue;
    }
    const loader = hostModuleLoaders[dependency as HostModuleKey];
    if (!loader) {
      throw new Error(`插件声明了不支持的前端依赖: ${dependency}`);
    }
    moduleCache[dependency] = await loader();
  }
  return moduleCache;
}

function upsertStyleRef(
  key: string,
  datasetName: "pluginComponent" | "pluginModuleStyle" | "pluginAsset",
  datasetValue: string,
  textContent: string,
) {
  if (styleRefs[key]) {
    styleRefs[key].textContent = textContent;
    return styleRefs[key];
  }
  const style = Object.assign(document.createElement("style"), { textContent });
  style.dataset[datasetName] = datasetValue;
  document.head.appendChild(style);
  styleRefs[key] = style;
  return style;
}

function removeStyleRef(key: string) {
  const style = styleRefs[key]
  if (style?.parentNode) {
    style.parentNode.removeChild(style)
  }
  delete styleRefs[key]
}

export function unloadPluginFrontend(pluginId: string) {
  const stylePrefix = `${pluginId}:`
  for (const key of Object.keys(styleRefs)) {
    const style = styleRefs[key]
    const datasetValue = style?.dataset.pluginComponent || style?.dataset.pluginModuleStyle || style?.dataset.pluginAsset || ''
    if (datasetValue.startsWith(stylePrefix)) {
      removeStyleRef(key)
    }
  }
  for (const key of Object.keys(loadedAssetRefs)) {
    if (key.startsWith(`style:${pluginId}:`)) {
      delete loadedAssetRefs[key]
    }
  }
  for (const key of Object.keys(loadedStaticTextRefs)) {
    if (key.startsWith(`${pluginId}:`)) {
      delete loadedStaticTextRefs[key]
    }
  }
  for (const key of Object.keys(loadedI18nRefs)) {
    if (key.startsWith(`${pluginId}:`)) {
      delete loadedI18nRefs[key]
    }
  }
  for (const key of Object.keys(loadedComponentRefs)) {
    if (key.startsWith(`${pluginId}:`)) {
      delete loadedComponentRefs[key]
    }
  }
  clearPrebuiltPluginCache(pluginId)
  for (const hook of externalUnloadHooks) {
    try {
      hook(pluginId)
    } catch {
      // 忽略单个卸载钩子异常
    }
  }
  invalidatePluginComponentsCatalog()
}
setPluginUnloadBridge(unloadPluginFrontend)

function createSfcStyleInjector(pluginId: string, entryFileName: string) {
  const scopedChunkCounts: Record<string, number> = {};
  let globalChunkCount = 0;

  return (textContent: string, scopeId?: string) => {
    const scopeKey = scopeId || `${entryFileName}:global`;
    const chunkIndex = scopeId ? (scopedChunkCounts[scopeId] || 0) : globalChunkCount;
    if (scopeId) {
      scopedChunkCounts[scopeId] = chunkIndex + 1;
    } else {
      globalChunkCount += 1;
    }
    const styleKey = `${pluginId}:${scopeKey}:${chunkIndex}`;
    upsertStyleRef(`sfc:${styleKey}`, "pluginComponent", styleKey, textContent);
  };
}

async function handleRuntimeModule(
  pluginId: string,
  type: string,
  getContentData: (asBinary: boolean) => Promise<string | ArrayBuffer>,
  path: unknown,
) {
  if (type !== ".css") return undefined;

  const fileName = normalizePluginAssetPath(String(path || ""));
  const textContent = await getContentData(false);
  if (typeof textContent !== "string") {
    throw new Error(`插件 CSS 资源内容不是文本: ${fileName}`);
  }
  const styleKey = `${pluginId}:${fileName}`;
  upsertStyleRef(`module:${styleKey}`, "pluginModuleStyle", styleKey, textContent);
  return {};
}

function injectStyleAsset(pluginId: string, fileName: string) {
  const key = `style:${pluginId}:${fileName}`;
  const existing = loadedAssetRefs[key];
  if (existing) return existing;

  loadedAssetRefs[key] = loadAssetText(pluginId, fileName)
    .then((textContent) => {
      return upsertStyleRef(key, "pluginAsset", key, textContent);
    })
    .catch((error) => {
      delete loadedAssetRefs[key];
      throw error;
    });
  return loadedAssetRefs[key];
}

async function injectComponentAssets(pluginId: string, componentMeta: ComponentMeta = {}) {
  const styles = normalizeList(componentMeta.styles);
  const scripts = normalizeList(componentMeta.scripts);
  if (scripts.length > 0) {
    throw new Error(`插件 ${pluginId} 不允许声明额外脚本资源`);
  }
  await Promise.all(styles.map((fileName) => injectStyleAsset(pluginId, fileName)));
}

function getCurrentLocale() {
  const locale = i18n.global.locale;
  return normalizeLocale(typeof locale === "string" ? locale : locale.value);
}

async function loadPluginLocaleMessages(pluginId: string, locale: string) {
  const normalizedLocale = normalizeLocale(locale);
  const key = `${pluginId}:${normalizedLocale}`;
  if (loadedI18nRefs[key]) return loadedI18nRefs[key];

  // 失败（网络错误 / 语言包缺失）时移除缓存项，保证宿主再次切换语言或重试时能重新拉取；
  // 成功合并的 (插件, 语言) 组合保持缓存，会话内不重复请求。
  loadedI18nRefs[key] = Promise.resolve(withPluginStaticAuthUrl(pluginStaticUrl(pluginId, `i18n/${normalizedLocale}.json`)))
    .then((url) => axiosplus.get(url, { responseType: "json" }))
    .then((response) => {
      const messages = unwrapJsonResponse(response);
      if (messages && typeof messages === "object") {
        i18n.global.mergeLocaleMessage(normalizedLocale, messages as Record<string, unknown>);
        pluginI18nRevision.value += 1;
        return true;
      }
      return false;
    })
    .catch(() => false)
    .then((ok) => {
      if (!ok) delete loadedI18nRefs[key];
      return ok;
    });

  return loadedI18nRefs[key];
}

/** 插件 i18n 加载登记：pluginId → 声明的 i18n_locales（undefined 表示未声明）。
 *  宿主会话内切换语言（LOCALE_CHANGED_EVENT）后按此登记补齐新语言的插件语言包，
 *  保证已加载的插件页面与宿主 UI 一起切换语言，而不是停留在加载时的语言。 */
const pluginI18nRegistry = new Map<string, string[] | undefined>();

function rememberPluginI18n(pluginId: string, availableLocales?: string[]) {
  if (!pluginId) return
  const normalized = availableLocales?.map((locale) => normalizeLocale(locale)).filter((locale) => Boolean(locale))
  const previous = pluginI18nRegistry.get(pluginId)
  if (!normalized) {
    pluginI18nRegistry.set(pluginId, previous)
    return
  }
  pluginI18nRegistry.set(pluginId, previous ? Array.from(new Set([...previous, ...normalized])) : normalized)
}

let pluginI18nLocaleHookInstalled = false

/** 宿主语言切换后为所有已登记插件补拉语言包：合并默认语言与当前语言，
 *  已合并过的 (插件, 语言) 组合命中 promise 缓存自动跳过；新语言合并成功
 *  后 pluginI18nRevision 递增，触发宿主侧边栏等依赖方重算插件菜单标题。 */
export function refreshPluginI18nOnLocaleChange(): void {
  const entries = Array.from(pluginI18nRegistry.entries());
  void Promise.all(entries.map(([pluginId, locales]) => loadPluginI18n(pluginId, locales)));
}

/** 安装语言切换补合并钩子（模块级单次安装）：监听宿主语言切换事件，
 *  调用 refreshPluginI18nOnLocaleChange 让已加载的插件页面跟随切换语言。 */
export function installPluginI18nLocaleHook(): void {
  if (pluginI18nLocaleHookInstalled || typeof window === "undefined") return;
  pluginI18nLocaleHookInstalled = true;
  window.addEventListener(LOCALE_CHANGED_EVENT, () => {
    refreshPluginI18nOnLocaleChange();
  });
}

installPluginI18nLocaleHook();

async function loadPluginI18n(pluginId: string, availableLocales?: string[]) {
  rememberPluginI18n(pluginId, availableLocales);
  const requested = Array.from(new Set([DEFAULT_LOCALE, getCurrentLocale()]));
  // availableLocales 是插件前端组件经 component meta 显式声明的语言包清单（i18n_locales）；
  // undefined 表示未声明（通用插件当前均未声明），回退到无差别拉取「默认 + 当前」语言，
  // 缺失的语言包静默 404 不影响页面。
  const locales = availableLocales
    ? requested.filter((locale) => availableLocales.includes(normalizeLocale(locale)))
    : requested;
  if (locales.length === 0) return;
  await Promise.all(locales.map((locale) => loadPluginLocaleMessages(pluginId, locale)));
}

/**
 * 预取声明了 menu_title_key / menu_parent_title_key 的插件语言包。
 *
 * 插件 i18n 原本只在进入该插件页面加载组件时才合并，侧边栏因此只能显示
 * 未翻译的 menu_title 回退值。菜单清单加载后按插件去重预取（仅默认语言与
 * 当前语言），合并完成会递增 pluginI18nRevision 触发侧边栏重算；单次会话
 * 内已合并过的插件语言包不会重复拉取。
 */
export async function preloadPluginMenuI18n(items: readonly ComponentMeta[]): Promise<void> {
  const pluginIds = new Set<string>();
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const titleKey = typeof item.menu_title_key === "string" ? item.menu_title_key.trim() : "";
    const parentKey = typeof item.menu_parent_title_key === "string" ? item.menu_parent_title_key.trim() : "";
    if (!titleKey && !parentKey) continue;
    const pluginId = typeof item.plugin_id === "string" ? item.plugin_id.trim() : "";
    if (pluginId) pluginIds.add(pluginId);
  }
  await Promise.all([...pluginIds].map((pluginId) => loadPluginI18n(pluginId)));
}

async function loadPluginVueComponentUncached(pluginId: string, fileName: string, componentMeta: ComponentMeta = {}) {
  const pluginHttpClient = createPluginHttpClient({ pluginId });
  const pluginSDK = createPluginSDK({
    pluginId,
    permissions: [],
    client: axiosplus,
    notify: pluginFrontendHost.notify,
    hasPermission: (permission) => pluginFrontendHost.hasPermission(permission as PermissionInput),
    i18n: (key, params) => {
      try {
        void pluginI18nRevision.value
        return i18n.global.t(key, params as any)
      } catch {
        return key
      }
    },
  })
  const pluginRealtimeClient = {
    closeWebSocket: closeRealtimeWebSocket,
    async createWebSocket(...args: Parameters<typeof createRealtimeWebSocket>) {
      const ws = await createRealtimeWebSocket(...args)
      registerPluginCleanup(pluginId, () => {
        try {
          if (typeof (ws as any)?.close === 'function') (ws as any).close()
        } catch {
          // 忽略关闭异常
        }
      })
      return ws
    },
    getWebSocketBaseUrl: getRealtimeWebSocketBaseUrl,
    getPluginWebSocketUrl(path = '') {
      const cleanPath = String(path || '').replace(/^\/+/, '')
      return `${getRealtimeWebSocketBaseUrl()}${apiPluginsPath(`/${pluginId}/ws${cleanPath ? `/${cleanPath}` : ''}`)}`
    },
    withAccessToken: withRealtimeAccessToken,
    withWsTicket: withRealtimeWsTicket,
    withDownloadTicket: withRealtimeDownloadTicket,
  };

  // 1. 优先尝试加载经服务端完整性校验的预编译产物（生产环境强制，禁止回退源码编译）
  const expectedBuildHash = metaString(componentMeta, "frontend_build_hash" as any, "frontendBuildHash" as any)
  const strictPrebuilt = isStrictPrebuiltMode()
  let prebuiltManifest = null
  try {
    if (strictPrebuilt || expectedBuildHash) prebuiltManifest = await fetchPrebuiltManifest(pluginId, expectedBuildHash)
  } catch (err: any) {
    if (strictPrebuilt || err?.code === 'PLUGIN_FRONTEND_NOT_BUILT') {
      throw err
    }
  }

  let component: unknown
  if (prebuiltManifest && prebuiltManifest.prebuilt !== false && prebuiltManifest.entries) {
    const normalizedEntry = normalizePluginAssetPath(fileName)
    const entryMeta = prebuiltManifest.entries[normalizedEntry]
    const extraDeps = new Set<string>([
      ...metaList(componentMeta, "frontend_dependencies", "frontendDependencies"),
      ...((entryMeta?.externals || []).filter((dep) => dep in hostModuleLoaders)),
    ])
    const moduleCache = await buildModuleCache(pluginHttpClient, pluginSDK, [...extraDeps])
    const currentLocale = normalizeLocale((i18n.global.locale as any)?.value ?? String(i18n.global.locale))
    const i18nBundles = await loadPrebuiltPluginI18n(
      pluginId,
      prebuiltManifest,
      [...new Set([DEFAULT_LOCALE, currentLocale])],
    )
    if (i18nBundles.length > 0) {
      for (const bundle of i18nBundles) {
        i18n.global.mergeLocaleMessage(bundle.locale, bundle.messages as any)
      }
      pluginI18nRevision.value += 1
    }
    component = await executePrebuiltEntry(
      pluginId,
      normalizedEntry,
      prebuiltManifest,
      moduleCache,
      metaList(componentMeta, "styles", "styles"),
    )
  } else {
    if (import.meta.env.PROD || strictPrebuilt || prebuiltManifest?.production_strict) {
      const reason = prebuiltManifest?.error || '生产环境禁止回退到浏览器端源码编译，请先完成插件前端预编译'
      throw new Error(`插件 ${pluginId} 前端不可用: ${reason}`)
    }
    // 仅开发调试模式按需动态导入 vue3-sfc-loader 回退源码编译
    await loadPluginI18n(pluginId, optionalMetaList(componentMeta, "i18n_locales", "i18nLocales"));
    await injectComponentAssets(pluginId, componentMeta);
    const moduleCache = await buildModuleCache(
      pluginHttpClient,
      pluginSDK,
      metaList(componentMeta, "frontend_dependencies", "frontendDependencies"),
    );
    const { loadModule } = await import("vue3-sfc-loader");
    component = await loadModule(`./${fileName}`, {
      moduleCache,
      async getFile(url: string) {
        const runtimePath = resolvePluginRuntimePath(pluginId, url);
        const candidates = pluginRuntimePathCandidates(runtimePath);
        let lastError: any = null;
        let lastFetchUrl = "";
        try {
          for (const candidate of candidates) {
            const fetchUrl = withPluginStaticAuthUrl(resolvePluginRuntimeUrl(pluginId, candidate));
            lastFetchUrl = fetchUrl;
            try {
              return await loadPluginStaticText(
                pluginId,
                candidate,
                metaString(componentMeta, "frontend_version", "frontendVersion"),
              );
            } catch (error) {
              lastError = error;
            }
          }
        } catch (error: any) {
          lastError = error;
        }
        const messageText = lastError?.message || lastError;
        console.error(`[plugin-loader][getFile] ${pluginId}/${fileName}`, { url, fetchUrl: lastFetchUrl, message: messageText });
        throw new Error(`插件 ${pluginId} 资源 ${fileName} 加载失败: ${messageText}`);
      },
      addStyle: createSfcStyleInjector(pluginId, fileName),
      handleModule(type: string, getContentData: (asBinary: boolean) => Promise<string | ArrayBuffer>, path: unknown) {
        return handleRuntimeModule(pluginId, type, getContentData, path);
      },
      log(type: string, ...args: any[]) {
        console.log(`[sfc-loader][${type}]`, ...args);
      },
    });
  }

  return vueModule.defineComponent({
    name: `PluginRuntimeWrapper_${pluginId}_${fileName.replace(/[^A-Za-z0-9_]/g, '_')}`,
    inheritAttrs: false,
    setup(_props, { attrs, slots }) {
      vueModule.provide('httpClient', pluginHttpClient);
      vueModule.provide('realtimeClient', pluginRealtimeClient);
      vueModule.provide('pluginFrontendHost', pluginFrontendHost);
      vueModule.provide('pluginSDK', pluginSDK);
      vueModule.provide(pluginSDKKey, pluginSDK);
      return () => vueModule.h(component as any, attrs, slots);
    },
  });
}

export function loadPluginVueComponent(pluginId: string, fileName: string, componentMeta: ComponentMeta = {}) {
  const normalizedPluginId = String(pluginId || '').trim()
  const normalizedFileName = normalizePluginAssetPath(fileName)
  const frontendVersion = metaString(componentMeta, "frontend_version", "frontendVersion")
  const key = `${normalizedPluginId}:${normalizedFileName}:${frontendVersion}`
  const existing = loadedComponentRefs[key]
  if (existing) return existing

  const request = loadPluginVueComponentUncached(normalizedPluginId, normalizedFileName, componentMeta)
    .catch((error) => {
      delete loadedComponentRefs[key]
      throw error
    })
  loadedComponentRefs[key] = request
  return request
}

/**
 * 拉取插件静态页面元数据。
 *
 * 用于宿主在进入插件动态路由前预取页面 manifest。路径统一走
 * ``apiPluginsPath``，避免散落硬编码 ``/api/plugins``。
 */
export async function loadPluginPage(pluginId: string, pagePath: string): Promise<Record<string, unknown>> {
  const url = apiPluginsPath(`/${encodeURIComponent(pluginId)}/pages/${encodeURIComponent(pagePath)}`)
  const { data } = await axiosplus.get(url)
  return data
}
