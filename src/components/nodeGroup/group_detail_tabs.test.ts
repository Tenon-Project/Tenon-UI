import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  get_group_info: vi.fn(),
  getGroupRule: vi.fn(),
  setGroupRule: vi.fn(),
  previewGroupRule: vi.fn(),
  resolveGroupRule: vi.fn(),
  getGroupTags: vi.fn(),
  getResolvedNodes: vi.fn(),
  getProfiles: vi.fn(),
  createProfile: vi.fn(),
  runProfile: vi.fn(),
  getRuns: vi.fn(),
  getFindings: vi.fn(),
  showApiSuccess: vi.fn(),
  showRequestError: vi.fn(),
}))

vi.mock('@/shared/api/node_group', () => ({
  default: {
    get_group_info: (...args: any[]) => mocks.get_group_info(...args),
    getGroupRule: (...args: any[]) => mocks.getGroupRule(...args),
    setGroupRule: (...args: any[]) => mocks.setGroupRule(...args),
    previewGroupRule: (...args: any[]) => mocks.previewGroupRule(...args),
    resolveGroupRule: (...args: any[]) => mocks.resolveGroupRule(...args),
    getGroupTags: (...args: any[]) => mocks.getGroupTags(...args),
    getResolvedNodes: (...args: any[]) => mocks.getResolvedNodes(...args),
  },
}))

vi.mock('@/shared/api/drift', () => ({
  driftApi: {
    getProfiles: (...args: any[]) => mocks.getProfiles(...args),
    createProfile: (...args: any[]) => mocks.createProfile(...args),
    runProfile: (...args: any[]) => mocks.runProfile(...args),
    getRuns: (...args: any[]) => mocks.getRuns(...args),
    getFindings: (...args: any[]) => mocks.getFindings(...args),
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiSuccess: (...args: any[]) => mocks.showApiSuccess(...args),
  },
}))

vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: (...args: any[]) => mocks.showRequestError(...args),
}))

vi.mock('@/shared/session/user', () => ({
  hasPermission: () => true,
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key,
    }),
  }
})

vi.mock('@/components/editor/CodeEditor.vue', () => ({
  default: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<textarea :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
}))

const stubs = {
  'v-dialog': { template: '<div><slot /></div>' },
  'v-card': { template: '<section><slot /></section>' },
  'v-card-title': { template: '<header><slot /></header>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<footer><slot /></footer>' },
  'v-tabs': { template: '<div><slot /></div>' },
  'v-tab': { template: '<button><slot /></button>' },
  'v-tabs-window': { template: '<div><slot /></div>' },
  'v-tabs-window-item': { template: '<div><slot /></div>' },
  'v-switch': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
  },
  'v-btn': {
    props: ['loading'],
    emits: ['click'],
    template: '<button :disabled="loading" @click="$emit(\'click\', $event)"><slot /></button>',
  },
  'v-spacer': { template: '<span />' },
  'v-icon': { template: '<i />' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-list': { template: '<div><slot /></div>' },
  'v-list-item': { template: '<div><slot /></div>' },
  'v-list-item-title': { template: '<div><slot /></div>' },
  'v-list-item-subtitle': { template: '<div><slot /></div>' },
  'v-expansion-panels': { template: '<div><slot /></div>' },
  'v-expansion-panel': { template: '<div><slot /></div>' },
  'v-expansion-panel-title': { template: '<div><slot /></div>' },
  'v-expansion-panel-text': { template: '<div><slot /></div>' },
  'v-alert': { template: '<div><slot /></div>' },
  'v-table': { template: '<table><slot /></table>' },
  'v-progress-linear': { template: '<div />' },
  'v-text-field': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input :value="modelValue ?? \'\'" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'v-select': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'v-autocomplete': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input :value="modelValue ?? \'\'" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'v-divider': { template: '<hr />' },
}

import GroupDetailTabs from './group_detail_tabs.vue'

describe('group detail dynamic rule tab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.get_group_info.mockResolvedValue({
      data: {
        group_id: 7,
        group_name: 'dynamic-group',
        node_list: [],
      },
    })
    mocks.getGroupRule.mockResolvedValue({
      data: {
        kind: 'dynamic',
        expression: {
          all: [{ key: 'system', op: '=', value: 'Linux' }],
        },
      },
    })
    mocks.previewGroupRule.mockResolvedValue({
      data: {
        nodes: [{ uuid: 'node-1', name: 'linux-node', matched_conditions: [{}] }],
      },
    })
    mocks.getGroupTags.mockResolvedValue({
      data: {
        tags: [{ id: 1, tag_name: 'env', key: 'env', value: 'prod', scope: 'group' }],
      },
    })
    mocks.resolveGroupRule.mockResolvedValue({ data: { status: 1 } })
    mocks.getResolvedNodes.mockResolvedValue({
      data: {
        nodes: [{ uuid: 'node-1', name: 'linux-node', source: 'rule' }],
      },
    })
    mocks.setGroupRule.mockResolvedValue({ data: { status: 1 } })
    mocks.getProfiles.mockResolvedValue({ data: [] })
  })

  it('wires preview, manual resolve, and save to the real dynamic rule APIs', async () => {
    const wrapper = mount(GroupDetailTabs, {
      props: {
        group: {
          group_id: 7,
          group_name: 'dynamic-group',
        } as any,
      },
      global: {
        stubs,
        mocks: {
          $t: (key: string) => key,
        },
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.getGroupTags).toHaveBeenCalledWith(7)
    expect(wrapper.text()).toContain('env=prod')

    const buttonByText = (text: string) => wrapper.findAll('button').find((button) => button.text().includes(text))
    await buttonByText('clusterWorkspace.groupDetail.rule.preview')!.trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.previewGroupRule).toHaveBeenCalledWith(7, {
      all: [{ key: 'system', op: '=', value: 'Linux' }],
    })

    await buttonByText('clusterWorkspace.groupDetail.rule.resolve')!.trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.resolveGroupRule).toHaveBeenCalledWith(7)
    expect(mocks.getResolvedNodes).toHaveBeenCalledWith(7)

    await buttonByText('clusterWorkspace.groupDetail.rule.save')!.trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.setGroupRule).toHaveBeenCalledWith(7, {
      kind: 'dynamic',
      expression: {
        all: [{ key: 'system', op: '=', value: 'Linux' }],
      },
    })
  })
})
