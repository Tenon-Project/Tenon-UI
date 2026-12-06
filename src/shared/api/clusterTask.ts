import axios from '@/shared/api/http'
import { apiGroupTasksPath } from "@/shared/api/paths"
import { browserDateTimeInputToApi } from '@/shared/time/datetime'
import type { ClusterTaskQueryParams, ClusterTaskEnableDisablePayload, SaveClusterTaskPayload } from "@/types/cluster"

export const getListApi = (params: ClusterTaskQueryParams) => {
  return axios.get(apiGroupTasksPath('/'), {params})
}

export const enableDisableApi = (data: ClusterTaskEnableDisablePayload) => {
  return axios.post(apiGroupTasksPath(`/${data.uuid}/enable`), data)
}

export const deleteByUuidApi = (uuid: string) => {
  return axios.delete(apiGroupTasksPath(`/${uuid}`))
}

export const getDetailApi = (uuid: string) => {
  return axios.get(apiGroupTasksPath(`/${uuid}/detail`))
}

export const getByUUIDApi = (uuid: string) => {
  return axios.get(apiGroupTasksPath(`/${uuid}`))
}

export const verifyCommandApi = (command: string) => {
  return axios.post(apiGroupTasksPath('/command-legal'), {command})
}

const toSaveClusterTaskPayload = (data: SaveClusterTaskPayload): SaveClusterTaskPayload => {
  const {
    uuid,
    taskName,
    group,
    execCount,
    execType,
    command,
    execPath,
    enable,
    execTime,
    execInterval,
    execCycle,
  } = data
  const normalizedExecTime = execType === 'date-time'
    ? browserDateTimeInputToApi(execTime) || execTime
    : execTime
  return {
    uuid,
    taskName,
    group,
    execCount,
    execType,
    command,
    execPath,
    enable,
    execTime: normalizedExecTime,
    execInterval,
    execCycle,
  }
}

export const saveClusterTaskApi = (data: SaveClusterTaskPayload) => {
  const payload = toSaveClusterTaskPayload(data)
  return data.uuid
    ? axios.put(apiGroupTasksPath(`/${data.uuid}`), payload)
    : axios.post(apiGroupTasksPath(), payload)
}
