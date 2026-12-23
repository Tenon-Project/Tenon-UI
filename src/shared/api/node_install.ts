import axios from "@/shared/api/http"
import { apiNodesPath } from "@/shared/api/paths"

export type NodeInstallAction = "install" | "reinstall" | "uninstall"
export type NodeInstallAuthMethod = "password" | "private_key"

export interface NodeInstallSshPayload {
  host: string
  port?: number
  username?: string
  auth_method: NodeInstallAuthMethod | "1" | "2"
  password?: string
  private_key?: string
  passphrase?: string
}

export interface NodeInstallStartPayload {
  action?: NodeInstallAction | "1" | "2" | "3"
  code: string
  allow_unknown_host?: boolean
  enable_docker?: boolean
  auto_elevate_root?: boolean
  provision_ssh_key?: boolean
  use_saved_credential?: boolean
  save_credential?: boolean
  sudo_password?: string
  ssh?: NodeInstallSshPayload
}

export interface NodeInstallCredentialSavePayload {
  code: string
  ssh: NodeInstallSshPayload
  allow_unknown_host?: boolean
  verify_before_save?: boolean
}

export interface NodeInstallCredentialTestPayload {
  use_saved_credential?: boolean
  allow_unknown_host?: boolean
  ssh?: NodeInstallSshPayload
}

export interface NodeInstallSudoPasswordPayload {
  password: string
  code?: string
}

export interface NodeInstallTaskLog {
  sequence?: number
  step?: string
  level?: string
  message?: string
  progress_current?: number
  progress_total?: number
  created_at?: string
}

export interface NodeInstallTaskItem {
  task_id?: string
  node_uuid?: string
  node_name?: string
  action?: number
  status?: number
  needs_sudo_password?: boolean
  allow_unknown_host?: boolean
  use_saved_credential?: boolean
  enable_docker?: boolean
  auto_elevate_root?: boolean
  provision_ssh_key?: boolean
  target_host?: string
  target_arch?: string
  target_os?: string
  error_message?: string
  worker_task_id?: string
  started_at?: string | null
  finished_at?: string | null
  created_at?: string | null
  log?: NodeInstallTaskLog | null
  logs?: NodeInstallTaskLog[]
  progress?: {
    current?: number
    total?: number
  } | null
  [key: string]: unknown
}

export interface NodeInstallTaskDetail extends NodeInstallTaskItem {
  logs?: NodeInstallTaskLog[]
}

export interface NodeInstallCredentialSnapshot {
  exists?: boolean
  host?: string
  port?: number
  username?: string
  auth_method?: number
  host_key_sha256?: string
  updated_at?: string | null
}

export interface NodeInstallTaskListParams {
  page?: number
  pageSize?: number
}

export interface NodeBatchInstallNodeItem {
  node_name: string
  description?: string
  node_tags?: string[]
  node_group?: number | null
  ssh: NodeInstallSshPayload
  allow_unknown_host?: boolean
  save_credential?: boolean
  enable_docker?: boolean
  auto_elevate_root?: boolean
  provision_ssh_key?: boolean
}

export interface NodeBatchInstallPayload {
  code: string
  nodes: NodeBatchInstallNodeItem[]
  python_version?: string
}

export interface NodeBatchInstallTaskResult {
  node_name: string
  node_uuid: string
  task_id: string
  status: string
  error: string
}

export interface NodeBatchInstallResponse {
  batch_id: string
  tasks: NodeBatchInstallTaskResult[]
}

export const batchNodeInstallApi = (payload: NodeBatchInstallPayload) => {
  return axios.post(apiNodesPath('/install/batch'), payload)
}

const nodeInstallPath = (nodeUuid: string, suffix = ""): string => (
  apiNodesPath(`/${encodeURIComponent(nodeUuid)}/install${suffix}`)
)

export const startNodeInstallApi = (nodeUuid: string, payload: NodeInstallStartPayload) => {
  return axios.post(nodeInstallPath(nodeUuid), payload)
}

export const cancelNodeInstallApi = (nodeUuid: string, taskId: string) => {
  return axios.post(nodeInstallPath(nodeUuid, "/cancel"), { task_id: taskId })
}

export const submitNodeInstallSudoPasswordApi = (
  nodeUuid: string,
  taskId: string,
  payload: NodeInstallSudoPasswordPayload,
) => {
  return axios.post(
    apiNodesPath(`/${encodeURIComponent(nodeUuid)}/install/tasks/${encodeURIComponent(taskId)}/sudo-password`),
    payload,
  )
}

export const listNodeInstallTasksApi = (nodeUuid: string, params: NodeInstallTaskListParams = {}) => {
  return axios.get(nodeInstallPath(nodeUuid, "/tasks"), { params })
}

export const getNodeInstallTaskApi = (nodeUuid: string, taskId: string) => {
  return axios.get(apiNodesPath(`/${encodeURIComponent(nodeUuid)}/install/tasks/${encodeURIComponent(taskId)}`))
}

export const getNodeInstallCredentialApi = (nodeUuid: string) => {
  return axios.get(nodeInstallPath(nodeUuid, "/credential"))
}

export const saveNodeInstallCredentialApi = (
  nodeUuid: string,
  payload: NodeInstallCredentialSavePayload,
) => {
  return axios.put(nodeInstallPath(nodeUuid, "/credential"), payload)
}

export const testNodeInstallCredentialApi = (
  nodeUuid: string,
  payload: NodeInstallCredentialTestPayload = { use_saved_credential: true },
) => {
  return axios.post(nodeInstallPath(nodeUuid, "/credential/test"), payload)
}

export const deleteNodeInstallCredentialApi = (nodeUuid: string, code: string) => {
  return axios.delete(nodeInstallPath(nodeUuid, "/credential"), {
    data: { code },
  })
}

export default {
  startNodeInstallApi,
  cancelNodeInstallApi,
  submitNodeInstallSudoPasswordApi,
  listNodeInstallTasksApi,
  getNodeInstallTaskApi,
  getNodeInstallCredentialApi,
  saveNodeInstallCredentialApi,
  testNodeInstallCredentialApi,
  deleteNodeInstallCredentialApi,
  batchNodeInstallApi,
}
