import axios from '@/shared/api/http'

export interface SchedulerJob {
  job_id: string
  owner: string
  source: 'builtin' | 'plugin'
  kind: 'interval' | 'cron'
  schedule: string
  description: string
  running: boolean
  task_type?: string
  payload?: Record<string, unknown>
  single_instance?: boolean
}

export interface SchedulerOverviewResponse {
  runner_active: boolean
  total: number
  running: number
  builtin_count: number
  plugin_count: number
  jobs: SchedulerJob[]
}

export const getSchedulerOverviewApi = () => {
  return axios.get<SchedulerOverviewResponse>('/api/scheduler/overview/')
}
