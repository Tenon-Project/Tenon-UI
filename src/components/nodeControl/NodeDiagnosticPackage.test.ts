import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  getJob: vi.fn(),
  download: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}))

vi.mock('@/shared/api/node_manager', () => ({
  createNodeDiagnosticJobApi: (...args: unknown[]) => mocks.create(...args),
  getNodeDiagnosticJobApi: (...args: unknown[]) => mocks.getJob(...args),
  getNodeDiagnosticDownloadApi: (...args: unknown[]) => mocks.download(...args),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: (...args: unknown[]) => mocks.showSuccess(...args),
    showError: (...args: unknown[]) => mocks.showError(...args),
  },
}))

import NodeDiagnosticPackage from './NodeDiagnosticPackage.vue'

const stubs = {
  'v-card': { template: '<section><slot /></section>' },
  'v-card-title': { template: '<h2><slot /></h2>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-alert': { template: '<div><slot /></div>' },
  'v-select': { template: '<select />' },
  'v-btn': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'v-icon': true,
}

describe('NodeDiagnosticPackage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('rejects an untrusted diagnostic download URL before navigation', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'request-id' })
    vi.stubGlobal('open', vi.fn())
    mocks.create.mockResolvedValue({ data: { data: { job_id: 'job-1', status: 'succeeded' } } })
    mocks.download.mockResolvedValue({ data: { data: { url: 'javascript:alert(1)' } } })

    const wrapper = mount(NodeDiagnosticPackage, {
      props: { nodeUuid: 'node-1', online: true },
      global: { stubs },
    })

    await (wrapper.vm as any).collect()
    await (wrapper.vm as any).download()
    await flushPromises()

    expect(window.open).not.toHaveBeenCalled()
    expect(mocks.showError).toHaveBeenCalledWith(null, '诊断包下载链接无效')
  })
})
