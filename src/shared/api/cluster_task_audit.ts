import axiosplus from "@/shared/api/http";
import { apiGroupTasksPath } from "@/shared/api/paths";
import type { ClusterTaskAuditQueryParams } from "@/types/cluster"

export const getTaskNameListApi = () => {
  return axiosplus.get(apiGroupTasksPath('/names'))
}

export const getTaskResultDetailApi = (params: ClusterTaskAuditQueryParams) => {
  return axiosplus.get(apiGroupTasksPath('/results/detail'), {params})
}

export const getTaskChildrenApi = (childType: 'nodes' | 'results', params: ClusterTaskAuditQueryParams) => {
  return axiosplus.get(apiGroupTasksPath(`/${childType}`), {params})
}
