import { describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

import ClusterTaskList from './ClusterTaskList.vue'

const stubs = {
  'not-data': { template: '<div />' },
  'v-table': { template: '<table><slot /></table>' },
  'v-btn': { template: '<button><slot /></button>' },
  'v-checkbox': { template: '<input type="checkbox" />' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-tooltip': { template: '<span><slot /><slot name="activator" :props="{}" /></span>' },
  'v-icon': { template: '<span><slot /></span>' },
}

describe('ClusterTaskList', () => {
  it('renders one-time and next-run timestamps in the browser time zone', () => {
    const rawTime = '2026-07-14T00:00:00Z'
    const wrapper = shallowMount(ClusterTaskList, {
      props: {
        list: [{
          uuid: 'task-1',
          name: 'daily-backup',
          node_group_name: 'cluster-a',
          exec_count: 1,
          exec_type: 'date-time',
          interval: 0,
          that_time: rawTime,
          next_run: rawTime,
          cycle: { week: [], time: '00:00' },
          enable: true,
        }],
      },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('2026')
    expect(wrapper.text()).not.toContain(rawTime)
  })
})
