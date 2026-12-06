import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AssistantTextEvent } from '../types/events'
import { mergeAssistantTextEvent } from './streamMerge'

const SOURCE = resolve(__dirname, '../composables/useAgentStore.ts')

describe('agent workspace store contract', () => {
  it('does not keep the UI busy for detached active runs restored from websocket state', () => {
    const source = readFileSync(SOURCE, 'utf-8')

    expect(source).toContain('function isDetachedRun')
    expect(source).toContain("isDetachedRun(activeRun)")
    expect(source).toContain("completeRunState({")
    expect(source).toContain("}, runStateBySession.value[sessionId], 'failed')")
    expect(source).toContain('Agent 运行状态已丢失，无法恢复。请重试。')
    expect(source).not.toContain("activeRun.background_state === 'detached' ? 'Agent 运行状态待恢复'")
  })

  it('clears blocking approval and tool events when an active run is aborted', () => {
    const source = readFileSync(SOURCE, 'utf-8')

    expect(source).toContain('function markRunEventsAborted')
    expect(source).toContain("event.kind === 'approval_request'")
    expect(source).toContain("event.status === 'running' || event.status === 'waiting_approval'")
    expect(source).toContain("action === 'chat:aborted'")
    expect(source).toContain('markRunEventsAborted(sessionId, abortedRunId, abortMessage)')
  })

  it('clears streaming text and thinking events when a run retries', () => {
    const source = readFileSync(SOURCE, 'utf-8')

    expect(source).toContain('function clearStreamingRunContent')
    expect(source).toContain("event.kind !== 'assistant_text' && event.kind !== 'assistant_thinking'")
    expect(source).toContain('clearStreamingRunContent(sessionId, runId)')
  })

  it('deduplicates repeated and overlapping streaming text frames', () => {
    const first: AssistantTextEvent = {
      kind: 'assistant_text',
      eventId: 'assistant:session-1:run-1',
      sessionId: 'session-1',
      timestamp: '2026-06-20T13:07:31',
      runId: 'run-1',
      content: '你好',
      done: false,
      isStreaming: true,
      append: true,
      sequence: 1,
    }
    const repeated: AssistantTextEvent = { ...first }
    const overlapping: AssistantTextEvent = {
      ...first,
      content: '你好！我是你的服务器运维AI助手。',
      sequence: 2,
    }
    const snapshot: AssistantTextEvent = {
      ...first,
      content: '你好！我是你的服务器运维AI助手。',
      done: true,
      isStreaming: false,
      append: false,
    }

    const afterRepeat = mergeAssistantTextEvent(first, repeated)
    expect(afterRepeat.content).toBe('你好')

    const afterOverlap = mergeAssistantTextEvent(afterRepeat, overlapping)
    expect(afterOverlap.content).toBe('你好！我是你的服务器运维AI助手。')

    expect(mergeAssistantTextEvent(afterOverlap, snapshot)).toMatchObject({
      content: '你好！我是你的服务器运维AI助手。',
      isStreaming: false,
    })
  })

  it('anchors merged text to the earliest frame, never to the terminal snapshot', () => {
    // 终态快照的时间戳晚于首个流式帧：合并后必须保留**更早**的时间戳。
    // 否则收尾事件会把整段正文推到时间线末尾——工具卡原本锚在正文
    // 开始处，正文却跑到了工具卡之后，呈现顺序与实时流相反。
    const first: AssistantTextEvent = {
      kind: 'assistant_text',
      eventId: 'assistant:session-1:run-1:1',
      sessionId: 'session-1',
      timestamp: '2026-06-20T13:07:31.000Z',
      runId: 'run-1',
      content: '前半',
      done: false,
      isStreaming: true,
      append: true,
    }
    const lateSnapshot: AssistantTextEvent = {
      ...first,
      content: '前半后半',
      timestamp: '2026-06-20T13:07:39.000Z',
      done: true,
      isStreaming: false,
      append: false,
    }

    const merged = mergeAssistantTextEvent(first, lateSnapshot)
    expect(merged.timestamp).toBe('2026-06-20T13:07:31.000Z')
    expect(merged.content).toBe('前半后半')
  })

  it('exposes per-session queued message controls', () => {
    const source = readFileSync(SOURCE, 'utf-8')

    expect(source).toContain('queuedMessagesBySession')
    expect(source).toContain('queueAutoPausedBySession')
    expect(source).toContain('function enqueueMessage')
    expect(source).toContain('function shiftNextQueuedMessage')
    expect(source).toContain('function prependMessageToQueue')
    expect(source).toContain('function moveQueuedMessageInSession')
    expect(source).toContain('function pauseQueueAutoConsume')
    expect(source).toContain('function resumeQueueAutoConsume')
  })
})
