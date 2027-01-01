/**
 * 预编译插件前端加载器（零浏览器端 SFC/TS 编译）。
 *
 * 特性：
 * - 拉取并校验后端返回的 ``/api/plugins/{id}/frontend/manifest``（含内容指纹 ``build_hash``）。
 * - 按页面入口并发拉取已预编译的 CJS chunk 与 CSS，全部携带 Bearer JWT，无后缀 404 试探。
 * - 按 ``pluginId + build_hash`` 分桶缓存 chunk 源码与模块导出，跨页面切换复用未变化 chunk。
 * - 生产环境下禁止回退到源码编译；若预编译产物缺失或校验失败，直接返回明确错误。
 */
import axiosplus from '@/shared/api/http'
import { apiPluginsPath } from '@/shared/api/paths'

export interface PrebuiltEntryManifest {
  js: string
  imports: string[]
  dynamic_imports: string[]
  css: string[]
  externals?: string[]
}

export interface PrebuiltChunkMeta {
  imports: string[]
  dynamic_imports: string[]
  css: string[]
  sha256: string
  size: number
}

export interface PrebuiltFrontendManifest {
  schema_version: number
  format: string
  plugin_id: string
  build_hash: string
  version?: string
  api_compat_version?: string
  prebuilt: boolean
  production_strict: boolean
  build_status?: string
  error?: string
  entries: Record<string, PrebuiltEntryManifest>
  chunks: Record<string, PrebuiltChunkMeta>
  styles: Record<string, string>
  i18n: Record<string, { file: string; sha256: string; size: number }>
  assets: Record<string, { file: string; sha256: string; size: number }>
  files: Record<string, { sha256: string; size: number }>
}

const manifestCache = new Map<string, Promise<PrebuiltFrontendManifest | null>>()
const chunkTextCache = new Map<string, Promise<string>>()
const evaluatedChunkCache = new Map<string, Record<string, unknown>>()
const injectedCssNodes = new Map<string, HTMLStyleElement>()
const dynamicModuleNamespaces = new WeakMap<Record<string, unknown>, Record<string, unknown>>()

/** Rollup private CJS chunks may omit the ESM marker even for dynamic imports. */
function asDynamicModuleNamespace(exports: Record<string, unknown>): Record<string, unknown> {
  if (exports.__esModule === true || Reflect.get(exports, Symbol.toStringTag) === 'Module') return exports
  const cached = dynamicModuleNamespaces.get(exports)
  if (cached) return cached

  // Match import() namespace semantics without changing the object used by synchronous require().
  const namespace: Record<string, unknown> = Object.create(null)
  for (const key of Object.keys(exports)) {
    if (key !== '__esModule') {
      Object.defineProperty(namespace, key, { enumerable: true, get: () => exports[key] })
    }
  }
  Object.defineProperties(namespace, {
    __esModule: { value: true },
    [Symbol.toStringTag]: { value: 'Module' },
  })
  Object.freeze(namespace)
  dynamicModuleNamespaces.set(exports, namespace)
  return namespace
}

function normalizeRel(path: string): string {
  return String(path || '')
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .replace(/^frontend\//, '')
    .trim()
}

function resolveChunkPath(fromChunk: string, specifier: string): string {
  const cleanSpec = String(specifier || '').replace(/\\/g, '/')
  if (!cleanSpec.startsWith('.')) return cleanSpec
  const baseParts = normalizeRel(fromChunk).split('/')
  baseParts.pop()
  for (const part of cleanSpec.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (baseParts.length === 0) {
        throw new Error(`预编译 chunk 路径越界: ${specifier} from ${fromChunk}`)
      }
      baseParts.pop()
    } else {
      baseParts.push(part)
    }
  }
  return baseParts.join('/')
}

function distStaticUrl(pluginId: string, relInDist: string, buildHash: string): string {
  const encoded = relInDist
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')
  const suffix = buildHash ? `?h=${encodeURIComponent(buildHash.slice(0, 12))}` : ''
  return `${apiPluginsPath(`/${encodeURIComponent(pluginId)}/static/dist/${encoded}`)}${suffix}`
}

async function fetchDistText(pluginId: string, relInDist: string, buildHash: string): Promise<string> {
  const key = `${pluginId}:${buildHash}:${relInDist}`
  const existing = chunkTextCache.get(key)
  if (existing) return existing
  const url = distStaticUrl(pluginId, relInDist, buildHash)
  const req = axiosplus
    .get(url, { responseType: 'text' })
    .then((res: any) => (typeof res === 'string' ? res : String(res?.data ?? '')))
    .catch((err: unknown) => {
      chunkTextCache.delete(key)
      throw err
    })
  chunkTextCache.set(key, req)
  return req
}

export async function fetchPrebuiltManifest(
  pluginId: string,
  expectedBuildHash = '',
): Promise<PrebuiltFrontendManifest | null> {
  const cacheKey = `${pluginId}:${expectedBuildHash}`
  const existing = manifestCache.get(cacheKey)
  if (existing) return existing

  const url = apiPluginsPath(`/${encodeURIComponent(pluginId)}/frontend/manifest`)
  const req = axiosplus
    .get(url)
    .then((res: any) => {
      const payload = res?.data ?? res
      if (!payload || typeof payload !== 'object') return null
      if (payload.prebuilt === false) {
        return payload as PrebuiltFrontendManifest
      }
      if (payload.format !== 'tenon-cjs-v1' || !payload.build_hash || !payload.entries) {
        return null
      }
      if (expectedBuildHash && expectedBuildHash !== payload.build_hash) {
        throw new Error('PLUGIN_FRONTEND_VERSION_MISMATCH')
      }
      return payload as PrebuiltFrontendManifest
    })
    .catch((err: any) => {
      manifestCache.delete(cacheKey)
      const code = err?.response?.data?.code || err?.code
      if (code === 'PLUGIN_FRONTEND_NOT_BUILT') {
        const msg = err?.response?.data?.message || err?.message || '插件前端预编译产物不可用'
        const wrapped = new Error(msg)
        ;(wrapped as any).code = 'PLUGIN_FRONTEND_NOT_BUILT'
        throw wrapped
      }
      throw err
    })
  manifestCache.set(cacheKey, req)
  return req
}

async function ensureCssInjected(
  pluginId: string,
  buildHash: string,
  cssFiles: string[],
): Promise<void> {
  if (!cssFiles.length || typeof document === 'undefined') return
  await Promise.all(
    cssFiles.map(async (relCss) => {
      const styleKey = `${pluginId}:${buildHash}:${relCss}`
      if (injectedCssNodes.has(styleKey)) return
      const cssText = await fetchDistText(pluginId, relCss, buildHash)
      if (injectedCssNodes.has(styleKey)) return
      const el = document.createElement('style')
      el.dataset.pluginId = pluginId
      el.dataset.pluginBuildHash = buildHash
      el.dataset.pluginPrebuiltCss = relCss
      el.textContent = cssText
      document.head.appendChild(el)
      injectedCssNodes.set(styleKey, el)
    }),
  )
}

export async function loadPrebuiltPluginI18n(
  pluginId: string,
  manifest: PrebuiltFrontendManifest,
  locales: string[],
): Promise<Array<{ locale: string; messages: Record<string, unknown> }>> {
  const i18nMap = manifest.i18n || {}
  const targets = locales.filter((loc) => Boolean(i18nMap[loc]))
  if (!targets.length) return []
  const loaded = await Promise.all(
    targets.map(async (locale) => {
      const meta = i18nMap[locale]
      const raw = await fetchDistText(pluginId, meta.file, manifest.build_hash)
      const parsed = JSON.parse(raw)
      return { locale, messages: parsed as Record<string, unknown> }
    }),
  )
  return loaded
}

/**
 * 并发拉取并执行预编译入口模块（含依赖 chunk、CSS 与动态懒加载子 chunk 支持）。
 */
export async function executePrebuiltEntry(
  pluginId: string,
  entryFile: string,
  manifest: PrebuiltFrontendManifest,
  moduleCache: Record<string, unknown>,
  extraStyleNames: string[] = [],
): Promise<unknown> {
  const normalizedEntry = normalizeRel(entryFile)
  const entryMeta = manifest.entries[normalizedEntry]
  if (!entryMeta) {
    throw new Error(`插件 ${pluginId} 预编译清单缺少入口: ${normalizedEntry}`)
  }

  // 汇总入口及所有静态依赖 chunk 与 CSS
  const requiredJs = [...new Set([entryMeta.js, ...(entryMeta.imports || [])])]
  const requiredCss = new Set<string>(entryMeta.css || [])
  for (const styleName of extraStyleNames) {
    const mapped = manifest.styles?.[normalizeRel(styleName)]
    if (mapped) requiredCss.add(mapped)
  }

  // 并发拉取所有 JS chunk 与 CSS
  const [jsEntries] = await Promise.all([
    Promise.all(
      requiredJs.map(async (relJs) => ({
        relJs,
        code: await fetchDistText(pluginId, relJs, manifest.build_hash),
      })),
    ),
    ensureCssInjected(pluginId, manifest.build_hash, [...requiredCss]),
  ])

  const codeMap = new Map<string, string>()
  for (const item of jsEntries) {
    codeMap.set(item.relJs, item.code)
  }

  // 按插件 + build_hash 隔离模块执行表
  const evaluateChunk = (chunkRel: string): Record<string, unknown> => {
    const cacheKey = `${pluginId}:${manifest.build_hash}:${chunkRel}`
    const cached = evaluatedChunkCache.get(cacheKey)
    if (cached) return cached

    const code = codeMap.get(chunkRel)
    if (code === undefined) {
      throw new Error(`插件 ${pluginId} 缺少已预加载的 chunk: ${chunkRel}`)
    }

    const mod: { exports: Record<string, unknown> } = { exports: {} }
    evaluatedChunkCache.set(cacheKey, mod.exports)

    const localRequire = (specifier: string): unknown => {
      if (Object.prototype.hasOwnProperty.call(moduleCache, specifier)) {
        return moduleCache[specifier]
      }
      if (specifier === 'vuetify/components' && moduleCache['@vuetify-components']) {
        return moduleCache['@vuetify-components']
      }
      if (specifier.startsWith('.')) {
        const target = resolveChunkPath(chunkRel, specifier)
        return evaluateChunk(target)
      }
      throw new Error(`插件 ${pluginId} 运行时请求未授权宿主依赖: ${specifier}`)
    }

    const loadDynamicChunk = async (specifier: string): Promise<Record<string, unknown>> => {
      const target = resolveChunkPath(chunkRel, specifier)
      const chunkMeta = manifest.chunks?.[target]
      const deps = [target, ...(chunkMeta?.imports || [])]
      const css = chunkMeta?.css || []
      const fetched = await Promise.all([
        Promise.all(
          deps.map(async (relJs) => ({
            relJs,
            code: await fetchDistText(pluginId, relJs, manifest.build_hash),
          })),
        ),
        ensureCssInjected(pluginId, manifest.build_hash, css),
      ])
      for (const item of fetched[0]) {
        codeMap.set(item.relJs, item.code)
      }
      return asDynamicModuleNamespace(evaluateChunk(target))
    }

    try {
      const runner = new Function(
        'require',
        'exports',
        'module',
        '__tenonLoadChunk',
        `${code}\n//# sourceURL=tenon-plugin://${encodeURIComponent(pluginId)}/${chunkRel}`,
      )
      runner(localRequire, mod.exports, mod, loadDynamicChunk)
      evaluatedChunkCache.set(cacheKey, mod.exports)
      return mod.exports
    } catch (err) {
      evaluatedChunkCache.delete(cacheKey)
      throw err
    }
  }

  const entryExports = evaluateChunk(entryMeta.js)
  return (entryExports as any)?.default ?? entryExports
}

export function clearPrebuiltPluginCache(pluginId?: string): void {
  const prefix = pluginId ? `${pluginId}:` : ''
  for (const key of [...manifestCache.keys()]) {
    if (!prefix || key.startsWith(prefix)) manifestCache.delete(key)
  }
  for (const key of [...chunkTextCache.keys()]) {
    if (!prefix || key.startsWith(prefix)) chunkTextCache.delete(key)
  }
  for (const key of [...evaluatedChunkCache.keys()]) {
    if (!prefix || key.startsWith(prefix)) evaluatedChunkCache.delete(key)
  }
  for (const [key, node] of [...injectedCssNodes.entries()]) {
    if (!prefix || key.startsWith(prefix)) {
      node.parentNode?.removeChild(node)
      injectedCssNodes.delete(key)
    }
  }
}

export function isStrictPrebuiltMode(): boolean {
  // 生产环境强制预编译，禁止回退到浏览器端源码编译。
  if (typeof import.meta !== 'undefined' && (import.meta as any).env?.PROD) {
    return true
  }
  return false
}
