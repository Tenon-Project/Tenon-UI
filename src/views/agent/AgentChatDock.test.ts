import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  adaptWsEvent,
  messageToEvents,
  type StreamState,
} from './services/eventAdapter'
import type { AgentEvent } from './types/events'

function readAgentSource(relativePath: string) {
  return readFileSync(resolve(__dirname, relativePath), 'utf8')
}

function sortByTimestamp(events: AgentEvent[]) {
  return events.slice().sort((left, right) => {
    return new Date(left.timestamp).getTime() - new Date(right.timestamp).getTime()
  })
}

describe('Agent Core timeline ordering', () => {
  it('keeps streamed thinking chunks after a completed tool in timeline order', () => {
    const state: StreamState = { streamCounter: 0 }
    const events: AgentEvent[] = []

    events.push(...adaptWsEvent('sess-1', 'chat:response_start', {
      run_id: 'run-1',
      timestamp: '2026-06-22T10:00:00.000Z',
    }, state).events)
    events.push(...adaptWsEvent('sess-1', 'chat:thinking_chunk', {
      run_id: 'run-1',
      timestamp: '2026-06-22T10:00:01.000Z',
      content: '先判断需要查节点',
      done: true,
    }, state).events)
    events.push(...adaptWsEvent('sess-1', 'chat:tool_result', {
      run_id: 'run-1',
      timestamp: '2026-06-22T10:00:02.000Z',
      call_id: 'tc-list',
      tool_name: 'list_nodes',
      status: 'completed',
      success: true,
    }, state).events)
    events.push(...adaptWsEvent('sess-1', 'chat:thinking_chunk', {
      run_id: 'run-1',
      timestamp: '2026-06-22T10:00:03.000Z',
      content: '根据返回整理回答',
      done: true,
    }, state).events)

    expect(sortByTimestamp(events).map((event) => event.kind)).toEqual([
      'assistant_status',
      'assistant_thinking',
      'tool_call',
      'assistant_thinking',
    ])
  })

  it('restores persisted thinking segments around tool calls instead of before all tools', () => {
    const events = messageToEvents('sess-1', {
      id: 'msg-1',
      role: 'assistant',
      run_id: 'run-1',
      content: '当前系统中有 1 个节点：sdsds。',
      created_at: '2026-06-22T10:00:05.000Z',
      metadata: {
        run_id: 'run-1',
        run_status: 'completed',
        run_started_at: '2026-06-22T10:00:00.000Z',
        run_completed_at: '2026-06-22T10:00:05.000Z',
        thinking_segments: ['先判断需要查节点', '根据返回整理回答'],
      },
      tool_calls: [{
        tool_call_id: 'tc-list',
        tool_name: 'list_nodes',
        status: 'completed',
      }],
    })

    expect(events.map((event) => event.kind)).toEqual([
      'assistant_status',
      'assistant_thinking',
      'tool_call',
      'assistant_thinking',
      'assistant_text',
    ])
  })
})

describe('Agent dock theme inheritance', () => {
  it('applies the active Vuetify theme class to the teleported dock frame', () => {
    const source = readAgentSource('AgentChatDock.vue')

    expect(source).toContain("import { useTheme } from 'vuetify'")
    expect(source).toContain('const theme = useTheme()')
    expect(source).toContain('dockThemeClass')
    expect(source).toContain("'v-theme--dark': dockThemeClass === 'v-theme--dark'")
    expect(source).toContain("'v-theme--light': dockThemeClass === 'v-theme--light'")
  })
})
