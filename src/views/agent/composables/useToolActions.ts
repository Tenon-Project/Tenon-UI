/**
 * 工具卡按钮动作的执行。
 *
 * 工具卡会发出四类动作：
 * - 审批（approve / reject / cancel）
 * - 复制（纯前端剪贴板）
 * - 结构化后端动作（重试、查任务结果、停止/移除后台任务、查节点异步入参）
 * - 路由跳转（打开节点控制页、命令结果页等）
 *
 * 这里收的是「从动作到后端调用」的转换与错误提示；DOM 相关动作
 * （帮助锚点高亮）留在工作区组件里，因为它要看真实页面结构。
 */
import { computed, ref, type Ref } from 'vue'

import { isRecord } from '@/components/agent/toolCards/toolCardUtils.ts'
import type { AgentApiClient, AgentToolActionResult } from '../types/api.ts'
import type { ApprovalRequestEvent, ToolCallEvent, ToolCardAction } from '../types/events.ts'

/** 结构化动作的种类。 */
export type StructuredActionKind =
  | 'retry'
  | 'query-node-result'
  | 'stop-task'
  | 'inspect-task'
  | 'remove-task'

/**
 * 本 composable 需要的工作区状态与能力。
 *
 * 只声明用到的那几项，避免耦合整个 store 的类型。
 */
export interface ToolActionWorkspace {
  /** 当前会话 ID。 */
  readonly activeSessionId: string | null
  /** 待审批请求。 */
  readonly pendingApprovals: ApprovalRequestEvent[]
  /** 重新拉取当前会话消息。 */
  loadMessages: (api: AgentApiClient, sessionId: string) => Promise<void>
  /** 发送审批决定。`options` 可携带免重复验证窗口与会话记忆标记。 */
  sendConfirmation: (
    approvalId: string,
    callId: string,
    approved: boolean,
    otpCode?: string,
    options?: { trustSeconds?: number; remember?: boolean },
  ) => void
}

export interface UseToolActionsOptions {
  api: AgentApiClient
  workspace: ToolActionWorkspace
  /** 通知（成功/失败/警告）。 */
  notify: (text: string, type: 'success' | 'error' | 'warning' | 'info') => void
  /** 从动作或事件里读文本。 */
  readActionText: (action: ToolCardAction, key: string) => string
  /** 从事件里读文本。 */
  readEventText: (event: ToolCallEvent, key: string) => string
  /** 从事件结果里读嵌套文本。 */
  readNestedResultText: (event: ToolCallEvent, path: string[]) => string
  /** 从事件/动作里推导后台任务 ID。 */
  readTaskId: (event: ToolCallEvent, action: ToolCardAction) => string
  /** 停止当前生成（无任务 ID 时的兜底）。 */
  stopGeneration: () => void
  /** 解析动作对应的前端路由。 */
  resolveRoute: (event: ToolCallEvent, action: ToolCardAction) => { route?: Record<string, unknown>; errorKey?: string }
  /** 执行路由跳转。 */
  navigate: (route: Record<string, unknown>) => void
  /** 文案。 */
  texts: {
    noApproval: string
    nothingToCopy: string
    copied: string
    copyFailed: string
    retryDone: string
    stopRequested: string
    stopTaskRequested: string
    missingTaskIdInspect: string
    taskInspected: string
    missingTaskIdRemove: string
    taskRemoved: string
    missingRequestId: string
    nodeResultQueried: string
    actionFailed: string
    noRoute: string
    noRouteGeneric: string
    /** 工作区产物下载已开始。 */
    downloadStarted: string
    /** 工作区产物没有可用的下载链接。 */
    downloadUnavailable: string
  }
}

export interface UseToolActionsResult {
  /** 正在查看的后台任务详情。 */
  inspectedTask: Ref<AgentToolActionResult | null>
  /** 是否有任务详情。 */
  hasInspectedTask: Ref<boolean>
  /** 处理一次工具卡动作。 */
  handleToolAction: (payload: { event: ToolCallEvent; action?: ToolCardAction }) => void
  /** 审批确认（供 ApprovalCard 直接调用）。 */
  confirm: (event: ToolCallEvent, action: ToolCardAction, approved: boolean) => void
  /** 清空任务详情。 */
  clearInspectedTask: () => void
}

/**
 * 创建工具动作处理器。
 *
 * @param options 依赖注入。
 * @returns 动作入口与任务详情状态。
 */
export function useToolActions(options: UseToolActionsOptions): UseToolActionsResult {
  const inspectedTask = ref<AgentToolActionResult | null>(null)
  const hasInspectedTask = computed(() => Boolean(inspectedTask.value?.task_id))

  async function runStructured(payload: {
    action: StructuredActionKind
    toolName?: string
    args?: Record<string, unknown>
    requestId?: string
    taskId?: string
    successMessage: string
    reloadMessages?: boolean
    notifySuccess?: boolean
  }): Promise<AgentToolActionResult | null> {
    const sessionId = options.workspace.activeSessionId
    if (!sessionId) return null
    try {
      const result = await options.api.runToolAction({
        session_id: sessionId,
        action: payload.action,
        tool_name: payload.toolName || '',
        args: payload.args || {},
        request_id: payload.requestId || '',
        task_id: payload.taskId || '',
      })
      if (result.error) {
        options.notify(result.error, 'error')
        return null
      }
      if (payload.reloadMessages !== false) await options.workspace.loadMessages(options.api, sessionId)
      if (payload.notifySuccess !== false) options.notify(payload.successMessage, 'success')
      return result
    } catch (error) {
      options.notify(
        error instanceof Error ? error.message : options.texts.actionFailed,
        'error',
      )
      return null
    }
  }

  function confirm(event: ToolCallEvent, action: ToolCardAction, approved: boolean) {
    const approval = options.workspace.pendingApprovals.find(
      (item: ApprovalRequestEvent) => item.toolCallId === event.toolCallId,
    )
    if (!approval) {
      options.notify(options.texts.noApproval, 'warning')
      return
    }
    options.workspace.sendConfirmation(
      approval.approvalId,
      approval.toolCallId,
      approved,
      options.readActionText(action, 'otpCode'),
    )
  }

  async function copy(action: ToolCardAction) {
    const text = options.readActionText(action, 'text')
    if (!text) {
      options.notify(options.texts.nothingToCopy, 'warning')
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      options.notify(options.texts.copied, 'success')
    } catch {
      options.notify(options.texts.copyFailed, 'error')
    }
  }

  async function retry(event: ToolCallEvent) {
    await runStructured({
      action: 'retry',
      toolName: String(event.toolName || ''),
      args: event.args,
      successMessage: options.texts.retryDone,
    })
  }

  async function stopTask(event: ToolCallEvent, action: ToolCardAction) {
    const taskId = options.readTaskId(event, action)
    if (!taskId) {
      options.stopGeneration()
      options.notify(options.texts.stopRequested, 'warning')
      return
    }
    await runStructured({
      action: 'stop-task',
      taskId,
      successMessage: options.texts.stopTaskRequested,
      reloadMessages: false,
    })
  }

  async function inspectTask(event: ToolCallEvent, action: ToolCardAction): Promise<AgentToolActionResult | null> {
    const taskId = options.readTaskId(event, action)
    if (!taskId) {
      options.notify(options.texts.missingTaskIdInspect, 'warning')
      return null
    }
    const result = await runStructured({
      action: 'inspect-task',
      taskId,
      successMessage: options.texts.taskInspected,
      reloadMessages: false,
      notifySuccess: false,
    })
    if (!result) return null
    inspectedTask.value = result
    options.notify(options.texts.taskInspected, 'success')
    return result
  }

  async function removeTask(event: ToolCallEvent, action: ToolCardAction) {
    const taskId = options.readTaskId(event, action)
    if (!taskId) {
      options.notify(options.texts.missingTaskIdRemove, 'warning')
      return
    }
    const result = await runStructured({
      action: 'remove-task',
      taskId,
      successMessage: options.texts.taskRemoved,
      reloadMessages: false,
    })
    if (result && inspectedTask.value?.task_id === taskId) inspectedTask.value = null
  }

  async function queryNodeResult(event: ToolCallEvent, action: ToolCardAction) {
    const requestId = options.readActionText(action, 'requestId')
      || options.readActionText(action, 'request_id')
      || options.readEventText(event, 'request_id')
      || options.readNestedResultText(event, ['request_id'])
    if (!requestId) {
      options.notify(options.texts.missingRequestId, 'warning')
      return
    }
    await runStructured({
      action: 'query-node-result',
      toolName: 'get_node_operation_result',
      args: { request_id: requestId },
      requestId,
      successMessage: options.texts.nodeResultQueried,
    })
  }

  function openRoute(event: ToolCallEvent, action: ToolCardAction) {
    const resolved = options.resolveRoute(event, action)
    if (resolved.errorKey) {
      options.notify(resolved.errorKey, 'warning')
      return
    }
    if (!resolved.route) {
      options.notify(
        action.label
          ? options.texts.noRoute.replace('{label}', action.label)
          : options.texts.noRouteGeneric,
        'warning',
      )
      return
    }
    options.navigate(resolved.route)
  }

  /**
   * 下载会话工作区产物。
   *
   * 卡片结果里的预签名链接只有 15 分钟有效期；点击时若有 artifact_id 就先
   * 换一条新链接（失败回退到结果里自带的那条），再交给浏览器下载。
   * 客户端直连对象存储取件，Django 不做文件中转。
   */
  async function downloadWorkspaceArtifact(action: ToolCardAction) {
    const data = isRecord(action.data) ? action.data : {}
    const artifactId = String(data.artifact_id || '')
    const fallbackUrl = String(data.url || '')
    if (!artifactId && !fallbackUrl) {
      options.notify(options.texts.downloadUnavailable, 'warning')
      return
    }
    let url = fallbackUrl
    if (artifactId) {
      try {
        const detail = await options.api.fetchArtifact(artifactId)
        url = String(detail.download_url || '') || fallbackUrl
      } catch {
        // 换新链接失败不阻断下载：结果里自带的链接在有效期内仍然可用。
      }
    }
    if (!url) {
      options.notify(options.texts.downloadUnavailable, 'warning')
      return
    }
    try {
      // 预签名 URL 是跨域的对象存储地址，download 属性不生效；用新标签页
      // 让浏览器按 Content-Type 自行处理（下载或预览）。
      window.open(url, '_blank', 'noopener')
      options.notify(options.texts.downloadStarted, 'success')
    } catch {
      options.notify(options.texts.actionFailed, 'error')
    }
  }

  function handleToolAction(payload: { event: ToolCallEvent; action?: ToolCardAction }) {
    const action = payload.action || ({ type: 'unknown' } as ToolCardAction)
    switch (action.type) {
      case 'approve':
        confirm(payload.event, action, true)
        return
      case 'reject':
      case 'cancel':
        confirm(payload.event, action, false)
        return
      case 'copy':
        void copy(action)
        return
      case 'retry':
        void retry(payload.event)
        return
      case 'stop-task':
        void stopTask(payload.event, action)
        return
      case 'inspect-task':
      case 'open-agent-task':
        void inspectTask(payload.event, action)
        return
      case 'remove-task':
        void removeTask(payload.event, action)
        return
      case 'query-node-result':
        void queryNodeResult(payload.event, action)
        return
      case 'workspace-download':
        void downloadWorkspaceArtifact(action)
        return
      default:
        openRoute(payload.event, action)
    }
  }

  return {
    inspectedTask,
    hasInspectedTask,
    handleToolAction,
    confirm,
    clearInspectedTask: () => { inspectedTask.value = null },
  }
}