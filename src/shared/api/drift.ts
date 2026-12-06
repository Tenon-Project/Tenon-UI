import axios from '@/shared/api/http'

type ApiParams = Record<string, unknown>
type ApiPayload = Record<string, unknown>

export const driftApi = {
  getProfiles: (params?: ApiParams) => axios.get('/api/drift/profiles/', { params }),
  getOrphanedProfiles: (params?: ApiParams) => axios.get('/api/drift/profiles/orphaned/', { params }),
  createProfile: (data: ApiPayload) => axios.post('/api/drift/profiles/', data),
  getProfile: (uuid: string) => axios.get(`/api/drift/profiles/${uuid}/`),
  updateProfile: (uuid: string, data: ApiPayload) => axios.post(`/api/drift/profiles/${uuid}/`, data),
  deleteProfile: (uuid: string) => axios.delete(`/api/drift/profiles/${uuid}/`),
  getProbes: (profileUuid: string, params?: ApiParams) => axios.get(`/api/drift/profiles/${profileUuid}/probes/`, { params }),
  createProbe: (profileUuid: string, data: ApiPayload) => axios.post(`/api/drift/profiles/${profileUuid}/probes/`, data),
  updateProbe: (probeUuid: string, data: ApiPayload) => axios.post(`/api/drift/probes/${probeUuid}/`, data),
  deleteProbe: (probeUuid: string) => axios.delete(`/api/drift/probes/${probeUuid}/`),
  requestBaseline: (data: ApiPayload) => axios.post('/api/drift/baseline/request/', data),
  runProfile: (uuid: string) => axios.post('/api/drift/runs/trigger/', { profile_uuid: uuid }),
  getRun: (uuid: string) => axios.get(`/api/drift/runs/${uuid}/`),
  getRuns: (profileUuid?: string, params: ApiParams = {}) => axios.get('/api/drift/runs/', {
    params: profileUuid ? { ...params, profile_uuid: profileUuid } : params,
  }),
  getFindings: (runUuid: string, params: ApiParams = {}) => axios.get('/api/drift/findings/', {
    params: { ...params, run_uuid: runUuid },
  }),
}
