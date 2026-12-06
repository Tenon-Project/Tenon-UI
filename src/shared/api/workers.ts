import axios from '@/shared/api/http'

export interface WorkerDLQRecord {
  task_id: string
  queue: string
  task_type: string
  payload: Record<string, unknown>
  error: string
  attempts: number
  status: string
  failed_at: string
}

export interface WorkerDLQListResponse {
  list: WorkerDLQRecord[]
  maxPage: number
  currentPage: number
}

export interface WorkerQueueStats {
  name: string
  pending: number
}

export interface WorkerDLQStats {
  count: number
  recent: WorkerDLQRecord[]
}

export interface WorkerRuntimeStats {
  mode: 'standalone' | 'embedded' | 'disabled' | string
  embedded_queues: string[]
  embedded_max_concurrent: number
  embedded_poll_interval: number
  embedded_poll_timeout: number
}

export interface WorkerRetryPolicy {
  max_attempts: number
  base_delay_ms: number
  max_delay_ms: number
  backoff_factor: number
  jitter: boolean
}

export interface WorkerRetryPolicies {
  default: WorkerRetryPolicy
  fast: WorkerRetryPolicy
  aggressive: WorkerRetryPolicy
}

export interface WorkerDegradationPolicy {
  queue_full_threshold: number
  dependency_check_interval: number
}

export interface WorkerCircuitBreaker {
  name: string
  state: string
  available: boolean
  failure_count: number
  failure_threshold: number
  recovery_timeout: number
  last_failure_ts: number
}

export interface WorkerDegradationStats {
  policy: WorkerDegradationPolicy
  circuit_breakers: WorkerCircuitBreaker[]
}

export interface WorkerStatsResponse {
  queues: WorkerQueueStats[]
  handler_count: number
  handlers: string[]
  dlq: WorkerDLQStats
  runtime: WorkerRuntimeStats
  retry_policies: WorkerRetryPolicies
  degradation: WorkerDegradationStats
}

export const getWorkerStatsApi = () => {
  return axios.get<WorkerStatsResponse>('/api/workers/stats/')
}

export const listWorkerDLQApi = (page = 1, pageSize = 50) => {
  return axios.get<WorkerDLQListResponse>('/api/workers/dlq/', { params: { page, pageSize } })
}

export const retryWorkerDLQApi = (taskId: string) => {
  return axios.post<WorkerDLQRecord>(`/api/workers/dlq/${encodeURIComponent(taskId)}/retry/`)
}

export const ackWorkerDLQApi = (taskId: string) => {
  return axios.post(`/api/workers/dlq/${encodeURIComponent(taskId)}/ack/`)
}
