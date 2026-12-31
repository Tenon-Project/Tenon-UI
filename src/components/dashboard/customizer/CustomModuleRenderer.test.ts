import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ resolveA: undefined as undefined | ((value: { default: { template: string } }) => void) }))
vi.mock('../modules/group/ClusterTaskStatus.vue', () => new Promise<{ default: { template: string } }>(resolve => { mocks.resolveA = resolve }))
vi.mock('../modules/group/ClusterTaskTrend.vue', () => ({ default: { template: '<div class="loaded-custom-module">B</div>' } }))
import CustomModuleRenderer from './CustomModuleRenderer.vue'

describe('CustomModuleRenderer', () => {
  it('does not render a stale lazy import after its definition has changed', async () => {
    const wrapper = mount(CustomModuleRenderer, {
      props: { item: {}, definition: { entryFile: 'group/ClusterTaskStatus' } },
      global: { stubs: { 'v-progress-circular': true, 'v-icon': true } },
    })
    await vi.waitFor(() => expect(mocks.resolveA).toBeDefined())
    await wrapper.setProps({ definition: { entryFile: 'group/ClusterTaskTrend' } })
    await flushPromises()
    expect(wrapper.find('.loaded-custom-module').text()).toBe('B')
    mocks.resolveA!({ default: { template: '<div class="loaded-custom-module">A</div>' } })
    await flushPromises()
    expect(wrapper.find('.loaded-custom-module').text()).toBe('B')
    wrapper.unmount()
  })
})
