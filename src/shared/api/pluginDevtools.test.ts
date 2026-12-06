import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  axios: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}))

vi.mock('@/shared/api/http', () => ({
  default: mocks.axios,
}))

import {
  analyzePluginDevtoolsApi,
  closePluginTraceSessionApi,
  createPluginTraceSessionApi,
  getPluginDevtoolsCatalogApi,
  getPluginDevtoolsDiagnosticsApi,
  getPluginDevtoolsJobApi,
  getPluginTraceEventsApi,
  probePluginApiApi,
  probePluginStorageApi,
  probePluginStreamApi,
  symbolicatePluginStacktraceApi,
  testPluginDevtoolsApi,
  validatePluginDevtoolsApi,
} from './plugins'

describe('plugin devtools api helpers', () => {
  beforeEach(() => {
    mocks.axios.get.mockReset()
    mocks.axios.post.mockReset()
    mocks.axios.delete.mockReset()
  })

  it('calls catalog and plugin diagnostics endpoints', () => {
    getPluginDevtoolsCatalogApi()
    getPluginDevtoolsDiagnosticsApi('example-agent')
    getPluginDevtoolsJobApi('11111111-1111-1111-1111-111111111111')

    expect(mocks.axios.get).toHaveBeenCalledWith('/api/plugins/devtools/catalog')
    expect(mocks.axios.get).toHaveBeenCalledWith('/api/plugins/example-agent/devtools/diagnostics')
    expect(mocks.axios.get).toHaveBeenCalledWith('/api/plugins/devtools/jobs/11111111-1111-1111-1111-111111111111')
  })

  it('posts validate test and analyze requests with plugin id', () => {
    validatePluginDevtoolsApi('example-agent')
    testPluginDevtoolsApi('example-agent', 'contract')
    analyzePluginDevtoolsApi('example-agent')

    expect(mocks.axios.post).toHaveBeenCalledWith('/api/plugins/devtools/validate', {
      plugin_id: 'example-agent',
      package_ref: '',
    })
    expect(mocks.axios.post).toHaveBeenCalledWith('/api/plugins/devtools/test', {
      plugin_id: 'example-agent',
      package_ref: '',
      target: 'contract',
    })
    expect(mocks.axios.post).toHaveBeenCalledWith('/api/plugins/devtools/analyze', {
      plugin_id: 'example-agent',
      package_ref: '',
    })
  })

  it('uses trace session detail endpoint for close', () => {
    createPluginTraceSessionApi('example-agent', { scopes: ['api'] })
    getPluginTraceEventsApi('example-agent', { limit: 10 })
    closePluginTraceSessionApi('example-agent', '11111111-1111-1111-1111-111111111111')

    expect(mocks.axios.post).toHaveBeenCalledWith('/api/plugins/example-agent/devtools/trace-sessions', { scopes: ['api'] })
    expect(mocks.axios.get).toHaveBeenCalledWith('/api/plugins/example-agent/devtools/traces', { params: { limit: 10 } })
    expect(mocks.axios.delete).toHaveBeenCalledWith('/api/plugins/example-agent/devtools/trace-sessions/11111111-1111-1111-1111-111111111111')
  })

  it('keeps probe payloads inside devtools endpoints', () => {
    probePluginApiApi('example-agent', { route_path: 'health', method: 'GET' })
    probePluginStreamApi('example-agent', 'stream-a')
    probePluginStorageApi('example-agent', 'exports')
    symbolicatePluginStacktraceApi('example-agent', 'at min.js:1:1', 'trace-1')

    expect(mocks.axios.post).toHaveBeenCalledWith('/api/plugins/example-agent/devtools/api-probe', { route_path: 'health', method: 'GET' })
    expect(mocks.axios.post).toHaveBeenCalledWith('/api/plugins/example-agent/devtools/stream-probe', { stream_id: 'stream-a' })
    expect(mocks.axios.post).toHaveBeenCalledWith('/api/plugins/example-agent/devtools/storage-probe', { prefix: 'exports' })
    expect(mocks.axios.post).toHaveBeenCalledWith('/api/plugins/example-agent/devtools/stacktrace-symbolicate', {
      stack: 'at min.js:1:1',
      trace_id: 'trace-1',
    })
  })
})
