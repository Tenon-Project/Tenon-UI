import { describe, expect, it } from 'vitest'
import { shallowMount } from '@vue/test-utils'

import FileList from './file_list.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'

const stubs = {
  'v-alert': { template: '<div><slot /></div>' },
  'v-empty-state': { template: '<div class="empty-state" />' },
  'v-skeleton-loader': { template: '<div class="skeleton" />' },
  'v-table': { template: '<table><slot /></table>' },
}

function mountFileList(props: Record<string, unknown>) {
  return shallowMount(FileList, {
    props,
    global: {
      mocks: { $t: (key: string) => key },
      stubs,
    },
  })
}

describe('FileSendInfoFileList', () => {
  it('renders long file names and hashes in responsive cells', () => {
    const longName = `nested/${'very-long-directory/'.repeat(8)}artifact.tar.zst`
    const hash = 'a'.repeat(64)
    const wrapper = mountFileList({ fileList: [{ file_name: longName, hash }] })

    expect(wrapper.text()).toContain(longName)
    expect(wrapper.text()).toContain(hash)
    expect(wrapper.find('.file-list-table').exists()).toBe(true)
    expect(wrapper.find('.file-list__name').attributes('title')).toBe(longName)
  })

  it('renders loading, empty, and error states without a blank panel', () => {
    expect(mountFileList({ fileList: [], loading: true }).find('.file-list__loading').exists()).toBe(true)
    const empty = mountFileList({ fileList: [] })
    expect(empty.find('.file-list__empty').exists()).toBe(true)
    expect(empty.getComponent(AppEmptyState).props('illustration')).toBe('no-files')
    expect(empty.getComponent(AppEmptyState).props('title')).toBe('common.feedback.noData')

    const error = mountFileList({ fileList: [], error: 'file list failed' })
    expect(error.find('.file-list__error').exists()).toBe(true)
    expect(error.text()).toContain('file list failed')
  })
})
