import axios from '@/shared/api/http'

export const getNodeOverviewApi = () => {
  return axios.get('/api/dashboard/overview')
}

export const getNodeListApi = () => {
  return axios.get('/api/dashboard/nodes')
}

export const getStatisticsApi = () => {
  return axios.get("/api/dashboard/statistics")
}

export const getQuickStatsApi = () => {
  return axios.get('/api/dashboard/quick-stats')
}

export const getDashboardTasksApi = (params: Record<string, unknown> = {}) => {
  return axios.get('/api/dashboard/tasks', { params })
}

export const getDashboardConfigsApi = () => {
  return axios.get('/api/dashboard/configs')
}

export const createDashboardConfigApi = (name: string) => {
  return axios.post('/api/dashboard/configs', { name })
}

export const updateDashboardConfigApi = (configId: string, payload: Record<string, unknown>) => {
  return axios.put(`/api/dashboard/configs/${configId}`, payload)
}

export const deleteDashboardConfigApi = (configId: string) => {
  return axios.delete(`/api/dashboard/configs/${configId}`)
}

export const activateDashboardConfigApi = (configId: string) => {
  return axios.post(`/api/dashboard/configs/${configId}/activate`)
}

export const getDashboardDataApi = (
  configId: string | null = null,
  requestConfig: Record<string, unknown> = {},
) => {
  if (configId) {
    return axios.get(`/api/dashboard/configs/${configId}/data`, requestConfig)
  }
  return axios.get('/api/dashboard/data', requestConfig)
}
