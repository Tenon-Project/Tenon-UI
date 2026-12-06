import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  check: vi.fn(),
  install: vi.fn(),
  status: vi.fn(),
}))

vi.mock('@/shared/api/setting', () => ({
  checkEnvironment: () => mocks.check(),
  installEnvironment: (component: string) => mocks.install(component),
  getInstallStatus: (taskId: string) => mocks.status(taskId),
}))

import EnvironmentCheck from './EnvironmentCheck.vue'

const stubs = {
  'v-btn': { template: '<button><slot /></button>' },
  'v-icon': { template: '<i><slot /></i>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-progress-circular': { template: '<span />' },
  'v-table': { template: '<table><slot /></table>' },
}

describe('EnvironmentCheck', () => {
  afterEach(() => vi.useRealTimers())

  it('settles a pending poll without a post-unmount status request', async () => {
    vi.useFakeTimers()
    mocks.check.mockResolvedValue({ data: { os: {}, is_root: false, components: [] } })
    mocks.install.mockResolvedValue({ data: { task_id: 'task-1' } })

    const wrapper = mount(EnvironmentCheck, { global: { stubs } })
    await flushPromises()
    const install = (wrapper.vm as any).handleInstall('uv')
    await flushPromises()

    wrapper.unmount()
    vi.advanceTimersByTime(3_000)
    await expect(install).resolves.toBeUndefined()

    expect(mocks.status).not.toHaveBeenCalled()
  })
})
