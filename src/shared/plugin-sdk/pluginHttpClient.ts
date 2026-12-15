import httpClient from "@/shared/api/http"
import { apiPluginsPath } from '@/shared/api/paths'
import { putPluginPresigned, type PresignedUploadOptions } from './presignedUpload'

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

  return {
    pluginId,
    raw: blockedRawClient(),
    async request(urlOrConfig: string | PluginRequestConfig, options: HostRequestConfig = {}, requestOptions: PluginRequestOptions = {}): Promise<PluginResponse> {
      const { url, config, raw } = normalizeRequestInput(urlOrConfig, options, requestOptions)
      const result = await requestHost(client, resolvePluginUrl(pluginId, url, raw), {
        method: config.method || "GET",
        headers: config.headers,
        data: config.data ?? config.body,
        params: config.params,
        responseType: config.responseType,
        withCredentials: config.withCredentials,
        timeout: config.timeout,
        validateStatus: config.validateStatus,
        suppressErrorToast: config.suppressErrorToast,
      })
      const normalized = normalizeHostResult(result)
      return buildPluginResponse(normalized.data, normalized.status, normalized.ok)
    },
    get(url: string, config: HostRequestConfig = {}) {
      return callHostMethod(client, 'get', resolvePluginUrl(pluginId, url), config)
    },
    post(url: string, data?: unknown, config: HostRequestConfig = {}) {
      return callHostMethod(client, 'post', resolvePluginUrl(pluginId, url), data, config)
    },
    put(url: string, data?: unknown, config: HostRequestConfig = {}) {
      return callHostMethod(client, 'put', resolvePluginUrl(pluginId, url), data, config)
    },
    putPresigned(url: string, body: Blob, options: PresignedUploadOptions) {
      return putPluginPresigned(pluginId, url, body, options)
    },
    patch(url: string, data?: unknown, config: HostRequestConfig = {}) {
      return callHostMethod(client, 'patch', resolvePluginUrl(pluginId, url), data, config)
    },
    delete(url: string, config: HostRequestConfig = {}) {
      return callHostMethod(client, 'delete', resolvePluginUrl(pluginId, url), config)
    },
    head(url: string, config: HostRequestConfig = {}) {
      return callHostMethod(client, 'head', resolvePluginUrl(pluginId, url), config)
    },
    options(url: string, config: HostRequestConfig = {}) {
      return callHostMethod(client, 'options', resolvePluginUrl(pluginId, url), config)
    },
  }
}
