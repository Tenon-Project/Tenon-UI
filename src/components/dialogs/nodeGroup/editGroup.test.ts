import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'

const mocks = vi.hoisted(() => ({
  getGroupInfo: vi.fn(),
  editGroup: vi.fn(),
  showApiSuccess: vi.fn(),
  showApiError: vi.fn(),
}))

vi.mock('@/shared/api/node_group', () => ({
  default: {
    get_group_info: (...args: unknown[]) => mocks.getGroupInfo(...args),
    editGroup: (...args: unknown[]) => mocks.editGroup(...args),
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiSuccess: (...args: unknown[]) => mocks.showApiSuccess(...args),
    showApiError: (...args: unknown[]) => mocks.showApiError(...args),
  },
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock('@/components/input/selectNode.vue', () => ({
  default: defineComponent({
    name: 'SelectNodeStub',
    props: {
      select: { type: Array, default: () => [] },
      errorMessages: { type: Array, default: () => [] },
    },
    emits: ['update:select', 'update'],
    methods: {
      selectReplacement() {
        this.$emit('update:select', [{ uuid: 'node-new', name: 'new node' }])
        this.$emit('update', ['node-new'])
      },
      clearSelection() {
        this.$emit('update:select', [])
        this.$emit('update', [])
      },
    },
    template: `
      <div data-test="node-selector" :data-selected="select.map(node => node.uuid).join(',')">
        <button data-test="replace-node" @click="selectReplacement">replace</button>
        <button data-test="clear-nodes" @click="clearSelection">clear</button>
        <div v-if="errorMessages.length" data-test="node-selector-errors">{{ errorMessages[0] }}</div>
      </div>
    `,
  }),
}))

vi.mock('@/components/input/nodeGroupsUseRules.vue', () => ({
  default: defineComponent({
    name: 'NodeGroupUseRulesStub',
    props: {
      rules: { type: Array, required: true },
      ruleErrors: { type: Array, required: true },
    },
    template: '<div data-test="rules-count">{{ rules.length }}</div>',
  }),
}))

const stubs = {
  'v-dialog': defineComponent({
    name: 'VDialogStub',
    props: {
      modelValue: Boolean,
      width: String,
      maxWidth: [String, Number],
      scrollable: Boolean,
    },
    template: '<div data-test="dialog-shell" :data-width="width" :data-max-width="maxWidth" :data-scrollable="String(scrollable)"><slot /></div>',
  }),
  'v-card': { template: '<section><slot /></section>' },
  'v-card-title': { template: '<header><slot /></header>' },
  'v-card-text': { template: '<main><slot /></main>' },
  'v-card-actions': { template: '<footer><slot /></footer>' },
  'v-progress-linear': { template: '<div data-test="loading" />' },
  'v-text-field': defineComponent({
    name: 'VTextFieldStub',
    props: ['modelValue', 'disabled'],
    emits: ['update:modelValue'],
    template: '<input :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  }),
  'v-btn': defineComponent({
    name: 'VBtnStub',
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  }),
  'v-spacer': { template: '<span />' },
}

import EditGroup from './editGroup.vue'

const detailResponse = {
  data: {
    group_name: 'operations',
    group_desc: 'primary cluster',
    group_leader: { id: 7, userName: 'leader' },
    node_list: [{ uuid: 'node-old', name: 'old node', online: true }],
    rules: [{
      users: [{ id: 8, userName: 'operator' }],
      week: [{ title: 'Monday', value: 'monday' }],
      start_time: '08:00',
      end_time: '17:00',
    }],
  },
}

function mountDialog(overrides: Partial<{ flag: boolean; id: number }> = {}) {
  return mount(EditGroup, {
    props: {
      flag: true,
      id: 42,
      ...overrides,
    },
    global: { stubs },
  })
}

describe('editGroup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getGroupInfo.mockResolvedValue(detailResponse)
    mocks.editGroup.mockResolvedValue({ status: 1 })
  })

  it('loads immediately, submits node UUIDs instead of display objects, and normalizes rules', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    expect(mocks.getGroupInfo).toHaveBeenCalledWith(42)
    expect(wrapper.get('[data-test="node-selector"]').attributes('data-selected')).toBe('node-old')

    await wrapper.get('[data-test="replace-node"]').trigger('click')
    await wrapper.get('[data-test="submit-group"]').trigger('click')
    await flushPromises()

    expect(mocks.editGroup).toHaveBeenCalledWith(
      42,
      'operations',
      'primary cluster',
      7,
      ['node-new'],
      [{
        users: [8],
        week: ['monday'],
        start_time: '08:00',
        end_time: '17:00',
      }],
    )
    expect(wrapper.emitted('success')).toHaveLength(1)
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(mocks.showApiSuccess).toHaveBeenCalledOnce()
  })

  it('keeps the node selector rendered for an empty group and preserves required-node validation', async () => {
    mocks.getGroupInfo.mockResolvedValue({
      data: {
        ...detailResponse.data,
        node_list: [],
      },
    })
    const wrapper = mountDialog()
    await flushPromises()

    expect(wrapper.find('[data-test="node-selector"]').exists()).toBe(true)
    await wrapper.get('[data-test="submit-group"]').trigger('click')
    expect(mocks.editGroup).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('cluster.group.validation.nodesRequired')
  })

  it('reports load and submit failures without emitting success or close', async () => {
    const loadError = new Error('load failed')
    mocks.getGroupInfo.mockRejectedValueOnce(loadError)
    const wrapper = mountDialog()
    await flushPromises()
    expect(mocks.showApiError).toHaveBeenCalledWith(null, loadError)

    mocks.getGroupInfo.mockResolvedValueOnce(detailResponse)
    await wrapper.setProps({ id: 43 })
    await flushPromises()
    const submitError = new Error('edit failed')
    mocks.editGroup.mockRejectedValueOnce(submitError)
    await wrapper.get('[data-test="submit-group"]').trigger('click')
    await flushPromises()

    expect(mocks.showApiError).toHaveBeenCalledWith(null, submitError)
    expect(wrapper.emitted('success')).toBeUndefined()
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('uses the same bounded, scrollable mobile-safe dialog contract', async () => {
    const wrapper = mountDialog()
    const shell = wrapper.get('[data-test="dialog-shell"]')
    expect(shell.attributes('data-width')).toBe('calc(100% - 24px)')
    expect(shell.attributes('data-max-width')).toBe('720')
    expect(shell.attributes('data-scrollable')).toBe('true')
  })
})
