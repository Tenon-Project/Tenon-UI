/**
 * 时间线分组投影的单元测试。
 *
 * 重点守几件容易回归的事：
 * 1. 段的 key 必须稳定（流式追加成员不能让整段重建，否则展开态会丢）；
 * 2. 审批与正文必须切断过程段（否则审批卡会被折进折叠段里没人看见）；
 * 3. `active` 必须如实反映「还有成员在跑」（折叠段的动效与自动展开靠它）；
 * 4. 工具调用是**顶层条目**：不被折进过程段、按时间戳停在调用发生处，
 *    与正文、思考段交替出现（"什么时候调用就显示在哪"）。
 */
import { describe, expect, it } from 'vitest'

import { groupTimelineEvents, isProcessMember } from './grouping'
import type { AgentEvent } from '../../../types/events.ts'

/** 构造一条事件的最小公共字段。 */
function base(kind: string, eventId: string, index: number) {
  return {
    eventId,
    sessionId: 'session-1',
    timestamp: new Date(2026, 0, 1, 0, 0, index).toISOString(),
    kind,
  }
}

/** 思考事件。 */
function thinking(eventId: string, index: number, streaming = false): AgentEvent {
  return {
    ...base('assistant_thinking', eventId, index),
    kind: 'assistant_thinking',
    content: '推理中',
    done: !streaming,
    isStreaming: streaming,
  }
}

/** 工具调用事件。 */
function toolCall(eventId: string, index: number, status: 'running' | 'completed' | 'failed' | 'waiting_approval' = 'completed'): AgentEvent {
  return {
    ...base('tool_call', eventId, index),
    kind: 'tool_call',
    toolCallId: `call-${index}`,
    toolName: 'list_nodes',
    args: {},
    status,
  }
}

/** 状态行事件。 */
function status(eventId: string, index: number, phase: 'generating' | 'completed'): AgentEvent {
  return {
    ...base('assistant_status', eventId, index),
    kind: 'assistant_status',
    phase,
    label: phase === 'generating' ? '正在思考' : '已处理 1s',
  }
}

/** 用户消息。 */
function userMessage(eventId: string, index: number): AgentEvent {
  return {
    ...base('user_message', eventId, index),
    kind: 'user_message',
    content: '列出节点',
    attachments: [],
  }
}

/** 助手正文。 */
function assistantText(eventId: string, index: number): AgentEvent {
  return {
    ...base('assistant_text', eventId, index),
    kind: 'assistant_text',
    content: '流式的回答',
    done: true,
    isStreaming: false,
  }
}

describe('timeline grouping', () => {
  it('把连续的过程事件合并成一段，工具卡作为顶层条目停在段外', () => {
    // 状态 + 思考是同一段过程；工具卡不被折进去，按时间戳独立成行。
    const entries = groupTimelineEvents([
      userMessage('u1', 0),
      status('s1', 1, 'completed'),
      thinking('t1', 2),
      toolCall('c1', 3),
      assistantText('a1', 4),
    ])

    expect(entries.map((entry) => entry.kind)).toEqual([
      'user_message',
      'process_group',
      'tool_call',
      'assistant_text',
    ])
    const group = entries[1]
    expect(group.kind).toBe('process_group')
    if (group.kind !== 'process_group') return
    expect(group.members).toHaveLength(2) // status + thinking，不含 tool_call
    expect(group.active).toBe(false)
  })

  it('段的 key 由首成员派生，追加成员后保持不变', () => {
    const first = groupTimelineEvents([thinking('t1', 0), thinking('t2', 1)])
    const second = groupTimelineEvents([thinking('t1', 0), thinking('t2', 1), thinking('t3', 2)])

    const firstGroup = first[0]
    const secondGroup = second[0]
    expect(firstGroup.kind).toBe('process_group')
    expect(secondGroup.kind).toBe('process_group')
    if (firstGroup.kind !== 'process_group' || secondGroup.kind !== 'process_group') return
    // 流式追加成员不能让 eventId 变化：否则虚拟滚动会丢弃展开态。
    expect(secondGroup.eventId).toBe(firstGroup.eventId)
  })

  it('工具卡与正文交替出现：调用发生在哪就显示在哪', () => {
    // 典型多轮：正文段0 → 工具0 → 正文段1 → 工具1 → 正文段2。
    const entries = groupTimelineEvents([
      assistantText('a0', 0),
      toolCall('c0', 1),
      assistantText('a1', 2),
      toolCall('c1', 3),
      assistantText('a2', 4),
    ])

    expect(entries.map((entry) => entry.kind)).toEqual([
      'assistant_text',
      'tool_call',
      'assistant_text',
      'tool_call',
      'assistant_text',
    ])
  })

  it('助手正文切断过程段：结果不被折叠', () => {
    const entries = groupTimelineEvents([
      thinking('t1', 0),
      assistantText('a1', 1),
      toolCall('c1', 2),
    ])

    expect(entries.map((entry) => entry.kind)).toEqual([
      'process_group',
      'assistant_text',
      'tool_call',
    ])
  })

  it('审批请求独立成行，不被折进过程段', () => {
    const approval: AgentEvent = {
      ...base('approval_request', 'ap1', 1),
      kind: 'approval_request',
      approvalId: '1',
      toolCallId: 'call-1',
      toolName: 'install_node',
      args: {},
      riskLevel: 'write',
      needsOtp: false,
      expiresAt: '',
    }

    const entries = groupTimelineEvents([toolCall('c1', 0), approval, toolCall('c2', 2)])
    expect(entries.map((entry) => entry.kind)).toEqual([
      'tool_call',
      'approval_request',
      'tool_call',
    ])
  })

  it('active 如实反映仍在执行的过程成员', () => {
    const streaming = groupTimelineEvents([thinking('t1', 0, true)])
    expect(streaming[0].kind).toBe('process_group')
    if (streaming[0].kind !== 'process_group') return
    expect(streaming[0].active).toBe(true)

    // 工具卡是顶层条目，它的 running 不再影响过程段的 active。
    const toolOnly = groupTimelineEvents([toolCall('c1', 0, 'running')])
    expect(toolOnly[0].kind).toBe('tool_call')
  })

  it('空输入产出空列表', () => {
    expect(groupTimelineEvents([])).toEqual([])
  })

  it('isProcessMember 只认思考与状态行，不含工具卡', () => {
    expect(isProcessMember(thinking('t1', 0))).toBe(true)
    expect(isProcessMember(toolCall('c1', 1))).toBe(false)
    expect(isProcessMember(status('s1', 2, 'generating'))).toBe(true)
    expect(isProcessMember(assistantText('a1', 3))).toBe(false)
    expect(isProcessMember(userMessage('u1', 4))).toBe(false)
  })
})
