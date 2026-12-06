import axios from "@/shared/api/http";
import type { EditSettingPayload, ScreenConfig } from "@/types/settings";
import type { ScreenLayout } from "@/scripts/screen/screenLayout";

export interface PluginSettingUiAction {
  kind: 'test' | 'fetch_options'
  label?: string
  path?: string
  url?: string
  fields?: string[]
  payload?: Record<string, unknown>
  placement?: 'append' | 'inline' | 'header'
  icon?: string
  color?: string
  variant?: string
  success_message?: string
  error_message?: string
}

export interface PluginSettingsActionPayload {
  [key: string]: unknown
}

export const getSettingApi = () => {
  return axios.get('/api/settings/')
}

export const getSettingSchemaApi = () => {
  return axios.get('/api/settings/schema')
}

export const editSettingApi = (data: EditSettingPayload) => {
  return axios.put('/api/settings/', data)
}

export const runPluginSettingsActionApi = (pluginId: string, path: string, data: PluginSettingsActionPayload = {}) => {
  const normalizedPath = path.trim()
  if (normalizedPath.startsWith('/api/')) {
    return axios.post(normalizedPath, data)
  }
  if (normalizedPath.startsWith('api/')) {
    return axios.post(`/${normalizedPath}`, data)
  }
  return axios.post(`/api/plugins/${pluginId}/${normalizedPath.replace(/^\/+/, '')}`, data)
}

export const getServerConfigApi = () => {
  return axios.get("/api/settings/server-config")
}

export const getScreenConfigApi = () => {
  return axios.get('/api/screen/config')
}

export const saveScreenConfigApi = (layout: ScreenConfig | ScreenLayout) => {
  return axios.put('/api/screen/config/save', { layout })
}

export function checkEnvironment() {
  return axios.get('/api/settings/environment/check')
}

export function installEnvironment(component: string) {
  return axios.post('/api/settings/environment/install', { component })
}

export function getInstallStatus(taskId: string) {
  return axios.get(`/api/settings/environment/install-status/${taskId}`)
}
