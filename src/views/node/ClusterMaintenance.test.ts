import { flushPromises, mount as mountComponent } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import {
  CLUSTER_WORKSPACE_CONTEXT,
  type ClusterWorkspaceContext,
} from '@/modules/groups/workspace/context'

const nodeManager = vi.hoisted(() => ({ createDockerMaintenancePreviewApi: vi.fn(), getDockerMaintenancePreviewApi: vi.fn(), createPackageCacheMaintenancePreviewApi: vi.fn(), getPackageCacheMaintenancePreviewApi: vi.fn(), getNodeListApi: vi.fn() }))
const nodeGroup = vi.hoisted(() => ({ getResolvedNodes: vi.fn() }))
const api = vi.hoisted(() => ({
  cancelClusterMaintenanceRunApi: vi.fn(), createClusterMaintenanceRunApi: vi.fn(),
  getClusterMaintenanceRunApi: vi.fn(), getClusterMaintenanceRunTimelineApi: vi.fn(), listClusterMaintenanceRunsApi: vi.fn(), releaseClusterMaintenanceBatchApi: vi.fn(),
}))
const session = vi.hoisted(() => ({ hasPermission: vi.fn() }))
const realtime = vi.hoisted(() => ({ clients: [] as Array<{ runId: string; handler?: (event: { run_id: string }) => void; connect: () => Promise<void>; close: () => void }> }))
const route = vi.hoisted(() => ({ query: {} as Record<string, unknown> }))
vi.mock('@/shared/api/node_manager', () => ({
  default: nodeManager,
  createDockerMaintenancePreviewApi: nodeManager.createDockerMaintenancePreviewApi,
  getDockerMaintenancePreviewApi: nodeManager.getDockerMaintenancePreviewApi,
  createPackageCacheMaintenancePreviewApi: nodeManager.createPackageCacheMaintenancePreviewApi,
  getPackageCacheMaintenancePreviewApi: nodeManager.getPackageCacheMaintenancePreviewApi,
}))
vi.mock('@/shared/api/node_group', () => ({ default: nodeGroup }))
vi.mock('@/shared/api/cluster_maintenance', () => api)
vi.mock('@/shared/realtime/clusterMaintenanceRunStream', () => ({
  ClusterMaintenanceRunStreamClient: class {
    private readonly entry: { runId: string; handler?: (event: { run_id: string }) => void; connect: () => Promise<void>; close: () => void } = {
      runId: '', connect: async () => {}, close: () => {},
    }
    constructor(runId: string) { this.entry.runId = runId; realtime.clients.push(this.entry) }
    onEvent(handler: (event: { run_id: string }) => void) { this.entry.handler = handler }
    connect() { return this.entry.connect() }
    close() { this.entry.close() }
  },
}))
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))
vi.mock('@/shared/session/user', () => session)
vi.mock('vue-router', () => ({ useRoute: () => route }))

import ClusterMaintenance from './ClusterMaintenance.vue'

const stubs = {
  VBtn: { props: ['disabled'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  VIcon: { template: '<i />' },
  VSelect: { props: ['modelValue'], template: '<select :value="modelValue" @change="$emit(\'update:modelValue\', [\'node-1\'])" />' }, VTextField: { props: ['modelValue'], template: '<input :value="modelValue" />' },
  VTextarea: { props: ['modelValue'], template: '<textarea :value="modelValue" />' }, VSwitch: { props: ['modelValue'], template: '<input type="checkbox" :checked="modelValue" />' },
  VBtnToggle: { props: ['modelValue'], template: '<div><slot /></div>' }, VAlert: { template: '<div><slot /></div>' },
  VChip: { template: '<span><slot /></span>' }, VDivider: { template: '<hr />' },
  VCheckbox: { props: ['modelValue', 'label'], template: '<label><input type="checkbox" :checked="modelValue" />{{ label }}</label>' },
  VExpansionPanels: { template: '<div><slot /></div>' }, VExpansionPanel: { template: '<div><slot /></div>' }, VExpansionPanelTitle: { template: '<h3><slot /></h3>' }, VExpansionPanelText: { template: '<div><slot /></div>' },
  VList: { template: '<div><slot /></div>' }, VListItem: { template: '<div><slot /><slot name="append" /></div>' }, VListItemTitle: { template: '<strong><slot /></strong>' }, VListItemSubtitle: { template: '<small><slot /></small>' },
  VDialog: { template: '<div><slot /></div>' }, VCard: { template: '<section><slot /></section>' }, VCardTitle: { template: '<h3><slot /></h3>' }, VCardText: { template: '<div><slot /></div>' }, VCardActions: { template: '<div><slot /></div>' }, VSpacer: { template: '<div />' },
}

const workspaceGroups = ref([{ id: 7, name: 'Production' }])
const workspaceSelectedGroupId = ref<number | null>(7)
const workspace: ClusterWorkspaceContext = {
  groups: workspaceGroups,
  selectedGroupId: workspaceSelectedGroupId,
  selectedGroup: computed(() => workspaceGroups.value.find(group => group.id === workspaceSelectedGroupId.value) ?? null),
  selectedGroupSummary: ref({ memberCount: 0, onlineCount: 0, loading: false }),
  loadingGroups: ref(false),
  reloadGroups: vi.fn(async () => {}),
  navigate: vi.fn(async () => {}),
}

type MaintenanceMountOptions = NonNullable<Parameters<typeof mountComponent>[1]>

function mount(component: typeof ClusterMaintenance, options?: MaintenanceMountOptions) {
  return mountComponent(component, {
    ...options,
    global: {
      ...options?.global,
      provide: {
        ...options?.global?.provide,
        [CLUSTER_WORKSPACE_CONTEXT as symbol]: workspace,
      },
    },
  })
}

describe('ClusterMaintenance', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    route.query = {}
    workspaceGroups.value = [{ id: 7, name: 'Production' }]
    workspaceSelectedGroupId.value = 7
    realtime.clients.splice(0)
    session.hasPermission.mockReturnValue(true)
    nodeManager.getNodeListApi.mockResolvedValue({ data: { data: { list: [{ uuid: 'node-1', name: 'Node 1', tags: ['production'], baseData: { platform: 'linux' } }] } } })
    nodeGroup.getResolvedNodes.mockResolvedValue({ data: { data: { nodes: [{ uuid: 'node-1' }] } } })
    nodeManager.createDockerMaintenancePreviewApi.mockResolvedValue({ data: { data: { preview_id: 'preview-1' } } })
    nodeManager.getDockerMaintenancePreviewApi.mockResolvedValue({ data: { data: {
      preview_id: 'preview-1', node_uuid: 'node-1', kind: 'docker', status: 'ready', snapshot: {}, snapshot_sha256: 'a'.repeat(64),
      expires_at: '', error_message: '', approval_request_id: '', selected_resource_ids: [], execution_result: {}, executed_at: null,
      items: [{ resource_type: 'image', resource_id: 'sha256:unused', reclaimable_bytes: 32, protected: false, selectable: true, protection_reason: '' }],
    } } })
    nodeManager.createPackageCacheMaintenancePreviewApi.mockResolvedValue({ data: { data: { preview_id: 'package-preview-1' } } })
    nodeManager.getPackageCacheMaintenancePreviewApi.mockResolvedValue({ data: { data: {
      preview_id: 'package-preview-1', node_uuid: 'node-1', kind: 'package-cache', status: 'ready', snapshot: {}, snapshot_sha256: 'b'.repeat(64),
      expires_at: '', error_message: '', approval_request_id: '', selected_resource_ids: [], execution_result: {}, executed_at: null,
      items: [{ resource_type: 'package_cache', resource_id: 'apt-get:download', reclaimable_bytes: 32, protected: false, selectable: true }],
    } } })
    api.listClusterMaintenanceRunsApi.mockResolvedValue({ data: { data: [] } })
    api.createClusterMaintenanceRunApi.mockResolvedValue({ data: { data: {
      run_id: 'run-1', status: 'prechecking', action_type: 'system_maintenance', action_snapshot: { operation: 'clean_package_cache' }, target_snapshot: [{ node_uuid: 'node-1' }], batch_policy: {}, failure_reason: '', deadline_at: '', created_at: '', batches: [],
    } } })
  })

  it('loads nodes and creates a fixed system-update rolling maintenance request through shared APIs', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    expect(nodeManager.getNodeListApi).toHaveBeenCalledWith({ page: 1, pageSize: 500 })
    expect(api.listClusterMaintenanceRunsApi).toHaveBeenCalledOnce()
    await wrapper.find('select').trigger('change')
    await wrapper.find('[data-testid="cluster-maintenance-create"]').trigger('click')
    await flushPromises()
    expect(api.createClusterMaintenanceRunApi).toHaveBeenCalledWith(expect.objectContaining({
      node_uuids: ['node-1'], action_type: 'system_maintenance', action_snapshot: { operation: 'install_system_updates', packages: [], query: '', package_kind: 'formula' },
    }))
    expect(wrapper.text()).toContain('prechecking')
  })

  it('uses the shared workspace target as the group expansion default and follows changes', async () => {
    route.query = { group_id: '999' }
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    expect((wrapper.vm as any).selectedGroupId).toBe(7)
    expect((wrapper.vm as any).groupOptions).toEqual([{ title: 'Production', value: 7 }])

    workspaceGroups.value = [...workspaceGroups.value, { id: 8, name: 'Staging' }]
    workspaceSelectedGroupId.value = 8
    await flushPromises()
    expect((wrapper.vm as any).selectedGroupId).toBe(8)
    expect((wrapper.vm as any).groupOptions).toContainEqual({ title: 'Staging', value: 8 })
  })

  it('sends an explicit percentage batch policy when configured', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as { selectedNodeUuids: string[]; batchPercentage: number | null; maxUnavailable: number; submit: () => Promise<void> }
    vm.selectedNodeUuids = ['node-1']
    vm.batchPercentage = 100
    vm.maxUnavailable = 1
    await vm.submit()
    expect(api.createClusterMaintenanceRunApi).toHaveBeenCalledWith(expect.objectContaining({ batch_percentage: 100 }))
  })

  it('freezes retry, timeout and batch spacing policy with the rolling request', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      selectedNodeUuids: string[]; batchIntervalSeconds: number; healthTimeoutSeconds: number
      healthRetryIntervalSeconds: number; healthMaxAttempts: number; maxConcurrent: number; submit: () => Promise<void>
    }
    vm.selectedNodeUuids = ['node-1']
    vm.batchIntervalSeconds = 90
    vm.healthTimeoutSeconds = 600
    vm.healthRetryIntervalSeconds = 45
    vm.healthMaxAttempts = 4
    vm.maxConcurrent = 1
    await vm.submit()
    expect(api.createClusterMaintenanceRunApi).toHaveBeenCalledWith(expect.objectContaining({
      batch_interval_seconds: 90,
      max_concurrent: 1,
      health_policy: expect.objectContaining({ timeout_seconds: 600, retry_interval_seconds: 45, max_attempts: 4 }),
    }))
  })

  it('creates a structured service-maintenance snapshot without accepting command text', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      actionType: 'system_management'; managementDomain: 'service'; managementServiceId: string; operation: string; selectedNodeUuids: string[]; submit: () => Promise<void>
    }
    vm.actionType = 'system_management'
    vm.managementDomain = 'service'
    vm.operation = 'restart'
    vm.managementServiceId = 'sshd'
    vm.selectedNodeUuids = ['node-1']
    await vm.submit()
    expect(api.createClusterMaintenanceRunApi).toHaveBeenCalledWith(expect.objectContaining({
      action_type: 'system_management',
      action_snapshot: {
        domain: 'service', operation: 'restart', resource_id: 'sshd', service_ids: [], rule: null, preview_operation: 'create',
      },
    }))
  })

  it('creates a fixed Agent-upgrade snapshot without exposing executable command text', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as { actionType: 'agent_upgrade'; selectedNodeUuids: string[]; agentTargetVersion: string; agentSourceUrl: string; agentSourceSha256: string; agentRequirementsUrl: string; agentRequirementsSha256: string; submit: () => Promise<void> }
    vm.actionType = 'agent_upgrade'
    vm.selectedNodeUuids = ['node-1']
    vm.agentTargetVersion = '2.0.0'
    vm.agentSourceUrl = 'https://updates.example.test/agent.tar.gz'
    vm.agentSourceSha256 = 'a'.repeat(64)
    vm.agentRequirementsUrl = 'https://updates.example.test/requirements.txt'
    vm.agentRequirementsSha256 = 'b'.repeat(64)
    await vm.submit()
    expect(api.createClusterMaintenanceRunApi).toHaveBeenCalledWith(expect.objectContaining({
      action_type: 'agent_upgrade',
      action_snapshot: { target_version: '2.0.0', source_url: 'https://updates.example.test/agent.tar.gz', source_sha256: 'a'.repeat(64), requirements_url: 'https://updates.example.test/requirements.txt', requirements_sha256: 'b'.repeat(64) },
    }))
  })

  it('creates an immutable global-update snapshot through the same rolling approval flow', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      actionType: 'system_maintenance'; operation: string; selectedNodeUuids: string[]; submit: () => Promise<void>
    }
    vm.actionType = 'system_maintenance'
    vm.operation = 'install_system_updates'
    vm.selectedNodeUuids = ['node-1']
    await vm.submit()
    expect(api.createClusterMaintenanceRunApi).toHaveBeenCalledWith(expect.objectContaining({
      action_type: 'system_maintenance',
      action_snapshot: { operation: 'install_system_updates', packages: [], query: '', package_kind: 'formula' },
    }))
  })

  it('includes selected package names in a rolling package-removal snapshot', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      actionType: 'system_maintenance'; operation: string; remediationPackages: string; selectedNodeUuids: string[]; submit: () => Promise<void>
    }
    vm.actionType = 'system_maintenance'
    vm.operation = 'remove_packages'
    vm.remediationPackages = 'unused-package'
    vm.selectedNodeUuids = ['node-1']
    await vm.submit()
    expect(api.createClusterMaintenanceRunApi).toHaveBeenCalledWith(expect.objectContaining({
      action_snapshot: { operation: 'remove_packages', packages: ['unused-package'], query: '', package_kind: 'formula' },
    }))
  })

  it('freezes an explicit per-node Docker preview mapping before creating a rolling cleanup', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      actionType: 'maintenance_preview'; selectedNodeUuids: string[]; requestDockerPreviews: () => Promise<void>; refreshDockerPreviews: () => Promise<void>; dockerSelections: Record<string, string[]>; submit: () => Promise<void>
    }
    vm.actionType = 'maintenance_preview'
    vm.selectedNodeUuids = ['node-1']
    await vm.requestDockerPreviews()
    await vm.refreshDockerPreviews()
    vm.dockerSelections = { 'node-1': ['sha256:unused'] }
    await vm.submit()
    expect(nodeManager.createDockerMaintenancePreviewApi).toHaveBeenCalledWith('node-1', expect.any(String))
    expect(nodeManager.getDockerMaintenancePreviewApi).toHaveBeenCalledWith('node-1', 'preview-1')
    expect(api.createClusterMaintenanceRunApi).toHaveBeenCalledWith(expect.objectContaining({
      action_type: 'maintenance_preview',
      action_snapshot: { selections: [{ node_uuid: 'node-1', preview_id: 'preview-1', snapshot_sha256: 'a'.repeat(64), resource_ids: ['sha256:unused'], allow_volume_deletion: false }] },
    }))
  })

  it('freezes each node package-cache preview before creating a rolling cache cleanup', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      actionType: 'package_cache_preview'; selectedNodeUuids: string[]; requestPackageCachePreviews: () => Promise<void>
      refreshPackageCachePreviews: () => Promise<void>; packageCacheSelections: Record<string, string[]>; submit: () => Promise<void>
    }
    vm.actionType = 'package_cache_preview'
    vm.selectedNodeUuids = ['node-1']
    await vm.requestPackageCachePreviews()
    await vm.refreshPackageCachePreviews()
    vm.packageCacheSelections = { 'node-1': ['apt-get:download'] }
    await vm.submit()
    expect(nodeManager.createPackageCacheMaintenancePreviewApi).toHaveBeenCalledWith('node-1', expect.any(String))
    expect(nodeManager.getPackageCacheMaintenancePreviewApi).toHaveBeenCalledWith('node-1', 'package-preview-1')
    expect(api.createClusterMaintenanceRunApi).toHaveBeenCalledWith(expect.objectContaining({
      action_type: 'package_cache_preview',
      action_snapshot: { selections: [{ node_uuid: 'node-1', preview_id: 'package-preview-1', snapshot_sha256: 'b'.repeat(64), resource_ids: ['apt-get:download'], allow_volume_deletion: false }] },
    }))
  })

  it('expands an authorized node group into the frozen explicit target list', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as { selectedGroupId: number; addSelectedGroupTargets: () => Promise<void>; selectedNodeUuids: string[] }
    vm.selectedGroupId = 7
    await vm.addSelectedGroupTargets()
    expect(nodeGroup.getResolvedNodes).toHaveBeenCalledWith(7)
    expect(vm.selectedNodeUuids).toEqual(['node-1'])
  })

  it('expands a visible tag into the frozen explicit target list', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as { selectedTag: string; addSelectedTagTargets: () => void; selectedNodeUuids: string[] }
    vm.selectedTag = 'production'
    vm.addSelectedTagTargets()
    expect(vm.selectedNodeUuids).toEqual(['node-1'])
  })

  it('expands a visible operating system into the frozen explicit target list', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as { selectedPlatform: string; addSelectedPlatformTargets: () => void; selectedNodeUuids: string[] }
    vm.selectedPlatform = 'linux'
    vm.addSelectedPlatformTargets()
    expect(vm.selectedNodeUuids).toEqual(['node-1'])
  })

  it('expands region, role, hardware and pool tag conventions into the same frozen target list', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      nodes: Array<{ uuid: string; name: string; tags: string[]; platform: string }>
      selectedNodeUuids: string[]; addMatchingTagTargets: (tag: string, label: string) => void
    }
    vm.nodes = [
      { uuid: 'node-1', name: 'Node 1', tags: ['region:cn-east', 'role:worker', 'hardware:gpu', 'pool:batch'], platform: 'linux' },
    ]
    vm.addMatchingTagTargets('region:cn-east', '数据中心/区域')
    vm.addMatchingTagTargets('role:worker', '角色')
    vm.addMatchingTagTargets('hardware:gpu', '硬件')
    vm.addMatchingTagTargets('pool:batch', '资源池')
    expect(vm.selectedNodeUuids).toEqual(['node-1'])
  })

  it('removes explicitly excluded nodes before submitting the frozen target list', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as { selectedNodeUuids: string[]; excludedNodeUuids: string[]; submit: () => Promise<void> }
    vm.selectedNodeUuids = ['node-1', 'node-2']
    vm.excludedNodeUuids = ['node-2']
    await vm.submit()
    expect(api.createClusterMaintenanceRunApi).toHaveBeenCalledWith(expect.objectContaining({ node_uuids: ['node-1'] }))
  })

  it('expands patch-baseline groups and tags only into currently visible frozen nodes', async () => {
    route.query = { remediation_packages: 'openssl', target_group_ids: '7', target_tags: 'gpu' }
    nodeManager.getNodeListApi.mockResolvedValueOnce({ data: { data: { list: [
      { uuid: 'node-1', name: 'Node 1', tags: ['gpu'], baseData: { platform: 'linux' } },
      { uuid: 'node-2', name: 'Node 2', tags: [], baseData: { platform: 'linux' } },
    ] } } })
    nodeGroup.getResolvedNodes.mockResolvedValueOnce({ data: { data: { nodes: [
      { uuid: 'node-2' }, { uuid: 'not-visible-node' },
    ] } } })
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as { selectedNodeUuids: string[]; remediationPackages: string; operation: string }
    expect(nodeGroup.getResolvedNodes).toHaveBeenCalledWith(7)
    expect(vm.selectedNodeUuids).toEqual(['node-2', 'node-1'])
    expect(vm.remediationPackages).toBe('openssl')
    expect(vm.operation).toBe('upgrade_packages')
  })

  it('removes selected data volumes when the elevated volume-deletion choice is cleared', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      dockerPreviews: Record<string, { items: Array<{ resource_id: string; resource_type: string }> }>; dockerSelections: Record<string, string[]>; updateDockerVolumeDeletion: (nodeUuid: string, enabled: boolean) => void
    }
    vm.dockerPreviews = { 'node-1': { items: [{ resource_id: 'image-1', resource_type: 'image' }, { resource_id: 'volume-1', resource_type: 'volume' }] } }
    vm.dockerSelections = { 'node-1': ['image-1', 'volume-1'] }
    vm.updateDockerVolumeDeletion('node-1', false)
    expect(vm.dockerSelections['node-1']).toEqual(['image-1'])
  })

  it('refreshes only the changed run from the shared realtime stream', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as { selectedNodeUuids: string[]; submit: () => Promise<void> }
    vm.selectedNodeUuids = ['node-1']
    await vm.submit()
    api.getClusterMaintenanceRunApi.mockResolvedValue({ data: { data: {
      run_id: 'run-1', status: 'waiting_approval', action_type: 'system_maintenance', action_snapshot: { operation: 'clean_package_cache' }, target_snapshot: [{ node_uuid: 'node-1' }], batch_policy: {}, failure_reason: '', deadline_at: '', created_at: '', batches: [],
    } } })
    realtime.clients[0].handler?.({ run_id: 'run-1' })
    await flushPromises()
    expect(api.getClusterMaintenanceRunApi).toHaveBeenCalledWith('run-1')
    expect(wrapper.text()).toContain('waiting_approval')
  })

  it('loads a run-scoped audit timeline through the shared cluster-maintenance client', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    api.getClusterMaintenanceRunTimelineApi.mockResolvedValue({ data: { data: [
      { audit_id: 1, phase: 'waiting_approval', status: 'waiting_approval', content: '审批等待', time: '2026-07-16 09:00:00' },
    ] } })
    const vm = wrapper.vm as unknown as { loadTimeline: (runId: string) => Promise<void>; timelines: Record<string, Array<{ phase: string }>> }
    await vm.loadTimeline('run-1')
    expect(api.getClusterMaintenanceRunTimelineApi).toHaveBeenCalledWith('run-1')
    expect(vm.timelines['run-1']).toEqual([expect.objectContaining({ phase: 'waiting_approval' })])
  })

  it('formats maintenance deadlines and audit timeline times', async () => {
    const rawDeadline = '2026-07-16T09:00:00Z'
    api.listClusterMaintenanceRunsApi.mockResolvedValue({
      data: {
        data: [{
          run_id: 'run-1',
          status: 'running',
          action_type: 'system_maintenance',
          action_snapshot: { operation: 'install_system_updates' },
          target_snapshot: [{ node_uuid: 'node-1' }],
          batch_policy: {},
          failure_reason: '',
          deadline_at: rawDeadline,
          created_at: rawDeadline,
          batches: [],
        }],
      },
    })
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as { loadTimeline: (runId: string) => Promise<void>; timelines: Record<string, any[]> }
    api.getClusterMaintenanceRunTimelineApi.mockResolvedValue({
      data: { data: [{ audit_id: 1, phase: 'running', status: 'running', content: '执行中', time: rawDeadline }] },
    })
    await vm.loadTimeline('run-1')
    await flushPromises()

    expect(wrapper.text()).not.toContain(rawDeadline)
  })

  it('does not load or expose rolling-maintenance controls without the corresponding permissions', async () => {
    session.hasPermission.mockReturnValue(false)
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    expect(nodeManager.getNodeListApi).not.toHaveBeenCalled()
    expect(api.listClusterMaintenanceRunsApi).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="cluster-maintenance-create"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('运行详情')
  })

  it('uses standard sm-page and sm-panel layout sections without nested main', async () => {
    const wrapper = mount(ClusterMaintenance, { global: { stubs } })
    await flushPromises()
    expect(wrapper.find('main').exists()).toBe(false)
    expect(wrapper.find('section.sm-page.cluster-maintenance').exists()).toBe(true)
    expect(wrapper.find('.sm-page__header .sm-page__icon').exists()).toBe(true)
    expect(wrapper.findAll('section.sm-panel').length).toBe(2)
  })
})
