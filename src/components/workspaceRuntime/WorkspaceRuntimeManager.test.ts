import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listHosts: vi.fn(),
  listPools: vi.fn(),
  listTargets: vi.fn(),
  listReadyImages: vi.fn(),
  issueEnrollment: vi.fn(),
  confirm: vi.fn(),
  revokeHost: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: { showSuccess: vi.fn(), showError: vi.fn() },
}))

vi.mock('@/scripts/utils/dialogs', () => ({
  default: { confirm: (...args: unknown[]) => mocks.confirm(...args) },
}))

vi.mock('@/shared/api/workspace_runtime', () => ({
    listRuntimeHostsApi: (...args: any[]) => mocks.listHosts(...args),
    listRuntimePoolsApi: (...args: any[]) => mocks.listPools(...args),
    listRuntimePlacementTargetsApi: (...args: any[]) => mocks.listTargets(...args),
    listRuntimeReadyImagesApi: (...args: any[]) => mocks.listReadyImages(...args),
    issueRuntimeEnrollmentApi: (...args: any[]) => mocks.issueEnrollment(...args),
    createRuntimeHostApi: vi.fn(), updateRuntimeHostApi: vi.fn(), setRuntimeHostDrainApi: vi.fn(), revokeRuntimeHostApi: (...args: unknown[]) => mocks.revokeHost(...args),
    createRuntimePoolApi: vi.fn(), updateRuntimePoolApi: vi.fn(), setRuntimePoolDrainApi: vi.fn(),
}))

import WorkspaceRuntimeManager from './WorkspaceRuntimeManager.vue'

const host = {
  id: 'host-id',
  display_name: 'runtime-host-a',
  host_kind: 'dedicated',
  host_instance_id: 'instance-id',
  node_id: null,
  status: 'pending_enrollment',
  architecture: 'x86_64',
  labels: {},
  storage_modes: ['node_local'],
  agent_version: '',
  capability_verified_at: null,
  probe_expires_at: null,
  last_seen_at: null,
  cpu_capacity_millicores: 8000,
  memory_capacity_bytes: 17179869184,
  disk_capacity_bytes: 214748364800,
  allocated_cpu_millicores: 0,
  allocated_memory_bytes: 0,
  allocated_disk_bytes: 0,
  max_running: 8,
  max_starting: 2,
  running_count: 0,
  starting_count: 0,
  draining: false,
  drain_reason: '',
}

const stubs = {
  'v-btn': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'v-btn-toggle': { template: '<div><slot /></div>' },
  'v-alert': { template: '<div role="alert"><slot /></div>' },
  'v-dialog': { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
  'v-card': { template: '<section><slot /></section>' },
  'v-card-title': { template: '<h2><slot /></h2>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-spacer': { template: '<span />' },
  RuntimeHostTable: {
    props: ['hosts'],
    emits: ['enroll', 'revoke'],
    template: '<div><span v-for="host in hosts" :key="host.id">{{ host.display_name }}</span><button data-testid="enroll" @click="$emit(\'enroll\', hosts[0])">enroll</button><button data-testid="revoke" @click="$emit(\'revoke\', hosts[0])">revoke</button></div>',
  },
  RuntimePoolTable: { props: ['pools'], template: '<div><span v-for="pool in pools" :key="pool.id">{{ pool.name }}</span></div>' },
  RuntimeHostForm: { template: '<div />' },
  RuntimePoolForm: { template: '<div />' },
}

async function mountManager() {
  const wrapper = mount(WorkspaceRuntimeManager, { global: { stubs } })
  await flushPromises()
  return wrapper
}

describe('WorkspaceRuntimeManager', () => {
  beforeEach(() => {
    mocks.listHosts.mockResolvedValue({ data: [host] })
    mocks.listPools.mockResolvedValue({ data: [{ id: 'pool-id', name: 'runtime-pool-a' }] })
    mocks.listTargets.mockResolvedValue({ data: { nodes: [], node_groups: [] } })
    mocks.listReadyImages.mockResolvedValue({ data: [] })
    mocks.issueEnrollment.mockResolvedValue({ data: { token: 'wrte_secret', challenge: 'challenge', host_id: 'host-id' } })
    mocks.confirm.mockResolvedValue(true)
    mocks.revokeHost.mockResolvedValue({ data: { id: host.id } })
  })

  it('loads host, pool and placement target inventories together', async () => {
    const wrapper = await mountManager()
    expect(mocks.listHosts).toHaveBeenCalledOnce()
    expect(mocks.listPools).toHaveBeenCalledOnce()
    expect(mocks.listTargets).toHaveBeenCalledOnce()
    expect(mocks.listReadyImages).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('runtime-host-a')
  })

  it('shows the one-time enrollment document only after explicit issue action', async () => {
    const wrapper = await mountManager()
    expect(wrapper.text()).not.toContain('wrte_secret')
    await wrapper.get('[data-testid="enroll"]').trigger('click')
    await flushPromises()
    expect(mocks.issueEnrollment).toHaveBeenCalledWith('host-id')
    expect(wrapper.text()).toContain('wrte_secret')
  })

  it('uses the application confirmation dialog before revoking a runtime host', async () => {
    const wrapper = await mountManager()
    await wrapper.get('[data-testid="revoke"]').trigger('click')
    await flushPromises()

    expect(mocks.confirm).toHaveBeenCalledWith(
      'workspaceRuntime.actions.revoke',
      'workspaceRuntime.messages.confirmRevoke',
      'error',
    )
    expect(mocks.revokeHost).toHaveBeenCalledWith('host-id', 'Runtime Host revoked by administrator')
  })
})
