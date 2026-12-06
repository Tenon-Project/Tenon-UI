import { describe, expect, it } from 'vitest'

import {
  __testing__,
  fetchClusterExecutionStreamTicket,
} from './clusterExecutionStream'

describe('clusterExecutionStream', () => {
  it('uses the direct SSE stream endpoint for a task', async () => {
    const ticket = await fetchClusterExecutionStreamTicket('task-1')

    expect(ticket.url).toBe('/api/execute/task-1/stream')
    expect(ticket.expires_at).toBeGreaterThan(0)
  })

  it('accepts backend progress payloads with type and task_id', () => {
    const parsed = __testing__.safeParseEvent(JSON.stringify({
      type: 'progress',
      task_id: 'task-1',
      phase: 'running',
      total_nodes: 3,
      succeeded: 1,
      failed: 0,
      skipped: 0,
    }))

    expect(parsed).toMatchObject({
      type: 'progress',
      task_id: 'task-1',
      phase: 'running',
    })
  })

  it('rejects snapshot payloads that cannot be routed to a stream handler', () => {
    expect(__testing__.safeParseEvent(JSON.stringify({
      phase: 'running',
      total_nodes: 3,
    }))).toBeNull()
  })
})
