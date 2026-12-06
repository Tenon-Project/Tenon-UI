import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

vi.mock('@/scripts/plugins/runtimeLoader', () => ({
  loadPluginVueComponent: vi.fn(),
}))

vi.mock('@/shared/plugin-sdk/hostSlotApi', async (importOriginal) => {
  const actual: any = await importOriginal()
  return {
    ...actual,
    fetchSlotContributions: vi.fn(),
  }
})

import HostSlot from '@/shared/plugin-sdk/HostSlot.vue'
import { fetchSlotContributions } from '@/shared/plugin-sdk/hostSlotApi'
import { loadPluginVueComponent } from '@/scripts/plugins/runtimeLoader'

function makeStubComponent(name: string) {
  return {
    name,
    props: ['node'],
    template: `<div class="${name}">${name}|<span class="node-name">{{ node?.name || 'no-node' }}</span></div>`,
  }
}

describe('HostSlot', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders contributions in the priority order returned by the API', async () => {
    ;(fetchSlotContributions as any).mockResolvedValue([
      {
        plugin_id: 'p-high',
        slot_id: 'node.detail.tabs',
        component_path: 'high.vue',
        component_path_url: '/api/plugins/p-high/static/high.vue',
        required_permissions: [],
        props_schema: {},
        slot_priority: 1,
      },
      {
        plugin_id: 'p-mid',
        slot_id: 'node.detail.tabs',
        component_path: 'mid.vue',
        component_path_url: '/api/plugins/p-mid/static/mid.vue',
        required_permissions: [],
        props_schema: {},
        slot_priority: 50,
      },
      {
        plugin_id: 'p-low',
        slot_id: 'node.detail.tabs',
        component_path: 'low.vue',
        component_path_url: '/api/plugins/p-low/static/low.vue',
        required_permissions: [],
        props_schema: {},
        slot_priority: 200,
      },
    ])
    ;(loadPluginVueComponent as any).mockImplementation(async (pluginId: string) => {
      return makeStubComponent(`stub-${pluginId}`)
    })

    const wrapper = mount(HostSlot, {
      props: { slotId: 'node.detail.tabs' },
    })

    await flushPromises()

    const rendered = wrapper.findAll('div[class^="stub-"]').map((el) => el.element.className)
    expect(rendered).toEqual(['stub-p-high', 'stub-p-mid', 'stub-p-low'])
  })

  it('passes the host-provided props to each contribution', async () => {
    ;(fetchSlotContributions as any).mockResolvedValue([
      {
        plugin_id: 'pa',
        slot_id: 'node.detail.tabs',
        component_path: 'a.vue',
        component_path_url: '/api/plugins/pa/static/a.vue',
        required_permissions: [],
        props_schema: {},
        slot_priority: 1,
      },
    ])
    ;(loadPluginVueComponent as any).mockResolvedValue(makeStubComponent('stub-pa'))

    const wrapper = mount(HostSlot, {
      props: {
        slotId: 'node.detail.tabs',
        props: { node: { name: 'node-007' } },
      },
    })

    await flushPromises()

    expect(wrapper.find('.node-name').text()).toBe('node-007')
  })

  it('renders nothing without error when the slot has no contributions', async () => {
    ;(fetchSlotContributions as any).mockResolvedValue([])

    const wrapper = mount(HostSlot, {
      props: { slotId: 'dashboard.sections' },
    })

    await flushPromises()

    expect(wrapper.findAll('div[class^="stub-"]')).toHaveLength(0)
    expect(loadPluginVueComponent).not.toHaveBeenCalled()
  })

  it('refuses to query unreserved slot ids', async () => {
    const wrapper = mount(HostSlot, {
      props: { slotId: 'made.up.slot' },
    })

    await flushPromises()

    expect(fetchSlotContributions).not.toHaveBeenCalled()
    expect(wrapper.findAll('div[class^="stub-"]')).toHaveLength(0)
  })

  it('survives a single contribution failing to load and renders the rest', async () => {
    ;(fetchSlotContributions as any).mockResolvedValue([
      {
        plugin_id: 'p-good',
        slot_id: 'node.detail.tabs',
        component_path: 'g.vue',
        component_path_url: '/api/plugins/p-good/static/g.vue',
        required_permissions: [],
        props_schema: {},
        slot_priority: 1,
      },
      {
        plugin_id: 'p-broken',
        slot_id: 'node.detail.tabs',
        component_path: 'b.vue',
        component_path_url: '/api/plugins/p-broken/static/b.vue',
        required_permissions: [],
        props_schema: {},
        slot_priority: 2,
      },
    ])
    ;(loadPluginVueComponent as any).mockImplementation(async (pluginId: string) => {
      if (pluginId === 'p-broken') throw new Error('boom')
      return makeStubComponent(`stub-${pluginId}`)
    })

    const wrapper = mount(HostSlot, {
      props: { slotId: 'node.detail.tabs' },
    })

    await flushPromises()

    const rendered = wrapper.findAll('div[class^="stub-"]').map((el) => el.element.className)
    expect(rendered).toEqual(['stub-p-good'])
  })
})
