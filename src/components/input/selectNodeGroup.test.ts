import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getNodeGroupList: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ resolve: vi.fn(() => ({ href: '/node_manager/cluster/workspace/groups' })) }),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('@/shared/api/node_group', () => ({
  default: {
    get_node_group_list: (...args: unknown[]) => mocks.getNodeGroupList(...args),
  },
}))

import SelectNodeGroup from './selectNodeGroup.vue'

const AutocompleteStub = defineComponent({
  name: 'VAutocomplete',
  props: {
    modelValue: { type: [String, Number], default: null },
    items: { type: Array, default: () => [] },
  },
  emits: ['update:modelValue', 'update:search'],
  template: '<output data-testid="selected-group">{{ modelValue ?? "none" }}</output>',
})

function mountSelector(props: Record<string, unknown> = {}) {
  return mount(SelectNodeGroup, {
    props,
    global: {
      mocks: {
        $t: (key: string) => key,
      },
      stubs: {
        'v-autocomplete': AutocompleteStub,
        'v-chip': { template: '<span><slot /></span>' },
        'v-btn': { template: '<button><slot /></button>' },
        'v-icon': { template: '<i />' },
      },
    },
  })
}

describe('selectNodeGroup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getNodeGroupList.mockResolvedValue({ data: { list: [] } })
  })

  it('renders and tracks the v-model target, including an explicit reset', async () => {
    const wrapper = mountSelector({ modelValue: '7' })

    expect(wrapper.get('[data-testid="selected-group"]').text()).toBe('7')

    await wrapper.setProps({ modelValue: '8' })
    expect(wrapper.get('[data-testid="selected-group"]').text()).toBe('8')

    await wrapper.setProps({ modelValue: null })
    expect(wrapper.get('[data-testid="selected-group"]').text()).toBe('none')
  })

  it('normalizes numeric model values to the canonical string id', async () => {
    const wrapper = mountSelector({ modelValue: 3 })

    expect(wrapper.get('[data-testid="selected-group"]').text()).toBe('3')

    await wrapper.setProps({ modelValue: 4 })
    expect(wrapper.get('[data-testid="selected-group"]').text()).toBe('4')
  })

  it('keeps only the newest asynchronous search result', async () => {
    vi.useFakeTimers()
    try {
      const wrapper = mountSelector()
      await flushPromises()
      mocks.getNodeGroupList.mockReset()

      let resolveOlder!: (value: unknown) => void
      let resolveNewer!: (value: unknown) => void
      const older = new Promise((resolve) => { resolveOlder = resolve })
      const newer = new Promise((resolve) => { resolveNewer = resolve })
      mocks.getNodeGroupList.mockReturnValueOnce(older).mockReturnValueOnce(newer)

      const autocomplete = wrapper.findComponent(AutocompleteStub)
      autocomplete.vm.$emit('update:search', 'old')
      vi.advanceTimersByTime(250)
      await Promise.resolve()
      autocomplete.vm.$emit('update:search', 'new')
      vi.advanceTimersByTime(250)
      await Promise.resolve()

      resolveNewer({ data: { list: [{ group_id: 2, group_name: 'new-group' }] } })
      await flushPromises()
      resolveOlder({ data: { list: [{ group_id: 1, group_name: 'old-group' }] } })
      await flushPromises()

      expect(autocomplete.props('items')).toEqual([{ group_id: '2', group_name: 'new-group' }])
    } finally {
      vi.useRealTimers()
    }
  })
})
