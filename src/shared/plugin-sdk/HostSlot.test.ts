import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

const mocks = vi.hoisted(() => ({ load: vi.fn(), fetch: vi.fn() }))
vi.mock('@/scripts/plugins/runtimeLoader', () => ({ loadPluginVueComponent: mocks.load }))
vi.mock('@/shared/session/user', () => ({ hasPermission: () => true }))
vi.mock('./hostSlotApi', async () => ({
  isReservedHostSlotId: (id: string) => id === 'node.detail.tabs',
  fetchSlotContributions: mocks.fetch,
}))
vi.mock('./runtimeSync', async () => {
  const { reactive } = await import('vue')
  return { pluginRenderRevision: reactive<Record<string, number>>({}) }
})
import HostSlot from './HostSlot.vue'
import { pluginRenderRevision } from './runtimeSync'

const contribution = {
  plugin_id: 'sample-core',
  component_path: 'NodeSampleTab.vue',
  component_path_url: '/plugin/component',
  slot_id: 'node.detail.tabs',
  required_permissions: [],
  props_schema: {},
  slot_priority: 0,
}

describe('HostSlot', () => {
  it('reloads exactly once when the loaded plugin revision changes', async () => {
    mocks.load.mockClear()
    mocks.fetch.mockClear()
    mocks.fetch.mockResolvedValue([contribution])
    mocks.load.mockResolvedValue(defineComponent({ setup: () => () => h('div', { class: 'sample-tab' }, 'sample') }))
    const wrapper = mount(HostSlot, { props: { slotId: 'node.detail.tabs' } })
    await flushPromises()
    expect(wrapper.find('.sample-tab').exists()).toBe(true)
    expect(mocks.fetch).toHaveBeenCalledTimes(1)
    pluginRenderRevision['sample-core'] = (pluginRenderRevision['sample-core'] || 0) + 1
    await flushPromises()
    expect(wrapper.find('.sample-tab').exists()).toBe(true)
    expect(mocks.fetch).toHaveBeenCalledTimes(2)
    expect(mocks.load).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('does not let a revision changed during component loading restore older content', async () => {
    let resolveOld!: (value: unknown) => void
    mocks.load.mockReset()
    mocks.fetch.mockClear()
    mocks.fetch.mockResolvedValue([contribution])
    mocks.load.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve }))
      .mockResolvedValueOnce(defineComponent({ setup: () => () => h('div', { class: 'sample-tab' }, 'new') }))
    const wrapper = mount(HostSlot, { props: { slotId: 'node.detail.tabs' } })
    await flushPromises()
    expect(mocks.load).toHaveBeenCalledTimes(1)
    pluginRenderRevision['sample-core'] = (pluginRenderRevision['sample-core'] || 0) + 1
    await flushPromises()
    expect(wrapper.find('.sample-tab').text()).toBe('new')
    resolveOld(defineComponent({ setup: () => () => h('div', { class: 'sample-tab' }, 'old') }))
    await flushPromises()
    expect(wrapper.find('.sample-tab').text()).toBe('new')
    expect(mocks.fetch).toHaveBeenCalledTimes(2)
    expect(mocks.load).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

})
