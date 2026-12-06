import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TimeRange from './TimeRange.vue'

const toLocalInputValue = (value: string) => {
  const date = new Date(value)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

describe('TimeRange', () => {
  it('reflects a prefilled date range in both inputs', async () => {
    const start = '2026-05-14T03:30:00+08:00'
    const end = '2026-06-13T03:30:00+08:00'
    const wrapper = mount(TimeRange, {
      props: {
        modelValue: { start, end },
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs: {
          'v-text-field': {
            props: ['modelValue'],
            template: '<input :value="modelValue" />',
          },
          'v-btn': {
            template: '<button />',
          },
        },
      },
    })

    const inputs = wrapper.findAll('input')
    expect(inputs[0].element.value).toBe(toLocalInputValue(start))
    expect(inputs[1].element.value).toBe(toLocalInputValue(end))
  })

  it('shows validation errors and does not emit an invalid date range', async () => {
    const wrapper = mount(TimeRange, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs: {
          'v-text-field': {
            props: ['modelValue', 'errorMessages'],
            emits: ['update:modelValue'],
            template: `
              <label>
                <input :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" />
                <span v-for="message in errorMessages" :key="message" class="error-message">{{ message }}</span>
              </label>
            `,
          },
          'v-btn': {
            template: '<button />',
          },
        },
      },
    })

    const inputs = wrapper.findAll('input')
    await inputs[0].setValue('2026-06-28T10:00')
    await inputs[1].setValue('2026-06-27T10:00')

    expect(wrapper.text()).toContain('common.validation.startTimeInvalid')
    expect(wrapper.text()).toContain('common.validation.endTimeInvalid')
    expect(wrapper.emitted('input')).toBeUndefined()
  })

  it('emits browser-local selections as explicit UTC instants', async () => {
    const wrapper = mount(TimeRange, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          'v-text-field': {
            props: ['modelValue'],
            emits: ['update:modelValue'],
            template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
          },
          'v-btn': { template: '<button />' },
        },
      },
    })

    const inputs = wrapper.findAll('input')
    await inputs[0].setValue('2026-06-27T08:00')
    await inputs[1].setValue('2026-06-27T09:00')

    const emitted = wrapper.emitted('input')
    expect(emitted).toHaveLength(1)
    const range = emitted?.[0]?.[0] as { start: string; end: string }
    expect(range.start).toMatch(/Z$/)
    expect(range.end).toMatch(/Z$/)
  })

  it('only shows the clear action after a date has been entered', async () => {
    const wrapper = mount(TimeRange, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          'v-text-field': {
            props: ['modelValue'],
            emits: ['update:modelValue'],
            template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
          },
          'v-btn': { template: '<button data-testid="clear-range" />' },
        },
      },
    })

    expect(wrapper.find('[data-testid="clear-range"]').exists()).toBe(false)
    await wrapper.findAll('input')[0].setValue('2026-06-27T08:00')
    expect(wrapper.find('[data-testid="clear-range"]').exists()).toBe(true)
  })
})
