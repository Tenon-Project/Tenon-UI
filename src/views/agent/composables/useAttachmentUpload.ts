import { computed, ref } from 'vue'
import type { AxiosRequestConfig } from 'axios'
import http from '@/shared/api/http'
import i18n from '@/i18n'
import type { AttachmentItem } from '../types/session.ts'

export interface UploadItem extends AttachmentItem {
  progress: number
  status: 'ready' | 'uploading' | 'failed'
  error?: string
  file?: File
}

export interface AttachmentUploadOptions {
  id?: string
  sessionId?: string
  signal?: AbortSignal
  onProgress?: (item: UploadItem) => void
}

/**
 * @param apiBase 插件 API 前缀。
 * @param sessionId 当前会话标识；附件归属该会话的工作区。
 */
export function useAttachmentUpload(apiBase: string, sessionId: () => string = () => '') {
  const items = ref<UploadItem[]>([])
  const uploadAborters = new Map<string, () => void>()
  const cancelledUploads = new Set<string>()
  const isUploading = computed(() => items.value.some((item) => item.status === 'uploading'))
  const hasFailed = computed(() => items.value.some((item) => item.status === 'failed'))
  const artifactApiAvailable = ref(true)

  /**
   * 调用宿主 axios 并解包统一响应信封。
   *
   * @param path 相对接口前缀的路径。
   * @param options axios 请求配置（`method` / `data` 等）。
   * @returns 解包后的业务载荷。
   */
  async function requestJson<T>(path: string, options: AxiosRequestConfig = {}): Promise<T> {
    const response = await http.request<unknown>({
      ...options,
      url: `${String(apiBase || '').replace(/\/$/, '')}${path}`,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string> | undefined),
      },
    })
    const payload = response.data
    if (payload && typeof payload === 'object' && 'data' in payload) {
      return ((payload as { data?: T }).data ?? {}) as T
    }
    return (payload ?? {}) as T
  }

  function putFileToObjectStorage(
    uploadId: string,
    file: File,
    url: string,
    headers: Record<string, string>,
    onProgress: (progress: number) => void,
  ) {
    return new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      uploadAborters.set(uploadId, () => xhr.abort())
      xhr.open('PUT', url, true)
      xhr.timeout = 15 * 60 * 1000
      const effectiveHeaders = { ...headers }
      if (!Object.keys(effectiveHeaders).some((key) => key.toLowerCase() === 'content-type')) {
        effectiveHeaders['Content-Type'] = file.type || 'application/octet-stream'
      }
      Object.entries(effectiveHeaders).forEach(([key, value]) => {
        if (value !== undefined && value !== null) xhr.setRequestHeader(key, String(value))
      })
      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return
        onProgress(Math.min(95, Math.max(5, Math.round(5 + (event.loaded / event.total) * 90))))
      }
      xhr.onload = () => {
        uploadAborters.delete(uploadId)
        if (xhr.status >= 200 && xhr.status < 300) resolve()
        else reject(new Error(i18n.global.t('agent.assistantUi.attachmentStorageFailed', { status: xhr.status })))
      }
      xhr.onerror = () => {
        uploadAborters.delete(uploadId)
        reject(new Error(i18n.global.t('agent.assistantUi.attachmentFailed')))
      }
      xhr.onabort = () => {
        uploadAborters.delete(uploadId)
        reject(new Error(i18n.global.t('agent.assistantUi.attachmentCancelled')))
      }
      xhr.ontimeout = () => {
        uploadAborters.delete(uploadId)
        reject(new Error(i18n.global.t('agent.assistantUi.attachmentTimeout')))
      }
      xhr.send(file)
    })
  }

  function isCancelled(...ids: string[]) {
    return ids.some((id) => cancelledUploads.has(id))
  }

  async function upload(file: File, options: AttachmentUploadOptions = {}) {
    const tempId = options.id || `upload:${Date.now()}:${Math.random().toString(36).slice(2)}`
    const item: UploadItem = {
      artifact_id: tempId,
      name: file.name,
      mime_type: file.type || 'application/octet-stream',
      size: file.size,
      progress: 1,
      status: 'uploading',
      file,
    }
    items.value = [...items.value, item]
    let currentId = tempId
    const scope = options.sessionId ?? sessionId()
    const cancel = () => remove(currentId)
    options.signal?.addEventListener('abort', cancel, { once: true })
    /** 同步当前文件的可见状态，不影响其它并发上传。 */
    function update(patch: Partial<UploadItem>, fromId = currentId): void {
      updateItem(fromId, patch)
      const current = items.value.find((entry) => entry.artifact_id === (patch.artifact_id || currentId))
      if (current) options.onProgress?.({ ...current })
    }

    try {
      if (options.signal?.aborted) { cancel(); return undefined }
      options.onProgress?.({ ...item })
      const started = await requestJson<{
        artifact?: {
          artifact_id?: string
          file_name?: string
          content_type?: string
          size_bytes?: number
          version?: number
        }
        upload?: { url?: string; headers?: Record<string, string> }
      }>('/artifacts', {
        method: 'POST',
        signal: options.signal,
        data: {
          file_name: file.name,
          content_type: file.type || 'application/octet-stream',
          size_bytes: file.size,
          // 宿主对空幂等键直接拒绝；会话 id 决定文件归属哪个工作区。
          idempotency_key: `agent-core:artifact-upload:${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`,
          session_id: scope,
        },
      })
      if (isCancelled(tempId, currentId)) return undefined
      const artifactId = String(started.artifact?.artifact_id || '')
      const uploadUrl = String(started.upload?.url || '')
      const expectedVersion = Number(started.artifact?.version)
      if (!artifactId || !uploadUrl || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
        throw new Error(i18n.global.t('agent.assistantUi.attachmentInvalidResponse'))
      }
      moveUploadState(tempId, artifactId)
      currentId = artifactId
      update({
        artifact_id: artifactId,
        name: started.artifact?.file_name || file.name,
        mime_type: started.artifact?.content_type || file.type || 'application/octet-stream',
        size: Number(started.artifact?.size_bytes || file.size),
        progress: 5,
      }, tempId)
      await putFileToObjectStorage(artifactId, file, uploadUrl, started.upload?.headers || {}, (progress) => {
        if (!isCancelled(tempId, artifactId)) update({ progress })
      })
      if (isCancelled(tempId, artifactId)) return undefined
      update({ progress: 95 })
      const completed = await requestJson<{
        artifact_id?: string
        file_name?: string
        content_type?: string
        size_bytes?: number
      }>(`/artifacts/${encodeURIComponent(artifactId)}/complete`, {
        method: 'POST',
        signal: options.signal,
        data: { expected_version: expectedVersion },
      })
      if (isCancelled(tempId, artifactId)) return undefined
      const readyId = String(completed.artifact_id || artifactId)
      update({
        artifact_id: readyId,
        name: completed.file_name || started.artifact?.file_name || file.name,
        mime_type: completed.content_type || started.artifact?.content_type || file.type || 'application/octet-stream',
        size: Number(completed.size_bytes || started.artifact?.size_bytes || file.size),
        progress: 100,
        status: 'ready',
        error: '',
        file,
      })
      artifactApiAvailable.value = true
      return items.value.find((entry) => entry.artifact_id === readyId)
    } catch (error) {
      if (isCancelled(tempId, currentId)) return undefined
      const message = error instanceof Error ? error.message : i18n.global.t('agent.assistantUi.attachmentFailed')
      artifactApiAvailable.value = !/404|not found|未找到|暂未注册/i.test(message)
      update({ status: 'failed', error: message, progress: 0 })
      throw error
    } finally {
      options.signal?.removeEventListener('abort', cancel)
    }
  }

  function moveUploadState(fromId: string, toId: string) {
    const aborter = uploadAborters.get(fromId)
    if (aborter) {
      uploadAborters.delete(fromId)
      uploadAborters.set(toId, aborter)
    }
    if (cancelledUploads.has(fromId)) cancelledUploads.add(toId)
  }

  function updateItem(artifactId: string, patch: Partial<UploadItem>) {
    items.value = items.value.map((item) => item.artifact_id === artifactId ? { ...item, ...patch } : item)
  }

  function remove(artifactId: string) {
    cancelledUploads.add(artifactId)
    uploadAborters.get(artifactId)?.()
    uploadAborters.delete(artifactId)
    items.value = items.value.filter((item) => item.artifact_id !== artifactId)
  }

  async function retry(artifactId: string) {
    const item = items.value.find((entry) => entry.artifact_id === artifactId)
    if (!item?.file) return undefined
    remove(artifactId)
    return upload(item.file)
  }

  function clear() {
    for (const item of items.value) {
      uploadAborters.get(item.artifact_id)?.()
      uploadAborters.delete(item.artifact_id)
      cancelledUploads.add(item.artifact_id)
    }
    items.value = []
  }

  return {
    items,
    isUploading,
    hasFailed,
    artifactApiAvailable,
    upload,
    remove,
    retry,
    clear,
  }
}
