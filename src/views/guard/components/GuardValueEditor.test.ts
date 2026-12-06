import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { shallowMount } from '@vue/test-utils'

import GuardValueEditor from './GuardValueEditor.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

const VSelectStub = {
  name: 'VSelect',
  props: ['modelValue', 'items'],
  emits: ['update:modelValue'],
  template: '<select class="v-select-stub" />',
}

function mountEditor(modelValue: unknown) {
  return shallowMount(GuardValueEditor, {
    props: { modelValue: modelValue as never },
    global: {
      stubs: {
        'v-select': VSelectStub,
        'v-btn': { template: '<button />' },
        'v-switch': { template: '<div />' },
        'v-text-field': { template: '<input />' },
        'v-dialog': { template: '<div><slot /></div>' },
        'v-card': { template: '<div><slot /></div>' },
        'v-card-title': { template: '<div><slot /></div>' },
        'v-card-text': { template: '<div><slot /></div>' },
        'v-card-actions': { template: '<div><slot /></div>' },
        'v-spacer': { template: '<span />' },
      },
    },
  })
}

describe('GuardValueEditor', () => {
  it('renders object keys as structured fields instead of raw JSON', () => {
    const wrapper = mountEditor({ project_id: 'p-1', force: true })
    expect(wrapper.text()).toContain('project_id')
    expect(wrapper.text()).toContain('force')
    expect(wrapper.text()).not.toContain('{')
  })

  it('switches the whole payload type through the GUI type selector', async () => {
    const wrapper = mountEditor({ project_id: 'p-1' })
    const select = wrapper.findComponent(VSelectStub)
    select.vm.$emit('update:modelValue', 'array')
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([[]])
  })

  it('renders an explicit empty array state for list payloads', () => {
    const wrapper = mountEditor([])
    expect(wrapper.text()).toContain('guard.payload.emptyArray')
  })
})
