import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  back: vi.fn(),
  getScreenDataApi: vi.fn(),
  getScreenConfigApi: vi.fn(),
  loadHooks: vi.fn(),
  loadComponent: vi.fn(),
  createScreenStreamClient: vi.fn(),
  streamConnect: vi.fn(),
  streamClose: vi.fn(),
  streamOnEvent: vi.fn(),
  streamHandler: null as null | ((event: Record<string, unknown>) => void),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ back: mocks.back }),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('@/shared/api/setting', () => ({
  getScreenConfigApi: (...args: any[]) => mocks.getScreenConfigApi(...args),
}))

vi.mock('@/shared/api/screen', () => ({
  getScreenDataApi: (...args: any[]) => mocks.getScreenDataApi(...args),
}))

vi.mock('@/scripts/screen/screenPluginHook', () => ({
  ScreenPluginHook: {
    loadHooks: (...args: any[]) => mocks.loadHooks(...args),
    loadComponent: (...args: any[]) => mocks.loadComponent(...args),
  },
}))

vi.mock('@/shared/api/auth', () => ({
  createWsTicketApi: vi.fn(),
}))

vi.mock('@/shared/realtime/screenStream', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/realtime/screenStream')>()
  return {
    ...actual,
    createScreenStreamClient: (...args: any[]) => mocks.createScreenStreamClient(...args),
  }
})

import ScreenLayout from './ScreenLayout.vue'

describe('ScreenLayout', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.streamHandler = null
    mocks.getScreenDataApi.mockResolvedValue({
      data: {
        status: 1,
        data: {
          top: { total_count: 1 },
          body: { node: { cpu: 12 } },
          time: '2026-07-03 20:00:00',
        },
      },
    })
    mocks.getScreenConfigApi.mockResolvedValue({
      data: { status: 1, data: { layout: { modules: [] } } },
    })
    mocks.loadHooks.mockResolvedValue({
      panels: { hidden: [], replaced: {}, added: [] },
      stats: { hidden: [], added: [] },
    })
    mocks.streamOnEvent.mockImplementation((handler) => {
      mocks.streamHandler = handler
    })
    mocks.createScreenStreamClient.mockReturnValue({
      onEvent: mocks.streamOnEvent,
      connect: mocks.streamConnect,
      close: mocks.streamClose,
    })
    Object.defineProperty(document, 'fullscreenEnabled', {
      configurable: true,
      value: false,
    })
  })

  it('loads an initial screen snapshot and subscribes to the SSE stream', async () => {
    const wrapper = mount(ScreenLayout, {
      global: {
        stubs: {
          ScreenHeader: { template: '<div data-testid="screen-header" />' },
          ScreenContent: {
            props: ['topData'],
            template: '<div data-testid="screen-content">{{ topData.total_count }}</div>',
          },
          OverlayLoading: { template: '<div data-testid="screen-loading" />' },
        },
      },
    })

    await flushPromises()
    await nextTick()

    expect(mocks.getScreenDataApi).toHaveBeenCalledTimes(1)
    expect(mocks.createScreenStreamClient).toHaveBeenCalledTimes(1)
    expect(mocks.streamOnEvent).toHaveBeenCalledTimes(1)
    expect(mocks.streamConnect).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="screen-content"]').text()).toContain('1')

    mocks.streamHandler?.({
      top: { total_count: 2 },
      body: { node: { cpu: 20 } },
      time: '2026-07-03 20:00:02',
    })
    await nextTick()

    expect(wrapper.get('[data-testid="screen-content"]').text()).toContain('2')

    wrapper.unmount()
    expect(mocks.streamClose).toHaveBeenCalled()
  })

  it('keeps the newer SSE snapshot when an older initial HTTP snapshot returns late', async () => {
    let resolveSnapshot!: (value: unknown) => void
    mocks.getScreenDataApi.mockImplementationOnce(
      () => new Promise(resolve => { resolveSnapshot = resolve }),
    )
    const wrapper = mount(ScreenLayout, {
      global: { stubs: {
        ScreenHeader: true,
        ScreenContent: { props: ['topData'], template: '<div data-testid="screen-content">{{ topData.total_count }}</div>' },
        OverlayLoading: true,
      } },
    })
    await flushPromises()
    mocks.streamHandler?.({ top: { total_count: 7 }, body: {}, time: '2026-07-03T20:00:20Z' })
    await nextTick()
    resolveSnapshot({ status: 1, data: { top: { total_count: 1 }, body: {}, time: '2026-07-03T20:00:00Z' } })
    await flushPromises()
    expect(wrapper.get('[data-testid="screen-content"]').text()).toBe('7')
    wrapper.unmount()
  })

  it('re-fetches the authorized snapshot on refresh markers with throttle and in-flight guard', async () => {
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    const wrapper = mount(ScreenLayout, {
      global: {
        stubs: {
          ScreenHeader: { template: '<div data-testid="screen-header" />' },
          ScreenContent: {
            props: ['topData'],
            template: '<div data-testid="screen-content">{{ topData.total_count }}</div>',
          },
          OverlayLoading: { template: '<div data-testid="screen-loading" />' },
        },
      },
    })

    await flushPromises()
    await nextTick()
    expect(mocks.getScreenDataApi).toHaveBeenCalledTimes(1)

    nowSpy.mockReturnValue(1_000_500)
    mocks.streamHandler?.({ type: 'refresh', time: '2026-07-03 20:00:20' })
    await flushPromises()
    await nextTick()

    // 节流窗口内的标记不触发请求，也不会把快照清空。
    expect(mocks.getScreenDataApi).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="screen-content"]').text()).toContain('1')

    nowSpy.mockReturnValue(1_005_000)
    let resolveSnapshot!: (value: unknown) => void
    mocks.getScreenDataApi.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSnapshot = resolve }),
    )
    mocks.streamHandler?.({ type: 'refresh', time: '2026-07-03 20:00:40' })
    mocks.streamHandler?.({ type: 'refresh', time: '2026-07-03 20:00:41' })
    await flushPromises()

    // 在途请求未完成时，重复标记不会叠加请求。
    expect(mocks.getScreenDataApi).toHaveBeenCalledTimes(2)
    resolveSnapshot({
      data: {
        status: 1,
        data: { top: { total_count: 9 }, body: { node: { cpu: 40 } } },
      },
    })
    await flushPromises()
    await nextTick()

    expect(wrapper.get('[data-testid="screen-content"]').text()).toContain('9')

    nowSpy.mockReturnValue(1_030_000)
    mocks.getScreenDataApi.mockResolvedValueOnce({
      data: { status: 1, data: { top: { total_count: 7 }, body: {} } },
    })
    mocks.streamHandler?.({ type: 'refresh', time: '2026-07-03 20:01:00' })
    await flushPromises()
    await nextTick()

    expect(mocks.getScreenDataApi).toHaveBeenCalledTimes(3)
    expect(wrapper.get('[data-testid="screen-content"]').text()).toContain('7')

    nowSpy.mockRestore()
    wrapper.unmount()
  })
})
