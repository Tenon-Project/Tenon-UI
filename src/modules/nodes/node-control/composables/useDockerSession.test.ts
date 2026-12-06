import { describe, expect, it, vi } from 'vitest'

/**
 * Docker 请求会话的行为约定。
 *
 * 这里不挂载组件，直接验证追踪、上限与清理语义：Docker 面板的下发/回包
 * 关联完全依赖它，一旦某个分支漏了结算，界面就会永久卡在 loading。
 */
import { DOCKER_REQUEST_TIMEOUT_MS, useDockerSession } from './useDockerSession'
import { withSetup } from './withSetup'

describe('useDockerSession', () => {
  it('issues a request id and tracks it as pending', () => {
    const send = vi.fn(() => true)
    const { result, unmount } = withSetup(() => useDockerSession({ send }))

    const requestId = result.request('container', 'list', { all: true })

    expect(requestId).toBeTruthy()
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      resource: 'container',
      operation: 'list',
      all: true,
      request_id: requestId,
    }))
    expect(result.pending.value[requestId as string]).toMatchObject({
      resource: 'container',
      operation: 'list',
      refresh: true,
    })
    expect(result.busy.value).toBe(true)
    unmount()
  })

  it('returns null and leaves nothing pending when the transport rejects the send', () => {
    const send = vi.fn(() => false)
    const { result, unmount } = withSetup(() => useDockerSession({ send }))

    expect(result.request('container', 'list')).toBeNull()
    expect(result.busy.value).toBe(false)
    expect(Object.keys(result.pending.value)).toEqual([])
    unmount()
  })

  it('settles a request and reports it only once', () => {
    const { result, unmount } = withSetup(() => useDockerSession({ send: () => true }))

    const requestId = result.request('container', 'start', { container: 'abc' })
    expect(result.settle(requestId as string)).toMatchObject({ operation: 'start' })
    expect(result.settle(requestId as string)).toBeUndefined()
    expect(result.busy.value).toBe(false)
    unmount()
  })

  it('scopes busyFor by resource and optionally operation', () => {
    const { result, unmount } = withSetup(() => useDockerSession({ send: () => true }))

    result.request('container', 'list')
    result.request('image', 'pull')

    expect(result.busyFor('container')).toBe(true)
    expect(result.busyFor('container', 'list')).toBe(true)
    expect(result.busyFor('container', 'stats')).toBe(false)
    expect(result.busyFor('volume')).toBe(false)
    unmount()
  })

  it('honours the refresh flag on the tracked request', () => {
    const { result, unmount } = withSetup(() => useDockerSession({ send: () => true }))

    const requestId = result.request('system', 'info', {}, { refresh: false, target: 'docker' })
    expect(result.pending.value[requestId as string]).toMatchObject({
      refresh: false,
      target: 'docker',
    })
    unmount()
  })

  it('expires a request that never receives a reply', () => {
    vi.useFakeTimers()
    const onExpired = vi.fn()
    const { result, unmount } = withSetup(() => useDockerSession({ send: () => true, onExpired }))

    const requestId = result.request('container', 'stats', { batch: true })
    vi.advanceTimersByTime(DOCKER_REQUEST_TIMEOUT_MS - 1)
    expect(onExpired).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(onExpired).toHaveBeenCalledWith(requestId, expect.objectContaining({ operation: 'stats' }))
    expect(result.busy.value).toBe(false)
    unmount()
    vi.useRealTimers()
  })

  it('cancels the expiry timer when the request settles in time', () => {
    vi.useFakeTimers()
    const onExpired = vi.fn()
    const { result, unmount } = withSetup(() => useDockerSession({ send: () => true, onExpired }))

    const requestId = result.request('container', 'logs')
    result.settle(requestId as string)
    vi.advanceTimersByTime(DOCKER_REQUEST_TIMEOUT_MS * 2)

    expect(onExpired).not.toHaveBeenCalled()
    unmount()
    vi.useRealTimers()
  })

  it('clear() drops every pending request and silences expiry callbacks', () => {
    vi.useFakeTimers()
    const onExpired = vi.fn()
    const { result, unmount } = withSetup(() => useDockerSession({ send: () => true, onExpired }))

    result.request('container', 'list')
    result.request('container', 'stats')
    result.clear()
    vi.advanceTimersByTime(DOCKER_REQUEST_TIMEOUT_MS * 2)

    expect(result.busy.value).toBe(false)
    expect(onExpired).not.toHaveBeenCalled()
    unmount()
    vi.useRealTimers()
  })

  it('stops watching timers after unmount', () => {
    vi.useFakeTimers()
    const onExpired = vi.fn()
    const { result, unmount } = withSetup(() => useDockerSession({ send: () => true, onExpired }))

    result.request('container', 'list')
    unmount()
    vi.advanceTimersByTime(DOCKER_REQUEST_TIMEOUT_MS * 2)

    expect(onExpired).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
})
