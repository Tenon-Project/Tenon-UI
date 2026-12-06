import { computed, shallowRef } from 'vue'
import type { AttachmentAdapter, PendingAttachmentStatus } from '@assistant-ui/core'
import type { AttachmentUploadOptions, UploadItem } from '@/views/agent/composables/useAttachmentUpload'

interface UploadService {
  upload: (file: File, options?: AttachmentUploadOptions) => Promise<UploadItem | undefined>
  remove: (id: string) => void
}
interface UploadOperation {
  controller: AbortController
  state: PendingAttachmentStatus
  artifact?: UploadItem
  uploadId?: string
  sessionId?: string
}

/** 在官方附件生命周期内上传文件，并保留稳定的草稿附件标识。 */
export function createAttachmentAdapter(upload: UploadService, ensureSession: () => Promise<string>, currentSession: () => string, text: (key: string) => string) {
  const operations = new Map<string, UploadOperation>()
  const blocked = shallowRef(false)
  /** 汇总未就绪状态，上传和失败时保留草稿而不发出消息。 */
  function syncBlocked(): void { blocked.value = [...operations.values()].some((entry) => entry.state.type !== 'requires-action') }
  const adapter: AttachmentAdapter = {
    accept: '*',
    async *add({ file }) {
      const id = crypto.randomUUID()
      const operation: UploadOperation = { controller: new AbortController(), state: { type: 'running', reason: 'uploading', progress: 0 } }
      operations.set(id, operation)
      syncBlocked()
      const attachment = { id, type: file.type.startsWith('image/') ? 'image' : 'file', name: file.name, contentType: file.type || 'application/octet-stream', file }
      yield { ...attachment, status: operation.state }
      if (operation.controller.signal.aborted) return
      const updates: PendingAttachmentStatus[] = []
      let notify: (() => void) | undefined
      let settled = false
      /** 取消时立即释放进度流，不等待会话创建或网络响应。 */
      function cancelled(): void { settled = true; notify?.(); notify = undefined }
      operation.controller.signal.addEventListener('abort', cancelled, { once: true })
      /** 将传输进度唤醒为官方附件状态更新。 */
      function publish(state: PendingAttachmentStatus): void {
        if (operation.controller.signal.aborted) return
        operation.state = state
        syncBlocked()
        updates.push(state)
        notify?.()
        notify = undefined
      }
      const task = (async () => {
        try {
          const sessionId = await ensureSession()
          if (operation.controller.signal.aborted) return
          if (currentSession() !== sessionId) throw new Error(text('agent.assistantUi.attachmentCancelled'))
          operation.sessionId = sessionId
          const item = await upload.upload(file, { id, sessionId, signal: operation.controller.signal, onProgress: (value) => {
            operation.uploadId = value.artifact_id
            if (value.status !== 'failed') publish({ type: 'running', reason: 'uploading', progress: value.progress / 100 })
          } })
          if (operation.controller.signal.aborted) return
          if (!item) throw new Error(text('agent.assistantUi.attachmentCancelled'))
          if (currentSession() !== sessionId) throw new Error(text('agent.assistantUi.attachmentCancelled'))
          operation.artifact = item
          publish({ type: 'requires-action', reason: 'composer-send' })
        } catch (error) {
          publish({ type: 'incomplete', reason: 'error', message: error instanceof Error ? error.message : text('agent.workspace.composer.attachmentUnavailable') })
        } finally { settled = true; notify?.(); notify = undefined }
      })()
      try {
        while (!settled || updates.length) {
          const status = updates.shift()
          if (status) yield { ...attachment, ...(operation.artifact ? { name: operation.artifact.name, contentType: operation.artifact.mime_type } : {}), status }
          else await new Promise<void>((resolve) => { notify = resolve })
        }
        if (!operation.controller.signal.aborted) await task
      } finally {
        operation.controller.signal.removeEventListener('abort', cancelled)
        if (!settled) operation.controller.abort()
      }
    },
    async send(attachment, options) {
      if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      const operation = operations.get(attachment.id)
      if (!operation?.artifact || operation.state.type !== 'requires-action') throw new Error(text('agent.workspace.composer.attachmentUnavailable'))
      if (operation.sessionId !== currentSession()) throw new Error(text('agent.assistantUi.attachmentCancelled'))
      const item = operation.artifact
      operations.delete(attachment.id)
      upload.remove(item.artifact_id)
      syncBlocked()
      return { ...attachment, id: item.artifact_id, contentType: item.mime_type, name: item.name, status: { type: 'complete' }, content: [] }
    },
    async remove(attachment) {
      const operation = operations.get(attachment.id)
      operation?.controller.abort()
      upload.remove(operation?.artifact?.artifact_id || operation?.uploadId || attachment.id)
      operations.delete(attachment.id)
      syncBlocked()
    },
  }
  /** 会话切换或卸载后取消当前草稿的全部传输。 */
  function clear(): void {
    for (const [id, operation] of operations) {
      operation.controller.abort()
      upload.remove(operation.artifact?.artifact_id || operation.uploadId || id)
    }
    operations.clear()
    syncBlocked()
  }
  return { adapter, blocked: computed(() => blocked.value), clear }
}
