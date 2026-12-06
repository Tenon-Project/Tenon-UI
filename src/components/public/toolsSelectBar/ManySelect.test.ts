import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ManySelect from './ManySelect.vue'

const stubs = {
  'v-card': {
    template: '<div><slot /></div>',
  },
  'v-card-text': {
    template: '<div><slot /></div>',
  },
  'v-text-field': {
    props: ['modelValue'],
    template: '<input data-testid="text-filter" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'v-chip-group': {
    props: ['modelValue', 'multiple'],
    template: '<div data-testid="chip-group" :data-value="JSON.stringify(modelValue)" :data-multiple="String(multiple)"><slot /></div>',
  },
  'v-chip': {
    props: ['value'],
    template: '<button data-testid="chip" :data-value="String(value)" @click="$emit(\'click\')"><slot /></button>',
  },
  SelectFilter: {
    template: '<div />',
  },
  TimeRange: {
    template: '<div />',
  },
}

describe('ManySelect', () => {
  it('passes current model values into text and chip filters', async () => {
    const wrapper = mount(ManySelect, {
      props: {
        open: true,
        modelValue: {
          user: 'admin',
          level: [2],
        },
        options: [
          { prop: 'user', label: '用户', type: 'text' },
          { prop: 'level', label: '级别', type: 'checkbox', optional: [{ label: '警告', value: 2 }] },
        ],
      },
      global: {
        stubs,
      },
    })

    expect((wrapper.get('[data-testid="text-filter"]').element as HTMLInputElement).value).toBe('admin')
    expect(wrapper.get('[data-testid="chip-group"]').attributes('data-value')).toBe('[2]')

    await wrapper.get('[data-testid="chip"]').trigger('click')
    expect(wrapper.emitted('select')?.[0]?.[0]).toEqual({
      prop: 'level',
      value: 2,
      type: 'checkbox',
    })
  })

  it('renders inline conditions without adding a nested card surface', () => {
    const wrapper = mount(ManySelect, {
      props: {
        open: true,
        appearance: 'inline',
        modelValue: {},
        options: [{ prop: 'level', label: '级别', type: 'checkbox', optional: [] }],
      },
      global: { stubs },
    })

    expect(wrapper.get('.many-card').element.tagName).toBe('SECTION')
    expect(wrapper.classes()).toContain('many')
    expect(wrapper.get('.many-card').classes()).toContain('many-card--inline')
  })
})
