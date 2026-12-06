import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  query: {} as Record<string, unknown>,
  replace: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mocks.query }),
  useRouter: () => ({ replace: mocks.replace }),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('@/shared/session/user', () => ({
  logoutCurrentUser: () => mocks.logout(),
}))

vi.mock('@/components/dialogs/TwoFactor/force_bind.vue', () => ({
  default: {
    name: 'ForceBindTwoFactor',
    props: ['close'],
    template: '<button data-testid="finish" @click="close">finish</button>',
  },
}))

import TwoFactorRequired from './TwoFactorRequired.vue'

const stubs = {
  'v-icon': { template: '<i><slot /></i>' },
  'v-btn': { template: '<button><slot /></button>' },
}

describe('TwoFactorRequired', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.query = {}
    mocks.replace.mockResolvedValue(undefined)
  })

  it('does not leave the two-factor flow for an external redirect', async () => {
    mocks.query = { redirect: 'https://attacker.example/' }
    const wrapper = mount(TwoFactorRequired, { global: { stubs } })

    await wrapper.get('[data-testid="finish"]').trigger('click')

    expect(mocks.replace).toHaveBeenCalledWith('/')
  })

  it('preserves a valid internal redirect', async () => {
    mocks.query = { redirect: '/workspace?tab=active' }
    const wrapper = mount(TwoFactorRequired, { global: { stubs } })

    await wrapper.get('[data-testid="finish"]').trigger('click')

    expect(mocks.replace).toHaveBeenCalledWith('/workspace?tab=active')
  })
})
