import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'
import DockerLogViewer from './DockerLogViewer.vue'

vi.mock('@tanstack/vue-virtual', async () => {
  const { computed } = await import('vue')
  return {
    useVirtualizer: (options: { value: { count: number } }) => computed(() => ({
      getVirtualItems: () => Array.from({ length: options.value.count }, (_, index) => ({ index, start: index * 22 })),
      getTotalSize: () => options.value.count * 22,
      scrollToIndex: vi.fn(),
      measureElement: vi.fn(),
      measure: vi.fn(),
    })),
  }
})

describe('DockerLogViewer shared snapshot integration', () => {
  it('replaces refreshes, preserves repeated lines in a single snapshot, and keeps refresh control', async () => {
    const wrapper = mount(DockerLogViewer, {
      props: { open: true, title: 'container', resourceKey: 'node:container:a', snapshotVersion: 1, content: 'same\nsame\nold tail\n' },
      global: {
        plugins: [createAgentCoreI18n()],
        stubs: {
          'v-dialog': { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
          'v-card': { template: '<div><slot /></div>' },
          'v-card-title': { template: '<div><slot /></div>' },
          'v-card-text': { template: '<div><slot /></div>' },
          'v-btn': { template: '<button><slot /></button>' },
          'v-alert': { template: '<div><slot /></div>' },
          'v-spacer': true,
          'v-divider': true,
          'v-progress-linear': true,
        },
      },
    })
    const rows = () => wrapper.findAll('.tlv-line .tlv-text').map(row => row.text())
    await flushPromises()
    expect(rows()).toEqual(['same', 'same', 'old tail'])
    expect(wrapper.find('input[type=search]').exists()).toBe(false)
    await wrapper.find('button[icon="mdi-refresh"]').trigger('click')
    expect(wrapper.emitted('refresh')).toHaveLength(1)
    await wrapper.setProps({ snapshotVersion: 2 })
    await flushPromises()
    expect(rows()).toEqual(['same', 'same', 'old tail'])
    await wrapper.setProps({ content: 'new\nsame', snapshotVersion: 3 })
    await flushPromises()
    expect(rows()).toEqual(['new', 'same'])
    await wrapper.setProps({ resourceKey: 'node:compose:b', content: 'compose body', snapshotVersion: 4 })
    await flushPromises()
    expect(rows()).toEqual(['compose body'])
    await wrapper.setProps({ content: '', snapshotVersion: 5 })
    await flushPromises()
    expect(rows()).toEqual([])
    wrapper.unmount()
  })
})
