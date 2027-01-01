import { onBeforeUnmount, ref, watch } from 'vue'
import {useUserStore} from '@/store/userInfo'
import { createWebSocket, getWebSocketBaseUrl } from '@/shared/realtime/client'
import type { AttachmentItem, AgentSessionMode, AgentThinkingMode } from '../types/session.ts'
import type { AgentApiClient } from '../types/api.ts'
import { useAgentStore } from './useAgentStore.ts'
import {createFormRequests} from '@/views/agent/services/formRequests'
import {isRecord,parseUiReceipt,parseQuestionReceipt,parseFormState,type UiCallRef} from '@/views/agent/types/forms'
import i18n from '@/i18n'

interface RealtimeSocket {
  readonly readyState: number
  sendJson(data: unknown): void
  close(): void
}

const OPEN_STATE = 1
export const AGENT_RESPONSE_WATCHDOG_MS = 55_000
/** 草稿态物化会话后，等待连接就绪的上限（毫秒）；超时即报连接失败。 */
const WAIT_OPEN_TIMEOUT_MS = 10_000

/** 重连退避的起点（毫秒）。 */
const RECONNECT_BASE_MS = 1_000
/** 重连退避的上限（毫秒）。 */
const RECONNECT_MAX_MS = 15_000
/** 最大连续重连次数；超过后停止并保持"断开"状态，由用户手动切会话重连。 */
const RECONNECT_MAX_ATTEMPTS = 8

export function useAgentWS(apiBase: string) {
  const store = useAgentStore()
  const activeSocket = ref<RealtimeSocket | null>(null)
  const forms=createFormRequests((data)=>{
    if(!connectedSessionId || activeSocket.value?.readyState !== OPEN_STATE) return false
    activeSocket.value.sendJson({action:'agent:command',data})
    return true
  },()=>String(i18n.global.t('agent.assistantUi.formSubmitFailed')))
  let connectedSessionId = ''
  let generation = 0
  let heartbeat: number | undefined
  let responseWatchdog: number | undefined
  let reconnectTimer: number | undefined
  let reconnectAttempts = 0
  /** 主动关闭（切会话 / 卸载）时不触发重连。 */
  let intentionalClose = false
  /** 订阅建立后补读表单状态，避免初次读取与握手之间遗漏确认。 */
  async function syncLoadedForms(sessionId:string,scope:number):Promise<void> {
    const questions:string[]=[]
    const calls:UiCallRef[]=[]
    for(const event of store.eventsBySession[sessionId] || []) {
      if(event.kind !== 'tool_call') continue
      if(event.toolCallId.startsWith('question:') && typeof event.args.request_id === 'string') questions.push(event.args.request_id)
      let result=event.result
      for(let index=0;index<3 && isRecord(result) && 'result' in result;index++) result=result.result
      if(isRecord(result) && result.ui_version === 1 && event.runId && /^[1-9]\d*$/.test(event.runId)) calls.push({run_id:event.runId,tool_call_id:event.toolCallId})
    }
    for(let offset=0;offset<Math.max(questions.length,calls.length);offset+=20) {
      if(generation!==scope || connectedSessionId!==sessionId) return
      await forms.syncState(questions.slice(offset,offset+20),calls.slice(offset,offset+20))
    }
  }

  /**
   * 构造会话 WebSocket 地址。
   *
   * 直连宿主静态路由 ``/ws/agent/chat/{session_id}``（见
   * Tenon/routing.py），票据与签名由宿主 RealtimeClient 负责。
   * ``last_seq`` 让服务端在握手后立即补齐客户端断线期间遗漏的事件；
   * 首次连接时为 0，等价于从头重放。
   */
  function wsUrl(sessionId: string, lastSequence = 0) {
    const base = `${getWebSocketBaseUrl()}/ws/agent/chat/${encodeURIComponent(sessionId)}`
    if (!lastSequence) return base
    return `${base}${base.includes('?') ? '&' : '?'}last_seq=${lastSequence}`
  }

  function clearHeartbeat() {
    if (heartbeat) window.clearInterval(heartbeat)
    heartbeat = undefined
  }

  function clearResponseWatchdog() {
    if (responseWatchdog) window.clearTimeout(responseWatchdog)
    responseWatchdog = undefined
  }

  function clearReconnectTimer() {
    if (reconnectTimer) window.clearTimeout(reconnectTimer)
    reconnectTimer = undefined
  }

  /**
   * 安排一次重连。

   * 服务端重启（开发期热重载尤其常见）、网络抖动都会静默断开 WebSocket；
   * 没有自动重连时流式界面永远停在"处理中"，侧栏停在"运行中"。
   * 重连携带已处理事件水位（last_seq），服务端会把断线期间的事件补发，
   * 包括"运行结束"这类终态——状态因此收敛而不是靠用户刷新。

   * Parameters
   * ----------
   * sessionId:
   *        要重连的会话。
   * api:
   *        历史/水位客户端（首次连接时传入的那个）。
   */
  function scheduleReconnect(sessionId: string, api?: AgentApiClient) {
    if (intentionalClose || !sessionId) return
    if (reconnectAttempts >= RECONNECT_MAX_ATTEMPTS) {
      store.setConnection(sessionId, 'failed', '连接已断开，请切换会话后重试')
      return
    }
    clearReconnectTimer()
    reconnectAttempts += 1
    // 指数退避 + 轻微抖动，避免多连接同时重连打爆服务端。
    const delayMs = Math.min(
      RECONNECT_MAX_MS,
      RECONNECT_BASE_MS * 2 ** (reconnectAttempts - 1),
    ) + Math.floor(Math.random() * 250)
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = undefined
      if (intentionalClose || generation === 0) return
      void connect(sessionId, api)
    }, delayMs)
  }

  function armResponseWatchdog(sessionId: string) {
    clearResponseWatchdog()
    responseWatchdog = window.setTimeout(() => {
      if (connectedSessionId !== sessionId) return
      if (activeSocket.value?.readyState === OPEN_STATE) {
        activeSocket.value.sendJson({ action: 'chat:abort', data: { reason: 'client_timeout' } })
      }
      // 这是**终态**：服务端无响应，本地必须收敛运行状态，否则界面
      // 永远停在"处理中"。`fatal: true` 让 store 走终态分支（命令级
      // 错误不会收尾运行）。
      store.applyWsMessage(sessionId, 'chat:error', {
        message: '响应超时，请稍后重试',
        fatal: true,
      })
    }, AGENT_RESPONSE_WATCHDOG_MS)
  }

  function close() {
    forms.close()
    generation += 1
    intentionalClose = true
    clearHeartbeat()
    clearResponseWatchdog()
    clearReconnectTimer()
    if (activeSocket.value) {
      activeSocket.value.close()
      activeSocket.value = null
    }
    if (connectedSessionId) {
      store.setConnection(connectedSessionId, 'closed')
    }
    connectedSessionId = ''
  }

  async function connect(sessionId: string, api?: AgentApiClient) {
    close()
    const attempt=generation
    // connect 是一次有意的（重）连：从这里起重连闸门重新打开。
    intentionalClose = false
    if (!sessionId) return
    // 历史未就绪时游标是 0，服务端会把已由 REST 渲染的历史整段重放。
    // 这里等待历史加载完成（含事件水位），再发起连接。
    if (!store.isHydrated(sessionId) && api) {
      await store.ensureHydrated(sessionId, api)
    }
    if(attempt!==generation) return
    const current = ++generation
    connectedSessionId = sessionId
    store.setConnection(sessionId, 'connecting')
    try {
      const socket = await createWebSocket(wsUrl(sessionId, store.lastSequence(sessionId)), {
        onopen: () => {
          if (current !== generation) return
          // 连接成功即重置退避：之后再次断线从 1s 重新开始。
          reconnectAttempts = 0
          store.setConnection(sessionId, 'open')
          clearHeartbeat()
          heartbeat = window.setInterval(() => {
            if (activeSocket.value?.readyState === OPEN_STATE) {
              activeSocket.value.sendJson({ action: 'ping', data: {} })
            }
          }, 25000)
        },
        onmessage: (event: MessageEvent) => {
          if (current !== generation) return
          try {
            const message = JSON.parse(event.data)
            const rawAction = String(message.action || '')
            const data = (message.data || {}) as Record<string, unknown>
            // 统一信封下 action 恒为 agent:event，真正的类型在 data.type。
            const action = rawAction === 'agent:event' ? String(data.type || '') : rawAction
            if(action === 'session.truncated' || action === 'chat:truncated') forms.close()
            if(action === 'form.response') {
              const payload=rawAction === 'agent:event' ? data.payload : data
              forms.accept(payload)
              if(isRecord(payload) && payload.ok === true) {
                if(payload.kind === 'ui') {
                  const receipt=parseUiReceipt(payload.receipt)
                  if(receipt) {
                    const source=(store.eventsBySession[sessionId] || []).some((item)=>item.kind==='tool_call' && item.runId===receipt.source_run_id && item.toolCallId===receipt.tool_call_id)
                    if(source) store.confirmUiResponse(sessionId,receipt)
                    else void forms.syncState([],[{run_id:receipt.source_run_id,tool_call_id:receipt.tool_call_id}]).then((state)=>{if(current===generation) store.restoreFormState(sessionId,state)}).catch(()=>{})
                  }
                }
                if(payload.kind === 'question') {const receipt=parseQuestionReceipt(payload.receipt);if(receipt) store.confirmQuestionResponse(sessionId,receipt)}
                if(payload.kind === 'state') {const state=parseFormState(payload.receipt);if(state) store.restoreFormState(sessionId,state)}
              }
              return
            }
            if (action === 'chat:response_start' || action === 'run.started' || action === 'chat:response_chunk'
              || action === 'assistant.delta' || action === 'chat:thinking_chunk' || action === 'assistant.thinking'
              || action === 'chat:retry') {
              armResponseWatchdog(sessionId)
            }
            if (action === 'chat:response_end' || action === 'run.completed' || action === 'chat:error'
              || action === 'run.failed' || action === 'chat:aborted' || action === 'run.cancelled'
              || action === 'chat:deferred_tool' || action === 'approval.requested'
              || action === 'approval.resolved') {
              clearResponseWatchdog()
            }
            // 看门狗用归一化后的类型判断，但传给 store 的必须是**原始** action：
            // 解包只在 action === 'agent:event' 时发生，提前归一化会让信封被当作未知类型丢弃。
            store.applyWsMessage(sessionId, rawAction, data)
            if(action === 'session.ready') void syncLoadedForms(sessionId,current).catch(()=>{})
          } catch (error) {
            store.applyWsMessage(sessionId, 'chat:error', { message: error instanceof Error ? error.message : '消息解析失败' })
          }
        },
        onclose: () => {
          if (current !== generation) return
          clearHeartbeat()
          forms.close()
          clearResponseWatchdog()
          store.setConnection(sessionId, 'closed')
          // 非主动关闭（服务端重启 / 网络抖动）自动重连：
          // 重连带 last_seq，服务端补发断线期间的事件，运行状态得以收敛。
          scheduleReconnect(sessionId, api)
        },
        onerror: () => {
          if (current !== generation) return
          store.setConnection(sessionId, 'failed', '连接失败')
        },
      })
      if (current !== generation) {
        socket.close()
        return
      }
      activeSocket.value = socket
    } catch (error) {
      store.setConnection(sessionId, 'failed', error instanceof Error ? error.message : '连接失败')
      scheduleReconnect(sessionId, api)
    }
  }

  function sendMessage(content: string, attachments: AttachmentItem[] = [], mode: AgentSessionMode = 'build', thinkingMode: AgentThinkingMode = 'auto') {
    const sessionId = connectedSessionId
    const socket = activeSocket.value
    if (!sessionId || !socket || socket.readyState !== OPEN_STATE) return false
    socket.sendJson({
      action: 'chat:send',
      data: {
        content,
        mode,
        thinking_mode: thinkingMode,
        attachments: attachments.map((item) => ({
          artifact_id: item.artifact_id,
          name: item.name,
          mime_type: item.mime_type,
          size: item.size,
        })),
      },
    })
    store.addLocalUserMessage(sessionId, content, attachments)
    armResponseWatchdog(sessionId)
    return true
  }

  /**
 * 编辑最新一条用户消息并重新发送。
 *
 * 截断由 `session.truncated` 同步（会丢弃该轮及之后的本地事件），但那个
 * 事件**只删不增**，编辑后的提问必须由本地补入——`run.started` 不携带消息
 * 内容，服务端也不会把这条用户消息单独推回来。不补的话界面上会少掉刚刚
 * 编辑的提问（实测编辑后条数从 400 掉到 398）。
 *
 * @param messageId 目标用户消息主键（后端校验必须是最新一条）。
 * @param content 新的消息内容。
 * @returns 是否已成功投递。
 */
function editMessage(messageId: string, content: string) {
  const sessionId = connectedSessionId
  const socket = activeSocket.value
  if (!sessionId || !socket || socket.readyState !== OPEN_STATE) return false
  socket.sendJson({
    action: 'chat:edit',
    data: { message_id: messageId, content },
  })
  store.addLocalUserMessage(sessionId, content, [])
  armResponseWatchdog(sessionId)
  return true
}

function abort() {
    if (activeSocket.value?.readyState === OPEN_STATE) {
      activeSocket.value.sendJson({ action: 'chat:abort', data: {} })
      return true
    }
    return false
  }

  /**
   * 发送审批决策。
   *
   * 字段名必须与后端 `handle_confirm` 一致（`decision` 不是 `approved`）：
   * 此前这里发 `approved`，后端读 `decision` 得到空串并判为非法决策——
   * 审批链路的字段错位就是这么来的。
   *
   * `otpCode` 现在是给**服务端**验的：后端按"信任窗 → OTP 实核"的顺序
   * 自行判定，不再采信前端传来的布尔值。
   *
   * @param approvalId 审批 ID。
   * @param callId 工具调用 ID。
   * @param approved 是否批准。
   * @param otpCode 用户输入的验证码；命中信任窗时可为空。
   * @param options 可选：`remember` 登记会话记忆，`trustSeconds` 选择免重复验证窗口。
   * @returns 是否已发送。
   */
  function sendConfirmation(
    approvalId: string,
    callId: string,
    approved: boolean,
    otpCode = '',
    options: { remember?: boolean; trustSeconds?: number; grantLifetime?: string } = {},
  ) {
    if (!connectedSessionId || activeSocket.value?.readyState !== OPEN_STATE) return false
    activeSocket.value.sendJson({
      action: 'chat:confirm',
      data: {
        approval_id: approvalId,
        call_id: callId,
        decision: approved ? 'approve' : 'reject',
        otp_code: otpCode,
        remember: Boolean(options.remember),
        trust_seconds: options.trustSeconds,
        ...(options.grantLifetime ? { grant_lifetime: options.grantLifetime } : {}),
      },
    })
    store.markApprovalDecided(connectedSessionId, approvalId, callId, approved)
    return true
  }

  /** 请求后端整理当前会话上下文（手动压缩）。 */
  function requestCompact() {
    if (activeSocket.value?.readyState !== OPEN_STATE) return false
    activeSocket.value.sendJson({ action: 'agent:command', data: { type: 'chat.compact', payload: {} } })
    return true
  }

  function resumeRun(sessionId: string, runId: string) {
    if (sessionId !== connectedSessionId || activeSocket.value?.readyState !== OPEN_STATE) return false
    activeSocket.value.sendJson({ action: 'agent:command', data: { type: 'chat.resume', run_id: runId } })
    armResponseWatchdog(sessionId)
    return true
  }

  function switchMode(mode: AgentSessionMode) {
    if (!connectedSessionId || activeSocket.value?.readyState !== OPEN_STATE) return false
    activeSocket.value.sendJson({ action: 'chat:mode_switch', data: { mode } })
    store.setMode(connectedSessionId, mode)
    return true
  }

  /** 通过现有命令通道提交当前会话的结构化回答。 */
  const answerQuestion=forms.answerQuestion
  const submitUiResponse=forms.submitUi

  watch(()=>useUserStore().id,close,{flush:'sync'})
  onBeforeUnmount(close)

  /**
   * 等待给定会话的连接就绪，供"草稿态发送即物化"的链路使用。
   *
   * 物化会话会改变 `activeSessionId`，组件侧的 watch 随即发起 connect
   * （票据 → 握手 → open 是异步的）；此刻直接 sendMessage 会因
   * readyState 仍是 CONNECTING 被丢弃。这里只等待既有建连收敛：
   * open 返回 true，failed 或超时返回 false。不主动发起连接，避免与
   * watch 的连接相互覆盖。
   *
   * @param sessionId 目标会话（通常是刚物化的）。
   * @returns 连接是否已就绪。
   */
  async function ensureConnected(sessionId: string): Promise<boolean> {
    if (connectedSessionId === sessionId && activeSocket.value?.readyState === OPEN_STATE) return true
    const deadline = Date.now() + WAIT_OPEN_TIMEOUT_MS
    while (Date.now() < deadline) {
      if (connectedSessionId === sessionId && activeSocket.value?.readyState === OPEN_STATE) return true
      if (store.activeConnection === 'failed') return false
      await new Promise((resolve) => window.setTimeout(resolve, 20))
    }
    return connectedSessionId === sessionId && activeSocket.value?.readyState === OPEN_STATE
  }

  return {
    activeSocket,
    connect,
    close,
    ensureConnected,
    sendMessage,
    editMessage,
    abort,
    sendConfirmation,
    switchMode,
    requestCompact,
    resumeRun,
    answerQuestion,
    submitUiResponse,
  }
}
