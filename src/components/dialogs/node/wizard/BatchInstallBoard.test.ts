import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'

const mocks = vi.hoisted(() => ({
  getTaskApi: vi.fn(),
  startInstallApi: vi.fn(),
  submitSudoApi: vi.fn(),
  collectTwoFactor: vi.fn(),
  streamOnStatus: null as ((status: string) => void) | null,
  streamOnEvent: null as ((event: Record<string, unknown>) => void) | null,
  streamConnect: vi.fn(),
  streamClose: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key) }),
}))

vi.mock('@/shared/api/node_install', () => ({
  getNodeInstallTaskApi: (...args: unknown[]) => mocks.getTaskApi(...args),
  startNodeInstallApi: (...args: unknown[]) => mocks.startInstallApi(...args),
  submitNodeInstallSudoPasswordApi: (...args: unknown[]) => mocks.submitSudoApi(...args),
}))

vi.mock('@/shared/realtime/nodeInstallTaskStream', () => ({
  createNodeInstallTaskStreamClient: (opts: { onStatus?: (status: string) => void }) => {
    mocks.streamOnStatus = opts.onStatus ?? null
    return {
      connect: (...args: unknown[]) => mocks.streamConnect(...args),
      close: (...args: unknown[]) => mocks.streamClose(...args),
      onEvent: (cb: (event: Record<string, unknown>) => void) => {
        mocks.streamOnEvent = cb
      },
    }
  },
}))

vi.mock('@/shared/two-factor/operationGate', () => ({
  collectOperationTwoFactorCode: () => mocks.collectTwoFactor(),
}))

import BatchInstallBoard from '@/components/dialogs/node/wizard/BatchInstallBoard.vue'

const vuetify = createVuetify()
const stubs = {
  VDialog: { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
  'v-dialog': { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
}

describe('BatchInstallBoard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.streamConnect.mockResolvedValue(undefined)
    mocks.collectTwoFactor.mockResolvedValue('123456')
  })

  it('updates row statuses from batch SSE events and falls back to polling when SSE fails', async () => {
    vi.useFakeTimers()
    try {
      mocks.getTaskApi.mockResolvedValue({
        data: { status: 3, target_host: '10.0.1.10', error_message: '' },
      })

      const wrapper = mount(BatchInstallBoard, {
        props: {
          batchId: 'batch-1',
          active: true,
          tasks: [
            { node_name: 'edge-01', node_uuid: 'u-1', task_id: 't-1', status: 'running', target_host: '10.0.1.10' },
          ],
        },
        global: { plugins: [vuetify], stubs },
      })
      await flushPromises()

      // SSE 推送状态变更
      mocks.streamOnEvent?.({ task_id: 't-1', status: 7, target_host: '10.0.1.10' })
      await flushPromises()
      expect(wrapper.emitted('update:tasks')?.[0]?.[0]).toEqual([
        expect.objectContaining({ task_id: 't-1', status: 'waiting_sudo_password' }),
      ])

      // SSE 失败时降级轮询 getNodeInstallTaskApi
      mocks.streamOnStatus?.('failed')
      await vi.advanceTimersByTimeAsync(3100)
      await flushPromises()
      expect(mocks.getTaskApi).toHaveBeenCalledWith('u-1', 't-1')
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('submits per-row sudo password for waiting_sudo_password rows', async () => {
    mocks.submitSudoApi.mockResolvedValue({ data: {} })
    const wrapper = mount(BatchInstallBoard, {
      props: {
        batchId: 'batch-2',
        active: true,
        tasks: [
          { node_name: 'edge-sudo', node_uuid: 'u-sudo', task_id: 't-sudo', status: 'waiting_sudo_password', target_host: '10.0.1.20' },
        ],
      },
      global: { plugins: [vuetify], stubs },
    })

    expect(wrapper.find('[data-testid="batch-task-sudo-btn"]').exists()).toBe(true)
    const vm = wrapper.vm as unknown as {
      openSudoDialog: (row: unknown) => void
      sudoPassword: string
      submitRowSudoPassword: () => Promise<void>
    }
    vm.openSudoDialog(wrapper.props('tasks')[0])
    vm.sudoPassword = 'SudoPass#1'
    await vm.submitRowSudoPassword()
    await flushPromises()

    expect(mocks.submitSudoApi).toHaveBeenCalledWith('u-sudo', 't-sudo', {
      password: 'SudoPass#1',
      code: '123456',
    })
    expect(wrapper.emitted('update:tasks')?.[0]?.[0]).toEqual([
      expect.objectContaining({ task_id: 't-sudo', status: 'running' }),
    ])
    wrapper.unmount()
  })

  it('retries failed-to-start rows (empty task_id) via startNodeInstallApi preserving batch_id and safe_config', async () => {
    mocks.startInstallApi.mockResolvedValue({ data: { task_id: 't-retried-9' } })
    const wrapper = mount(BatchInstallBoard, {
      props: {
        batchId: 'batch-retry-99',
        active: true,
        enableDocker: true,
        safeConfig: { docker_manager: true, docker_image_manage: true },
        defaultSsh: { port: 2222, username: 'ops', authMethod: 'password', saveCredential: true, autoElevateRoot: true },
        tasks: [
          { node_name: 'edge-fail', node_uuid: 'u-fail', task_id: '', status: 'failed', target_host: '10.0.1.30', error: 'SSH auth failed' },
        ],
      },
      global: { plugins: [vuetify], stubs },
    })

    // 即使 task_id 为空（创建成功但启动安装失败），依然展示单行「重试」按钮
    expect(wrapper.find('[data-testid="batch-task-retry-btn"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="batch-task-inspect-btn"]').exists()).toBe(false)

    const vm = wrapper.vm as unknown as {
      openRetryDialog: (row: unknown) => void
      retryPassword: string
      submitRowRetry: () => Promise<void>
    }
    vm.openRetryDialog(wrapper.props('tasks')[0])
    vm.retryPassword = 'NewSecret#9'
    await vm.submitRowRetry()
    await flushPromises()

    expect(mocks.startInstallApi).toHaveBeenCalledWith('u-fail', expect.objectContaining({
      action: 'install',
      code: '123456',
      batch_id: 'batch-retry-99',
      enable_docker: true,
      safe_config: { docker_manager: true, docker_image_manage: true },
      ssh: expect.objectContaining({
        host: '10.0.1.30',
        port: 2222,
        username: 'ops',
        password: 'NewSecret#9',
      }),
    }))
    expect(wrapper.emitted('update:tasks')?.[0]?.[0]).toEqual([
      expect.objectContaining({
        node_uuid: 'u-fail',
        task_id: 't-retried-9',
        status: 'pending',
        error: '',
      }),
    ])
    wrapper.unmount()
  })

  it('fetches latest task snapshots on SSE open and reconnecting so missed/fast terminal events never leave rows stuck', async () => {
    mocks.getTaskApi
      .mockResolvedValueOnce({ data: { status: 3, target_host: '10.0.1.40', error_message: '' } })
      .mockResolvedValueOnce({ data: { status: 7, target_host: '10.0.1.40', error_message: '' } })

    const wrapper = mount(BatchInstallBoard, {
      props: {
        batchId: 'batch-catchup',
        active: true,
        tasks: [
          { node_name: 'edge-fast', node_uuid: 'u-fast', task_id: 't-fast', status: 'pending', target_host: '10.0.1.40' },
        ],
      },
      global: { plugins: [vuetify], stubs },
    })
    await flushPromises()

    // SSE 首次建连（含钻取返回重挂载）自动执行一次 REST 补偿同步
    mocks.streamOnStatus?.('open')
    await flushPromises()
    expect(mocks.getTaskApi).toHaveBeenCalledTimes(1)
    expect(mocks.getTaskApi).toHaveBeenCalledWith('u-fast', 't-fast')
    expect(wrapper.emitted('update:tasks')?.[0]?.[0]).toEqual([
      expect.objectContaining({ task_id: 't-fast', status: 'success' }),
    ])

    // SSE 抖动重连同样触发补偿拉取
    mocks.streamOnStatus?.('reconnecting')
    await flushPromises()
    expect(mocks.getTaskApi).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
})
