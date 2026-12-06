import { afterEach, describe, expect, it, vi } from 'vitest'

import { PollingClient } from './PollingClient'

describe('PollingClient lifecycle', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not schedule again when stopped from inside the polling callback', async () => {
    vi.useFakeTimers()
    const callback = vi.fn(async () => {
      poller.stop()
    })
    const poller = new PollingClient(callback, { interval: 100 })

    poller.start()
    await vi.advanceTimersByTimeAsync(100)
    await vi.advanceTimersByTimeAsync(1000)

    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('backs off recoverable failures and aborts an active request on stop', async () => {
    vi.useFakeTimers()
    const signals: AbortSignal[] = []
    const callback = vi.fn(async (signal: AbortSignal) => {
      signals.push(signal)
      throw new Error('pending')
    })
    const poller = new PollingClient(callback, {
      interval: 100,
      backoffMultiplier: 2,
      maxInterval: 400,
    })

    poller.start()
    await vi.advanceTimersByTimeAsync(100)
    expect(callback).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(199)
    expect(callback).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(callback).toHaveBeenCalledTimes(2)

    poller.stop()
    expect(signals.at(-1)?.aborted).toBe(true)
  })

  it('pauses while hidden and never overlaps an unfinished request', async () => {
    vi.useFakeTimers()
    let visible = false
    let resolveRequest: (() => void) | undefined
    const callback = vi.fn(() => new Promise<void>(resolve => {
      resolveRequest = resolve
    }))
    const poller = new PollingClient(callback, {
      interval: 100,
      enabled: () => visible,
    })

    poller.start()
    vi.advanceTimersByTime(300)
    await Promise.resolve()
    expect(callback).not.toHaveBeenCalled()

    visible = true
    vi.advanceTimersByTime(100)
    await Promise.resolve()
    expect(callback).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1000)
    await Promise.resolve()
    expect(callback).toHaveBeenCalledTimes(1)

    resolveRequest?.()
    await Promise.resolve()
    await Promise.resolve()
    vi.advanceTimersByTime(100)
    await Promise.resolve()
    expect(callback).toHaveBeenCalledTimes(2)
    poller.stop()
  })
})
