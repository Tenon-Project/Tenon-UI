import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, onUnmounted, reactive, shallowRef } from 'vue'
import { describe, expect, it, vi } from 'vitest'

interface FixtureRoute {
  name: string
  path: string
  params: { pluginId: string }
  query: Record<string, string>
  meta: Record<string, unknown>
}
const mocks = vi.hoisted(() => ({ route: null as FixtureRoute | null, load: vi.fn(), catalog: vi.fn(), user: { init: true, id: 1, permissions: ['fixture.read'], userName: 'reader' as string | null, getUserInfo: vi.fn() } }))
vi.mock('@/shared/session/user', () => ({ useSessionUserStore: () => mocks.user, hasPermission: (permission: string) => mocks.user.permissions.includes(permission) }))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, te: () => false }) }))
vi.mock('@/shared/api/plugins', () => ({ getPluginFrontendApi: (...args: unknown[]) => mocks.catalog(...args) }))
vi.mock('@/scripts/plugins/runtimeLoader', () => ({ loadPluginVueComponent: (...args: unknown[]) => mocks.load(...args) }))
vi.mock('@/scripts/plugins/pluginHttpClient', () => ({ createPluginHttpClient: () => ({}) }))
vi.mock('@/scripts/utils/message', () => ({ default: { showError: vi.fn() } }))
vi.mock('@/scripts/utils/apiError', () => ({ showRequestError: vi.fn() }))
vi.mock('@/app/router', () => ({ updateDocumentTitle: vi.fn() }))
import PluginPage from '../../src/views/plugin/PluginPage.vue'
import { tokenStorage } from '@/shared/auth/tokenStorage'

describe('通用插件页面路由生命周期', () => {
  it('keeps a mounted draft intact during normal token renewal', async () => {
    tokenStorage.setTokens('initial.access.signature', 'initial.refresh.signature', false)
    mocks.user = reactive({ init: true, id: 1, permissions: ['fixture.read'], userName: 'reader', getUserInfo: vi.fn() })
    mocks.route = { name: 'fixturePage', path: '/plugins/fixture/items/one', params: { pluginId: 'fixture' }, query: {}, meta: {} }
    const unmount = vi.fn()
    const component = defineComponent({ setup() { onUnmounted(unmount); return { draft: shallowRef('') } }, template: '<input v-model="draft" />' })
    mocks.load.mockReset().mockResolvedValue(component)
    mocks.catalog.mockReset().mockResolvedValue({ data: [{ plugin_id: 'fixture', component_type: 'page', component_name: 'FixturePage', entry_file: 'Item.vue', route_path: '/plugins/fixture/items/:itemId' }] })
    const wrapper = mount(PluginPage, { global: { mocks: { $t: (key: string) => key }, stubs: { VIcon: true, VProgressCircular: true } } })
    await flushPromises(); await wrapper.get('input').setValue('unsaved draft')
    tokenStorage.setTokens('renewed.access.signature', 'renewed.refresh.signature', undefined, { renewal: true })
    await flushPromises()
    expect(unmount).not.toHaveBeenCalled(); expect(wrapper.get('input').element.value).toBe('unsaved draft')
    expect(mocks.load).toHaveBeenCalledTimes(1)
    wrapper.unmount(); tokenStorage.clear()
  })

  it('clears old routeMeta authorization before hydrating a cross-tab account with no permission', async () => {
    mocks.user = reactive({ init: true, id: 1, permissions: ['fixture.read'], userName: 'admin', getUserInfo: vi.fn() })
    const metadata = { plugin_id: 'fixture', component_type: 'page', component_name: 'FixturePage', entry_file: 'Item.vue', route_path: '/plugins/fixture/items/:itemId', required_permission: 'fixture.read' }
    mocks.route = { name: 'fixturePage', path: '/plugins/fixture/items/one', params: { pluginId: 'fixture' }, query: {}, meta: { pluginPageComponent: metadata } }
    const unmount = vi.fn()
    mocks.load.mockReset().mockResolvedValue(defineComponent({ setup() { onUnmounted(unmount); return () => h('div', { class: 'restricted' }, 'private state') } }))
    mocks.catalog.mockReset().mockResolvedValue({ data: [metadata] })
    let complete!: () => void
    mocks.user.getUserInfo.mockImplementation(() => new Promise<void>(resolve => { complete = () => { mocks.user.id = 2; mocks.user.permissions = []; mocks.user.init = true; resolve() } }))
    const wrapper = mount(PluginPage, { global: { mocks: { $t: (key: string) => key }, stubs: { VIcon: true, VProgressCircular: true } } })
    await flushPromises(); expect(wrapper.find('.restricted').exists()).toBe(true)
    window.dispatchEvent(new StorageEvent('storage', { key: 'authSessionId' }))
    await flushPromises(); expect(unmount).toHaveBeenCalledTimes(1); expect(wrapper.find('.restricted').exists()).toBe(false)
    expect(mocks.user.permissions).toEqual([])
    complete(); await flushPromises()
    expect(mocks.load).toHaveBeenCalledTimes(1); expect(mocks.catalog).toHaveBeenCalledTimes(2)
    expect(wrapper.find('.restricted').exists()).toBe(false)
    wrapper.unmount()
  })
  it('unmounts cached page state after same-permission identity changes and cross-tab authentication changes', async () => {
    mocks.user = reactive({ init: true, id: 1, permissions: ['fixture.read'], userName: 'reader', getUserInfo: vi.fn() })
    mocks.user.getUserInfo.mockImplementation(async () => { mocks.user.init = true; mocks.user.permissions = ['fixture.read'] })
    mocks.route = { name: 'fixturePage', path: '/plugins/fixture/items/one', params: { pluginId: 'fixture' }, query: {}, meta: {} }
    const unmount = vi.fn(), setup = vi.fn()
    const component = defineComponent({ setup() { setup(); onUnmounted(unmount); return () => h('div', 'cached page') } })
    mocks.load.mockReset().mockResolvedValue(component)
    mocks.catalog.mockReset().mockResolvedValue({ data: [{ plugin_id: 'fixture', component_type: 'page', component_name: 'FixturePage', entry_file: 'Item.vue', route_path: '/plugins/fixture/items/:itemId', required_permission: 'fixture.read' }] })
    const wrapper = mount(PluginPage, { global: { mocks: { $t: (key: string) => key }, stubs: { VIcon: true, VProgressCircular: true } } })
    await flushPromises(); expect(setup).toHaveBeenCalledTimes(1)
    mocks.user.id = 2
    await flushPromises(); expect(unmount).toHaveBeenCalledTimes(1); expect(setup).toHaveBeenCalledTimes(2)
    window.dispatchEvent(new StorageEvent('storage', { key: 'authSessionId' }))
    await flushPromises(); expect(unmount).toHaveBeenCalledTimes(2); expect(setup).toHaveBeenCalledTimes(3)
    wrapper.unmount()
  })
  it('仅query变化保留组件实例；实际资源路径变化重新加载', async () => {
    const current = shallowRef<FixtureRoute>({ name: 'fixturePage', path: '/plugins/fixture/pages/one',
      params: { pluginId: 'fixture' }, query: {}, meta: {} })
    mocks.route = {
      get name() { return current.value.name }, get path() { return current.value.path },
      get params() { return current.value.params }, get query() { return current.value.query }, get meta() { return current.value.meta },
    }
    const setup = vi.fn()
    const unmount = vi.fn()
    const component = defineComponent({ props: ['recordId'], setup(props) {
      setup()
      onUnmounted(unmount)
      return () => h('div', { class: 'fixture-content' }, props.recordId)
    } })
    mocks.load.mockReset().mockResolvedValue(component)
    mocks.catalog.mockReset().mockResolvedValue({ data: [{ plugin_id: 'fixture', component_type: 'page',
      component_name: 'FixturePage', entry_file: 'FixturePage.vue', route_path: '/plugins/fixture/pages/:recordId' }] })
    const wrapper = mount(PluginPage, { global: { mocks: { $t: (key: string) => key }, stubs: {
      VIcon: { template: '<span />' }, VProgressCircular: { template: '<span />' },
    } } })
    await flushPromises()
    expect(setup).toHaveBeenCalledTimes(1)
    current.value = { ...current.value, query: { q: 'example', page: '2' } }
    await flushPromises()
    expect(mocks.load).toHaveBeenCalledTimes(1)
    expect(setup).toHaveBeenCalledTimes(1)
    expect(unmount).not.toHaveBeenCalled()
    current.value = { ...current.value, path: '/plugins/fixture/pages/two' }
    await flushPromises()
    expect(mocks.load).toHaveBeenCalledTimes(2)
    expect(unmount).toHaveBeenCalledTimes(1)
    expect(wrapper.get('.fixture-content').text()).toBe('two')
    wrapper.unmount()
  })
})
