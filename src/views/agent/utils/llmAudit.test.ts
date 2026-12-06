import { describe, expect, it } from 'vitest'
import {
  buildConversationTranscript,
  computeCacheHitRate,
  computeOutputSpeedTps,
  computePhaseShare,
  formatAuditPayload,
  formatBytes,
  formatCostUsd,
  formatDurationMs,
} from './llmAudit'

describe('llmAudit', () => {
  it('解析 PydanticAI 报文并自动剥离 all_messages() 回显前缀及配对工具调用', () => {
    const reqMsg1 = {
      kind: 'request',
      instructions: '你是集群巡检助手',
      parts: [{ part_kind: 'user-prompt', content: '查看节点状态', timestamp: '2026-11-15T01:00:00Z' }],
    }
    const respMsg2 = {
      kind: 'response',
      parts: [
        { part_kind: 'thinking', content: '先查节点列表' },
        { part_kind: 'tool-call', tool_name: 'list_nodes', tool_call_id: 'call_1', args: { online: true } },
      ],
    }
    const reqMsg3 = {
      kind: 'request',
      parts: [{ part_kind: 'tool-return', tool_name: 'list_nodes', tool_call_id: 'call_1', content: { count: 3 } }],
    }
    const respMsg4 = {
      kind: 'response',
      parts: [{ part_kind: 'text', content: '当前共有 3 台节点在线。' }],
    }

    // all_messages() 会完整回显请求里的第一条，应只保留后续新增消息。
    const parsed = buildConversationTranscript([[reqMsg1]], [[{ ...reqMsg1 }, respMsg2, reqMsg3, respMsg4]])

    expect(parsed.counts).toEqual({
      all: 5,
      system: 1,
      user: 1,
      assistant: 1,
      thinking: 1,
      tool: 1,
    })
    expect(parsed.items[0].role).toBe('system')
    expect(parsed.items[0].text).toContain('你是集群巡检助手')
    expect(parsed.items[1].role).toBe('user')
    expect(parsed.items[1].text).toBe('查看节点状态')
    expect(parsed.items[2].role).toBe('thinking')

    const toolItem = parsed.items.find((item) => item.role === 'tool')
    expect(toolItem).toBeDefined()
    expect(toolItem?.toolName).toBe('list_nodes')
    expect(toolItem?.toolArgs).toContain('"online": true')
    expect(toolItem?.toolResult).toContain('"count": 3')

    const assistantItem = parsed.items.find((item) => item.role === 'assistant')
    expect(assistantItem?.text).toBe('当前共有 3 台节点在线。')
  })

  it('兼容 OpenAI Chat Completions 与 Anthropic 消息格式', () => {
    const parsed = buildConversationTranscript(
      [
        {
          system: 'System rules',
          messages: [
            { role: 'user', content: [{ type: 'text', text: '检查日志' }] },
          ],
        },
      ],
      [
        {
          choices: [
            {
              message: {
                role: 'assistant',
                reasoning_content: '检查最近错误',
                content: '未发现严重告警。',
              },
            },
          ],
        },
      ],
    )

    expect(parsed.counts.system).toBe(1)
    expect(parsed.counts.user).toBe(1)
    expect(parsed.counts.thinking).toBe(1)
    expect(parsed.counts.assistant).toBe(1)
    expect(parsed.items.find((i) => i.role === 'assistant')?.text).toBe('未发现严重告警。')
  })

  it('正确计算缓存命中率、Decode 速率、PhaseShare 与可读格式', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatDurationMs(420)).toBe('420 ms')
    expect(formatDurationMs(1450)).toBe('1.45 s')
    expect(formatDurationMs(65500)).toBe('1m 5.5s')
    expect(formatCostUsd('0.00234', true)).toBe('$0.0023')
    expect(formatCostUsd('0.00001', true)).toBe('<$0.0001')

    expect(computeCacheHitRate(1000, 250)).toBe(25)
    expect(computeOutputSpeedTps(100, 2500, 500)).toBe(50)

    const phase = computePhaseShare({
      id: '1',
      session_id: '2',
      run_id: '3',
      purpose: 'chat',
      model_name: 'qwen',
      input_tokens: 1000,
      output_tokens: 200,
      cached_tokens: 400,
      reasoning_tokens: 50,
      duration_ms: 2500,
      first_token_ms: 500,
      request_bytes: 2000,
      response_bytes: 500,
      stored_bytes: 500,
      shared_bytes: 2000,
      streamed: true,
      status: 'success',
      created_at: '2026-11-15T00:00:00Z',
    })

    expect(phase.hasTimingBreakdown).toBe(true)
    expect(phase.ttftPct).toBe(20)
    expect(phase.decodePct).toBe(80)
    expect(phase.outputSpeedTps).toBe(100)
    expect(phase.cacheHitRatePct).toBe(40)
    expect(phase.savedBytes).toBe(2000)
    expect(phase.savingsPct).toBe(80)

    expect(formatAuditPayload([{ hello: 'world' }], false)).toBe('{"hello":"world"}')
  })
})
