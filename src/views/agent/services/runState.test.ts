import { describe, expect, it } from 'vitest'

import {
  completeRunState,
  formatAgentRunDuration,
  normalizeRunStateSnapshot,
  startRunState,
} from './runState'

describe('agent-core run state utilities', () => {
  it('normalizes backend run snapshots for session list hydration', () => {
    expect(normalizeRunStateSnapshot({
      running: true,
      status: 'running',
      run_id: 'run-1',
      started_at: '2026-06-19T08:00:00.000Z',
    })).toMatchObject({
      running: true,
      status: 'running',
      runId: 'run-1',
      startedAt: '2026-06-19T08:00:00.000Z',
    })

    expect(normalizeRunStateSnapshot({
      running: false,
      status: 'cancelled',
      run_id: 'run-2',
      started_at: '2026-06-19T08:00:00.000Z',
      ended_at: '2026-06-19T08:02:30.000Z',
    })).toMatchObject({
      running: false,
      status: 'aborted',
      runId: 'run-2',
      durationMs: 150_000,
    })
  })

  it('keeps the local send time until the server run id arrives and computes elapsed duration on completion', () => {
    const local = startRunState({}, undefined, () => '2026-06-19T08:00:00.000Z')
    const serverStarted = startRunState({
      run_id: 'run-1',
      timestamp: '2026-06-19T08:00:05.000Z',
    }, local, () => '2026-06-19T08:00:05.000Z')
    const completed = completeRunState({
      run_id: 'run-1',
      timestamp: '2026-06-19T08:34:15.000Z',
    }, serverStarted, 'completed')

    expect(serverStarted).toMatchObject({
      running: true,
      runId: 'run-1',
      startedAt: '2026-06-19T08:00:00.000Z',
    })
    expect(completed).toMatchObject({
      running: false,
      status: 'completed',
      durationMs: 2_055_000,
    })
  })

  it('does not reuse a completed run start time when a new message starts', () => {
    const completed = {
      running: false,
      status: 'completed' as const,
      runId: 'run-1',
      startedAt: '2026-06-19T08:00:00.000Z',
      endedAt: '2026-06-19T08:34:00.000Z',
      durationMs: 2_040_000,
    }

    expect(startRunState({}, completed, () => '2026-06-19T09:00:00.000Z')).toMatchObject({
      running: true,
      status: 'running',
      startedAt: '2026-06-19T09:00:00.000Z',
    })
  })

  it('formats compact Chinese duration labels for sidebar rows', () => {
    expect(formatAgentRunDuration(30_000)).toBe('<1 分')
    expect(formatAgentRunDuration(34 * 60_000)).toBe('34 分')
    expect(formatAgentRunDuration(2 * 60 * 60_000 + 15 * 60_000)).toBe('2 小时')
  })
})
