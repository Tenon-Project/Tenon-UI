import axios from '@/shared/api/http'

type ApiParams = Record<string, unknown>
type ApiPayload = Record<string, unknown>

const paramsConfig = (params?: ApiParams) => (params ? { params } : undefined)

export const playbookApi = {
  getTemplates: (params?: ApiParams) => {
    const config = paramsConfig(params)
    return config ? axios.get('/api/playbook/templates/', config) : axios.get('/api/playbook/templates/')
  },
  createTemplate: (data: ApiPayload) => axios.post('/api/playbook/templates/', data),
  getTemplate: (uuid: string) => axios.get(`/api/playbook/templates/${uuid}`),
  updateTemplate: (uuid: string, data: ApiPayload) => axios.put(`/api/playbook/templates/${uuid}`, data),
  deleteTemplate: (uuid: string) => axios.delete(`/api/playbook/templates/${uuid}`),
  getPlaybooks: (params?: ApiParams) => {
    const config = paramsConfig(params)
    return config ? axios.get('/api/playbook/', config) : axios.get('/api/playbook/')
  },
  createPlaybook: (data: ApiPayload) => axios.post('/api/playbook/', data),
  getPlaybook: (uuid: string) => axios.get(`/api/playbook/${uuid}`),
  updatePlaybook: (uuid: string, data: ApiPayload) => axios.put(`/api/playbook/${uuid}`, data),
  deletePlaybook: (uuid: string) => axios.delete(`/api/playbook/${uuid}`),
  runPlaybook: (uuid: string, data: ApiPayload) => axios.post(`/api/playbook/${uuid}/run`, data),
  getRun: (uuid: string) => axios.get(`/api/playbook/runs/${uuid}`),
}
