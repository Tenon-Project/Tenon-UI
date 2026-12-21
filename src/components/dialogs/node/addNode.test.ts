import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'

const apiMocks = vi.hoisted(() => ({
  getNodeInstallTaskApi: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('@/store/webSiteSetting', () => ({
  useWebsiteSettingStore: () => ({
    viewMode: { nodeAddMode: 'Multiple' },
  }),
}))

vi.mock('@/shared/api/node_install', () => ({
  getNodeInstallTaskApi: (...args: unknown[]) => apiMocks.getNodeInstallTaskApi(...args),
}))

vi.mock('@/components/dialogs/node/create/single_mode.vue', () => ({
  default: {
    name: 'SingleMode',
    emits: ['success', 'error', 'created-refresh'],
    template: '<div data-testid="single-mode-stub" />',
  },
}))

vi.mock('@/components/dialogs/node/create/multiple_mode.vue', () => ({
  default: {
    name: 'MultipleMode',
    emits: ['success', 'error', 'update:autoInstall'],
    template: '<div data-testid="multiple-mode-stub" />',
  },
}))

vi.mock('@/components/nodeControl/InstallProgressPanel.vue', () => ({
  default: {
    name: 'InstallProgressPanel',
    props: ['nodeUuid', 'taskId'],
    emits: ['status-change', 'task-change', 'success'],
    template: '<div data-testid="install-progress-stub">{{ nodeUuid }}:{{ taskId }}</div>',
  },
}))

import AddNodeDialog from './addNode.vue'

const vuetify = createVuetify()

const stubs = {
  VDialog: { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
}

describe('addNode dialog', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    apiMocks.getNodeInstallTaskApi.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('switches multiple mode submit label when autoInstall is toggled', async () => {
    const wrapper = mount(AddNodeDialog, {
      props: { flag: true },
      global: { plugins: [vuetify], stubs },
    })

    expect(wrapper.get('[data-testid="add-node-submit-btn"]').text()).toContain('node.create.saveAndDownloadConfig')

    wrapper.findComponent({ name: 'MultipleMode' }).vm.$emit('update:autoInstall', true)
    await flushPromises()

    expect(wrapper.get('[data-testid="add-node-submit-btn"]').text()).toContain('node.control.install.wizard.batchStartInstall')
    wrapper.unmount()
  })

  it('polls batch install task statuses and keeps batch list intact when inspecting a single task', async () => {
    apiMocks.getNodeInstallTaskApi.mockResolvedValue({
      data: { status: 3, error_message: '' },
    })

    const wrapper = mount(AddNodeDialog, {
      props: { flag: true },
      global: { plugins: [vuetify], stubs },
    })

    wrapper.findComponent({ name: 'MultipleMode' }).vm.$emit('success', {
      batch_install: true,
      tasks: [
        { node_name: 'node-a', node_uuid: 'uuid-a', task_id: 'task-a', status: 'running' },
      ],
    })
    await flushPromises()

    // Trigger polling timer
    await vi.advanceTimersByTimeAsync(1600)
    await flushPromises()
    expect(apiMocks.getNodeInstallTaskApi).toHaveBeenCalledWith('uuid-a', 'task-a')
    expect(wrapper.text()).toContain('node.control.install.status.success')

    // Inspect single node progress while keeping batch list
    await wrapper.get('[data-testid="batch-task-inspect-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="install-progress-stub"]').text()).toBe('uuid-a:task-a')
    expect(wrapper.find('[data-testid="back-to-batch-list-btn"]').exists()).toBe(true)

    // Back to batch list restores table
    await wrapper.get('[data-testid="back-to-batch-list-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="batch-task-inspect-btn"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
