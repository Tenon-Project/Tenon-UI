import axios from '@/shared/api/http'
import type { CreateFederationPayload, UpdateFederationPayload, ExecuteFederationPayload } from "@/types/federation"

const basePath = '/api/groups/federations'

export const federationApi = {
  list: () => axios.get(basePath),
  create: (data: CreateFederationPayload) => axios.post(basePath, data),
  get: (uuid: string) => axios.get(`${basePath}/${uuid}`),
  update: (uuid: string, data: UpdateFederationPayload) => axios.put(`${basePath}/${uuid}`, data),
  delete: (uuid: string) => axios.delete(`${basePath}/${uuid}`),
  execute: (uuid: string, data: ExecuteFederationPayload) => axios.post(`${basePath}/${uuid}/execute`, data),
  executionStatus: (uuid: string, taskId: string, signal?: AbortSignal) => (
    axios.get(`${basePath}/${uuid}/executions/${taskId}`, { signal })
  ),
}
