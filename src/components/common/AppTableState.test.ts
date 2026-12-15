import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AppTableState from './AppTableState.vue'

describe('AppTableState', () => {
  it('uses the table columns and replaces loading with a single empty row', async () => {
    const wrapper = mount(AppTableState, {
      props: {
        loading: true,
        empty: true,
        rows: 4,
        columns: [{ key: 'data-table-select' }, { key: 'name' }, { key: 'actions' }],
        icon: 'mdi-inbox-outline',
        title: '暂无记录',
      },
      global: { mocks: { $t: (key: string) => key }, stubs: { 'v-icon': true } },
    })
    expect(wrapper.findAll('tbody[aria-busy] tr')).toHaveLength(4)
    expect(wrapper.findAll('td')).toHaveLength(12)
    expect(wrapper.findAll('.table-state__check')).toHaveLength(4)
    await wrapper.setProps({ loading: false })
    expect(wrapper.findAll('tr')).toHaveLength(1)
    expect(wrapper.get('td').attributes('colspan')).toBe('3')
    expect(wrapper.text()).toContain('暂无记录')
    await wrapper.setProps({ loading: true, empty: false })
    expect(wrapper.find('tbody').exists()).toBe(false)
  })
})
