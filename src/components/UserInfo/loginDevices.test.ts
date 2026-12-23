import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getLoginDevices: vi.fn(),
  revokeLoginDevice: vi.fn(),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('@/shared/api/users', () => ({
  getLoginDevicesApi: (...args: unknown[]) => mocks.getLoginDevices(...args),
  revokeLoginDeviceApi: (...args: unknown[]) => mocks.revokeLoginDevice(...args),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: { showApiErrorMsg: vi.fn(), showApiSuccess: vi.fn() },
}))

vi.mock('@/scripts/utils/dialogs', () => ({
  default: { confirm: vi.fn(async () => true) },
}))

import LoginDevices from './loginDevices.vue'

const stubs = {
  'v-card': { template: '<section><slot /></section>' },
  'v-card-title': { template: '<h2><slot /></h2>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-icon': { template: '<span />' },
  'v-table': { template: '<table><slot /></table>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-btn': { template: '<button><slot /></button>' },
  'v-tooltip': { template: '<span><slot /></span>' },
  'v-spacer': { template: '<span />' },
}

describe('loginDevices', () => {
  beforeEach(() => {
    mocks.getLoginDevices.mockReset()
  })

  it('renders last seen time in browser-friendly format instead of raw ISO', async () => {
    mocks.getLoginDevices.mockResolvedValue({
      data: {
        devices: [{
          sessionId: 'session-1',
          deviceName: 'Chrome / macOS',
          loginIp: '172.16.7.10',
          loginAt: '2026-12-22T16:48:38.251103+00:00',
          lastSeenAt: '2026-12-22T16:48:39.073408+00:00',
          current: true,
        }],
      },
    })
    const wrapper = mount(LoginDevices, {
      global: { stubs, mocks: { $t: (key: string) => key } },
    })
    await flushPromises()

    expect(wrapper.text()).not.toContain('2026-12-22T16:48:39.073408+00:00')
    expect(wrapper.text()).toMatch(/2026/)
  })
})
