import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'

const apiMocks = vi.hoisted(() => ({
  getTaskApi: vi.fn(),
  startApi: vi.fn(),
  cancelApi: vi.fn(),
}))

class MockNodeInstallTaskStreamClient {
  static instances: MockNodeInstallTaskStreamClient[] = []
  private handler: ((event: any) => void) | null = null
  connect = vi.fn(async () => {})
  close = vi.fn()

  constructor(public readonly options: any) {
    MockNodeInstallTaskStreamClient.instances.push(this)
  }

  onEvent(handler: (event: any) => void) {
    this.handler = handler
  }

  emit(event: any) {
    this.handler?.(event)
  }
}

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: Record<string, unknown>) => {
        if (!params) return key
        const suffix = Object.entries(params)
          .map(([name, value]) => `${name}=${String(value)}`)
          .join(',')
        return `${key}(${suffix})`
      },
      te: (key: string) => key.startsWith('node.control.install.wizard.stepLabels.'),
    }),
  }
})

vi.mock('@/shared/api/node_install', () => ({
  getNodeInstallTaskApi: (...args: any[]) => apiMocks.getTaskApi(...args),
  startNodeInstallApi: (...args: any[]) => apiMocks.startApi(...args),
  cancelNodeInstallApi: (...args: any[]) => apiMocks.cancelApi(...args),
}))

vi.mock('@/shared/realtime/nodeInstallTaskStream', () => ({
  createNodeInstallTaskStreamClient: (options: any) => new MockNodeInstallTaskStreamClient(options),
}))

vi.mock('@/scripts/utils/dialogs', () => ({
  default: {
    confirm: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showError: vi.fn(),
    showSuccess: vi.fn(),
  },
}))

import dialogs from '@/scripts/utils/dialogs'
import InstallProgressPanel from './InstallProgressPanel.vue'

const stubs = {
  'v-alert': { template: '<div class="stub-alert"><slot /></div>' },
  'v-btn': {
    props: ['disabled', 'loading'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  'v-chip': { template: '<span class="stub-chip"><slot /></span>' },
  'v-icon': { template: '<i class="stub-icon"><slot /></i>' },
  'v-progress-circular': { template: '<span class="stub-spinner" />' },
  'v-progress-linear': {
    props: ['modelValue', 'indeterminate'],
    template: '<div class="stub-progress" :data-value="modelValue" :data-indeterminate="indeterminate" />',
  },
  'v-row': { template: '<div><slot /></div>' },
  'v-col': { template: '<div><slot /></div>' },
  'v-select': {
    props: ['modelValue'],
    template: '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'v-switch': {
    props: ['modelValue'],
    template: '<input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
  },
  'v-text-field': {
    props: ['modelValue', 'label'],
    template: '<input :aria-label="label" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'v-textarea': {
    props: ['modelValue', 'label'],
    template: '<textarea :aria-label="label" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
}

describe('InstallProgressPanel', () => {
  beforeEach(() => {
    MockNodeInstallTaskStreamClient.instances = []
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders stages, progress percentage, metadata and readable step labels', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: {
        task_id: 'task-1',
        status: 2,
        target_host: '10.0.0.12',
        target_os: 'linux',
        target_arch: 'x86_64',
        progress: { current: 1, total: 6 },
        logs: [
          { sequence: 1, step: 'queued', level: 'info', message: '安装任务已创建', created_at: '2026-11-28T08:00:00Z' },
          { sequence: 2, step: 'prepare', level: 'info', message: '安装任务开始', created_at: '2026-11-28T08:00:02Z' },
        ],
      },
    })

    const wrapper = mount(InstallProgressPanel, {
      props: {
        nodeUuid: 'node-1',
        taskId: 'task-1',
        nodeName: 'P4 浏览器隔离节点',
      },
      global: { stubs },
    })

    await flushPromises()

    expect(wrapper.text()).toContain('P4 浏览器隔离节点')
    expect(wrapper.text()).toContain('10.0.0.12')
    expect(wrapper.text()).toContain('linux / x86_64')
    expect(wrapper.text()).toContain('17%')
    expect(wrapper.findAll('.install-progress__stage')).toHaveLength(5)
    expect(wrapper.find('.stub-spinner').exists()).toBe(true)
    expect(wrapper.findAll('.install-progress__log-line')).toHaveLength(2)
    expect(wrapper.text()).toContain('node.control.install.wizard.stepLabels.prepare')
  })

  it('deduplicates SSE logs and keeps success banner visible without force-closing', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: {
        task_id: 'task-1',
        status: 2,
        progress: { current: 1, total: 6 },
        logs: [
          { sequence: 1, step: 'queued', level: 'info', message: 'queued' },
        ],
      },
    })

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1', nodeName: 'Node A' },
      global: { stubs },
    })

    await flushPromises()
    const client = MockNodeInstallTaskStreamClient.instances[0]
    expect(client).toBeDefined()

    // Duplicate log by sequence should be ignored
    client.emit({
      task_id: 'task-1',
      status: 2,
      log: { sequence: 1, step: 'queued', level: 'info', message: 'queued' },
    })
    // New completion event
    client.emit({
      task_id: 'task-1',
      status: 3,
      progress: { current: 6, total: 6 },
      log: { sequence: 2, step: 'complete', level: 'info', message: 'done' },
    })
    await nextTick()

    expect(wrapper.findAll('.install-progress__log-line')).toHaveLength(2)
    expect(wrapper.text()).toContain('node.control.install.wizard.installSuccessTitle')
    expect(wrapper.emitted('status-change')?.some(([s]) => s === 'success')).toBe(true)
    expect(wrapper.emitted('success')).toBeUndefined()
  })

  it('requires confirmation before canceling a running task', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: { task_id: 'task-1', status: 2, progress: { current: 1, total: 6 }, logs: [] },
    })
    apiMocks.cancelApi.mockResolvedValue({ data: {} })

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()

    const cancelBtn = wrapper.findAll('button').find((b) => b.text().includes('node.control.install.actions.cancel'))
    expect(cancelBtn).toBeDefined()

    vi.mocked(dialogs.confirm).mockResolvedValueOnce(false)
    await cancelBtn!.trigger('click')
    await flushPromises()
    expect(apiMocks.cancelApi).not.toHaveBeenCalled()

    vi.mocked(dialogs.confirm).mockResolvedValueOnce(true)
    await cancelBtn!.trigger('click')
    await flushPromises()
    expect(apiMocks.cancelApi).toHaveBeenCalledWith('node-1', 'task-1')
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })

  it('prefills target host on retry and emits task-change with new task id', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: {
        task_id: 'task-1',
        status: 4,
        target_host: '192.0.2.50',
        error_message: 'SSH auth failed',
        logs: [],
      },
    })
    apiMocks.startApi.mockResolvedValue({
      data: { task_id: 'task-2' },
    })

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()

    const retryBtn = wrapper.findAll('button').find((b) => b.text().includes('retryWithNewCredential'))
    await retryBtn!.trigger('click')
    await nextTick()

    const hostInput = wrapper.find('input[aria-label="node.control.install.form.host"]')
    expect((hostInput.element as HTMLInputElement).value).toBe('192.0.2.50')

    await wrapper.find('input[aria-label="node.control.install.form.password"]').setValue('secret')
    await wrapper.find('input[aria-label="common.feedback.verifyCode"]').setValue('123456')

    const confirmBtn = wrapper.findAll('button').find((b) => b.text().includes('common.actions.confirm'))
    await confirmBtn!.trigger('click')
    await flushPromises()

    expect(apiMocks.startApi).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('task-change')).toEqual([['task-2']])
  })
})
