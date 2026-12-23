import { shallowMount, flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import MessageSiteTemplatePreview from './MessageSiteTemplatePreview.vue'
import type { MessageTemplateItem } from '@/shared/api/message'

const api = vi.hoisted(() => ({ preview: vi.fn() }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/shared/api/message', () => ({ previewMessageTemplateApi: api.preview }))

const template = {
  key: 'guard.executed', ownerId: 'guard', category: 'guard', level: 'success',
  titleTemplate: '标题 {name}', contentTemplate: '正文 {name}', linkLabelTemplate: '',
  variables: [{ name: 'name', example: '样例' }],
} as MessageTemplateItem

describe('站内信模板预览', () => {
  it('uses the preview endpoint and drops a previous selection response', async () => {
    vi.useFakeTimers()
    let finishOld!: (value: unknown) => void
    api.preview.mockReset()
    api.preview.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve }))
    api.preview.mockResolvedValueOnce({ data: { title: '新预览', content: '新内容' } })
    const wrapper = shallowMount(MessageSiteTemplatePreview, {
      props: { template, categoryLabel: '审批' },
      global: { stubs: ['v-icon', 'v-btn', 'v-skeleton-loader'] },
    })
    try {
      await vi.advanceTimersByTimeAsync(301)
      expect(api.preview).toHaveBeenCalledWith(expect.objectContaining({
        channelId: 'site', titleTemplate: '标题 {name}', variables: { name: '样例' },
      }))
      await wrapper.setProps({ template: { ...template, titleTemplate: '新版 {name}' } })
      await vi.advanceTimersByTimeAsync(301)
      await flushPromises()
      expect(wrapper.findComponent({ name: 'MessageNotice' }).props('message')).toMatchObject({ title: '新预览', content: '新内容' })
      finishOld({ data: { title: '旧预览', content: '旧内容' } })
      await flushPromises()
      expect(wrapper.findComponent({ name: 'MessageNotice' }).props('message')).toMatchObject({ title: '新预览', content: '新内容' })
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })
})
