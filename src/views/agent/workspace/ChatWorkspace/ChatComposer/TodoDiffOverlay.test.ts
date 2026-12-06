import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TodoDiffOverlay from './TodoDiffOverlay.vue'
import type { AgentEvent } from '../../../types/events'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

const stubs = {
  VMenu: {
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
    props: ['modelValue', 'location', 'contentClass', 'closeOnContentClick', 'zIndex'],
  },
  VIcon: {
    template: '<span :data-icon="icon"><slot /></span>',
    props: ['icon', 'size'],
  },
}

function previewEvents(): AgentEvent[] {
  const base = {
    eventId: 'preview',
    sessionId: 'session',
    runId: 'run',
    timestamp: new Date(0).toISOString(),
  }
  return [
    {
      ...base,
      kind: 'assistant_text',
      content: [
        '- [x] 检查计划模式下的工具调用',
        '- [ ] 核对版本合并的冲突文件',
        '- [x] 确认上传任务的提交顺序',
      ].join('\n'),
      done: true,
      isStreaming: false,
    },
    {
      ...base,
      eventId: 'diff',
      kind: 'file_change',
      changes: [{
        path: 'plans/upload-order.md',
        changeType: 'modified',
        additions: 18,
        deletions: 3,
        diff: '@@ -1 +1 @@\n-old\n+new',
      }],
      summary: { added: 0, removed: 0, modified: 1 },
    },
  ]
}

describe('Agent Core TodoDiffOverlay', () => {
  it('renders todo checks and the diff toggle from events', () => {
    const wrapper = mount(TodoDiffOverlay, {
      props: { events: previewEvents() },
      global: { plugins: [createAgentCoreI18n()], stubs },
    })

    expect(wrapper.find('[data-test="todo-diff-menu"]').exists()).toBe(true)
    expect(wrapper.findAll('[data-test^="todo-diff-item-"]')).toHaveLength(3)
    expect(wrapper.text()).toContain('检查计划模式下的工具调用')
    expect(wrapper.text()).toContain('核对版本合并的冲突文件')
    expect(wrapper.find('[data-test="todo-diff-toggle"]').exists()).toBe(true)
  })

  it('expands the combined diff without changing the event contract', async () => {
    const wrapper = mount(TodoDiffOverlay, {
      props: { events: previewEvents() },
      global: { plugins: [createAgentCoreI18n()], stubs },
    })

    await wrapper.find('[data-test="todo-diff-toggle"]').trigger('click')

    expect(wrapper.text()).toContain('diff -- plans/upload-order.md')
    expect(wrapper.text()).toContain('+new')
  })

  it('stays hidden without todo or file change events', () => {
    const wrapper = mount(TodoDiffOverlay, {
      props: { events: [] },
      global: { plugins: [createAgentCoreI18n()], stubs },
    })

    expect(wrapper.find('[data-test="todo-diff-menu"]').exists()).toBe(false)
  })
})
