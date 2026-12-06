import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TimeInput from './timeInput.vue'

const stubs = {
  'v-text-field': {
    props: ['modelValue', 'label', 'prependIcon'],
    emits: ['update:modelValue'],
    template: '<label><span>{{ label }}</span><input :value="modelValue" readonly /><slot /></label>',
  },
  'v-menu': {
    props: ['modelValue'],
    template: '<div><slot name="activator" :props="{}" /><div v-if="modelValue"><slot /></div></div>',
  },
  'v-time-picker': {
    props: ['modelValue', 'title', 'min', 'max'],
    emits: ['update:modelValue'],
    template: '<div data-test="time-picker-stub">{{ title }} {{ min }} {{ max }}</div>',
  },
}

describe('timeInput', () => {
  it('syncs the value prop and emits time updates', async () => {
    const wrapper = mount(TimeInput, {
      props: {
        value: '14:30',
        label: '开始时间',
        min: '08:00',
        max: '20:00',
        prependIcon: 'mdi-clock-outline',
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    expect((wrapper.vm as any).time).toBe('14:30')
    expect(wrapper.text()).toContain('开始时间')

    ;(wrapper.vm as any).time = '15:45'
    await wrapper.vm.$nextTick()

    expect(wrapper.emitted('update:value')?.at(-1)).toEqual(['15:45'])

    await wrapper.setProps({ value: '16:20' })

    expect((wrapper.vm as any).time).toBe('16:20')
  })
})
