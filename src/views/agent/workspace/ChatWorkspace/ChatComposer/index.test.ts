import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import ChatComposer from './index.vue'
import type { AttachmentItem } from '../../../types/session'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

const previewAttachments: AttachmentItem[] = [
  {
    artifact_id: 'preview-server-log',
    name: 'server.log',
    mime_type: 'text/plain',
    size: 12492,
  },
  {
    artifact_id: 'preview-error-stack',
    name: 'error-stack.txt',
    mime_type: 'text/plain',
    size: 8230,
  },
]

function mountComposer(props: Record<string, unknown> = {}) {
  return mount(ChatComposer, {
    props: {
      apiBase: '/api/plugins/agent-core',
      initialContent: '请分析下方日志并给出原因',
      initialAttachments: previewAttachments,
      ...props,
    },
    global: {
      plugins: [createAgentCoreI18n()],
      provide: {
        httpClient: {
          request: vi.fn(async () => ({
            ok: true,
            async json() {
              return { data: {} }
            },
          })),
        },
      },
      stubs: {
        ComposerTextarea: {
          props: ['modelValue', 'disabled', 'placeholder'],
          emits: ['update:modelValue', 'submit'],
          template: `
            <textarea
              data-test="composer-textarea"
              :value="modelValue"
              :disabled="disabled"
              :placeholder="placeholder"
              @input="$emit('update:modelValue', $event.target.value)"
              @keydown.enter.prevent="$emit('submit')"
            />`,
        },
        AttachmentPreview: {
          props: ['items', 'unavailable'],
          emits: ['remove', 'retry'],
          template: `
            <div data-test="attachment-preview">
              <span v-if="unavailable">附件上传暂不可用</span>
              <span v-for="item in items" :key="item.artifact_id">{{ item.name }}</span>
            </div>`,
        },
        ContextSelectors: {
          props: ['mode', 'disabled', 'attachmentDisabled', 'artifactApiAvailable'],
          emits: ['pick-attachment', 'mode-change'],
          template: `
            <div data-test="context-selectors">
              <button
                type="button"
                data-test="pick-attachment"
                :disabled="attachmentDisabled || !artifactApiAvailable"
                @click="$emit('pick-attachment')"
              >附件</button>
              <button
                type="button"
                data-test="change-mode"
                :disabled="disabled"
                @click="$emit('mode-change', mode === 'plan' ? 'build' : 'plan')"
              >切换模式</button>
            </div>`,
        },
        SendOrStopButton: {
          props: ['busy', 'disabled', 'stopDisabled'],
          emits: ['send', 'stop'],
          template: `
            <div data-test="send-or-stop">
              <button
                v-if="!busy"
                type="button"
                data-test="send-button"
                :disabled="disabled"
                @click="$emit('send')"
              >发送</button>
              <template v-else>
                <button
                  type="button"
                  data-test="queue-button"
                  :disabled="disabled"
                  @click="$emit('send')"
                >加入队列</button>
                <button
                  type="button"
                  data-test="stop-button"
                  :disabled="stopDisabled"
                  @click="$emit('stop')"
                >停止</button>
              </template>
            </div>`,
        },
        ContextCapacityIndicator: { template: '<span data-test="context-capacity" />' },
        ModelThinkingSelector: {
          props: ['modelValue', 'options', 'thinkingMode', 'disabled'],
          emits: ['update:modelValue', 'update:thinkingMode'],
          template: '<button type="button" data-test="model-thinking" :disabled="disabled">模型与强度</button>',
        },
        TodoDiffOverlay: { template: '<div />' },
        MessageQueueBar: { template: '<div data-test="queue-bar" />' },
      },
    },
  })
}

describe('Agent Core ChatComposer', () => {
  it('renders the filled composer state from the design', () => {
    const wrapper = mountComposer()

    expect(wrapper.find('[data-test="agent-chat-composer"]').exists()).toBe(true)
    expect((wrapper.find('[data-test="composer-textarea"]').element as HTMLTextAreaElement).value).toBe('请分析下方日志并给出原因')
    expect(wrapper.text()).toContain('server.log')
    expect(wrapper.text()).toContain('error-stack.txt')
    expect(wrapper.find('[data-test="send-button"]').attributes('disabled')).toBeUndefined()
  })

  it('emits the existing send contract and clears local input state', async () => {
    const wrapper = mountComposer()

    await wrapper.find('[data-test="send-button"]').trigger('click')
    await nextTick()

    expect(wrapper.emitted('send')?.[0]).toEqual([{
      content: '请分析下方日志并给出原因',
      thinkingMode: 'auto',
      attachments: previewAttachments,
    }])
    expect((wrapper.find('[data-test="composer-textarea"]').element as HTMLTextAreaElement).value).toBe('')
    expect(wrapper.text()).not.toContain('server.log')
  })

  it('keeps send disabled when the form has no content or attachments', async () => {
    const wrapper = mountComposer({
      initialContent: '',
      initialAttachments: [],
    })

    expect(wrapper.find('[data-test="send-button"]').attributes('disabled')).toBeDefined()
    await wrapper.find('[data-test="send-button"]').trigger('click')

    expect(wrapper.emitted('send')).toBeUndefined()
  })

  it('preserves busy stop and mode-change interactions', async () => {
    const wrapper = mountComposer({ busy: true, mode: 'build' })

    await wrapper.find('[data-test="stop-button"]').trigger('click')
    await wrapper.find('[data-test="change-mode"]').trigger('click')

    expect(wrapper.emitted('stop')?.[0]).toEqual([])
    expect(wrapper.emitted('mode-change')?.[0]).toEqual(['plan'])
  })
})
