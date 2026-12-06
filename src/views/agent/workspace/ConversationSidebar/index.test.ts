import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ConversationSidebar from './index.vue'
import type { AgentSession } from '../../types/session'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

vi.mock('./ConversationSearch.vue', () => ({
  default: {
    name: 'ConversationSearch',
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<div data-test="conversation-search" />',
  },
}))

vi.mock('./ConversationGroup.vue', () => ({
  default: {
    name: 'ConversationGroup',
    props: ['sessions'],
    emits: ['delete', 'select', 'update-title'],
    template: `
      <section data-test="conversation-group">
        <button type="button" data-test="request-delete" @click="$emit('delete', sessions[0].id)">删除入口</button>
      </section>`,
  },
}))

const today = new Date().toISOString()
const sessions: AgentSession[] = [
  {
    id: 'session-1',
    title: '生产节点重启排查',
    created_at: today,
    updated_at: today,
  },
]

function mountSidebar() {
  return mount(ConversationSidebar, {
    props: {
      sessions,
      activeSessionId: 'session-1',
    },
    global: {
      plugins: [createAgentCoreI18n()],
      stubs: {
        'v-btn': {
          props: ['disabled', 'loading'],
          template: '<button type="button" :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
        },
        'v-card': { template: '<article><slot /></article>' },
        'v-card-actions': { template: '<footer><slot /></footer>' },
        'v-card-text': { template: '<section><slot /></section>' },
        'v-card-title': { template: '<header><slot /></header>' },
        'v-dialog': {
          props: ['modelValue'],
          emits: ['update:modelValue'],
          template: '<div v-if="modelValue" data-test="conversation-delete-dialog"><slot /></div>',
        },
        'v-spacer': { template: '<span />' },
      },
    },
  })
}

describe('Agent Core ConversationSidebar delete dialog', () => {
  it('renders the compact danger confirmation dialog', async () => {
    const wrapper = mountSidebar()

    await wrapper.find('[data-test="request-delete"]').trigger('click')

    expect(wrapper.find('[data-test="conversation-delete-dialog"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('删除会话')
    expect(wrapper.text()).toContain('删除后不会在列表中显示。')
    expect(wrapper.text()).toContain('取消')
    expect(wrapper.text()).toContain('删除')
  })

  it('cancels without emitting delete', async () => {
    const wrapper = mountSidebar()

    await wrapper.find('[data-test="request-delete"]').trigger('click')
    await wrapper.find('[data-test="conversation-delete-cancel"]').trigger('click')

    expect(wrapper.find('[data-test="conversation-delete-dialog"]').exists()).toBe(false)
    expect(wrapper.emitted('delete')).toBeUndefined()
  })

  it('confirms by emitting the pending session id once', async () => {
    const wrapper = mountSidebar()

    await wrapper.find('[data-test="request-delete"]').trigger('click')
    await wrapper.find('[data-test="conversation-delete-submit"]').trigger('click')

    expect(wrapper.emitted('delete')).toEqual([['session-1']])
    expect(wrapper.find('[data-test="conversation-delete-dialog"]').exists()).toBe(false)
  })
})
