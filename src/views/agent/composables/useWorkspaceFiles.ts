/**
 * 会话临时文件（工作区）的读取与清理。
 *
 * 与工作区布局解耦：面板只负责展示，这份状态可以独立测试，
 * 也让 `AgentWorkspace` 少承担一类职责。
 */
import { ref, type Ref } from 'vue'

import type { AgentApiClient, WorkspaceFile } from '../types/api.ts'

export interface UseWorkspaceFilesOptions {
  /** 当前会话 ID；空表示没有会话。 */
  sessionId: () => string
  /** Agent API 客户端。 */
  api: AgentApiClient
  /** 失败提示文案解析器。 */
  translate: (key: string, fallback: string) => string
  /**
   * 展示提示（成功/失败）。
   *
   * 由调用方注入，避免本 composable 直接依赖宿主消息组件的具体形态。
   */
  notify: (text: string, type: 'success' | 'error' | 'warning' | 'info') => void
}

export interface UseWorkspaceFilesResult {
  /** 当前会话的文件列表。 */
  files: Ref<WorkspaceFile[]>
  /** 是否正在读取。 */
  loading: Ref<boolean>
  error: Ref<boolean>
  /** 是否有写操作进行中（删除/清空）。 */
  busy: Ref<boolean>
  /** 读取文件列表。 */
  load: () => Promise<void>
  /** 删除单个文件。 */
  removeFile: (artifactId: string) => Promise<void>
  /** 清空整个工作区。 */
  clear: () => Promise<void>
}

/**
 * 管理当前会话的临时文件。
 *
 * @param options 依赖注入。
 * @returns 文件列表、加载状态与操作方法。
 */
export function useWorkspaceFiles(options: UseWorkspaceFilesOptions): UseWorkspaceFilesResult {
  const files = ref<WorkspaceFile[]>([])
  const loading = ref(false)
  const error = ref(false)
  const busy = ref(false)
  let loadVersion = 0
  let loadedSession = ''

  async function load() {
    const sessionId = options.sessionId()
    const version = ++loadVersion
    error.value = false
    if (loadedSession !== sessionId) files.value = []
    loadedSession = sessionId
    if (!sessionId) {
      files.value = []
      loading.value = false
      return
    }
    loading.value = true
    try {
      const payload = await options.api.listWorkspace(sessionId)
      if (version !== loadVersion || options.sessionId() !== sessionId) return
      files.value = Array.isArray(payload.list) ? payload.list : []
    } catch {
      if (version === loadVersion && options.sessionId() === sessionId) error.value = true
    } finally {
      if (version === loadVersion) loading.value = false
    }
  }

  async function removeFile(artifactId: string) {
    if (!loadedSession || loadedSession !== options.sessionId() || busy.value) return
    const sessionId = loadedSession
    const file = files.value.find((item) => item.artifact_id === artifactId)
    if (!file) return
    busy.value = true
    try {
      await options.api.deleteWorkspaceFile(artifactId, Number(file.version || 1))
      if (loadedSession === sessionId && options.sessionId() === sessionId) files.value = files.value.filter((item) => item.artifact_id !== artifactId)
    } catch {
      options.notify(options.translate('agent.workspace.contextPanel.removeFailed', '移除文件失败，请重试'), 'error')
    } finally {
      busy.value = false
    }
  }

  async function clear() {
    const sessionId = options.sessionId()
    if (!sessionId || sessionId !== loadedSession || busy.value) return
    busy.value = true
    try {
      await options.api.clearWorkspace(sessionId)
      if (loadedSession === sessionId && options.sessionId() === sessionId) files.value = []
    } catch {
      options.notify(options.translate('agent.workspace.contextPanel.clearFailed', '清空文件失败，请重试'), 'error')
    } finally {
      busy.value = false
    }
  }

  return { files, loading, error, busy, load, removeFile, clear }
}
