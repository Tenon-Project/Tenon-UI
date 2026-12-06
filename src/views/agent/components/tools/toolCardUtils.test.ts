import { describe, expect, it } from 'vitest'

import { normalizeToolCall } from './toolCardUtils'

describe('agent tool card normalization', () => {
  it('uses display title instead of leaking technical call id as the card title', () => {
    const tool = normalizeToolCall({
      call_id: 'EDvE3pOYPdgjjr7hDWMHXv2hBKCxWE8K',
      tool_name: 'mcp_call',
      status: 'waiting_approval',
      metadata: {
        display: {
          title: '调用 MCP 工具',
          target: 'ops.inspect',
          detail: '外部 MCP Server',
        },
      },
    })

    expect(tool.title).toBe('调用 MCP 工具')
    expect(tool.name).toBe('mcp_call')
    expect(tool.callId).toBe('EDvE3pOYPdgjjr7hDWMHXv2hBKCxWE8K')
  })
})
