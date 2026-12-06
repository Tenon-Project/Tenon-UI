import { describe, expect, it } from 'vitest'

import { activeRunPartialToEvent, adaptWsEvent, messagesToEvents, type StreamState } from './eventAdapter'

describe('agent event adapter', () => {
  it('keeps response chunks bound to one assistant text event', () => {
    const state: StreamState = { streamCounter: 0 }
    const start = adaptWsEvent('1', 'chat:response_start', { run_id: 'run-1', timestamp: '2026-06-18T00:00:00Z' }, state)
    state.activeRunId = start.activeRunId
    state.streamCounter = start.streamCounter || state.streamCounter

    const first = adaptWsEvent('1', 'chat:response_chunk', { content: 'hello ' }, state)
    const second = adaptWsEvent('1', 'chat:response_chunk', { content: 'world' }, state)

    expect(first.events[0]).toMatchObject({ kind: 'assistant_text', eventId: 'assistant:1:run-1', content: 'hello ' })
    expect(second.events[0]).toMatchObject({ kind: 'assistant_text', eventId: 'assistant:1:run-1', content: 'world' })
  })

  it('replaces the generating status when a run completes', () => {
    const state: StreamState = { streamCounter: 0 }
    const start = adaptWsEvent('1', 'chat:response_start', { run_id: 'run-1', timestamp: '2026-06-18T00:00:00Z' }, state)
    state.activeRunId = start.activeRunId
    state.streamCounter = start.streamCounter || state.streamCounter

    const end = adaptWsEvent('1', 'chat:response_end', { content: 'done' }, state)

    expect(end.activeRunId).toBeUndefined()
    expect(end.events).toContainEqual(expect.objectContaining({
      kind: 'assistant_status',
      eventId: 'status:1:run-1:start',
      phase: 'completed',
      label: '已处理',
      durationMs: expect.any(Number),
    }))
  })

  it('rebuilds tool cards from replayed terminal payloads', () => {
    // 断线重放把整轮工具调用随终态一起补发（后端从消息内联结构投影）。
    // 不消费它们的话，重连后工具卡会消失，而刷新（走历史投影）却能恢复，
    // 两边不一致。
    const state: StreamState = { streamCounter: 0 }
    const end = adaptWsEvent('1', 'chat:response_end', {
      run_id: 'run-1',
      snapshot: '查完了',
      tool_calls: [{
        tool_call_id: 'call-9',
        tool_name: 'list_nodes',
        status: 'completed',
        args: { online_only: true },
        result: { total: 3 },
        risk_level: 'read',
      }],
    }, state)

    const toolEvent = end.events.find((event) => event.kind === 'tool_call')
    expect(toolEvent).toMatchObject({
      kind: 'tool_call',
      eventId: 'tool:1:call-9',
      toolCallId: 'call-9',
      toolName: 'list_nodes',
      status: 'completed',
      result: { total: 3 },
      riskLevel: 'read',
    })
    expect(end.events.some((event) => event.kind === 'assistant_text')).toBe(true)
  })

  it('maps streamed thinking into a collapsible thinking event', () => {
    const state: StreamState = { streamCounter: 0 }
    const start = adaptWsEvent('1', 'chat:response_start', { run_id: 'run-1', timestamp: '2026-06-18T00:00:00Z' }, state)
    state.activeRunId = start.activeRunId
    state.streamCounter = start.streamCounter || state.streamCounter

    const chunk = adaptWsEvent('1', 'chat:thinking_chunk', { content: 'checking state' }, state)

    expect(chunk.events[0]).toMatchObject({
      kind: 'assistant_thinking',
      eventId: 'thinking:1:run-1',
      content: 'checking state',
      isStreaming: true,
    })
  })

  it('starts a new thinking block after a tool result completes', () => {
    const state: StreamState = { streamCounter: 0 }
    const start = adaptWsEvent('1', 'chat:response_start', { run_id: 'run-1', timestamp: '2026-06-18T00:00:00Z' }, state)
    state.activeRunId = start.activeRunId
    state.streamCounter = start.streamCounter || state.streamCounter

    const beforeTool = adaptWsEvent('1', 'chat:thinking_chunk', { content: '先判断需要查节点' }, state)
    adaptWsEvent('1', 'chat:tool_result', {
      call_id: 'call-list-nodes',
      tool_name: 'list_nodes',
      status: 'completed',
      success: true,
      result: { nodes: [{ name: 'sdsds' }], total: 1 },
    }, state)
    const afterTool = adaptWsEvent('1', 'chat:thinking_chunk', { content: '根据返回整理回答' }, state)

    expect(beforeTool.events[0]).toMatchObject({
      kind: 'assistant_thinking',
      eventId: 'thinking:1:run-1',
      content: '先判断需要查节点',
    })
    expect(afterTool.events[0]).toMatchObject({
      kind: 'assistant_thinking',
      eventId: 'thinking:1:run-1:1',
      content: '根据返回整理回答',
    })
  })

  it('does not advance thinking blocks twice for duplicate terminal tool results', () => {
    const state = { activeRunId: 'run-1', streamCounter: 0 }

    adaptWsEvent('1', 'chat:tool_result', {
      call_id: 'call-list-nodes',
      tool_name: 'list_nodes',
      status: 'completed',
      success: true,
    }, state)
    adaptWsEvent('1', 'chat:tool_result', {
      call_id: 'call-list-nodes',
      tool_name: 'list_nodes',
      status: 'completed',
      success: true,
    }, state)
    const afterTool = adaptWsEvent('1', 'chat:thinking_chunk', { content: '根据返回整理回答' }, state)

    expect(afterTool.events[0]).toMatchObject({
      kind: 'assistant_thinking',
      eventId: 'thinking:1:run-1:1',
    })
  })

  it('replaces the generating status when a run errors', () => {
    const state = { activeRunId: 'run-1', streamCounter: 0 }

    const result = adaptWsEvent('1', 'chat:error', { run_id: 'run-1', message: 'LLM 未配置' }, state)

    expect(result.activeRunId).toBeUndefined()
    expect(result.events).toContainEqual(expect.objectContaining({
      kind: 'assistant_status',
      eventId: 'status:1:run-1:start',
      phase: 'failed',
      label: 'LLM 未配置',
    }))
  })

  it('maps deferred tools to tool and approval events', () => {
    const result = adaptWsEvent('1', 'chat:deferred_tool', {
      call_id: 'call-1',
      approval_id: 'approval-1',
      tool_name: 'execute_command',
      args: { command: 'uptime' },
      risk_level: 'write',
      needs_otp: true,
      expires_at: '2026-06-18T00:05:00Z',
    }, { activeRunId: 'run-1', streamCounter: 0 })

    expect(result.events).toHaveLength(2)
    expect(result.events[0]).toMatchObject({ kind: 'tool_call', toolCallId: 'call-1', status: 'waiting_approval' })
    expect(result.events[1]).toMatchObject({ kind: 'approval_request', approvalId: 'approval-1', toolCallId: 'call-1' })
  })

  it('defaults task tool events to the agent-core source plugin', () => {
    const result = adaptWsEvent('1', 'chat:tool_result', {
      call_id: 'task-call-1',
      tool_name: 'task',
      success: true,
      task_id: 'task-a71c9d0e2f',
      status: 'running',
    }, { activeRunId: 'run-1', streamCounter: 0 })

    expect(result.events[0]).toMatchObject({
      kind: 'tool_call',
      toolName: 'task',
      sourcePluginId: 'agent-core',
      status: 'running',
    })
  })

  it('respects explicit running tool result status for approved deferred tools', () => {
    const result = adaptWsEvent('1', 'chat:tool_result', {
      call_id: 'call-1',
      tool_name: 'execute_command',
      status: 'running',
      success: true,
      message: '操作已批准，继续执行',
    }, { activeRunId: 'run-1', streamCounter: 0 })

    expect(result.events[0]).toMatchObject({
      kind: 'tool_call',
      toolCallId: 'call-1',
      toolName: 'execute_command',
      status: 'running',
    })
  })

  it('maps file change events into editable diff summaries', () => {
    const result = adaptWsEvent('1', 'chat:file_change', {
      change_id: 'change-1',
      changes: [{
        path: 'src/views/agent/AgentCardPreview.vue',
        change_type: 'modified',
        additions: 89,
        deletions: 0,
        diff: '@@ -1 +1 @@',
      }],
    }, { activeRunId: 'run-1', streamCounter: 0 })

    expect(result.events).toHaveLength(1)
    expect(result.events[0]).toMatchObject({
      kind: 'file_change',
      changes: [{
        path: 'src/views/agent/AgentCardPreview.vue',
        additions: 89,
        deletions: 0,
        diff: '@@ -1 +1 @@',
      }],
      summary: { modified: 1 },
    })
  })

  it('keeps deferred tool display metadata for approval cards', () => {
    const result = adaptWsEvent('1', 'chat:deferred_tool', {
      call_id: 'EDvE3pOYPdgjjr7hDWMHXv2hBKCxWE8K',
      approval_id: 'approval-1',
      tool_name: 'mcp_call',
      args: { server_key: 'ops', tool_name: 'inspect', arguments: {} },
      risk_level: 'write',
      display: {
        title: '调用 MCP 工具',
        target: 'ops.inspect',
        detail: '外部 MCP Server',
      },
    }, { activeRunId: 'run-1', streamCounter: 0 })

    expect(result.events[0]).toMatchObject({
      kind: 'tool_call',
      toolName: 'mcp_call',
      display: { title: '调用 MCP 工具', target: 'ops.inspect' },
    })
    expect(result.events[1]).toMatchObject({
      kind: 'approval_request',
      toolName: 'mcp_call',
      display: { title: '调用 MCP 工具', target: 'ops.inspect' },
    })
  })

  it('rebuilds persisted messages into timeline events', () => {
    const events = messagesToEvents('1', [
      { id: 'm1', role: 'user', content: 'hi' },
      {
        id: 'm2',
        role: 'assistant',
        content: 'ok',
        run_id: 'run-1',
        metadata: {
          run_id: 'run-1',
          run_status: 'completed',
          run_started_at: '2026-06-18T00:00:00Z',
          run_completed_at: '2026-06-18T00:00:02Z',
          thinking_content: 'checked',
        },
        tool_calls: [{ tool_call_id: 't1', tool_name: 'list_nodes', status: 'completed' }],
      },
    ])

    expect(events.map((event) => event.kind)).toEqual(['user_message', 'assistant_status', 'assistant_thinking', 'assistant_text', 'tool_call'])
    expect(events[4]).toMatchObject({ kind: 'tool_call', toolCallId: 't1', toolName: 'list_nodes' })
  })

  it('places tool cards before text when tools ran before the answer was written', () => {
    // 工具在正文开始前调用：后端切段把首个边界记在偏移 0，首段是空串。
    // 历史投影必须保留这个空段的**位置语义**——工具卡排在正文之前，
    // 与实时流一致。若把空段按空过滤掉，段数缩水，工具卡会漂到正文之后。
    const events = messagesToEvents('1', [
      {
        id: 'm2',
        role: 'assistant',
        content: '共 3 个节点，均离线。',
        run_id: 'run-2',
        metadata: {
          run_id: 'run-2',
          run_status: 'completed',
          run_started_at: '2026-06-18T00:00:00Z',
          run_completed_at: '2026-06-18T00:00:05Z',
          text_segments: ['', '共 3 个节点，均离线。'],
        },
        tool_calls: [{ tool_call_id: 't1', tool_name: 'list_nodes', status: 'completed' }],
      },
    ])

    // 空首段不渲染文本事件，但工具卡必须落在正文**之前**。
    expect(events.map((event) => event.kind)).toEqual(['assistant_status', 'tool_call', 'assistant_text'])
    expect(events[1]).toMatchObject({ kind: 'tool_call', toolCallId: 't1', toolName: 'list_nodes' })
    expect(events[2]).toMatchObject({ kind: 'assistant_text', content: '共 3 个节点，均离线。' })
  })

  it('keeps every tool card when several tools all ran before the answer', () => {
    // 多个工具都在正文开始前并发触发：每段边界都是 0，段数为「工具数 + 1」，
    // 首若干段都是空串。所有工具卡都必须排在正文前，且一张都不能少——
    // 这正是刷新后「末张工具卡丢失」的回归点。
    const events = messagesToEvents('1', [
      {
        id: 'm3',
        role: 'assistant',
        content: '节点与集群均已查询。',
        run_id: 'run-3',
        metadata: {
          run_id: 'run-3',
          run_status: 'completed',
          run_started_at: '2026-06-18T00:00:00Z',
          run_completed_at: '2026-06-18T00:00:08Z',
          text_segments: ['', '', '节点与集群均已查询。'],
        },
        tool_calls: [
          { tool_call_id: 't1', tool_name: 'node_list', status: 'completed' },
          { tool_call_id: 't2', tool_name: 'group_list', status: 'completed' },
        ],
      },
    ])

    expect(events.map((event) => event.kind)).toEqual(['assistant_status', 'tool_call', 'tool_call', 'assistant_text'])
    expect(events[1]).toMatchObject({ kind: 'tool_call', toolCallId: 't1', toolName: 'node_list' })
    expect(events[2]).toMatchObject({ kind: 'tool_call', toolCallId: 't2', toolName: 'group_list' })
    expect(events[3]).toMatchObject({ kind: 'assistant_text', content: '节点与集群均已查询。' })
  })

  it('rebuilds persisted thinking segments as separate thinking blocks', () => {
    const events = messagesToEvents('1', [
      {
        id: 'm2',
        role: 'assistant',
        content: 'sdsds',
        run_id: 'run-1',
        metadata: {
          run_id: 'run-1',
          run_status: 'completed',
          run_started_at: '2026-06-18T00:00:00Z',
          run_completed_at: '2026-06-18T00:00:02Z',
          thinking_content: '先判断需要查节点\n\n根据返回整理回答',
          thinking_segments: ['先判断需要查节点', '根据返回整理回答'],
        },
      },
    ])

    const thinkingEvents = events.filter((event) => event.kind === 'assistant_thinking')
    expect(thinkingEvents).toHaveLength(2)
    expect(thinkingEvents[0]).toMatchObject({ eventId: 'thinking:1:run-1', content: '先判断需要查节点' })
    expect(thinkingEvents[1]).toMatchObject({ eventId: 'thinking:1:run-1:1', content: '根据返回整理回答' })
  })

  it('rebuilds failed run errors and tool calls from persisted messages', () => {
    const events = messagesToEvents('1', [
      {
        id: 'run:run-failed',
        role: 'assistant',
        content: '',
        run_id: 'run-failed',
        metadata: {
          run_id: 'run-failed',
          run_status: 'failed',
          run_error: 'LLM 调用在工具执行后失败',
        },
        tool_calls: [{
          tool_call_id: 'call-1',
          tool_name: 'list_nodes',
          status: 'completed',
          args: { online_only: false },
          result: { nodes: [] },
          display: { title: '查询节点' },
        }],
      },
    ])

    expect(events.map((event) => event.kind)).toEqual(['tool_call', 'assistant_status', 'error'])
    expect(events[0]).toMatchObject({ kind: 'tool_call', toolCallId: 'call-1', toolName: 'list_nodes' })
    expect(events[1]).toMatchObject({ kind: 'assistant_status', phase: 'failed', label: 'LLM 调用在工具执行后失败' })
    expect(events[2]).toMatchObject({ kind: 'error', message: 'LLM 调用在工具执行后失败' })
  })

  it('streams segments around tool starts and finishes split snapshots by segments', () => {
    // 完整流式序列：正文段 0 → 工具开始（段推进到 1）→ 工具结束 → 正文段 1
    // → 终态快照带 text_segments 拆段收尾。段序号必须与后端切段一一对应：
    // 段 0 无后缀、段 1 带 `:1`，否则去重/合并会把两段正文混成一坨。
    const state: StreamState = { streamCounter: 0 }
    const start = adaptWsEvent('1', 'chat:response_start', { run_id: 'run-1', timestamp: '2026-06-18T00:00:00Z' }, state)
    state.activeRunId = start.activeRunId

    const seg0 = adaptWsEvent('1', 'chat:response_chunk', { content: '先查一下。' }, state)
    expect(seg0.events[0]).toMatchObject({ kind: 'assistant_text', eventId: 'assistant:1:run-1', content: '先查一下。' })

    const started = adaptWsEvent('1', 'chat:tool_started', {
      call_id: 'call-1', tool_name: 'list_nodes', status: 'running',
      timestamp: '2026-06-18T00:00:02Z',
    }, state)
    expect(started.events[0]).toMatchObject({ kind: 'tool_call', toolCallId: 'call-1', status: 'running' })

    const finished = adaptWsEvent('1', 'chat:tool_result', {
      call_id: 'call-1', tool_name: 'list_nodes', status: 'completed', success: true,
    }, state)
    expect(finished.events[0]).toMatchObject({ kind: 'tool_call', toolCallId: 'call-1', status: 'completed' })

    // 工具结束后的正文必须落进段 1（带 :1 后缀），不能再混进段 0。
    const seg1 = adaptWsEvent('1', 'chat:response_chunk', { content: '共 3 个节点。' }, state)
    expect(seg1.events[0]).toMatchObject({ kind: 'assistant_text', eventId: 'assistant:1:run-1:1', content: '共 3 个节点。' })

    // 终态快照按 text_segments 拆段收尾：段 0 与段 1 各成一个 done 事件。
    const end = adaptWsEvent('1', 'chat:response_end', {
      run_id: 'run-1',
      snapshot: '先查一下。共 3 个节点。',
      text_segments: ['先查一下。', '共 3 个节点。'],
    }, state)
    const textEvents = end.events.filter((event) => event.kind === 'assistant_text')
    expect(textEvents.map((event) => event.eventId)).toEqual(['assistant:1:run-1', 'assistant:1:run-1:1'])
    expect(textEvents.every((event) => event.done)).toBe(true)
  })

  it('skips empty snapshot segments but keeps the following tool card index', () => {
    // 工具在正文开始前调用：首段是空串。终态快照拆段时跳过空段不发文本
    // 事件，但段序号保持原始索引——工具卡仍锚定在「第 1 段」的位置，
    // 与流式期间 tool_started 推进的 textSegment 一致。
    const state: StreamState = { streamCounter: 0 }
    const start = adaptWsEvent('1', 'chat:response_start', { run_id: 'run-2', timestamp: '2026-06-18T00:00:00Z' }, state)
    state.activeRunId = start.activeRunId

    adaptWsEvent('1', 'chat:tool_started', {
      call_id: 'call-9', tool_name: 'list_nodes', status: 'running',
    }, state)

    const end = adaptWsEvent('1', 'chat:response_end', {
      run_id: 'run-2',
      snapshot: '共 3 个节点。',
      text_segments: ['', '共 3 个节点。'],
      tool_calls: [{ tool_call_id: 'call-9', tool_name: 'list_nodes', status: 'completed' }],
    }, state)

    const textEvents = end.events.filter((event) => event.kind === 'assistant_text')
    // 空首段被跳过，但正文事件仍落在段 1 的 id 上（与流式期间 :1 对齐）。
    expect(textEvents).toHaveLength(1)
    expect(textEvents[0]).toMatchObject({ eventId: 'assistant:1:run-2:1', content: '共 3 个节点。' })
    // 重放补发的工具卡与实时卡同一 eventId，可原地合并。
    const toolEvent = end.events.find((event) => event.kind === 'tool_call')
    expect(toolEvent).toMatchObject({ eventId: 'tool:1:call-9', toolCallId: 'call-9', status: 'completed' })
  })

  it('advances text segment for each of several consecutive tool starts', () => {
    // 多工具连续调用：每个 tool_started 各自推进一段，正文始终落在
    // 「最后一个已推进的段」上，段数恒等于工具数 + 1。
    const state: StreamState = { streamCounter: 0 }
    const start = adaptWsEvent('1', 'chat:response_start', { run_id: 'run-3', timestamp: '2026-06-18T00:00:00Z' }, state)
    state.activeRunId = start.activeRunId

    adaptWsEvent('1', 'chat:response_chunk', { content: 'A' }, state)
    adaptWsEvent('1', 'chat:tool_started', { call_id: 'c1', tool_name: 'node_list', status: 'running' }, state)
    const middle = adaptWsEvent('1', 'chat:response_chunk', { content: 'B' }, state)
    adaptWsEvent('1', 'chat:tool_started', { call_id: 'c2', tool_name: 'group_list', status: 'running' }, state)
    const tail = adaptWsEvent('1', 'chat:response_chunk', { content: 'C' }, state)

    expect(middle.events[0]).toMatchObject({ eventId: 'assistant:1:run-3:1' })
    expect(tail.events[0]).toMatchObject({ eventId: 'assistant:1:run-3:2' })
  })

  it('falls back to whole-text projection when segment count does not align', () => {
    // 段数防御：段数必须严格等于「工具数 + 1」。异常数据（截断、手工改库）
    // 的 text_segments 与 tool_calls 对不上时，交错还原会错位——此时回落
    // 整块正文 + 尾部工具卡的保守投影，位置不精确但不丢内容。
    const events = messagesToEvents('1', [
      {
        id: 'm4',
        role: 'assistant',
        content: '正文整体。',
        run_id: 'run-4',
        metadata: {
          run_id: 'run-4',
          run_status: 'completed',
          run_started_at: '2026-06-18T00:00:00Z',
          run_completed_at: '2026-06-18T00:00:09Z',
          // 2 个工具 + 2 段（应为 3 段）：失配，不得进入交错分支。
          text_segments: ['前半', '后半'],
        },
        tool_calls: [
          { tool_call_id: 't1', tool_name: 'node_list', status: 'completed' },
          { tool_call_id: 't2', tool_name: 'group_list', status: 'completed' },
        ],
      },
    ])

    const kinds = events.map((event) => event.kind)
    // 回落：整块正文在前，两张工具卡完整排在尾部（而不是错位丢失）。
    expect(kinds.indexOf('assistant_text')).toBeLessThan(kinds.indexOf('tool_call'))
    expect(kinds.filter((kind) => kind === 'tool_call')).toHaveLength(2)
    const textEvent = events.find((event) => event.kind === 'assistant_text')
    expect(textEvent).toMatchObject({ content: '正文整体。', eventId: 'assistant:1:run-4' })
  })

  it('projects history text segments with the same event ids as the live stream', () => {
    // 历史投影的正文段 eventId 必须与实时流/终态快照同一方案
    // （`assistant:{sid}:{runId}` 与 `:1`）：同一轮回答在刷新前后是同一批
    // 事件，id 不一致会让去重与原地合并失效，出现重复正文块。
    const events = messagesToEvents('9', [
      {
        id: 'm5',
        role: 'assistant',
        content: '先查一下。共 3 个节点。',
        run_id: 'run-5',
        metadata: {
          run_id: 'run-5',
          run_status: 'completed',
          run_started_at: '2026-06-18T00:00:00Z',
          run_completed_at: '2026-06-18T00:00:10Z',
          text_segments: ['先查一下。', '共 3 个节点。'],
        },
        tool_calls: [{ tool_call_id: 't1', tool_name: 'node_list', status: 'completed' }],
      },
    ])

    const textIds = events
      .filter((event) => event.kind === 'assistant_text')
      .map((event) => event.eventId)
    expect(textIds).toEqual(['assistant:9:run-5', 'assistant:9:run-5:1'])
  })

  it('converts active run partial response into a streaming assistant event', () => {    const event = activeRunPartialToEvent(
      '00000000-0000-0000-0000-000000000001',
      {
        id: 'run-1',
        partial_response: '这是断开前已经生成的前半段。',
        started_at: '2026-06-20T02:47:12',
      },
    )

    expect(event).toMatchObject({
      kind: 'assistant_text',
      eventId: 'assistant:00000000-0000-0000-0000-000000000001:run-1',
      runId: 'run-1',
      content: '这是断开前已经生成的前半段。',
      isStreaming: true,
      done: false,
    })
  })

  it('ignores empty active run partial response', () => {
    expect(activeRunPartialToEvent('session-1', { id: 'run-1', partial_response: '' })).toBeNull()
  })

  it('anchors restored thinking process to the assistant message instead of run start time', () => {
    const events = messagesToEvents('session-1', [
      {
        id: 'user-1',
        role: 'user',
        content: '你好呀',
        created_at: '2026-06-20T13:07:31',
      },
      {
        id: 'assistant-1',
        role: 'assistant',
        content: '你好！我是你的服务器运维AI助手。',
        run_id: 'run-1',
        created_at: '2026-06-20T13:07:39',
        metadata: {
          run_id: 'run-1',
          run_status: 'completed',
          run_started_at: '2026-06-20T13:07:29',
          run_completed_at: '2026-06-20T13:07:36',
          thinking_content: '用户问我打招呼，我应该礼貌回应。',
        },
      },
    ])

    expect(events.map((event) => event.kind)).toEqual([
      'user_message',
      'assistant_status',
      'assistant_thinking',
      'assistant_text',
    ])
    expect(events[1]).toMatchObject({
      kind: 'assistant_status',
      timestamp: '2026-06-20T13:07:39',
      durationMs: 7000,
    })
    expect(events[2]).toMatchObject({
      kind: 'assistant_thinking',
      timestamp: '2026-06-20T13:07:39',
      durationMs: 7000,
    })
  })
})
