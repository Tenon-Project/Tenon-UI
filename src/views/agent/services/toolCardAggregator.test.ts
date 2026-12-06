import { describe, expect, it } from 'vitest'

import { aggregateToolCalls, mergeToolCallEvent } from './toolCardAggregator'
import type { AgentEvent, ToolCallEvent } from '../types/events'

const baseTool: ToolCallEvent = {
  kind: 'tool_call',
  eventId: 'tool:1:call-1',
  sessionId: '1',
  timestamp: '2026-06-18T00:00:00Z',
  toolCallId: 'call-1',
  toolName: 'list_nodes',
  args: { limit: 10 },
  status: 'running',
}

describe('agent tool card aggregator', () => {
  it('merges tool result into an existing tool card', () => {
    const events = mergeToolCallEvent([baseTool], {
      ...baseTool,
      status: 'completed',
      result: { nodes: [] },
      args: {},
    })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      kind: 'tool_call',
      toolCallId: 'call-1',
      status: 'completed',
      args: { limit: 10 },
      result: { nodes: [] },
    })
  })

  it('does not create a second card for failed result', () => {
    const events = mergeToolCallEvent([baseTool], {
      ...baseTool,
      status: 'failed',
      error: 'boom',
    })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ status: 'failed', error: 'boom' })
  })

  it('filters only tool events for rendering', () => {
    const events: AgentEvent[] = [
      { kind: 'assistant_status', eventId: 's1', sessionId: '1', timestamp: '2026-06-18T00:00:00Z', phase: 'generating', label: 'running' },
      baseTool,
    ]

    expect(aggregateToolCalls(events)).toEqual([baseTool])
  })

  it('keeps the started timestamp when a later replay re-sends the same card', () => {
    // 终态快照 / 断线重放会以**更晚**的时间戳补发同一张卡：合并必须保留
    // 更早的 started 时间戳，否则卡片会被推到时间线末尾，脱离正文调用处。
    const replayed: ToolCallEvent = {
      ...baseTool,
      timestamp: '2026-06-18T00:00:15Z',
      status: 'completed',
      result: { total: 3 },
    }

    const events = mergeToolCallEvent([baseTool], replayed)

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      // Math.min + toISOString 会输出 .000 毫秒位，语义上仍是同一时刻。
      timestamp: '2026-06-18T00:00:00.000Z',
      status: 'completed',
      result: { total: 3 },
    })
  })
})
