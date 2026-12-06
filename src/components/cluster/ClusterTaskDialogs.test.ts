import {defineComponent} from 'vue'
import {shallowMount} from '@vue/test-utils'
import {describe, expect, it, vi} from 'vitest'

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({t: (key: string) => key}),
  }
})

import CreateDialog from './CreateDialog.vue'
import ClusterTaskEditDialog from './ClusterTaskEditDialog.vue'

const VDialogStub = defineComponent({
  name: 'VDialog',
  props: {
    modelValue: Boolean,
    scrollable: Boolean,
    width: String,
    maxWidth: [String, Number],
  },
  emits: ['update:modelValue'],
  template: '<section data-test="dialog"><slot /></section>',
})

const VBtnStub = defineComponent({
  name: 'VBtn',
  emits: ['click'],
  template: '<button type="button" @click="$emit(\'click\')"><slot /></button>',
})

const createFieldStub = (name: string, extraEmits: string[] = []) => defineComponent({
  name,
  props: {
    modelValue: [String, Number, Boolean, Array, Object],
    errorMessages: {type: Array, default: () => []},
  },
  emits: ['update:modelValue', ...extraEmits],
  template: '<div><span v-for="error in errorMessages" :key="String(error)">{{ error }}</span></div>',
})

const VTextFieldStub = createFieldStub('VTextField')
const VAutocompleteStub = createFieldStub('VAutocomplete', ['update:search'])
const VSelectStub = createFieldStub('VSelect')
const VCheckboxStub = createFieldStub('VCheckbox')
const ClusterCommandStub = createFieldStub('ClusterCommand')

const passthroughStubs = {
  'v-card': {template: '<article><slot /></article>'},
  'v-card-title': {template: '<header><slot /></header>'},
  'v-card-text': {template: '<main><slot /></main>'},
  'v-card-actions': {template: '<footer><slot /></footer>'},
  'v-spacer': {template: '<span />'},
  IntervalExec: {template: '<div data-test="interval-exec" />'},
  CycleExec: {template: '<div data-test="cycle-exec" />'},
  DateTimeExec: {template: '<div data-test="date-time-exec" />'},
}

const stubs = {
  ...passthroughStubs,
  VDialog: VDialogStub,
  VBtn: VBtnStub,
  VTextField: VTextFieldStub,
  VAutocomplete: VAutocompleteStub,
  VSelect: VSelectStub,
  VCheckbox: VCheckboxStub,
  ClusterCommand: ClusterCommandStub,
}

const errors = () => ({
  taskName: ['task-name-error'],
  group: ['group-error'],
  execType: ['exec-type-error'],
  command: ['command-error'],
  execCount: ['exec-count-error'],
  execTime: ['exec-time-error'],
  execCycle: ['exec-cycle-error'],
  execInterval: ['exec-interval-error'],
})

const taskData = {
  taskName: 'daily-backup',
  group: 7,
  execCount: '3',
  execType: 'interval' as const,
  execTime: '',
  execCycle: {week: [], time: ''},
  execInterval: 60,
  command: 'echo ready',
  execPath: '/srv',
  enable: true,
}

function expectResponsiveDialog(wrapper: ReturnType<typeof shallowMount>) {
  const dialog = wrapper.findComponent(VDialogStub)
  expect(dialog.props('scrollable')).toBe(true)
  expect(dialog.props('width')).toBe('calc(100vw - 32px)')
  expect(dialog.props('maxWidth')).toBe('900')
  expect(wrapper.text()).not.toContain('required />')
}

function expectAllErrorsVisible(wrapper: ReturnType<typeof shallowMount>, values: ReturnType<typeof errors>) {
  for (const messages of Object.values(values)) {
    expect(wrapper.text()).toContain(messages[0])
  }
}

describe('cluster task dialogs', () => {
  it('keeps the create contract while rendering a bounded scrollable form and every validation error', async () => {
    const validationErrors = errors()
    const wrapper = shallowMount(CreateDialog, {
      props: {
        status: true,
        data: taskData,
        errors: validationErrors,
        groupList: [{group_id: 7, group_name: 'production'}],
      },
      global: {stubs},
    })

    expectResponsiveDialog(wrapper)
    expectAllErrorsVisible(wrapper, validationErrors)
    expect(wrapper.find('[data-test="interval-exec"]').exists()).toBe(true)

    wrapper.findComponent(VAutocompleteStub).vm.$emit('update:search', 'prod')
    expect(wrapper.emitted('searchGroup')).toEqual([['prod']])

    await wrapper.findAllComponents(VBtnStub)[0].trigger('click')
    expect(wrapper.emitted('submit')?.[0]?.[0]).toMatchObject(taskData)

    const exposed = wrapper.vm as unknown as {
      clearForm: () => void
      formData: typeof taskData
    }
    exposed.clearForm()
    expect(exposed.formData).toMatchObject({taskName: '', group: null, enable: false})
  })

  it('keeps edit v-model/emits and exposes the same responsive validation layout', async () => {
    const validationErrors = errors()
    const wrapper = shallowMount(ClusterTaskEditDialog, {
      props: {
        modelValue: true,
        data: taskData,
        errors: validationErrors,
        groupList: [{group_id: 7, group_name: 'production'}],
      },
      global: {stubs},
    })

    expectResponsiveDialog(wrapper)
    expectAllErrorsVisible(wrapper, validationErrors)
    expect(wrapper.findComponent(ClusterCommandStub).exists()).toBe(true)

    await wrapper.findAllComponents(VBtnStub)[0].trigger('click')
    await wrapper.findAllComponents(VBtnStub)[1].trigger('click')
    expect(wrapper.emitted('submit')?.[0]?.[0]).toMatchObject(taskData)
    expect(wrapper.emitted('close')).toHaveLength(1)

    wrapper.findComponent(VDialogStub).vm.$emit('update:modelValue', false)
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })
})
