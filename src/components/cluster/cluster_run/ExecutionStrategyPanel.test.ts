import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: Record<string, unknown>) =>
        params ? `${key}:${JSON.stringify(params)}` : key,
    }),
  }
})

import ExecutionStrategyPanel, {
  DEFAULT_EXECUTION_STRATEGY,
  type ExecutionStrategy,
} from './ExecutionStrategyPanel.vue'

const stubs = {
  'v-tooltip': {
    template: '<div><slot name="activator" :props="{}" /></div>',
  },
  'v-icon': { template: '<i />' },
  'v-slider': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input class="slider" :value="modelValue" @input="$emit(\'update:modelValue\', Number($event.target.value))" />',
  },
  'v-text-field': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input class="text" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'v-select': {
    props: ['modelValue', 'items'],
    emits: ['update:modelValue'],
    template: '<select class="select" :value="modelValue" @change="$emit(\'update:modelValue\', Number($event.target.value))"><option v-for="item in items" :key="item.value" :value="item.value">{{ item.label }}</option></select>',
  },
  'v-switch': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input class="switch" type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
  },
  'v-expansion-panels': { template: '<div><slot /></div>' },
  'v-expansion-panel': { template: '<div><slot /></div>' },
  'v-expansion-panel-title': { template: '<div><slot /></div>' },
  'v-expansion-panel-text': { template: '<div><slot /></div>' },
}

const mountPanel = (modelValue: ExecutionStrategy = structuredClone(DEFAULT_EXECUTION_STRATEGY)) =>
  mount(ExecutionStrategyPanel, {
    props: { modelValue },
    global: {
      mocks: { $t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key) },
      stubs,
    },
  })

describe('ExecutionStrategyPanel', () => {
  it('uses the same defaults as the backend DEFAULT_STRATEGY', () => {
    // 与 apps/group/commandExecution/services/dispatcher.py 的 DEFAULT_STRATEGY 对齐
    expect(DEFAULT_EXECUTION_STRATEGY).toEqual({
      batch_size: 50,
      canary_count: 0,
      timeout_per_node: 30,
      max_retries: 0,
      stop_on_failure: false,
      circuit_breaker: {
        max_failures: 10,
        failure_rate: 0.5,
        min_sample: 5,
      },
    })
  })

  it('only emits backend-known strategy keys', async () => {
    const wrapper = mountPanel()
    await wrapper.find('.switch').setValue(true)
    const emitted = wrapper.emitted('update:modelValue')
    expect(emitted).toBeTruthy()
    const payload = emitted!.at(-1)![0] as Record<string, unknown>
    expect(Object.keys(payload).sort()).toEqual([
      'batch_size',
      'canary_count',
      'circuit_breaker',
      'max_retries',
      'stop_on_failure',
      'timeout_per_node',
    ])
  })

  it('clamps the circuit breaker failure rate into the backend range', async () => {
    const wrapper = mountPanel()
    // 失败率输入框是唯一带 % 后缀的字段，用父级定位避免依赖索引
    const rateInputs = wrapper.findAll('.execution-strategy__number')
    const rateInput = rateInputs.at(rateInputs.length - 2)
    expect(rateInput).toBeTruthy()
    await rateInput!.setValue('150')
    const payload = wrapper.emitted('update:modelValue')!.at(-1)![0] as ExecutionStrategy
    expect(payload.circuit_breaker.failure_rate).toBe(1)

    await rateInput!.setValue('0')
    const clamped = wrapper.emitted('update:modelValue')!.at(-1)![0] as ExecutionStrategy
    expect(clamped.circuit_breaker.failure_rate).toBe(0.01)
  })

  it('renders canary count and batch size from the model, not free text', () => {
    const wrapper = mountPanel({ ...structuredClone(DEFAULT_EXECUTION_STRATEGY), batch_size: 7, canary_count: 3 })
    const sliders = wrapper.findAll('.slider')
    // 前两个滑块分别是 batch_size 与 canary_count，值直接绑定模型
    expect((sliders.at(0)!.element as HTMLInputElement).value).toBe('7')
    expect((sliders.at(1)!.element as HTMLInputElement).value).toBe('3')
    expect(wrapper.html()).toContain('batchSizeLabel')
    expect(wrapper.html()).toContain('canaryLabel')
  })
})
