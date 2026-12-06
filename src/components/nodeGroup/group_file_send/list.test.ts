import { describe, expect, it } from 'vitest'
import { shallowMount } from '@vue/test-utils'

import FileSendList from './list.vue'

const stubs = {
  'not-data': { template: '<div />' },
  'v-alert': { template: '<div class="alert"><slot /></div>' },
  'v-btn': { template: '<button><slot /></button>' },
  'v-card': { template: '<div><slot /></div>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-progress-linear': { template: '<div />' },
  'v-skeleton-loader': { template: '<div class="skeleton" />' },
  'v-table': { template: '<table><slot /></table>' },
}

function mountList(props: Record<string, unknown>) {
  return shallowMount(FileSendList, {
    props,
    global: {
      mocks: { $t: (key: string) => key },
      stubs,
    },
  })
}

describe('FileSendList', () => {
  it('renders V2 task progress and created_at aliases in the browser time zone', () => {
    const wrapper = mountList({
      value: [
        {
          uuid: 'task-v2',
          group: { id: 1, name: 'cluster-a' },
          receive_directory: '/tmp/v2',
          creator: { user_name: 'admin' },
          created_at: '2026-07-03T00:00:00Z',
          progress_summary: {
            total: 3,
            success: 1,
            failure: 1,
            pending: 1,
            running: 0,
          },
        },
      ],
    })

    expect(wrapper.text()).toContain('/ 3')
    expect(wrapper.text()).toContain('2026')
    expect(wrapper.text()).not.toContain('2026-07-03T00:00:00Z')
    expect(wrapper.find('.task-table').exists()).toBe(true)
    expect(wrapper.find('.task-row__directory').exists()).toBe(true)
  })

  it('renders explicit loading, empty, and error states', () => {
    const loading = mountList({ value: [], loading: true })
    expect(loading.find('.task-list__loading').exists()).toBe(true)

    const empty = mountList({ value: [] })
    expect(empty.find('.task-list__empty').exists()).toBe(true)

    const error = mountList({ value: [], error: 'backend unavailable' })
    expect(error.find('.task-list__error').exists()).toBe(true)
    expect(error.text()).toContain('backend unavailable')
  })

  it('clamps malformed progress values to a safe percentage', () => {
    const wrapper = mountList({ value: [] })
    expect((wrapper.vm as any).progressPercent({
      progress_summary: { total: 1, success: 8, failure: -3 },
    })).toBe(100)
  })

  it('keeps the real detail action event contract', async () => {
    const wrapper = mountList({
      value: [{ uuid: 'task-1', group: { id: 1, name: 'cluster-a' } }],
    })

    await wrapper.find('.action button').trigger('click')

    expect(wrapper.emitted('action:show_info')).toEqual([['task-1']])
  })
})
