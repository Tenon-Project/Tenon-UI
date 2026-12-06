import axios from '@/shared/api/http'
import type { SetDependenciesPayload } from "@/types/cluster"
import type { GroupRuleData } from "@/types/api"

export const groupTaskV2Api = {
  getTrend: (taskUuid: string, days = 7) => axios.get(`/api/group-tasks/${taskUuid}/trend?days=${days}`),
  getBatchDiff: (batchId: string) => axios.get(`/api/group-tasks/batches/${batchId}/diff`),
  getDependencies: (taskUuid: string) => axios.get(`/api/group-tasks/${taskUuid}/dependencies`),
  setDependencies: (taskUuid: string, data: SetDependenciesPayload) => axios.put(`/api/group-tasks/${taskUuid}/dependencies`, data),
  getDag: (taskUuid: string) => axios.get(`/api/group-tasks/${taskUuid}/dag`),
  getGroupRule: (groupId: string | number) => axios.get(`/api/groups/${groupId}/rule`),
  setGroupRule: (groupId: string | number, data: GroupRuleData) => axios.put(`/api/groups/${groupId}/rule`, data),
  getResolvedNodes: (groupId: string | number) => axios.get(`/api/groups/${groupId}/resolved-nodes`),
}
