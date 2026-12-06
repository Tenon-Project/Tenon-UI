import type { AgentSessionRunState } from '../types/session.ts'

type NowFactory = () => string

function textValue(value: unknown, fallback = '') {
  return typeof value === 'string' && value.trim() ? value : fallback
}

function booleanValue(value: unknown) {
  return value === true || String(value || '').trim().toLowerCase() === 'true'
}

function isoValue(value: unknown, fallback = new Date().toISOString()) {
  return textValue(value, fallback)
}

function elapsedMs(startedAt?: string, endedAt?: string) {
  if (!startedAt || !endedAt) return undefined
  const start = new Date(startedAt).getTime()
  const end = new Date(endedAt).getTime()
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return undefined
  return end - start
}

function normalizeStatus(value: unknown): AgentSessionRunState['status'] {
  const status = String(value || '').trim().toLowerCase()
  if (status === 'cancelled' || status === 'canceled' || status === 'aborted') return 'aborted'
  if (status === 'failed') return 'failed'
  if (status === 'completed') return 'completed'
  return 'running'
}

export function startRunState(payload: Record<string, unknown>, previous?: AgentSessionRunState, now: NowFactory = () => new Date().toISOString()): AgentSessionRunState {
  const runId = textValue(payload.run_id, previous?.runId || '')
  const shouldKeepStart = Boolean(previous?.running)
  return {
    running: true,
    status: 'running',
    runId,
    startedAt: shouldKeepStart && previous?.startedAt
      ? previous.startedAt
      : isoValue(payload.timestamp || payload.started_at, now()),
  }
}

export function completeRunState(
  payload: Record<string, unknown>,
  previous: AgentSessionRunState | undefined,
  status: Exclude<AgentSessionRunState['status'], 'running'>,
  now: NowFactory = () => new Date().toISOString(),
): AgentSessionRunState {
  const runId = textValue(payload.run_id, previous?.runId || '')
  const endedAt = isoValue(payload.timestamp || payload.ended_at || payload.completed_at, now())
  const startedAt = previous?.runId && runId && previous.runId !== runId ? undefined : previous?.startedAt
  return {
    running: false,
    status,
    runId,
    startedAt,
    endedAt,
    durationMs: elapsedMs(startedAt, endedAt),
  }
}

export function normalizeRunStateSnapshot(value: unknown): AgentSessionRunState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const snapshot = value as Record<string, unknown>
  const status = normalizeStatus(snapshot.status)
  const running = booleanValue(snapshot.running) || status === 'running'
  const startedAt = textValue(snapshot.started_at, textValue(snapshot.startedAt))
  const endedAt = textValue(snapshot.ended_at, textValue(snapshot.completed_at, textValue(snapshot.endedAt)))
  return {
    running,
    status: running ? 'running' : status,
    runId: textValue(snapshot.run_id, textValue(snapshot.runId)),
    startedAt,
    endedAt,
    durationMs: typeof snapshot.duration_ms === 'number'
      ? snapshot.duration_ms
      : elapsedMs(startedAt, endedAt),
  }
}

export function formatAgentRunDuration(durationMs?: number) {
  const safeDuration = Number(durationMs || 0)
  if (!Number.isFinite(safeDuration) || safeDuration <= 0) return ''
  const minutes = Math.floor(safeDuration / 60_000)
  if (minutes < 1) return '<1 分'
  if (minutes < 60) return `${minutes} 分`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时`
  const days = Math.floor(hours / 24)
  return `${days} 天`
}
