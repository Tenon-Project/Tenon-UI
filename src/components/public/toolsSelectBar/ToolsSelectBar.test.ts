import { defineComponent, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ToolsSelectBar from './ToolsSelectBar.vue'

const stubs = {
  'v-btn': {
    emits: ['click'],
    template: '<button v-bind="$attrs" @click="$emit(\'click\')"><slot /><slot name="prepend" /></button>',
  },
  'v-text-field': {
    template: '<div><slot name="append-inner" /></div>',
  },
  'v-badge': {
    props: ['content'],
    template: '<span data-testid="filter-count">{{ content }}</span>',
  },
  ManySelect: {
    props: ['appearance'],
    emits: ['select'],
    template: '<button data-testid="select-filter" :data-appearance="appearance" @click="$emit(\'select\', { prop: \'moduleId\', value: \'auth\', type: \'select\' })" />',
  },
}

describe('ToolsSelectBar', () => {
  it('counts only filters that are exposed by the current toolbar', () => {
    const wrapper = mount(ToolsSelectBar, {
      props: {
        modelValue: {
          date_range: { start: '2026-05-14T03:30', end: '2026-06-13T03:30' },
          user: 'admin',
          module: '用户管理',
        },
        options: [
          { prop: 'date_range', label: '时间范围', type: 'date-range' },
          { prop: 'user', label: '用户', type: 'text' },
          { prop: 'module', label: '模块', type: 'text' },
        ],
        hideAddButton: true,
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    expect(wrapper.get('[data-testid="filter-count"]').text()).toBe('3')
  })

  it('applies select filter values and clears empty selections', async () => {
    const wrapper = mount(ToolsSelectBar, {
      props: {
        modelValue: {},
        options: [
          { prop: 'moduleId', label: '模块', type: 'select', optional: [{ label: '用户认证', value: 'auth' }] },
        ],
        hideAddButton: true,
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await wrapper.get('[data-testid="select-filter"]').trigger('click')
    await wrapper.vm.$nextTick()
    const vm = wrapper.vm as any
    expect(vm.model.moduleId).toBe('auth')

    vm.handleSelect({ prop: 'moduleId', value: null, type: 'select' })
    await wrapper.vm.$nextTick()
    expect(vm.model.moduleId).toBeUndefined()
  })

  it('supports an appended filter button without changing filter counting', async () => {
    const wrapper = mount(ToolsSelectBar, {
      props: {
        modelValue: { user: 'admin' },
        options: [
          { prop: 'user', label: '用户', type: 'text' },
        ],
        hideAddButton: true,
        filterPlacement: 'append',
        searchLabelMode: 'placeholder',
        filterLabel: '条件',
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    expect(wrapper.findAll('[data-testid="tools-filter-button"]')).toHaveLength(1)
    expect(wrapper.get('[data-testid="tools-filter-button"]').text()).toContain('条件')
    expect(wrapper.get('[data-testid="filter-count"]').text()).toBe('1')
  })

  it('supports a flat toolbar with inline filter conditions for embedded control panels', () => {
    const wrapper = mount(ToolsSelectBar, {
      props: {
        modelValue: {},
        options: [{ prop: 'level', label: '级别', type: 'checkbox', optional: [] }],
        hideAddButton: true,
        surface: 'flat',
        filterAppearance: 'inline',
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    expect(wrapper.get('.toolsBar').classes()).toContain('toolsBar--flat')
    expect(wrapper.get('[data-testid="select-filter"]').attributes('data-appearance')).toBe('inline')
  })

  it('applies radio checkbox text and date-range filters', async () => {
    const wrapper = mount(ToolsSelectBar, {
      props: {
        modelValue: {},
        options: [
          { prop: 'action', label: '动作', type: 'radio', optional: [{ label: '登录', value: 0 }] },
          { prop: 'level', label: '级别', type: 'checkbox', optional: [{ label: '警告', value: 2 }] },
          { prop: 'user', label: '用户', type: 'text' },
          { prop: 'date_range', label: '时间范围', type: 'date-range' },
        ],
        hideAddButton: true,
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    const vm = wrapper.vm as any

    vm.handleSelect({ prop: 'action', value: 0, type: 'radio' })
    await wrapper.vm.$nextTick()
    expect(vm.model.action).toBe(0)

    vm.handleSelect({ prop: 'action', value: 0, type: 'radio' })
    await wrapper.vm.$nextTick()
    expect(vm.model.action).toBeUndefined()

    vm.handleSelect({ prop: 'level', value: 2, type: 'checkbox' })
    await wrapper.vm.$nextTick()
    expect(vm.model.level).toEqual([2])

    vm.handleSelect({ prop: 'level', value: 2, type: 'checkbox' })
    await wrapper.vm.$nextTick()
    expect(vm.model.level).toBeUndefined()

    vm.handleSelect({ prop: 'user', value: ' admin ', type: 'text' })
    await wrapper.vm.$nextTick()
    expect(vm.model.user).toBe('admin')

    vm.handleSelect({ prop: 'user', value: ' ', type: 'text' })
    await wrapper.vm.$nextTick()
    expect(vm.model.user).toBeUndefined()

    vm.handleSelect({
      prop: 'date_range',
      value: { start: '2026-06-01T00:00', end: '2026-06-02T00:00' },
      type: 'date-range',
    })
    await wrapper.vm.$nextTick()
    expect(vm.model.date_range).toEqual({ start: '2026-06-01T00:00', end: '2026-06-02T00:00' })

    vm.handleSelect({ prop: 'date_range', value: null, type: 'date-range' })
    await wrapper.vm.$nextTick()
    expect(vm.model.date_range).toBeUndefined()
  })

  it('emits filter changes after v-model is replaced for parent watchers', async () => {
    const onFilterChange = vi.fn()
    const wrapper = mount(defineComponent({
      components: { ToolsSelectBar },
      setup() {
        const params = ref({})
        const handleFilterChange = () => onFilterChange({ ...params.value })
        return { params, handleFilterChange }
      },
      template: `
        <ToolsSelectBar
          v-model="params"
          hide-add-button
          :options="[{ prop: 'moduleId', label: '模块', type: 'select', optional: [{ label: '用户认证', value: 'auth' }] }]"
          @option:click="handleFilterChange"
        />
      `,
    }), {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await wrapper.get('[data-testid="select-filter"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(onFilterChange).toHaveBeenCalledWith({ moduleId: 'auth' })
  })
})
