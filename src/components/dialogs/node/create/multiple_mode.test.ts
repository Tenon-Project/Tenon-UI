import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import MultipleMode from './multiple_mode.vue'

const mocks = vi.hoisted(() => ({
  batchNodeInstallApi: vi.fn(),
  collectTwoFactor: vi.fn(),
  showError: vi.fn(),
  showWarning: vi.fn(),
  showSuccess: vi.fn(),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showError: (...args: unknown[]) => mocks.showError(...args),
    showWarning: (...args: unknown[]) => mocks.showWarning(...args),
    showSuccess: (...args: unknown[]) => mocks.showSuccess(...args),
  },
}))

vi.mock('@/shared/api/node_install', () => ({
  batchNodeInstallApi: (...args: unknown[]) => mocks.batchNodeInstallApi(...args),
}))

vi.mock('@/shared/two-factor/operationGate', () => ({
  collectOperationTwoFactorCode: () => mocks.collectTwoFactor(),
}))

vi.mock('@/shared/api/node_manager', () => ({
  default: {
    save_import_node_list: vi.fn(),
    generate_node_config_pack: vi.fn(),
    consume_import_node_config_ticket: vi.fn(),
  },
}))

vi.mock('@/scripts/node/nodeConfig', () => ({
  createDefaultSafeConfig: () => ({}),
  SAFE_CONFIG_GROUPS: [],
  FILE_MANAGER_ROOT_OPTION: '/opt',
  DOCKER_SAFE_CONFIG_OPTIONS: [],
}))

vi.mock('@/shared/api/paths', () => ({
  apiNodesPath: (p: string) => `/api/nodes${p}`,
}))

vi.mock('@/shared/realtime/client', () => ({
  withDownloadTicket: vi.fn(),
}))

function mountMode() {
  return mount(MultipleMode, {
    shallow: true,
    global: {
      mocks: {
        $t: (key: string) => key,
      },
    },
  })
}

type ModeVm = {
  results: { datas: unknown[] }
  autoInstall: boolean
  sshTemplate: { autoElevateRoot: boolean; hostPattern: string; password: string }
  submitBatchInstall: () => Promise<void>
}

function fillBatch(vm: ModeVm, rows: number): void {
  vm.results.datas = Array.from({ length: rows }, (_, i) => [
    `node-${i}`, [], '', null, true, null, null,
  ])
  vm.autoInstall = true
  vm.sshTemplate.hostPattern = '10.0.0.{n}'
  vm.sshTemplate.password = 'secret'
}

describe('multiple node create mode: auto_elevate_root', () => {
  beforeEach(() => {
    mocks.batchNodeInstallApi.mockReset()
    mocks.collectTwoFactor.mockReset()
    mocks.showError.mockReset()
    mocks.batchNodeInstallApi.mockResolvedValue({ data: { tasks: [] } })
    mocks.collectTwoFactor.mockResolvedValue('')
  })

  it('defaults the batch SSH template auto-elevate toggle to true', () => {
    const vm = mountMode().vm as unknown as ModeVm
    expect(vm.sshTemplate.autoElevateRoot).toBe(true)
  })

  it('sends auto_elevate_root: true in every batch node payload by default', async () => {
    const wrapper = mountMode()
    const vm = wrapper.vm as unknown as ModeVm
    fillBatch(vm, 3)

    await vm.submitBatchInstall()

    expect(mocks.batchNodeInstallApi).toHaveBeenCalledTimes(1)
    const payload = mocks.batchNodeInstallApi.mock.calls[0][0] as {
      code: string
      nodes: Array<{ auto_elevate_root: boolean; enable_docker: boolean }>
    }
    expect(payload.nodes).toHaveLength(3)
    for (const node of payload.nodes) {
      expect(node.auto_elevate_root).toBe(true)
    }
  })

  it('sends auto_elevate_root: false when the toggle is turned off', async () => {
    const wrapper = mountMode()
    const vm = wrapper.vm as unknown as ModeVm
    fillBatch(vm, 2)
    vm.sshTemplate.autoElevateRoot = false

    await vm.submitBatchInstall()

    const payload = mocks.batchNodeInstallApi.mock.calls[0][0] as {
      nodes: Array<{ auto_elevate_root: boolean }>
    }
    for (const node of payload.nodes) {
      expect(node.auto_elevate_root).toBe(false)
    }
  })

  it('rejects an empty host pattern without calling the install API', async () => {
    const wrapper = mountMode()
    const vm = wrapper.vm as unknown as ModeVm
    fillBatch(vm, 1)
    vm.sshTemplate.hostPattern = ''

    await vm.submitBatchInstall()

    expect(mocks.batchNodeInstallApi).not.toHaveBeenCalled()
    expect(mocks.showError).toHaveBeenCalled()
  })

  it('hides safe config expansion panels and emits update:autoInstall when autoInstall toggles', async () => {
    const wrapper = mount(MultipleMode, {
      shallow: true,
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          'v-sheet': { template: '<div><slot /></div>' },
        },
      },
    })
    const vm = wrapper.vm as unknown as ModeVm

    expect(wrapper.find('v-expansion-panels-stub').exists()).toBe(true)

    vm.autoInstall = true
    await wrapper.vm.$nextTick()

    expect(wrapper.find('v-expansion-panels-stub').exists()).toBe(false)
    expect(wrapper.emitted('update:autoInstall')).toEqual([[true]])
  })
})
