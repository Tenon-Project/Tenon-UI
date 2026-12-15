import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountGuardCardBridge, type GuardCardRenderMessage } from './guardCardSdk'

function makeFakeWindow(parentPostMessage = vi.fn()) {
  const listeners = new Map<string, Set<EventListener>>()
  const rootEl = {
    scrollHeight: 0,
    getBoundingClientRect: () => ({ height: 0 }),
  } as unknown as HTMLElement

  const fakeWindow = {
    parent: { postMessage: parentPostMessage },
    document: { documentElement: rootEl },
    addEventListener: vi.fn((type: string, fn: EventListener) => {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)?.add(fn)
    }),
    removeEventListener: vi.fn((type: string, fn: EventListener) => {
      listeners.get(type)?.delete(fn)
    }),
    dispatchMessage(data: unknown, source?: unknown) {
      const event = { data, source } as MessageEvent
      for (const fn of listeners.get('message') ?? []) {
        fn(event)
      }
    },
  }

  return { fakeWindow: fakeWindow as unknown as Window & { dispatchMessage: (data: unknown, source?: unknown) => void }, parentPostMessage, listeners, rootEl }
}

describe('mountGuardCardBridge', () => {
  const originalResizeObserver = globalThis.ResizeObserver

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver
    vi.restoreAllMocks()
  })

  it('validates guard.render messages, invokes onRender, and posts guard.ready to parent', () => {
    const { fakeWindow, parentPostMessage } = makeFakeWindow()
    const onRender = vi.fn()

    const dispose = mountGuardCardBridge({
      onRender,
      targetWindow: fakeWindow,
    })

    const msg: GuardCardRenderMessage = {
      type: 'guard.render',
      channelId: 'ch-123',
      blocks: [{ type: 'summary', text: '重启服务' }],
      headline: { action: 'restart', object_kind: 'service', object_label: 'nginx' },
      locale: 'zh-CN',
      theme: 'dark',
    }

    fakeWindow.dispatchMessage(msg)

    expect(onRender).toHaveBeenCalledTimes(1)
    expect(onRender).toHaveBeenCalledWith(msg)
    expect(parentPostMessage).toHaveBeenCalledWith(
      { type: 'guard.ready', channelId: 'ch-123' },
      '*',
    )

    dispose()
  })

  it('ignores malformed or non-render messages', () => {
    const { fakeWindow, parentPostMessage } = makeFakeWindow()
    const onRender = vi.fn()

    const dispose = mountGuardCardBridge({
      onRender,
      targetWindow: fakeWindow,
    })

    const invalidPayloads: unknown[] = [
      null,
      'string',
      { type: 'guard.confirm', channelId: 'ch-1' },
      { type: 'guard.render', channelId: '', blocks: [], headline: null, locale: 'en', theme: 'light' },
      { type: 'guard.render', channelId: 'ch-1', blocks: 'bad', headline: null, locale: 'en', theme: 'light' },
      { type: 'guard.render', channelId: 'ch-1', blocks: [123], headline: null, locale: 'en', theme: 'light' },
      { type: 'guard.render', channelId: 'ch-1', blocks: [], headline: 'bad', locale: 'en', theme: 'light' },
      { type: 'guard.render', channelId: 'ch-1', blocks: [], headline: null, locale: 42, theme: 'light' },
      { type: 'guard.render', channelId: 'ch-1', blocks: [], headline: null, locale: 'en', theme: 'blue' },
    ]

    for (const payload of invalidPayloads) {
      fakeWindow.dispatchMessage(payload)
    }

    expect(onRender).not.toHaveBeenCalled()
    expect(parentPostMessage).not.toHaveBeenCalled()

    dispose()
  })

  it('observes height changes with ResizeObserver and sends guard.resize, then cleans up on dispose', () => {
    const holder: { cb: ResizeObserverCallback | null } = { cb: null }
    const observe = vi.fn()
    const disconnect = vi.fn()

    globalThis.ResizeObserver = class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        holder.cb = cb
      }
      observe = observe
      unobserve = vi.fn()
      disconnect = disconnect
    } as unknown as typeof ResizeObserver

    const { fakeWindow, parentPostMessage, listeners } = makeFakeWindow()
    const rootEl = document.createElement('div')
    const onRender = vi.fn()

    const dispose = mountGuardCardBridge({
      onRender,
      targetWindow: fakeWindow,
      rootEl,
    })

    expect(observe).toHaveBeenCalledWith(rootEl)

    // ResizeObserver fired before handshake should be ignored (no channelId yet).
    holder.cb?.(
      [{ contentRect: { height: 150 } } as ResizeObserverEntry],
      {} as ResizeObserver,
    )
    expect(parentPostMessage).not.toHaveBeenCalled()

    fakeWindow.dispatchMessage({
      type: 'guard.render',
      channelId: 'ch-resize',
      blocks: [],
      headline: null,
      locale: 'en',
      theme: 'light',
    })

    holder.cb?.(
      [{ contentRect: { height: 245.2 } } as ResizeObserverEntry],
      {} as ResizeObserver,
    )

    expect(parentPostMessage).toHaveBeenCalledWith(
      { type: 'guard.resize', channelId: 'ch-resize', height: 246 },
      '*',
    )

    dispose()
    expect(disconnect).toHaveBeenCalledTimes(1)
    expect(listeners.get('message')?.size ?? 0).toBe(0)

    // After dispose, further messages or observer ticks must do nothing.
    parentPostMessage.mockClear()
    fakeWindow.dispatchMessage({
      type: 'guard.render',
      channelId: 'ch-after',
      blocks: [],
      headline: null,
      locale: 'en',
      theme: 'light',
    })
    holder.cb?.(
      [{ contentRect: { height: 300 } } as ResizeObserverEntry],
      {} as ResizeObserver,
    )
    expect(onRender).toHaveBeenCalledTimes(1)
    expect(parentPostMessage).not.toHaveBeenCalled()
  })

  it('degrades safely when ResizeObserver is unavailable', () => {
    // @ts-expect-error testing missing ResizeObserver
    globalThis.ResizeObserver = undefined
    const { fakeWindow, parentPostMessage } = makeFakeWindow()
    const onRender = vi.fn()

    const dispose = mountGuardCardBridge({
      onRender,
      targetWindow: fakeWindow,
    })

    fakeWindow.dispatchMessage({
      type: 'guard.render',
      channelId: 'ch-no-ro',
      blocks: [],
      headline: null,
      locale: 'zh-CN',
      theme: 'light',
    })

    expect(onRender).toHaveBeenCalledTimes(1)
    expect(parentPostMessage).toHaveBeenCalledWith(
      { type: 'guard.ready', channelId: 'ch-no-ro' },
      '*',
    )

    dispose()
  })

  it('ignores messages whose event.source is not parent', () => {
    const { fakeWindow, parentPostMessage } = makeFakeWindow()
    const onRender = vi.fn()
    const otherWindow = {} as Window

    const dispose = mountGuardCardBridge({
      onRender,
      targetWindow: fakeWindow,
    })

    const msg: GuardCardRenderMessage = {
      type: 'guard.render',
      channelId: 'ch-spoof',
      blocks: [{ type: 'summary', text: 'spoofed' }],
      headline: null,
      locale: 'zh-CN',
      theme: 'light',
    }

    fakeWindow.dispatchMessage(msg, otherWindow)
    expect(onRender).not.toHaveBeenCalled()
    expect(parentPostMessage).not.toHaveBeenCalled()

    fakeWindow.dispatchMessage(msg, fakeWindow.parent)
    expect(onRender).toHaveBeenCalledTimes(1)
    expect(parentPostMessage).toHaveBeenCalledWith(
      { type: 'guard.ready', channelId: 'ch-spoof' },
      '*',
    )

    dispose()
  })
})
