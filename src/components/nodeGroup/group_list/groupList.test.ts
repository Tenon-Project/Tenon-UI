import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import GroupList from './groupList.vue'

const stubs = {
  'v-btn': {
    emits: ['click'],
    template: '<button @click="$emit(\'click\')"><slot /></button>',
  },
  'v-table': { template: '<table><slot /></table>' },
  NotData: { template: '<div />' },
}

function mountList(canEdit: boolean) {
  return mount(GroupList, {
    props: {
      value: [{ group_id: 7, group_name: '生产集群', group_leader: 'owner' }],
      canEdit,
    },
    global: {
      mocks: { $t: (key: string) => key },
      stubs,
    },
  })
}

describe('node group list permissions', () => {
  it('keeps details available but hides mutation controls for a read-only user', () => {
    const wrapper = mountList(false)
    expect(wrapper.text()).toContain('cluster.group.details')
    expect(wrapper.text()).not.toContain('cluster.group.edit')
    expect(wrapper.text()).not.toContain('common.actions.delete')
  })

  it('shows edit and delete controls only with group edit capability', () => {
    const wrapper = mountList(true)
    expect(wrapper.text()).toContain('cluster.group.edit')
    expect(wrapper.text()).toContain('common.actions.delete')
  })
})
