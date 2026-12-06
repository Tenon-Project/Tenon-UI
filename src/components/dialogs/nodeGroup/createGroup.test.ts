import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'

const mocks = vi.hoisted(() => ({
  createGroup: vi.fn(),
  showApiSuccess: vi.fn(),
  showApiError: vi.fn(),
}))

vi.mock('@/shared/api/node_group', () => ({
  default: {
    create_group: (...args: unknown[]) => mocks.createGroup(...args),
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

vi.mock('@/components/input/selectUser.vue', () => ({
  default: defineComponent({
    name: 'SelectUserStub',
    emits: ['update:select_user'],
    template: '<button data-test="pick-leader" @click="$emit(\'update:select_user\', 7)">leader</button>',
  }),
}))

vi.mock('@/components/input/selectNode.vue', () => ({
  default: defineComponent({
    name: 'SelectNodeStub',
    emits: ['update'],
    template: '<button data-test="pick-node" @click="$emit(\'update\', [\'node-new\'])">node</button>',
  }),
}))

vi.mock('@/components/input/nodeGroupsUseRules.vue', () => ({
  default: defineComponent({
    name: 'NodeGroupUseRulesStub',
    props: {
      rules: { type: Array, required: true },
      ruleErrors: { type: Array, required: true },
    },
    methods: {
      addObjectRule() {
        this.rules.push({
          users: [{ id: 8, userName: 'operator' }],
          week: [{ title: 'Monday', value: 'monday' }],
          start_time: '08:00',
          end_time: '17:00',
        })
      },
      addLeaderRule() {
        this.rules.push({
          users: [7],
          week: ['monday'],
          start_time: '08:00',
          end_time: '17:00',
        })
      },
    },
    template: `
      <div>
        <button data-test="add-object-rule" @click="addObjectRule">object rule</button>
        <button data-test="add-leader-rule" @click="addLeaderRule">leader rule</button>
      </div>
    `,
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

import CreateGroup from './createGroup.vue'

function mountDialog() {
  return mount(CreateGroup, {
    props: { flag: true },
    global: { stubs },
  })
}

async function fillRequiredFields(wrapper: ReturnType<typeof mountDialog>) {
  await wrapper.get('[data-test="group-name"]').setValue('  operations  ')
  await wrapper.get('[data-test="group-description"]').setValue('primary cluster')
  await wrapper.get('[data-test="pick-leader"]').trigger('click')
  await wrapper.get('[data-test="pick-node"]').trigger('click')
}

describe('createGroup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.createGroup.mockResolvedValue({ status: 1 })
  })

  it('uses a bounded scrollable dialog and submits normalized rule payloads', async () => {
    const wrapper = mountDialog()
    const shell = wrapper.get('[data-test="dialog-shell"]')

    expect(shell.attributes('data-width')).toBe('calc(100% - 24px)')
    expect(shell.attributes('data-max-width')).toBe('720')
    expect(shell.attributes('data-scrollable')).toBe('true')

    await fillRequiredFields(wrapper)
    await wrapper.get('[data-test="add-object-rule"]').trigger('click')
    await wrapper.get('[data-test="submit-group"]').trigger('click')
    await flushPromises()

    expect(mocks.createGroup).toHaveBeenCalledWith(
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
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(mocks.showApiSuccess).toHaveBeenCalledOnce()
  })

  it('rejects a rule that assigns the group leader and does not call the API', async () => {
    const wrapper = mountDialog()
    await fillRequiredFields(wrapper)
    await wrapper.get('[data-test="add-leader-rule"]').trigger('click')
    await wrapper.get('[data-test="submit-group"]').trigger('click')

    expect(mocks.createGroup).not.toHaveBeenCalled()
    expect(wrapper.getComponent({ name: 'NodeGroupUseRulesStub' }).props('ruleErrors')).toEqual([{
      users: ['cluster.group.validation.ruleUserLeaderDuplicated'],
      week: [],
      start_time: [],
      end_time: [],
    }])
  })

  it('keeps the dialog contract closed on request failure and reports the error', async () => {
    const error = new Error('create failed')
    mocks.createGroup.mockRejectedValue(error)
    const wrapper = mountDialog()
    await fillRequiredFields(wrapper)
    await wrapper.get('[data-test="submit-group"]').trigger('click')
    await flushPromises()

    expect(mocks.showApiError).toHaveBeenCalledWith(null, error)
    expect(wrapper.emitted('success')).toBeUndefined()
    expect(wrapper.emitted('close')).toBeUndefined()
  })
})
