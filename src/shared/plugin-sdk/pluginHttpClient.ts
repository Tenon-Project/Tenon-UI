import httpClient from "@/shared/api/http"
import { apiPluginsPath } from '@/shared/api/paths'
import { putPluginPresigned, type PresignedUploadOptions } from './presignedUpload'
import { createPluginLifecycleGuard, isPluginSubmissionBlocked } from './editGuard'
import { registerPluginCleanup } from './runtimeSync'

type HostRequestConfig = Record<string, unknown>
type HostMethod = 'get' | 'post' | 'put' | 'patch' | 'delete' | 'head' | 'options'

export interface HostHttpClient {
  request?: (config: HostRequestConfig) => Promise<unknown>
  get?: (url: string, config?: HostRequestConfig) => Promise<unknown>
  post?: (url: string, data?: unknown, config?: HostRequestConfig) => Promise<unknown>
  put?: (url: string, data?: unknown, config?: HostRequestConfig) => Promise<unknown>
  patch?: (url: string, data?: unknown, config?: HostRequestConfig) => Promise<unknown>
  delete?: (url: string, config?: HostRequestConfig) => Promise<unknown>
  head?: (url: string, config?: HostRequestConfig) => Promise<unknown>
  options?: (url: string, config?: HostRequestConfig) => Promise<unknown>
}

interface PluginHttpClientOptions {
  pluginId?: string | null
  client?: HostHttpClient
}

interface PluginRequestOptions {
  raw?: boolean
}

interface PluginRequestConfig extends HostRequestConfig {
  url?: string
  raw?: boolean
  body?: unknown
  data?: unknown
}

interface PluginResponse {
  ok: boolean
  status: number
  data: unknown
  json: () => Promise<unknown>
  text: () => Promise<string>
}

export interface PluginHttpClient {
  pluginId: string | null
  raw: HostHttpClient
  request: (urlOrConfig: string | PluginRequestConfig, options?: HostRequestConfig, requestOptions?: PluginRequestOptions) => Promise<PluginResponse>
  get: (url: string, config?: HostRequestConfig) => Promise<unknown>
  post: (url: string, data?: unknown, config?: HostRequestConfig) => Promise<unknown>
  put: (url: string, data?: unknown, config?: HostRequestConfig) => Promise<unknown>
  putPresigned: (url: string, body: Blob, options: PresignedUploadOptions) => Promise<void>
  patch: (url: string, data?: unknown, config?: HostRequestConfig) => Promise<unknown>
  delete: (url: string, config?: HostRequestConfig) => Promise<unknown>
  head: (url: string, config?: HostRequestConfig) => Promise<unknown>
  options: (url: string, config?: HostRequestConfig) => Promise<unknown>
}

export type PluginHttpErrorCode =
  | 'PLUGIN_HTTP_RAW_HOST_ACCESS_DENIED'
  | 'PLUGIN_HTTP_ABSOLUTE_URL_DENIED'
  | 'PLUGIN_HTTP_HOST_API_DENIED'
  | 'PLUGIN_HTTP_CROSS_PLUGIN_DENIED'
  | 'PLUGIN_HTTP_PATH_TRAVERSAL'
  | 'PLUGIN_UPDATE_INCOMPATIBLE_BLOCKED'

export class PluginHttpError extends Error {
  code: PluginHttpErrorCode

  constructor(code: PluginHttpErrorCode) {
    super(code)
    this.name = 'PluginHttpError'
    this.code = code
  }
}

function unwrapApiPayload(result: unknown): unknown {
  if (result && typeof result === "object" && "status" in result && "data" in result) {
    return (result as { data: unknown }).data
  }
  return result
}

function normalizeHostResult(result: unknown): { data: unknown; status: number; ok: boolean } {
  if (
    result &&
    typeof result === "object" &&
    typeof (result as { status?: unknown }).status === "number" &&
    ((result as unknown) as { status: number }).status >= 100 &&
    ((result as unknown) as { status: number }).status <= 599 &&
    ("data" in result || "statusText" in result || "headers" in result)
  ) {
    const status = ((result as unknown) as { status: number }).status
    return {
      data: unwrapApiPayload((result as { data?: unknown }).data),
      status,
      ok: status >= 200 && status < 300,
    }
  }
  return {
    data: unwrapApiPayload(result),
    status: 200,
    ok: true,
  }
}

function isAbsoluteUrl(url: string): boolean {
  return /^(?:[a-z][a-z\d+\-.]*:)?\/\//i.test(url) || /^[a-z][a-z\d+\-.]*:/i.test(url)
}

function splitUrlSuffix(path: string): { pathname: string; suffix: string } {
  const match = String(path || '').trim().match(/^([^?#]*)([?#].*)?$/)
  return {
    pathname: match?.[1] ?? '',
    suffix: match?.[2] ?? '',
  }
}

function normalizeRelativePath(path: string): string {
  const { pathname, suffix } = splitUrlSuffix(path)
  let cleanPath = pathname.replace(/^\.\/+/, '').replace(/^\/+/, '')
  if (!cleanPath) {
    return suffix
  }
  const segments = cleanPath.split('/').filter(Boolean)
  if (segments.some((segment) => segment === '..')) {
    throw new PluginHttpError('PLUGIN_HTTP_PATH_TRAVERSAL')
  }
  cleanPath = segments.join('/')
  return `/${cleanPath}${suffix}`
}

function assertRawAllowed(raw: boolean): void {
  if (raw) {
    throw new PluginHttpError('PLUGIN_HTTP_RAW_HOST_ACCESS_DENIED')
  }
}

function resolvePluginUrl(
  pluginId: string | null | undefined,
  url: string,
  raw = false,
): string {
  const target = String(url || '').trim()
  assertRawAllowed(raw)
  if (!target) {
    return target
  }
  if (isAbsoluteUrl(target)) {
    throw new PluginHttpError('PLUGIN_HTTP_ABSOLUTE_URL_DENIED')
  }
  if (!pluginId) {
    if (target.startsWith('/api/plugins/')) {
      return target
    }
    if (target.startsWith('/api/')) {
      throw new PluginHttpError('PLUGIN_HTTP_HOST_API_DENIED')
    }
    throw new PluginHttpError('PLUGIN_HTTP_CROSS_PLUGIN_DENIED')
  }
  const base = apiPluginsPath(`/${pluginId}`)
  if (target === base || target.startsWith(`${base}/`) || target.startsWith(`${base}?`) || target.startsWith(`${base}#`)) {
    return target
  }
  if (target.startsWith('/api/plugins/')) {
    throw new PluginHttpError('PLUGIN_HTTP_CROSS_PLUGIN_DENIED')
  }
  if (target.startsWith('/api/')) {
    throw new PluginHttpError('PLUGIN_HTTP_HOST_API_DENIED')
  }
  const relative = normalizeRelativePath(target)
  return `${base}${relative.startsWith('/') ? relative : `/${relative}`}`
}

function buildPluginResponse(payload: unknown, status = 200, ok = status >= 200 && status < 300): PluginResponse {
  return {
    ok,
    status,
    data: payload,
    json: async () => payload,
    text: async () => (typeof payload === "string" ? payload : JSON.stringify(payload ?? null)),
  }
}

function requestHost(client: HostHttpClient, url: string, options: HostRequestConfig = {}) {
  if (typeof client.request === 'function') {
    return client.request({ url, ...options })
  }
  throw new Error('Host HTTP client must provide a request method')
}

function callHostMethod(
  client: HostHttpClient,
  method: HostMethod,
  url: string,
  ...args: unknown[]
) {
  const config = (args[0] || {}) as HostRequestConfig
  const data = args[0]
  const bodyConfig = (args[1] || {}) as HostRequestConfig
  switch (method) {
    case 'get': {
      const fn = typeof client.get === 'function' ? client.get.bind(client) : null
      return fn ? fn(url, config) : requestHost(client, url, { method: 'GET', ...config })
    }
    case 'delete': {
      const fn = typeof client.delete === 'function' ? client.delete.bind(client) : null
      return fn ? fn(url, config) : requestHost(client, url, { method: 'DELETE', ...config })
    }
    case 'head': {
      const fn = typeof client.head === 'function' ? client.head.bind(client) : null
      return fn ? fn(url, config) : requestHost(client, url, { method: 'HEAD', ...config })
    }
    case 'options': {
      const fn = typeof client.options === 'function' ? client.options.bind(client) : null
      return fn ? fn(url, config) : requestHost(client, url, { method: 'OPTIONS', ...config })
    }
    case 'post': {
      const fn = typeof client.post === 'function' ? client.post.bind(client) : null
      return fn ? fn(url, data, bodyConfig) : requestHost(client, url, { method: 'POST', data, ...bodyConfig })
    }
    case 'put': {
      const fn = typeof client.put === 'function' ? client.put.bind(client) : null
      return fn ? fn(url, data, bodyConfig) : requestHost(client, url, { method: 'PUT', data, ...bodyConfig })
    }
    case 'patch': {
      const fn = typeof client.patch === 'function' ? client.patch.bind(client) : null
      return fn ? fn(url, data, bodyConfig) : requestHost(client, url, { method: 'PATCH', data, ...bodyConfig })
    }
  }
}

function normalizeRequestInput(
  urlOrConfig: string | PluginRequestConfig,
  options: HostRequestConfig = {},
  requestOptions: PluginRequestOptions = {},
): { url: string; config: HostRequestConfig; raw: boolean } {
  if (typeof urlOrConfig === 'string') {
    const { raw = false, ...config } = options as HostRequestConfig & { raw?: boolean }
    return {
      url: urlOrConfig,
      config,
      raw: Boolean(requestOptions.raw || raw),
    }
  }

  const {
    url = '',
    raw = false,
    body,
    data,
    ...config
  } = urlOrConfig || {}
  const { raw: optionRaw = false, ...restOptions } = options as HostRequestConfig & { raw?: boolean }
  const mergedConfig = { ...config, ...restOptions }
  if (mergedConfig.data === undefined) {
    mergedConfig.data = data !== undefined ? data : body
  }
  return {
    url,
    config: mergedConfig,
    raw: Boolean(requestOptions.raw || raw || optionRaw),
  }
}

function blockedRawClient(): HostHttpClient {
  const reject = (): Promise<never> => Promise.reject(new PluginHttpError('PLUGIN_HTTP_RAW_HOST_ACCESS_DENIED'))
  return {
    request: reject,
    get: reject,
    post: reject,
    put: reject,
    patch: reject,
    delete: reject,
    head: reject,
    options: reject,
  }
}

export function resolvePluginApiUrl(
  pluginId: string | null | undefined,
  url: string,
  raw = false,
): string {
  return resolvePluginUrl(pluginId, url, raw)
}

export function createPluginHttpClient(options: PluginHttpClientOptions = {}): PluginHttpClient {
  const client = options.client ?? httpClient
  const pluginId = options.pluginId?.trim() || null

  const checkMutationAllowed = (method: string): PluginHttpError | null => {
    const upper = String(method || 'GET').toUpperCase()
    if (
      pluginId &&
      upper !== 'GET' &&
      upper !== 'HEAD' &&
      upper !== 'OPTIONS' &&
      isPluginSubmissionBlocked(pluginId)
    ) {
      return new PluginHttpError('PLUGIN_UPDATE_INCOMPATIBLE_BLOCKED')
    }
    return null
  }

  const withPluginAbortGuard = <T>(
    config: HostRequestConfig,
    dispatch: (guardedConfig: HostRequestConfig) => Promise<T>,
    mutation = false,
  ): Promise<T> => {
    const run = (cfg: HostRequestConfig): Promise<T> => {
      if (!mutation || !pluginId) return dispatch(cfg)
      return trackSubmit(pluginId, cfg)
    }
    const trackSubmit = async (pluginId: string, cfg: HostRequestConfig): Promise<T> => {
      const guard = createPluginLifecycleGuard(pluginId)
      try {
        const id = guard.beginSubmit()
        try {
          const result = await dispatch(cfg)
          guard.endSubmit(id, 'succeeded')
          return result
        } catch (error) {
          guard.endSubmit(id, 'unknown')
          throw error
        }
      } finally {
        guard.dispose()
      }
    }
    const shouldAttachSignal =
      Boolean(pluginId) &&
      typeof AbortController !== 'undefined' &&
      (client === httpClient || Boolean(config.signal))
    if (!shouldAttachSignal) {
      return run(config)
    }
    const controller = new AbortController()
    const externalSignal = config.signal as AbortSignal | undefined
    const onExternalAbort = () => controller.abort()
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort()
      else externalSignal.addEventListener('abort', onExternalAbort, { once: true })
    }
    const unregister = registerPluginCleanup(pluginId!, () => controller.abort())
    return run({ ...config, signal: controller.signal }).finally(() => {
      unregister()
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort)
    })
  }

  return {
    pluginId,
    raw: blockedRawClient(),
    async request(urlOrConfig: string | PluginRequestConfig, options: HostRequestConfig = {}, requestOptions: PluginRequestOptions = {}): Promise<PluginResponse> {
      const { url, config, raw } = normalizeRequestInput(urlOrConfig, options, requestOptions)
      const method = String(config.method || 'GET').toUpperCase()
      const blocked = checkMutationAllowed(method)
      if (blocked) throw blocked
      const result = await withPluginAbortGuard(config, (guarded) => {
        const reqCfg: HostRequestConfig = {
          method,
          headers: guarded.headers,
          data: guarded.data ?? guarded.body,
          params: guarded.params,
          responseType: guarded.responseType,
          withCredentials: guarded.withCredentials,
          timeout: guarded.timeout,
          validateStatus: guarded.validateStatus,
          suppressErrorToast: guarded.suppressErrorToast,
        }
        if (guarded.signal !== undefined) reqCfg.signal = guarded.signal
        return requestHost(client, resolvePluginUrl(pluginId, url, raw), reqCfg)
      }, !['GET', 'HEAD', 'OPTIONS'].includes(method))
      const normalized = normalizeHostResult(result)
      return buildPluginResponse(normalized.data, normalized.status, normalized.ok)
    },
    get(url: string, config: HostRequestConfig = {}) {
      return withPluginAbortGuard(config, (guarded) =>
        callHostMethod(client, 'get', resolvePluginUrl(pluginId, url), guarded),
      )
    },
    post(url: string, data?: unknown, config: HostRequestConfig = {}) {
      const blocked = checkMutationAllowed('POST')
      if (blocked) return Promise.reject(blocked)
      return withPluginAbortGuard(config, (guarded) =>
        callHostMethod(client, 'post', resolvePluginUrl(pluginId, url), data, guarded),
        true,
      )
    },
    put(url: string, data?: unknown, config: HostRequestConfig = {}) {
      const blocked = checkMutationAllowed('PUT')
      if (blocked) return Promise.reject(blocked)
      return withPluginAbortGuard(config, (guarded) =>
        callHostMethod(client, 'put', resolvePluginUrl(pluginId, url), data, guarded),
        true,
      )
    },
    putPresigned(url: string, body: Blob, options: PresignedUploadOptions) {
      const blocked = checkMutationAllowed('PUT')
      if (blocked) return Promise.reject(blocked)
      return putPluginPresigned(pluginId, url, body, options)
    },
    patch(url: string, data?: unknown, config: HostRequestConfig = {}) {
      const blocked = checkMutationAllowed('PATCH')
      if (blocked) return Promise.reject(blocked)
      return withPluginAbortGuard(config, (guarded) =>
        callHostMethod(client, 'patch', resolvePluginUrl(pluginId, url), data, guarded),
        true,
      )
    },
    delete(url: string, config: HostRequestConfig = {}) {
      const blocked = checkMutationAllowed('DELETE')
      if (blocked) return Promise.reject(blocked)
      return withPluginAbortGuard(config, (guarded) =>
        callHostMethod(client, 'delete', resolvePluginUrl(pluginId, url), guarded),
        true,
      )
    },
    head(url: string, config: HostRequestConfig = {}) {
      return withPluginAbortGuard(config, (guarded) =>
        callHostMethod(client, 'head', resolvePluginUrl(pluginId, url), guarded),
      )
    },
    options(url: string, config: HostRequestConfig = {}) {
      return withPluginAbortGuard(config, (guarded) =>
        callHostMethod(client, 'options', resolvePluginUrl(pluginId, url), guarded),
      )
    },
  }
}
