import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { useGuardRealtime } from './useGuardRealtime'

const connect = vi.hoisted(() => vi.fn())
vi.mock('@/shared/realtime/client', () => ({
  createWebSocket: connect,
  getWebSocketBaseUrl: () => 'wss://example.invalid',
}))

it('进入页面缓存时关闭连接，恢复后重新申请票据', async () => {
  const first = { close: vi.fn() }
  const second = { close: vi.fn() }
  connect.mockResolvedValueOnce(first).mockResolvedValueOnce(second)
  const wrapper = mount({ setup() { useGuardRealtime(vi.fn()) }, template: '<div />' })
  await flushPromises()
  window.dispatchEvent(new Event('pagehide'))
  expect(first.close).toHaveBeenCalledOnce()
  window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
  await flushPromises()
  expect(connect).toHaveBeenCalledTimes(2)
  wrapper.unmount()
  expect(second.close).toHaveBeenCalledOnce()
})
