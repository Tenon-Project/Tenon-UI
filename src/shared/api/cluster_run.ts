import axios from '@/shared/api/http'
import {saveAs} from 'file-saver'
import type { ClusterTaskQueryParams, RunCommandPayload } from "@/types/cluster"
import { apiExecutePath } from '@/shared/api/paths'

export const getListApi = (params: ClusterTaskQueryParams) => {
  return axios.get(apiExecutePath('/'), {params})
}

export const createApi = (data: RunCommandPayload) => {
  return axios.post(apiExecutePath('/'), data)
}

export const getNodeResultListByUUIDApi = (uuid: string, signal?: AbortSignal) => {
  return axios.get(apiExecutePath(`/${encodeURIComponent(uuid)}/results`), signal ? { signal } : undefined)
}

export const getCommandInfoApi = (uuid: string) => {
  return axios.get(apiExecutePath(`/${encodeURIComponent(uuid)}`))
}

export const getProgressApi = (uuid: string, signal?: AbortSignal) => {
  return axios.get(apiExecutePath(`/${encodeURIComponent(uuid)}/progress`), signal ? { signal } : undefined)
}

export const getResultByResultUUIDApi = (uuid: string) => {
  return axios.get(apiExecutePath(`/${encodeURIComponent(uuid)}/result`))
}

export const deleteApi = (uuid: string, code = '') => {
  return axios.delete(apiExecutePath(`/${encodeURIComponent(uuid)}`), {params: {code}})
}

export const downloadResultApi = (uuid: string) => {
  return axios.get(apiExecutePath(`/${encodeURIComponent(uuid)}/download`), {responseType: 'blob'}).then((res) => {
    saveAs(res.data, `${uuid}.txt`)
  })
}

export const retryFailedApi = (
  uuid: string,
  guardReceipt = '',
  asyncGuard = false,
) => {
  return axios.post(
    apiExecutePath(`/${encodeURIComponent(uuid)}/retry-failed`),
    undefined,
    {
      headers: {
        ...(guardReceipt ? { 'X-Guard-Receipt': guardReceipt } : {}),
        ...(asyncGuard ? { 'X-Guard-Async': '1' } : {}),
      },
    },
  )
}

export const abortExecutionApi = (uuid: string, reason = '') => {
  const payload = reason ? { reason } : {}
  return axios.post(apiExecutePath(`/${encodeURIComponent(uuid)}/abort`), payload)
}
