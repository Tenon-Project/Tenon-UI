import axios from "@/shared/api/http";
import { tokenStorage } from "@/shared/auth/tokenStorage";
import { apiFilesPath } from "@/shared/api/paths";

type FileSendUploadedFile = {
  file_name?: string
  name?: string
  rel_path?: string
  path?: string
  hash: string
  size?: number
  file_size?: number
  mode?: string
  [key: string]: unknown
}

function normalizeTaskFiles(files: FileSendUploadedFile[]) {
  return files.map((file) => {
    const fileName = file.file_name || file.name || file.rel_path || file.path
    const relPath = file.rel_path || file.path || fileName
    return {
      file_name: fileName,
      rel_path: relPath,
      hash: file.hash,
      size: file.size ?? file.file_size ?? 0,
      mode: file.mode || '0644',
    }
  })
}

function create_file_send_task(group_id: string | number, receive_directory: string, files: FileSendUploadedFile[]) {
  return axios.post(apiFilesPath('/tasks-v2'), {
    group_id,
    receive_directory,
    files: normalizeTaskFiles(files),
  })
}

function create_legacy_file_send_task(group_id: string | number, receive_directory: string, files: FileSendUploadedFile[]) {
  return axios.post(apiFilesPath('/tasks'), {
    group_id: group_id,
    receive_directory: receive_directory,
    files: files
  })
}

function get_file_send_task_list(page = 1, pageSize = 20) {
  return axios.get(apiFilesPath('/tasks-v2'), {
    params: {
      page: page,
      pageSize,
    }
  })
}

function get_legacy_file_send_task_list(page = 1, pageSize = 20) {
  return axios.get(apiFilesPath('/tasks'), {
    params: {
      page: page,
      pageSize,
    }
  })
}

function get_file_send_task_info(uuid: string) {
  return axios.get(apiFilesPath(`/tasks-v2/${uuid}`))
}

function get_legacy_file_send_task_info(uuid: string) {
  return axios.get(apiFilesPath(`/tasks/${uuid}`))
}

function open_file_send_progress_stream(uuid: string, signal?: AbortSignal) {
  const token = tokenStorage.getAccess()
  const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {}
  return fetch(apiFilesPath(`/tasks-v2/${uuid}/progress`), {
    headers,
    signal,
  })
}

function open_legacy_file_send_progress_stream(uuid: string, signal?: AbortSignal) {
  const token = tokenStorage.getAccess()
  const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {}
  return fetch(apiFilesPath(`/tasks/${uuid}/progress`), {
    headers,
    signal,
  })
}

function retry_failed(taskId: string) {
  return axios.post(apiFilesPath(`/tasks-v2/${taskId}/retry-failed`))
}

function retry_failed_v1(taskId: string) {
  return axios.post(apiFilesPath(`/tasks/${taskId}/retry-failed`))
}

export default {
  create_file_send_task,
  create_legacy_file_send_task,
  get_file_send_task_list,
  get_legacy_file_send_task_list,
  get_file_send_task_info,
  get_legacy_file_send_task_info,
  open_file_send_progress_stream,
  open_legacy_file_send_progress_stream,
  retry_failed,
  retry_failed_v1
}
