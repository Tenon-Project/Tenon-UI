import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import type { ComponentPublicInstance } from 'vue'
import { nextTick } from 'vue'

const apiMocks = vi.hoisted(() => ({
  getTaskApi: vi.fn(),
  getCredentialApi: vi.fn(),
  startApi: vi.fn(),
  cancelApi: vi.fn(),
  submitSudoApi: vi.fn(),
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
  getNodeInstallCredentialApi: (...args: any[]) => apiMocks.getCredentialApi(...args),
  startNodeInstallApi: (...args: any[]) => apiMocks.startApi(...args),
  cancelNodeInstallApi: (...args: any[]) => apiMocks.cancelApi(...args),
  submitNodeInstallSudoPasswordApi: (...args: any[]) => apiMocks.submitSudoApi(...args),
}))

vi.mock('@/shared/realtime/nodeInstallTaskStream', () => ({
  createNodeInstallTaskStreamClient: (options: any) => new MockNodeInstallTaskStreamClient(options),
}))

vi.mock('@/scripts/utils/dialogs', () => ({
  default: {
    confirm: vi.fn(),
  },
}))

const twoFactorMocks = vi.hoisted(() => ({
  collectOperationTwoFactorCode: vi.fn(),
}))

vi.mock('@/shared/two-factor/operationGate', () => ({
  collectOperationTwoFactorCode: () => twoFactorMocks.collectOperationTwoFactorCode(),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showError: vi.fn(),
    showSuccess: vi.fn(),
  },
}))

const apiErrorMocks = vi.hoisted(() => ({
  showRequestError: vi.fn(),
}))

vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: apiErrorMocks.showRequestError,
}))

import dialogs from '@/scripts/utils/dialogs'
import message from '@/scripts/utils/message'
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

type PanelWrapper = VueWrapper<ComponentPublicInstance>

const findButton = (wrapper: PanelWrapper, text: string) => (
  wrapper.findAll('button').find((button) => button.text().includes(text))
)

const clickButton = async (wrapper: PanelWrapper, text: string): Promise<void> => {
  await findButton(wrapper, text)!.trigger('click')
}

describe('InstallProgressPanel', () => {
  beforeEach(() => {
    MockNodeInstallTaskStreamClient.instances = []
    vi.clearAllMocks()
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders stages, cancel action and progress bar without repeating node identity', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: {
        task_id: 'task-1',
        status: 2,
        target_host: '10.0.0.12',
        target_os: 'linux',
        target_arch: 'x86_64',
        created_at: '2026-11-28T08:00:00Z',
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
      },
      global: { stubs },
    })

    await flushPromises()

    // 节点名/主机/平台已在节点控制页展示，面板内不再重复
    expect(wrapper.text()).not.toContain('10.0.0.12')
    expect(wrapper.text()).not.toContain('linux / x86_64')
    // 百分比不再以文字呈现，进度只由进度条承载
    expect(wrapper.text()).not.toContain('17%')
    expect(wrapper.find('.stub-progress').attributes('data-value')).toBe('17')
    // 运行中显示取消入口
    expect(wrapper.find('button[aria-label="node.control.install.actions.cancel"]').exists()).toBe(true)
    // 指标区保留耗时
    expect(wrapper.text()).toContain('node.control.install.wizard.elapsed')
    expect(wrapper.findAll('.install-progress__stage')).toHaveLength(5)
    expect(wrapper.find('.stub-spinner').exists()).toBe(true)
    expect(wrapper.findAll('.install-progress__log-line')).toHaveLength(2)
    expect(wrapper.text()).toContain('node.control.install.wizard.stepLabels.prepare')
  })

  it('refreshes on stream open when the worker failed before subscription', async () => {
    apiMocks.getTaskApi.mockResolvedValueOnce({ data: { status: 1, logs: [] } })
      .mockResolvedValueOnce({ data: { status: 4, error_message: 'SSH connection failed', logs: [
        { step: 'failed', message: 'SSH connection failed' },
      ] } })
    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()
    const client = MockNodeInstallTaskStreamClient.instances[0]!
    client.options.onStatus('open')
    await flushPromises()
    expect(wrapper.text()).toContain('SSH connection failed')
    expect(client.close).toHaveBeenCalled()
    expect(wrapper.find('.install-progress__log-step, .install-progress__terminal-count, .install-progress__stream-indicator, .install-progress__status-chip').exists()).toBe(false)
    wrapper.unmount()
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
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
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

    const cancelBtn = wrapper.findAll('button').find((b) => b.attributes('aria-label') === 'node.control.install.actions.cancel')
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
        action: 1,
        status: 4,
        target_host: '192.0.2.50',
        error_message: 'SSH auth failed',
        logs: [],
      },
    })
    apiMocks.startApi.mockResolvedValue({
      data: { task_id: 'task-2' },
    })
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('123456')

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
    expect(wrapper.find('input[aria-label="common.feedback.verifyCode"]').exists()).toBe(false)

    await wrapper.find('input[aria-label="node.control.install.form.password"]').setValue('secret')

    const confirmBtn = wrapper.findAll('button').find((b) => b.text().includes('common.actions.confirm'))
    await confirmBtn!.trigger('click')
    await flushPromises()

    expect(twoFactorMocks.collectOperationTwoFactorCode).toHaveBeenCalledTimes(1)
    expect(apiMocks.startApi).toHaveBeenCalledTimes(1)
    expect(apiMocks.startApi).toHaveBeenCalledWith('node-1', expect.objectContaining({ code: '123456' }))
    expect(wrapper.emitted('task-change')).toEqual([['task-2']])
  })

  it('keeps the retry task unchanged when the two-factor prompt is dismissed', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: {
        task_id: 'task-1',
        action: 1,
        status: 4,
        target_host: '192.0.2.50',
        error_message: 'SSH auth failed',
        logs: [],
      },
    })
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue(null)

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()

    const retryBtn = wrapper.findAll('button').find((b) => b.text().includes('retryWithNewCredential'))
    await retryBtn!.trigger('click')
    await nextTick()
    await wrapper.find('input[aria-label="node.control.install.form.password"]').setValue('secret')

    const confirmBtn = wrapper.findAll('button').find((b) => b.text().includes('common.actions.confirm'))
    await confirmBtn!.trigger('click')
    await flushPromises()

    expect(apiMocks.startApi).not.toHaveBeenCalled()
    expect(wrapper.emitted('task-change')).toBeUndefined()
  })

  it('retries with the original action and install options', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: {
        task_id: 'task-1',
        action: 2,
        status: 4,
        enable_docker: true,
        auto_elevate_root: true,
        target_host: '192.0.2.50',
        error_message: 'pip install timed out',
        logs: [],
      },
    })
    apiMocks.startApi.mockResolvedValue({ data: { task_id: 'task-2' } })
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('123456')

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text().includes('retryWithNewCredential'))!.trigger('click')
    await nextTick()
    await wrapper.find('input[aria-label="node.control.install.form.password"]').setValue('secret')
    await wrapper.findAll('button').find((b) => b.text().includes('common.actions.confirm'))!.trigger('click')
    await flushPromises()

    // 用户只重新提供凭证：安装动作、Docker 与提权选项都沿用失败的那次任务。
    expect(apiMocks.startApi).toHaveBeenCalledWith('node-1', expect.objectContaining({
      action: 'reinstall',
      enable_docker: true,
      auto_elevate_root: true,
      allow_unknown_host: false,
      use_saved_credential: false,
      ssh: expect.objectContaining({ host: '192.0.2.50', port: 22, username: 'root', auth_method: 'password' }),
    }))
    wrapper.unmount()
  })

  it('preserves safe_config overrides when retrying a failed install task', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: {
        task_id: 'task-1',
        action: 1,
        status: 4,
        enable_docker: true,
        auto_elevate_root: true,
        safe_config: {
          connect_terminal: false,
          docker_manager: true,
          file_manager_root: '/srv/data',
        },
        target_host: '192.0.2.50',
        error_message: 'timeout',
        logs: [],
      },
    })
    apiMocks.startApi.mockResolvedValue({ data: { task_id: 'task-2' } })
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('123456')

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text().includes('retryWithNewCredential'))!.trigger('click')
    await nextTick()
    await wrapper.find('input[aria-label="node.control.install.form.password"]').setValue('secret')
    await wrapper.findAll('button').find((b) => b.text().includes('common.actions.confirm'))!.trigger('click')
    await flushPromises()

    expect(apiMocks.startApi).toHaveBeenCalledWith('node-1', expect.objectContaining({
      action: 'install',
      enable_docker: true,
      safe_config: {
        connect_terminal: false,
        docker_manager: true,
        file_manager_root: '/srv/data',
      },
    }))
    wrapper.unmount()
  })

  it('offers retry for a canceled install but never for an uninstall or a running task', async () => {
    const mountWith = async (action: number, status: number) => {
      apiMocks.getTaskApi.mockResolvedValue({ data: { task_id: 'task-1', action, status, logs: [] } })
      const wrapper = mount(InstallProgressPanel, {
        props: { nodeUuid: 'node-1', taskId: 'task-1' },
        global: { stubs },
      })
      await flushPromises()
      const offered = wrapper.findAll('button').some((b) => b.text().includes('retryWithNewCredential'))
      wrapper.unmount()
      return offered
    }

    expect(await mountWith(1, 5)).toBe(true)
    expect(await mountWith(3, 4)).toBe(false)
    expect(await mountWith(2, 2)).toBe(false)
  })

  it('keeps the list snapshot and offers a reload when the task detail cannot be read', async () => {
    apiMocks.getTaskApi.mockRejectedValueOnce(new Error('network down'))
    const wrapper = mount(InstallProgressPanel, {
      props: {
        nodeUuid: 'node-1',
        taskId: 'task-1',
        initialTask: { task_id: 'task-1', action: 1, status: 4, target_host: '192.0.2.50', error_message: 'SSH auth failed' },
      },
      global: { stubs },
    })
    await flushPromises()

    const buttonTexts = () => wrapper.findAll('button').map((button) => button.text())

    // 状态取自任务列表快照：已结束的任务没有取消入口，也不会去订阅实时事件。
    expect(wrapper.text()).toContain('SSH auth failed')
    // 快照里的主机地址不再在面板内重复展示
    expect(wrapper.text()).not.toContain('192.0.2.50')
    expect(wrapper.find('[aria-label="node.control.install.actions.cancel"]').exists()).toBe(false)
    expect(buttonTexts().some((text) => text.includes('retryWithNewCredential'))).toBe(true)
    expect(MockNodeInstallTaskStreamClient.instances).toHaveLength(0)
    expect(wrapper.find('[data-testid="install-detail-failed"]').exists()).toBe(true)

    apiMocks.getTaskApi.mockResolvedValue({
      data: { task_id: 'task-1', action: 1, status: 4, error_message: 'SSH auth failed', logs: [{ sequence: 1, step: 'failed', message: 'SSH auth failed' }] },
    })
    await wrapper.find('[data-testid="install-detail-failed"] button').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="install-detail-failed"]').exists()).toBe(false)
    expect(wrapper.findAll('.install-progress__log-line')).toHaveLength(1)
    wrapper.unmount()
  })

  it('shows neither status actions nor a live subscription while the task state is unknown', async () => {
    apiMocks.getTaskApi.mockRejectedValue(new Error('network down'))
    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()

    const buttonTexts = wrapper.findAll('button').map((button) => button.text())
    expect(wrapper.find('[aria-label="node.control.install.actions.cancel"]').exists()).toBe(false)
    expect(buttonTexts.some((text) => text.includes('retryWithNewCredential'))).toBe(false)
    expect(wrapper.find('[data-testid="install-detail-failed"]').exists()).toBe(true)
    expect(MockNodeInstallTaskStreamClient.instances).toHaveLength(0)
    expect(wrapper.emitted('status-change')).toBeUndefined()

    // 状态未知时不摆阶段条、进度条和状态横幅：看着像在排队，实际只是没读到任务。
    expect(wrapper.find('.install-progress__stepper').exists()).toBe(false)
    expect(wrapper.find('.install-progress__meter').exists()).toBe(false)
    expect(wrapper.find('.stub-progress').exists()).toBe(false)
    expect(wrapper.findAll('.stub-alert')).toHaveLength(0)
    wrapper.unmount()
  })

  it('treats a successful response without task detail as an unreadable task', async () => {
    apiMocks.getTaskApi.mockResolvedValue({ data: undefined })
    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="install-detail-failed"]').exists()).toBe(true)
    expect(wrapper.find('.install-progress__stepper').exists()).toBe(false)
    expect(wrapper.emitted('status-change')).toBeUndefined()
    expect(MockNodeInstallTaskStreamClient.instances).toHaveLength(0)
    wrapper.unmount()
  })

  it('suspends the live subscription on request and resumes it through reload', async () => {
    apiMocks.getTaskApi.mockResolvedValue({ data: { task_id: 'task-1', status: 2, logs: [] } })
    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()
    expect(MockNodeInstallTaskStreamClient.instances).toHaveLength(1)
    const first = MockNodeInstallTaskStreamClient.instances[0]
    const panel = wrapper.vm as unknown as { suspend: () => void; reload: () => Promise<void> }

    panel.suspend()
    expect(first.close).toHaveBeenCalledTimes(1)

    await panel.reload()
    await flushPromises()
    expect(MockNodeInstallTaskStreamClient.instances).toHaveLength(2)
    expect(MockNodeInstallTaskStreamClient.instances[1].connect).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('seeds the status from the list snapshot before the detail arrives', async () => {
    let resolveDetail!: (value: unknown) => void
    apiMocks.getTaskApi.mockImplementationOnce(() => new Promise((resolve) => { resolveDetail = resolve }))
    const wrapper = mount(InstallProgressPanel, {
      props: {
        nodeUuid: 'node-1',
        taskId: 'task-1',
        initialTask: { task_id: 'task-1', action: 1, status: 4, error_message: 'SSH auth failed' },
      },
      global: { stubs },
    })
    await flushPromises()

    // 详情还在路上：状态已按列表快照就位，不会先回报一次「待执行」，阶段条也照常显示。
    expect(wrapper.emitted('status-change')).toEqual([['failed']])
    expect(findButton(wrapper, 'retryWithNewCredential')).toBeDefined()
    expect(wrapper.find('.install-progress__stepper').exists()).toBe(true)

    resolveDetail({ data: { task_id: 'task-1', action: 1, status: 4, error_message: 'SSH auth failed', logs: [] } })
    await flushPromises()

    expect(wrapper.find('[data-testid="install-detail-failed"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows the backend reason when the retry is rejected', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: { task_id: 'task-1', action: 1, status: 4, target_host: '192.0.2.50', error_message: 'SSH auth failed', logs: [] },
    })
    const rejection = Object.assign(new Error('验证码错误'), {
      response: { status: 200, data: { status: 0, message: '验证码错误' } },
    })
    apiMocks.startApi.mockRejectedValue(rejection)
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('000000')

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()
    await clickButton(wrapper, 'retryWithNewCredential')
    await nextTick()
    await wrapper.find('input[aria-label="node.control.install.form.password"]').setValue('secret')
    await clickButton(wrapper, 'common.actions.confirm')
    await flushPromises()

    expect(apiErrorMocks.showRequestError).toHaveBeenCalledTimes(1)
    expect(apiErrorMocks.showRequestError).toHaveBeenCalledWith(message, null, rejection, 'common.feedback.operationFailed')
    expect(wrapper.emitted('task-change')).toBeUndefined()
    wrapper.unmount()
  })

  it('drops the retry credentials once the retry is accepted', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: { task_id: 'task-1', action: 1, status: 4, target_host: '192.0.2.50', error_message: 'SSH auth failed', logs: [] },
    })
    apiMocks.startApi.mockResolvedValue({ data: { task_id: 'task-2' } })
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('123456')

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()
    await clickButton(wrapper, 'retryWithNewCredential')
    await nextTick()
    await wrapper.find('input[aria-label="node.control.install.form.password"]').setValue('secret')
    const state = wrapper.vm as unknown as { retryPassword: string }
    expect(state.retryPassword).toBe('secret')

    await clickButton(wrapper, 'common.actions.confirm')
    await flushPromises()

    expect(state.retryPassword).toBe('')
    expect(wrapper.emitted('task-change')).toEqual([['task-2']])
    wrapper.unmount()
  })

  it('prefills the retry form from the saved credential and leaves the password empty', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: { task_id: 'task-1', action: 1, status: 4, target_host: '192.0.2.50', error_message: 'SSH auth failed', logs: [] },
    })
    apiMocks.getCredentialApi.mockResolvedValue({
      data: { exists: true, host: '10.9.8.7', port: 2222, username: 'deploy', auth_method: 1 },
    })

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()
    await clickButton(wrapper, 'retryWithNewCredential')
    await nextTick()

    const card = wrapper.find('.install-progress__retry-card')
    expect((card.find('input[aria-label="node.control.install.form.host"]').element as HTMLInputElement).value).toBe('10.9.8.7')
    expect((card.find('input[aria-label="node.control.install.form.port"]').element as HTMLInputElement).value).toBe('2222')
    expect((card.find('input[aria-label="node.control.install.form.username"]').element as HTMLInputElement).value).toBe('deploy')
    expect((wrapper.vm as unknown as { retryAuthMethod: string }).retryAuthMethod).toBe('password')
    // 密码不回填（脱敏快照不含明文），由用户重新输入。
    expect((card.find('input[aria-label="node.control.install.form.password"]').element as HTMLInputElement).value).toBe('')
    wrapper.unmount()
  })

  it('maps the saved private_key auth method into the retry form', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: { task_id: 'task-1', action: 1, status: 4, target_host: '192.0.2.50', error_message: 'SSH auth failed', logs: [] },
    })
    apiMocks.getCredentialApi.mockResolvedValue({
      data: { exists: true, host: '10.9.8.7', port: 22, username: 'deploy', auth_method: 2 },
    })

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()
    await clickButton(wrapper, 'retryWithNewCredential')
    await nextTick()

    const card = wrapper.find('.install-progress__retry-card')
    expect((wrapper.vm as unknown as { retryAuthMethod: string }).retryAuthMethod).toBe('private_key')
    // 认证方式为私钥时，密码输入框替换为私钥文本域。
    expect(card.find('input[aria-label="node.control.install.form.password"]').exists()).toBe(false)
    expect(card.find('textarea[aria-label="node.control.install.form.privateKey"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('renders the auto-elevate switch in the retry form, prefilled from the task, and sends the flipped value', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: { task_id: 'task-1', action: 1, status: 4, auto_elevate_root: true, target_host: '192.0.2.50', error_message: 'SSH auth failed', logs: [] },
    })
    apiMocks.startApi.mockResolvedValue({ data: { task_id: 'task-2' } })
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('123456')

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()
    await wrapper.findAll('button').find((b) => b.text().includes('retryWithNewCredential'))!.trigger('click')
    await nextTick()

    const card = wrapper.find('.install-progress__retry-card')
    const switches = card.findAll('input[type="checkbox"]')
    // 密码认证下重试表单与主表单一致：配置 SSH 登录密钥、允许未知主机、自动提权到 root
    expect(switches.length).toBe(3)
    expect((switches[2].element as HTMLInputElement).checked).toBe(true)

    // 用户在弹窗内翻转开关：提交时发送翻转后的值
    await switches[2].setValue(false)
    await wrapper.find('input[aria-label="node.control.install.form.password"]').setValue('secret')
    await wrapper.findAll('button').find((b) => b.text().includes('common.actions.confirm'))!.trigger('click')
    await flushPromises()

    expect(apiMocks.startApi).toHaveBeenCalledWith('node-1', expect.objectContaining({ auto_elevate_root: false }))
    wrapper.unmount()
  })

  it('falls back to defaults when no saved credential exists', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: { task_id: 'task-1', action: 1, status: 4, target_host: '192.0.2.50', error_message: 'SSH auth failed', logs: [] },
    })

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()
    await clickButton(wrapper, 'retryWithNewCredential')
    await nextTick()

    const card = wrapper.find('.install-progress__retry-card')
    expect((card.find('input[aria-label="node.control.install.form.host"]').element as HTMLInputElement).value).toBe('192.0.2.50')
    expect((card.find('input[aria-label="node.control.install.form.port"]').element as HTMLInputElement).value).toBe('22')
    expect((card.find('input[aria-label="node.control.install.form.username"]').element as HTMLInputElement).value).toBe('root')
    expect((wrapper.vm as unknown as { retryAuthMethod: string }).retryAuthMethod).toBe('password')
    wrapper.unmount()
  })

  it('renders the sudo password prompt and keeps the stream alive while waiting', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: {
        task_id: 'task-1',
        action: 1,
        status: 7,
        needs_sudo_password: true,
        target_host: '192.0.2.50',
        logs: [{ sequence: 1, step: 'waiting_sudo_password', level: 'warn', message: 'SSH 用户 fsj 不是 root 且没有免密 sudo 权限，请输入该用户的 sudo 密码' }],
      },
    })

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="install-sudo-prompt"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="install-sudo-password"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="install-sudo-password"]').attributes('type')).toBe('password')
    expect(wrapper.text()).toContain('node.control.install.wizard.sudoPromptTitle')
    // 等待态仍是「运行中」：实时订阅保持连接，提交后能收到 RUNNING 事件
    expect(MockNodeInstallTaskStreamClient.instances).toHaveLength(1)
    // 等待态下仍可取消
    expect(wrapper.find('[aria-label="node.control.install.actions.cancel"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('does not render the sudo prompt outside the waiting state', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: { task_id: 'task-1', action: 1, status: 2, needs_sudo_password: false, logs: [] },
    })

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="install-sudo-prompt"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="install-sudo-password"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('submits the sudo password through the typed API and clears the field', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: { task_id: 'task-1', action: 1, status: 7, needs_sudo_password: true, logs: [] },
    })
    apiMocks.submitSudoApi.mockResolvedValue({ data: { task_id: 'task-1', status: 7 } })
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('123456')

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()

    await wrapper.find('[data-testid="install-sudo-password"]').setValue('sudo-secret')
    await wrapper.findAll('button').find((b) => b.text().includes('sudoPasswordContinue'))!.trigger('click')
    await flushPromises()

    expect(twoFactorMocks.collectOperationTwoFactorCode).toHaveBeenCalledTimes(1)
    expect(apiMocks.submitSudoApi).toHaveBeenCalledTimes(1)
    expect(apiMocks.submitSudoApi).toHaveBeenCalledWith('node-1', 'task-1', {
      password: 'sudo-secret',
      code: '123456',
    })
    const state = wrapper.vm as unknown as { sudoPassword: string }
    expect(state.sudoPassword).toBe('')
    wrapper.unmount()
  })

  it('does not submit the sudo password when the field is empty or two-factor is dismissed', async () => {
    apiMocks.getTaskApi.mockResolvedValue({
      data: { task_id: 'task-1', action: 1, status: 7, needs_sudo_password: true, logs: [] },
    })
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue(null)

    const wrapper = mount(InstallProgressPanel, {
      props: { nodeUuid: 'node-1', taskId: 'task-1' },
      global: { stubs },
    })
    await flushPromises()

    // 空密码时按钮禁用，点击不触发提交
    const continueBtn = wrapper.findAll('button').find((b) => b.text().includes('sudoPasswordContinue'))!
    expect(continueBtn.attributes('disabled')).toBeDefined()
    await continueBtn.trigger('click')
    await flushPromises()
    expect(apiMocks.submitSudoApi).not.toHaveBeenCalled()

    // 填入密码但二次验证被取消：同样不提交
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue(null)
    await wrapper.find('[data-testid="install-sudo-password"]').setValue('sudo-secret')
    await wrapper.findAll('button').find((b) => b.text().includes('sudoPasswordContinue'))!.trigger('click')
    await flushPromises()
    expect(apiMocks.submitSudoApi).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
