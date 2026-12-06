import { flushPromises, shallowMount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import MessageComposeDialog from '@/components/messages/MessageComposeDialog.vue'

const mocks = vi.hoisted(() => ({ send: vi.fn(), warning: vi.fn(), error: vi.fn() }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/scripts/utils/message', () => ({ default: { showWarning: mocks.warning, showApiError: mocks.error, showSuccess: vi.fn() } }))
vi.mock('@/shared/api/message', () => ({ sendMessageApi: mocks.send, getMessageRecipientsApi: vi.fn() }))
vi.mock('@/shared/composables/useMessageCenter', async () => {
  const { ref } = await import('vue')
  return { useMessageCenter: () => ({ meta: ref({ categories: [], channels: [
    { value: 'email', title: '邮件' }, { value: 'sms', title: '短信' },
  ] }), resolveCategoryMeta: vi.fn() }) }
})

describe('通知发送部分提交', () => {
  it('通过表单重试时只提交失败渠道，保留原正文', async () => {
    mocks.send.mockRejectedValueOnce({ response: { data: {
      code: 'MESSAGE_DELIVERY_PARTIAL',
      data: { submittedChannels: ['email'], failedChannels: ['sms'] },
    } } }).mockResolvedValueOnce({ data: { deliveredCount: 1 } })
    const stubs = Object.fromEntries([
      'v-autocomplete', 'v-btn', 'v-btn-toggle', 'v-card', 'v-card-actions', 'v-card-text',
      'v-card-title', 'v-dialog', 'v-divider', 'v-icon', 'v-select', 'v-spacer', 'v-text-field', 'v-textarea',
    ].map(name => [name, true]))
    const wrapper = shallowMount(MessageComposeDialog, {
      props: { modelValue: true },
      global: { stubs, renderStubDefaultSlot: true },
    })
    const title = wrapper.findAllComponents({ name: 'v-text-field' }).find(field => field.attributes('label') === 'messages.fields.title')
    expect(title).toBeDefined()
    title?.vm.$emit('update:modelValue', '维护通知')
    const channels = wrapper.findAllComponents({ name: 'v-select' }).find(field => field.attributes('label') === 'messages.compose.channels')
    expect(channels).toBeDefined()
    channels?.vm.$emit('update:modelValue', ['email', 'sms'])
    await flushPromises()
    const send = wrapper.findAll('v-btn-stub').find(button => button.text() === 'messages.compose.submit')!
    await send.trigger('click')
    await flushPromises()
    expect(mocks.send.mock.calls[0][0].channels).toEqual(['email', 'sms'])
    expect(mocks.warning).toHaveBeenCalledWith(null, 'messages.compose.partialFailure')
    await send.trigger('click')
    await flushPromises()
    expect(mocks.send.mock.calls[1][0].channels).toEqual(['sms'])
    expect(mocks.send.mock.calls[1][0].title).toBe('维护通知')
    expect(mocks.error).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
