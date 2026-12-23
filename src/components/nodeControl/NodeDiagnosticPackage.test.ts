import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  getJob: vi.fn(),
  download: vi.fn(),
  listJobs: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}))

vi.mock('@/shared/api/node_manager', () => ({
  createNodeDiagnosticJobApi: (...args: unknown[]) => mocks.create(...args),
  getNodeDiagnosticJobApi: (...args: unknown[]) => mocks.getJob(...args),
  getNodeDiagnosticDownloadApi: (...args: unknown[]) => mocks.download(...args),
  listNodeDiagnosticJobsApi: (...args: unknown[]) => mocks.listJobs(...args),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: (...args: unknown[]) => mocks.showSuccess(...args),
    showError: (...args: unknown[]) => mocks.showError(...args),
  },
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string) => key,
    te: () => true,
  }),
}))

import NodeDiagnosticPackage from './NodeDiagnosticPackage.vue'

const stubs = {
  'v-card': { template: '<section><slot /></section>' },
  'v-card-title': { template: '<h2><slot /></h2>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-alert': { template: '<div><slot /></div>' },
  'v-select': { template: '<select />' },
  'v-btn': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'v-table': { template: '<table><slot /></table>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-icon': true,
}

const globalConfig = {
  stubs,
  mocks: { $t: (key: string) => key },
  directives: { permission: () => undefined },
}

describe('NodeDiagnosticPackage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('rejects an untrusted diagnostic download URL before navigation', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'request-id' })
    vi.stubGlobal('open', vi.fn())
    mocks.listJobs.mockResolvedValue({ data: { items: [] } })
    mocks.create.mockResolvedValue({ data: { data: { job_id: 'job-1', template: 'network', status: 'succeeded', created_at: '2026-07-16T00:00:00Z' } } })
    mocks.download.mockResolvedValue({ data: { data: { url: 'javascript:alert(1)' } } })

    const wrapper = mount(NodeDiagnosticPackage, {
      props: { nodeUuid: 'node-1', online: true },
      global: globalConfig,
    })

    await (wrapper.vm as any).collect()
    await (wrapper.vm as any).download()
    await flushPromises()

    expect(window.open).not.toHaveBeenCalled()
    expect(mocks.showError).toHaveBeenCalledWith(null, 'node.control.diagnostics.packages.messages.invalidDownloadUrl')
  })

  it('renders localized template, status, and timestamp columns in history table', async () => {
    mocks.listJobs.mockResolvedValue({
      data: {
        items: [{
          job_id: 'job-2',
          template: 'docker',
          status: 'succeeded',
          size_bytes: 2048,
          created_at: '2026-07-16T08:00:00Z',
        }],
      },
    })

    const wrapper = mount(NodeDiagnosticPackage, {
      props: { nodeUuid: 'node-1', online: true },
      global: globalConfig,
    })
    await flushPromises()

    expect(wrapper.text()).not.toContain('node.control.diagnostics.packages.hint')
    expect(wrapper.text()).toContain('node.control.diagnostics.packages.columns.time')
    expect(wrapper.text()).toContain('node.control.diagnostics.packages.templates.docker')
    expect(wrapper.text()).toContain('node.control.diagnostics.packages.statuses.succeeded')
    expect(wrapper.text()).toContain('2 KB')
  })
})
