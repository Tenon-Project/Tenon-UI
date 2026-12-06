import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import { computed, nextTick, ref } from 'vue'
import {
  CLUSTER_WORKSPACE_CONTEXT,
  type ClusterWorkspaceContext,
  type ClusterWorkspaceGroupOption,
} from '@/modules/groups/workspace/context'

const mocks = vi.hoisted(() => ({
  getTemplates: vi.fn(),
  getPlaybooks: vi.fn(),
  hasPermission: vi.fn(),
  runPlaybook: vi.fn(),
  getRun: vi.fn(),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
  // CodeEditor 间接引入的 http 模块会创建 i18n 实例，这里补上最小实现。
  createI18n: () => ({ global: { t: (key: string) => key, locale: { value: 'zh-CN' } } }),
}))

vi.mock('@/shared/session/user', () => ({
  hasPermission: (...args: any[]) => mocks.hasPermission(...args),
}))

vi.mock('@/shared/api/playbook', () => ({
  playbookApi: {
    getTemplates: (...args: any[]) => mocks.getTemplates(...args),
    getPlaybooks: (...args: any[]) => mocks.getPlaybooks(...args),
    createTemplate: vi.fn(),
    updateTemplate: vi.fn(),
    deleteTemplate: vi.fn(),
    createPlaybook: vi.fn(),
    updatePlaybook: vi.fn(),
    deletePlaybook: vi.fn(),
    runPlaybook: (...args: any[]) => mocks.runPlaybook(...args),
    getRun: (...args: any[]) => mocks.getRun(...args),
  },
}))

vi.mock('@/shared/api/clusterTask', () => ({
  verifyCommandApi: vi.fn(),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiSuccess: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: vi.fn(),
}))

vi.mock('@/components/cluster/form/ClusterCommand.vue', () => ({
  default: { template: '<textarea />' },
}))

import Playbooks from './Playbooks.vue'

const stubs = {
  'v-alert': { template: '<div><slot /></div>' },
  'v-btn': { template: '<button><slot /></button>' },
  'v-card': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-title': { template: '<div><slot /></div>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-col': { template: '<div><slot /></div>' },
  'v-data-table': { template: '<div />' },
  'v-dialog': { template: '<div><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-icon': { template: '<span />' },
  'v-list': { template: '<div><slot /></div>' },
  'v-list-item': { template: '<div><slot /></div>' },
  'v-list-item-subtitle': { template: '<div><slot /></div>' },
  'v-list-item-title': { template: '<div><slot /></div>' },
  'v-row': { template: '<div><slot /></div>' },
  'v-select': { template: '<div />' },
  'v-spacer': { template: '<div />' },
  'v-tab': { template: '<div />' },
  'v-table': { template: '<table><slot /></table>' },
  'v-tabs': { template: '<div><slot /></div>' },
  'v-text-field': { template: '<input />' },
  'v-textarea': { template: '<textarea />' },
  'v-window': { template: '<div><slot /></div>' },
  'v-window-item': { template: '<div><slot /></div>' },
}

async function flushMountedLoad() {
  await nextTick()
  await Promise.resolve()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
}

function createWorkspace(
  groups: ClusterWorkspaceGroupOption[] = [{ id: 1, name: 'default' }],
  selectedGroup = 1,
): ClusterWorkspaceContext {
  const groupCatalog = ref(groups)
  const selectedGroupId = ref<number | null>(selectedGroup)
  return {
    groups: groupCatalog,
    selectedGroupId,
    selectedGroup: computed(() => (
      groupCatalog.value.find(group => group.id === selectedGroupId.value) ?? null
    )),
    selectedGroupSummary: ref({ memberCount: 0, onlineCount: 0, loading: false }),
    loadingGroups: ref(false),
    reloadGroups: vi.fn(async () => undefined),
    navigate: vi.fn(async () => undefined),
  }
}

function mountPlaybooks(workspace = createWorkspace()) {
  return shallowMount(Playbooks, {
    global: {
      mocks: { $t: (key: string) => key },
      provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: workspace },
      stubs,
    },
  })
}

describe('Playbooks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.hasPermission.mockReturnValue(true)
    mocks.getTemplates.mockResolvedValue({ data: { list: [{ uuid: 'tpl-1', name: 'tpl' }] } })
    mocks.getPlaybooks.mockResolvedValue({ data: { list: [{ uuid: 'pb-1', name: 'pb' }] } })
  })

  it('prefills and keeps a playbook run linked to the workspace target cluster', async () => {
    const workspace = createWorkspace([
      { id: 1, name: 'default' },
      { id: 7, name: 'workspace-target' },
    ], 7)
    const wrapper = mountPlaybooks(workspace)
    await flushMountedLoad()

    ;(wrapper.vm as any).openRunDialog({ uuid: 'pb-1', steps: [] })
    expect((wrapper.vm as any).runForm.target_group).toBe(7)

    workspace.selectedGroupId.value = 1
    await nextTick()
    expect((wrapper.vm as any).runForm.target_group).toBe(1)

    expect((wrapper.vm as any).workspaceTargetGroupName).toBe('default')
  })

  it('loads business lists while consuming groups from the shared workspace catalog', async () => {
    const workspace = createWorkspace([{ id: 1, name: 'default' }])
    const wrapper = mountPlaybooks(workspace)

    await flushMountedLoad()

    expect((wrapper.vm as any).templates).toEqual([{ uuid: 'tpl-1', name: 'tpl' }])
    expect((wrapper.vm as any).playbooks).toEqual([{ uuid: 'pb-1', name: 'pb' }])
    expect((wrapper.vm as any).workspaceTargetGroupName).toBe('default')
  })

  it('renders the target, commands, and risks returned by a dry run', async () => {
    mocks.runPlaybook.mockResolvedValue({
      data: {
        mode: 'dry_run',
        playbook: { uuid: 'pb-1', name: 'pb' },
        target: {
          group_id: 1,
          group_name: 'preview-cluster',
          node_count: 1,
          nodes: [{ uuid: 'node-1', name: 'preview-node' }],
        },
        steps: [{
          order: 0,
          name: 'dangerous step',
          rendered_command: 'rm -rf /',
          risks: [{
            pattern_id: 'rm_rf_root',
            pattern_name: 'recursive root removal',
            matched_line: 'rm -rf /',
            matched_text: 'rm -rf /',
          }],
        }],
        risk_summary: {
          total: 1,
          stored_audit_level: 'low',
          effective_audit_level: 'high',
        },
      },
    })
    const wrapper = mountPlaybooks()
    await flushMountedLoad()

    ;(wrapper.vm as any).openRunDialog({ uuid: 'pb-1', name: 'pb', steps: [] })
    ;(wrapper.vm as any).runForm.target_group = 1
    ;(wrapper.vm as any).runForm.dryRun = true
    await (wrapper.vm as any).runPlaybook()
    await nextTick()

    expect(mocks.runPlaybook).toHaveBeenCalledWith('pb-1', {
      target_group: 1,
      variables: {},
      audit_level: 'dry_run',
    })
    expect((wrapper.vm as any).previewDialog).toBe(true)
    expect((wrapper.vm as any).dryRunPreview.target.group_name).toBe('preview-cluster')
    expect(wrapper.text()).toContain('preview-cluster')
    expect(wrapper.text()).toContain('rm -rf /')
    expect(wrapper.text()).toContain('recursive root removal')
  })

  it('derives typed runtime fields from the selected playbook templates', async () => {
    mocks.getTemplates.mockResolvedValue({
      data: {
        list: [{
          uuid: 'tpl-1',
          name: 'deploy',
          params_schema: [
            { name: 'release', type: 'string', required: true, description: '发布版本' },
            { name: 'retries', type: 'int', default: 2 },
            { name: 'restart', type: 'bool' },
            { name: 'environment', type: 'choice', choices: ['canary', 'production'], default: 'canary' },
          ],
        }],
      },
    })
    const wrapper = mountPlaybooks()
    await flushMountedLoad()

    ;(wrapper.vm as any).openRunDialog({
      uuid: 'pb-1',
      steps: [{ template_uuid: 'tpl-1', params_override: { restart: true } }],
    })

    expect((wrapper.vm as any).runParameterDefinitions).toEqual([
      expect.objectContaining({ name: 'release', type: 'string', required: true }),
      expect.objectContaining({ name: 'retries', type: 'int', default: 2 }),
      expect.objectContaining({ name: 'environment', type: 'choice', choices: ['canary', 'production'] }),
    ])
    expect((wrapper.vm as any).runForm.variables).toEqual({
      release: '',
      retries: 2,
      environment: 'canary',
    })
  })

  it('blocks missing required runtime fields before calling the run API', async () => {
    mocks.getTemplates.mockResolvedValue({
      data: {
        list: [{
          uuid: 'tpl-1',
          name: 'deploy',
          params_schema: [{ name: 'release', type: 'string', required: true }],
        }],
      },
    })
    const wrapper = mountPlaybooks()
    await flushMountedLoad()

    ;(wrapper.vm as any).openRunDialog({ uuid: 'pb-1', steps: [{ template_uuid: 'tpl-1' }] })
    ;(wrapper.vm as any).runForm.target_group = 1
    await (wrapper.vm as any).runPlaybook()

    expect(mocks.runPlaybook).not.toHaveBeenCalled()
    expect((wrapper.vm as any).runErrors.variables.release).toEqual(['playbook.validation.runParameterRequired'])
  })

  it('does not accept legacy array or items payloads for paginated lists', async () => {
    mocks.getTemplates.mockResolvedValue({ data: [{ uuid: 'legacy-template' }] })
    mocks.getPlaybooks.mockResolvedValue({ data: { items: [{ uuid: 'legacy-playbook' }] } })
    const wrapper = mountPlaybooks()

    await flushMountedLoad()

    expect((wrapper.vm as any).templates).toEqual([])
    expect((wrapper.vm as any).playbooks).toEqual([])
  })

  it('uses backend playbook permission keys for edit and run actions', async () => {
    const stubsWithTableActions = {
      ...stubs,
      'v-data-table': {
        props: ['items'],
        template: '<div><slot name="item.actions" :item="{ uuid: \'pb-1\', steps: [] }" /></div>',
      },
    }

    shallowMount(Playbooks, {
      global: {
        mocks: { $t: (key: string) => key },
        provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: createWorkspace() },
        stubs: stubsWithTableActions,
      },
    })

    await flushMountedLoad()

    expect(mocks.hasPermission).toHaveBeenCalledWith('playbook.edit')
    expect(mocks.hasPermission).toHaveBeenCalledWith('playbook.run')
  })
})
