import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import Selector from '@/views/agent/workspace/ChatWorkspace/ChatComposer/ModelThinkingSelector.vue'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'
import type { AgentModelOption } from '@/views/agent/types/api'
import { createVuetify } from 'vuetify'

const models: AgentModelOption[] = [
  { provider_key: 'first', provider_display_name: '供应商一', model_name: 'shared', display_name: '同名模型', context_window: 32000, supports_tools: true, reasoning_levels: ['low', 'high'] },
  { provider_key: 'first', provider_display_name: '供应商一', model_name: 'vision', display_name: '视觉模型', context_window: 32000, supports_tools: true, input_types: ['text', 'image'], reasoning_levels: [] },
  { provider_key: 'second', provider_display_name: '供应商二', model_name: 'shared', display_name: '同名模型', context_window: 32000, supports_tools: true, reasoning_levels: ['low', 'high', 'xhigh'] },
]

/** 隔离浮层定位，验证供应商与模型选择的数据行为。 */
function mountSelector(props: { modelValue?: string; disabled?: boolean; options?: AgentModelOption[] } = {}) {
  return mount(Selector, {
    props: { options: models, modelValue: 'first::shared', ...props },
    global: {
      plugins: [createAgentCoreI18n(), createVuetify()],
      stubs: {
        VMenu: { template: '<div><slot name="activator" :props="{}" /><slot /></div>' },
        VBtn: { props: ['disabled'], template: '<button :disabled="disabled"><slot /><slot name="append" /></button>' },
        VList: { template: '<div><slot /></div>' },
        VListItem: { props: ['disabled'], template: '<button :disabled="disabled"><slot /><slot name="append" /></button>' },
        VCard: { template: '<div><slot /></div>' },
        VIcon: true,
      },
    },
  })
}

describe('供应商与模型选择', () => {
  it('按当前模型定位供应商，仅展示该供应商的模型', () => {
    const wrapper = mountSelector({ modelValue: 'second::shared' })
    expect(wrapper.get('[data-test="provider-selector-trigger"]').text()).toBe('供应商二')
    expect(wrapper.findAll('button[data-test^="provider-option-"]').map((item) => item.text())).toEqual(['供应商一', '供应商二'])
    expect(wrapper.get('[data-test="model-option-list"]').findAll('button')).toHaveLength(1)
    expect(wrapper.find('[data-test="model-option-first::shared"]').exists()).toBe(false)
  })

  it('浏览供应商不更新会话，选择同名模型时保留供应商复合键', async () => {
    const wrapper = mountSelector()
    await wrapper.get('[data-test="provider-option-second"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.find('[data-test="model-option-first::shared"]').exists()).toBe(false)
    await wrapper.get('[data-test="model-option-second::shared"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([['second::shared']])
  })

  it('禁用时不能切换供应商、模型或思考强度', async () => {
    const wrapper = mountSelector({ disabled: true })
    await wrapper.get('[data-test="provider-option-second"]').trigger('click')
    await wrapper.get('[data-test="model-option-first::vision"]').trigger('click')
    await wrapper.get('input[type="range"]').setValue('1')
    expect(wrapper.get('[data-test="provider-selector-trigger"]').text()).toBe('供应商一')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.emitted('update:thinkingMode')).toBeUndefined()
  })

  it('外部模型变化和失败回退会重新定位供应商', async () => {
    const wrapper = mountSelector()
    await wrapper.setProps({ modelValue: 'second::shared' })
    expect(wrapper.get('[data-test="provider-selector-trigger"]').text()).toBe('供应商二')
    await wrapper.setProps({ modelValue: 'first::shared' })
    expect(wrapper.get('[data-test="provider-selector-trigger"]').text()).toBe('供应商一')
  })

  it('不支持推理时隐藏滑条，视觉能力只显示文字标签', () => {
    const wrapper = mountSelector({ modelValue: 'first::vision' })
    expect(wrapper.find('input[type="range"]').exists()).toBe(false)
    expect(wrapper.get('[data-test="model-option-first::vision"]').text()).toContain('视觉')
    expect(wrapper.find('.mdi-brain').exists()).toBe(false)
  })

  it('空模型列表隐藏选择器', () => {
    const wrapper = mountSelector({ options: [] })
    expect(wrapper.find('[data-test="model-thinking-trigger"]').exists()).toBe(false)
  })
})
