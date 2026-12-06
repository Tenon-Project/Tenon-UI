import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/scripts/utils/localConfigUtils', () => ({
  default: { load_userinfo: () => ({ email: 'stored@example.com' }) },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: { showSuccess: vi.fn(), showApiError: vi.fn() },
}))

import VerifyEmail from './verify_email.vue'

describe('force-bind verify email', () => {
  it('clears the resend countdown when its component is removed', async () => {
    vi.useFakeTimers()
    try {
      const wrapper = mount(VerifyEmail, {
        props: {
          previewEmail: 'preview@example.com',
          sendEmailCode: vi.fn().mockResolvedValue({ data: { interval: 2, code_len: 6 } }),
        },
        global: {
          mocks: { $t: (key: string) => key },
          stubs: {
            'v-text-field': { template: '<input />' },
            'v-btn': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
          },
        },
      })

      ;(wrapper.vm as any).get_verify_code()
      await flushPromises()
      expect((wrapper.vm as any).interval).toBe(2)
      wrapper.unmount()
      vi.advanceTimersByTime(2_000)

      expect((wrapper.vm as any).interval).toBe(2)
    } finally {
      vi.useRealTimers()
    }
  })
})
