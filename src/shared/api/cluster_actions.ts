import axios from '@/shared/api/http'

const basePath = '/api/execute/actions'

export interface ClusterActionExecutePayload {
  group_id: number
  node_uuids: string[]
  params: Record<string, unknown>
  idempotency_key: string
}

export interface ClusterActionExecuteResult {
  task_uuid: string
  action_id: string
  status: string
  idempotency_key: string
}

export const clusterActionsApi = {
  list: () => axios.get(basePath),
  execute: (actionId: string, data: ClusterActionExecutePayload) =>
    axios.post<ClusterActionExecuteResult>(`${basePath}/${actionId}/execute`, data),
}
