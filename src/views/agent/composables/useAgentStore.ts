import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import {useUserStore} from '@/store/userInfo'
import type { AgentApiClient, AgentMessageDto } from '../types/api.ts'
import type { AgentEvent, ApprovalRequestEvent, AssistantStatusEvent, AssistantTextEvent, AssistantThinkingEvent, ConnectionEvent, ToolCallEvent, UserMessageEvent } from '../types/events.ts'
import type {
  AgentBackgroundTask,
  AgentHistoryState,
  AgentConnectionState,
  AgentContextStatus,
  AgentQueuedMessage,
  AgentQueuedMessagePayload,
  AgentSession,
  AgentSessionMode,
  AgentSessionRunState,
  AttachmentItem,
} from '../types/session.ts'
import { activeRunPartialToEvent, adaptWsEvent, createUserMessageEvent, messagesToEvents, unwrapEventEnvelope, type StreamState } from '../services/eventAdapter.ts'
import {
  enqueueQueuedMessage,
  moveQueuedMessage,
  prependQueuedMessage,
  removeQueuedMessage,
  shiftQueuedMessage,
} from '../services/messageQueue.ts'
import { completeRunState, normalizeRunStateSnapshot, startRunState } from '../services/runState.ts'
import { mergeAssistantTextEvent, mergeAssistantThinkingEvent } from '../services/streamMerge.ts'
import { mergeToolCallEvent, upsertAgentEvent } from '../services/toolCardAggregator.ts'
import {isRecord,type QuestionReceipt,type UiResponseReceipt,type FormStateReceipt} from '@/views/agent/types/forms'

function sortByTime(events: AgentEvent[]) {
  return events.slice().sort((left, right) => {
    const leftTime = new Date(left.timestamp).getTime()
    const rightTime = new Date(right.timestamp).getTime()
    return leftTime - rightTime
  })
}

function removeApproval(events: AgentEvent[], approvalId: string, toolCallId: string) {
  return events.filter((event) => {
    if (event.kind === 'approval_request') {
      return event.approvalId !== approvalId && event.toolCallId !== toolCallId
    }
    return true
  })
}

function isDetachedRun(value: Record<string, unknown>) {
  return String(value.background_state || '').trim().toLowerCase() === 'detached'
}

function isBlockingStatus(event: AgentEvent) {
  if (event.kind === 'assistant_text') return event.isStreaming
  if (event.kind === 'assistant_thinking') return event.isStreaming
  if (event.kind === 'tool_call') return event.status === 'running' || event.status === 'waiting_approval'
  if (event.kind === 'assistant_status') return ['generating', 'executing_tool', 'waiting_approval', 'aborting'].includes(event.phase)
  return false
}

function sameUserMessage(left: UserMessageEvent, right: UserMessageEvent) {
  return left.content === right.content && left.attachments.length === right.attachments.length
}

function preserveLocalUserMessages(current: AgentEvent[], restored: AgentEvent[]) {
  const restoredUsers = restored.filter((event): event is UserMessageEvent => event.kind === 'user_message')
  return current.filter((event): event is UserMessageEvent => {
    if (event.kind !== 'user_message' || !event.eventId.startsWith('local:user:')) return false
    return !restoredUsers.some((restoredEvent) => sameUserMessage(event, restoredEvent))
  })
}

export const useAgentStore = defineStore('agent-core.workspace', () => {
  const sessions = ref<AgentSession[]>([])
  const activeSessionId = ref<string | null>(null)
  const eventsBySession = ref<Record<string, AgentEvent[]>>({})
  const questionResponses = new Map<string,Map<string,QuestionReceipt>>()
  const uiResponses = new Map<string,Map<string,UiResponseReceipt>>()
  const uiVersions=new Map<string,Map<string,number>>()
  const connectionBySession = ref<Record<string, AgentConnectionState>>({})
  const modeBySession = ref<Record<string, AgentSessionMode>>({})
  const loadingSessions = ref(false)
  const loadingMoreSessions=ref(false)
  const sessionListPage=ref(1)
  const sessionListMaxPage=ref(1)
  const hasMoreSessions=computed(()=>sessionListPage.value<sessionListMaxPage.value)
  let sessionListGeneration=0
  const loadingMessages = ref(false)
  const historyBySession = ref<Record<string, AgentHistoryState>>({})
  const historyVersions = new Map<string, number>()
  const earlierRequests = new Map<string, Promise<void>>()
  const historyCoverage = new Map<string, Array<{start:number;end:number;hasMore:boolean}>>()
  /** 合并已读取的区间，游标总是停在最新连续区间之前。 */
  function rememberHistoryPage(sessionId:string,start:number,end:number,hasMore:boolean,reset=false):{hasMore:boolean;beforeSeq:number | null} {
    const pages=[...(reset ? [] : historyCoverage.get(sessionId) || []),{start,end,hasMore}].filter((item)=>item.start>0 && item.end>=item.start).sort((left,right)=>left.start-right.start)
    const merged:Array<{start:number;end:number;hasMore:boolean}>=[]
    for(const page of pages) {
      const previous=merged.at(-1)
      if(previous && page.start<=previous.end+1) {
        if(page.start===previous.start) previous.hasMore=page.hasMore
        previous.end=Math.max(previous.end,page.end)
      } else merged.push({...page})
    }
    historyCoverage.set(sessionId,merged)
    const latest=merged.at(-1)
    return {hasMore:latest?.hasMore || false,beforeSeq:latest?.start || null}
  }
  const sending = ref(false)
  const errorMessage = ref('')
  const streamStateBySession = ref<Record<string, StreamState>>({})
  const backgroundTasks = ref<AgentBackgroundTask[]>([])
  const contextStatusBySession = ref<Record<string, AgentContextStatus>>({})
  // 每个会话已处理到的事件序号；断线重放会重复投递，据此去重。
  const seenSequencesBySession = ref<Record<string, number>>({})
  /** 每个会话已处理的事件序号集合；用于判重（水位只用于重连 last_seq）。 */
  const seenSequenceSetBySession = ref<Record<string, Set<number>>>({})
  // 历史消息已从 REST 加载完成的会话；重连必须在历史与水位就绪之后发起。
  const hydratedBySession = ref<Record<string, boolean>>({})
  const runStateBySession = ref<Record<string, AgentSessionRunState>>({})
  const queuedMessagesBySession = ref<Record<string, AgentQueuedMessage[]>>({})
  const queueAutoPausedBySession = ref<Record<string, boolean>>({})
  // 草稿态（还没有任何会话）下首次发送时，并发调用必须共享同一次创建，
  // 否则会物化出两个会话。
  let pendingCreateSession: Promise<AgentSession> | null = null
  let selectionVersion = 0
  // 草稿态下选择的会话档位；物化时随会话一起生效。默认与后端一致（build）。
  const draftMode = ref<AgentSessionMode>('build')

  const activeSession = computed(() => sessions.value.find((session) => session.id === activeSessionId.value) || null)
  const activeEvents = computed(() => activeSessionId.value ? eventsBySession.value[activeSessionId.value] || [] : [])
  const activeHistory = computed<AgentHistoryState>(() => historyBySession.value[activeSessionId.value || ''] || {hasMore:false,beforeSeq:null,loading:false,failed:false})
  const pendingApprovals = computed(() => activeEvents.value.filter((event): event is ApprovalRequestEvent => event.kind === 'approval_request'))
  const activeConnection = computed(() => activeSessionId.value ? connectionBySession.value[activeSessionId.value] || 'idle' : 'idle')
  const activeContextStatus = computed(() => activeSessionId.value ? contextStatusBySession.value[activeSessionId.value] || null : null)
  const activeQueuedMessages = computed(() => activeSessionId.value ? queuedMessagesBySession.value[activeSessionId.value] || [] : [])
  const activeMode = computed(() => {
    const sessionId = activeSessionId.value
    if (!sessionId) return draftMode.value
    return modeBySession.value[sessionId] || activeSession.value?.mode || 'build'
  })
  const isBusy = computed(() => {
    if (sending.value) return true
    return activeEvents.value.some((event) => {
      if (event.kind === 'assistant_text') return event.isStreaming
      if (event.kind === 'assistant_thinking') return event.isStreaming
      if (event.kind === 'tool_call') return event.status === 'running' || event.status === 'waiting_approval'
      if (event.kind === 'assistant_status') return ['generating', 'executing_tool', 'waiting_approval', 'aborting'].includes(event.phase)
      return false
    })
  })

  function ensureStreamState(sessionId: string): StreamState {
    if (!streamStateBySession.value[sessionId]) {
      streamStateBySession.value[sessionId] = { streamCounter: 0 }
    }
    return streamStateBySession.value[sessionId]
  }

  function setConnection(sessionId: string, state: AgentConnectionState, error = '') {
    connectionBySession.value = { ...connectionBySession.value, [sessionId]: state }
    const event: ConnectionEvent = {
      kind: 'connection',
      eventId: `connection:${sessionId}:${state}`,
      sessionId,
      timestamp: new Date().toISOString(),
      state: state === 'failed' ? 'closed' : state === 'idle' ? 'closed' : state,
      error,
    }
    appendEvents(sessionId, [event])
  }

  function appendEvents(sessionId: string, incomingEvents: AgentEvent[]) {
    let current = eventsBySession.value[sessionId] || []
    for (let event of incomingEvents) {
      if (event.kind === 'tool_call') {
        const question=questionResponses.get(sessionId)?.get(String(event.args.request_id || ''))
        const key=(event.runId || '')+':'+event.toolCallId
        const ui=uiResponses.get(sessionId)?.get(key)
        if(question && event.toolCallId.startsWith('question:')) event={...event,result:question}
        if(ui) event={...event,uiResponse:ui}
        const version=Math.max(uiVersions.get(sessionId)?.get(key) || 0,event.uiVersion || 0)
        if(event.uiResponse && event.uiResponse.version<version) event={...event,uiResponse:undefined}
        event={...event,uiVersion:version}
        current = mergeToolCallEvent(current, event)
      } else if (event.kind === 'assistant_text') {
        const previous = current.find((item) => item.eventId === event.eventId && item.kind === 'assistant_text') as AssistantTextEvent | undefined
        const next = mergeAssistantTextEvent(previous, event)
        current = upsertAgentEvent(current, next)
      } else if (event.kind === 'assistant_thinking') {
        const previous = current.find((item) => item.eventId === event.eventId && item.kind === 'assistant_thinking') as AssistantThinkingEvent | undefined
        const next = mergeAssistantThinkingEvent(previous, event)
        current = upsertAgentEvent(current, next)
      } else {
        current = upsertAgentEvent(current, event)
      }
    }
    eventsBySession.value = { ...eventsBySession.value, [sessionId]: sortByTime(current) }
  }

  /** 同步已经保存的问答，不借用消息序号判重。 */
  function confirmQuestionResponse(sessionId:string,receipt:QuestionReceipt):void {
    const receipts=questionResponses.get(sessionId) || new Map<string,QuestionReceipt>()
    receipts.set(receipt.request_id,receipt)
    questionResponses.set(sessionId,receipts)
    const event=(eventsBySession.value[sessionId] || []).find((item)=>item.kind === 'tool_call' && item.toolCallId === 'question:'+receipt.request_id)
    if(event?.kind === 'tool_call') appendEvents(sessionId,[{...event,result:receipt}])
  }

  /** 保存界面提交结果，并从服务端消息标识恢复用户回答。 */
  function confirmUiResponse(sessionId:string,receipt:UiResponseReceipt,validated=false):void {
    const source=(eventsBySession.value[sessionId] || []).find((item)=>item.kind === 'tool_call' && item.runId === receipt.source_run_id && item.toolCallId === receipt.tool_call_id)
    const key=receipt.source_run_id+':'+receipt.tool_call_id
    const version=Math.max(uiVersions.get(sessionId)?.get(key) || 0,source?.kind === 'tool_call' ? source.uiVersion || 0 : 0)
    if((!source && !validated) || receipt.version<version) return
    const versions=uiVersions.get(sessionId) || new Map<string,number>()
    versions.set(key,receipt.version)
    uiVersions.set(sessionId,versions)
    const receipts=uiResponses.get(sessionId) || new Map<string,UiResponseReceipt>()
    receipts.set(receipt.source_run_id+':'+receipt.tool_call_id,receipt)
    uiResponses.set(sessionId,receipts)
    const events=eventsBySession.value[sessionId] || []
    const updates:AgentEvent[]=[{kind:'user_message',sessionId,eventId:'message:'+receipt.message_id,messageSequence:receipt.seq,runId:receipt.run_id,timestamp:receipt.created_at,content:receipt.content,attachments:[]}]
    if(source?.kind === 'tool_call') updates.push({...source,uiResponse:receipt,uiVersion:receipt.version,uiExpired:false})
    appendEvents(sessionId,updates)
  }

  /** 重连后按服务端当前状态恢复已加载的表单。 */
  function restoreFormState(sessionId:string,state:FormStateReceipt):void {
    applyUiRevisions(sessionId,state.ui_revisions)
    const events=eventsBySession.value[sessionId] || []
    for(const id of state.request_ids) {
      const question=state.questions.find((item)=>item.request_id === id)
      if(question?.answered) {confirmQuestionResponse(sessionId,{...question,answered:true,status:'answered'});continue}
      if(questionResponses.get(sessionId)?.has(id)) continue
      const event=events.find((item)=>item.kind === 'tool_call' && item.toolCallId === 'question:'+id)
      if(event?.kind === 'tool_call') appendEvents(sessionId,[{...event,args:{...event.args,status:question?.status || 'cancelled'}}])
    }
    for(const ref of state.ui_calls) {
      const snapshotVersion=state.ui_revisions.find((item)=>item.run_id===ref.run_id && item.tool_call_id===ref.tool_call_id)?.version
      if(snapshotVersion !== undefined && snapshotVersion<(uiVersions.get(sessionId)?.get(ref.run_id+':'+ref.tool_call_id) || 0)) continue
      const confirmed=state.ui_responses.find((item)=>item.source_run_id === ref.run_id && item.tool_call_id === ref.tool_call_id)
      if(confirmed) {confirmUiResponse(sessionId,confirmed,true);continue}
      uiResponses.get(sessionId)?.delete(ref.run_id+':'+ref.tool_call_id)
      const event=events.find((item)=>item.kind === 'tool_call' && item.runId === ref.run_id && item.toolCallId === ref.tool_call_id)
      if(event?.kind === 'tool_call') appendEvents(sessionId,[{...event,uiResponse:undefined,uiExpired:!state.valid_ui_calls.some((item)=>item.run_id === ref.run_id && item.tool_call_id === ref.tool_call_id)}])
    }
  }

  function applyUiRevisions(sessionId:string,revisions:unknown):void {
    if(!Array.isArray(revisions)) return
    const versions=uiVersions.get(sessionId) || new Map<string,number>()
    for(const item of revisions) {
      if(!isRecord(item) || typeof item.run_id !== 'string' || typeof item.tool_call_id !== 'string' || !Number.isSafeInteger(item.version) || Number(item.version)<0) continue
      const key=item.run_id+':'+item.tool_call_id
      if(Number(item.version)<(versions.get(key) || 0)) continue
      versions.set(key,Number(item.version))
      const receipt=uiResponses.get(sessionId)?.get(key)
      if(receipt && receipt.version<Number(item.version)) uiResponses.get(sessionId)?.delete(key)
      const source=(eventsBySession.value[sessionId] || []).find((event)=>event.kind==='tool_call' && event.runId===item.run_id && event.toolCallId===item.tool_call_id)
      if(source?.kind==='tool_call') appendEvents(sessionId,[{...source,uiVersion:Number(item.version),uiResponse:source.uiResponse && source.uiResponse.version>=Number(item.version) ? source.uiResponse : undefined}])
    }
    uiVersions.set(sessionId,versions)
  }

  // 会话列表是否已在本生命周期内加载成功过：仅首次进入自动选中最近会话。
  // 页面与浮窗共享同一 store，第二实例挂载时再次 loadSessions 不应把用户
  // 正处的草稿态静默切走。
  let sessionsLoaded = false
  let ownerVersion=0
  watch(()=>useUserStore().id,()=>{
    ownerVersion++
    selectionVersion++
    sessionsLoaded=false
    sessionListGeneration++
    loadingMoreSessions.value=false
    sessionListPage.value=1
    sessionListMaxPage.value=1
    pendingCreateSession=null
    sessions.value=[]
    activeSessionId.value=null
    eventsBySession.value={}
    connectionBySession.value={}
    modeBySession.value={}
    streamStateBySession.value={}
    backgroundTasks.value=[]
    contextStatusBySession.value={}
    seenSequencesBySession.value={}
    seenSequenceSetBySession.value={}
    hydratedBySession.value={}
    runStateBySession.value={}
    queuedMessagesBySession.value={}
    queueAutoPausedBySession.value={}
    historyBySession.value={}
    questionResponses.clear()
    uiResponses.clear()
    uiVersions.clear()
    for(const [id,version] of historyVersions) historyVersions.set(id,version+1)
    historyCoverage.clear()
    earlierRequests.clear()
    sending.value=false
    loadingSessions.value=false
    loadingMessages.value=false
    errorMessage.value=''
    draftMode.value='build'
  },{flush:'sync'})

  async function loadSessions(api: AgentApiClient) {
    const owner=ownerVersion
    const generation=++sessionListGeneration
    loadingMoreSessions.value=false
    loadingSessions.value = true
    errorMessage.value = ''
    try {
      const data = await api.listSessions()
      if(owner!==ownerVersion || generation!==sessionListGeneration) return
      const current=sessions.value.find(session=>session.id===activeSessionId.value)
      sessions.value = data.list || []
      if(current && !sessions.value.some(session=>session.id===current.id)) sessions.value.push(current)
      sessionListPage.value=data.currentPage || 1
      sessionListMaxPage.value=data.maxPage || 1
      syncSessionRunStates(sessions.value)
      if (!sessionsLoaded && !activeSessionId.value && sessions.value.length) {
        activeSessionId.value = sessions.value.find(session=>session.state!=='archived')?.id || null
      }
      sessionsLoaded = true
    } catch (error) {
      if(owner!==ownerVersion || generation!==sessionListGeneration) return
      errorMessage.value = error instanceof Error ? error.message : '会话加载失败'
    } finally {
      if(owner===ownerVersion && generation===sessionListGeneration) loadingSessions.value = false
    }
  }

  /** 会话列表按页加载，旧账号或旧列表的迟到页不得覆盖新列表。 */
  async function loadMoreSessions(api:AgentApiClient):Promise<void> {
    if(loadingSessions.value || loadingMoreSessions.value || !hasMoreSessions.value) return
    const owner=ownerVersion;const generation=sessionListGeneration
    loadingMoreSessions.value=true
    try {
      const data=await api.listSessions({state:'all',page:sessionListPage.value+1,pageSize:50})
      if(owner!==ownerVersion || generation!==sessionListGeneration) return
      const known=new Set(sessions.value.map(session=>session.id))
      sessions.value=[...sessions.value,...data.list.filter(session=>!known.has(session.id))]
      sessionListPage.value=data.currentPage || sessionListPage.value+1
      sessionListMaxPage.value=data.maxPage || sessionListMaxPage.value
      syncSessionRunStates(data.list)
    } catch(error) {if(owner===ownerVersion && generation===sessionListGeneration) errorMessage.value=error instanceof Error ? error.message:'会话加载失败'}
    finally {if(owner===ownerVersion && generation===sessionListGeneration) loadingMoreSessions.value=false}
  }

  /** 更新已经由服务端确认的会话，不丢失当前会话的历史缓存。 */
  function upsertSession(session:AgentSession):void {
    const index=sessions.value.findIndex(item=>item.id===session.id)
    if(index<0) sessions.value.unshift(session)
    else sessions.value=sessions.value.map(item=>item.id===session.id ? {...item,...session}:item)
  }

  /**
   * 物化一个新会话并置为激活。
   *
   * 标题留空：后端在首条消息后自动起标题（`rename_session_if_untitled`），
   * 空标题列表端会兜底显示"新会话"。
   */
  async function createSession(api: AgentApiClient, title = '') {
    const owner=ownerVersion
    const session = await api.createSession({ title, mode: activeMode.value })
    if(owner!==ownerVersion) throw new Error('登录状态已变化')
    sessions.value = [session, ...sessions.value.filter((item) => item.id !== session.id)]
    activeSessionId.value = session.id
    eventsBySession.value = { ...eventsBySession.value, [session.id]: [] }
    modeBySession.value = { ...modeBySession.value, [session.id]: session.mode || 'build' }
    return session
  }

  /**
   * 进入"新会话"草稿态：只切 UI，不创建任何资源。
   *
   * 会话在用户发出第一条消息时才由 `ensureSession` 物化，避免点击新会话
   * 却什么都没发时留下一个空的"新会话"记录。草稿档位沿用切换前的模式，
   * 与旧行为一致（新会话继承当前会话的 build/plan）。
   */
  function enterDraft() {
    selectionVersion++
    if (activeSessionId.value) draftMode.value = activeMode.value
    activeSessionId.value = null
  }

  /** 草稿态下更新档位；物化时随会话一起创建。 */
  function setDraftMode(mode: AgentSessionMode) {
    draftMode.value = mode
  }

  /**
   * 确保存在激活会话；草稿态下首个动作（发送/上传附件）时才物化。
   *
   * 并发调用（如同时上传两个附件）共享同一次创建，不会物化出两个会话。
   *
   * @param api 会话 API 客户端。
   * @returns 激活会话的主键。
   */
  async function ensureSession(api: AgentApiClient): Promise<string> {
    if (activeSessionId.value) return activeSessionId.value
    if(!pendingCreateSession) {
      const request=createSession(api).finally(()=>{if(pendingCreateSession===request) pendingCreateSession=null})
      pendingCreateSession=request
    }
    return (await pendingCreateSession).id
  }

  async function deleteSession(api: AgentApiClient, sessionId: string) {
    const session = sessions.value.find((item) => item.id === sessionId)
    if (!session) throw new Error('会话不存在或已被删除')
    await api.deleteSession(session)
    forgetSession(sessionId)
  }

  /** 删除回执确认后清理本地会话、表单和历史状态。 */
  function forgetSession(sessionId:string):void {
    sessions.value = sessions.value.filter((session) => session.id !== sessionId)
    const nextEvents = { ...eventsBySession.value }
    delete nextEvents[sessionId]
    eventsBySession.value = nextEvents
    questionResponses.delete(sessionId)
    uiResponses.delete(sessionId)
    uiVersions.delete(sessionId)
    historyVersions.set(sessionId,(historyVersions.get(sessionId) || 0)+1)
    historyCoverage.delete(sessionId)
    const nextHistory={...historyBySession.value}
    delete nextHistory[sessionId]
    historyBySession.value=nextHistory
    const nextQueued = { ...queuedMessagesBySession.value }
    delete nextQueued[sessionId]
    queuedMessagesBySession.value = nextQueued
    const nextPaused = { ...queueAutoPausedBySession.value }
    delete nextPaused[sessionId]
    queueAutoPausedBySession.value = nextPaused
    if (activeSessionId.value === sessionId) {
      activeSessionId.value = sessions.value.find(session=>session.state!=='archived')?.id || null
    }
  }

  async function selectSession(api: AgentApiClient, sessionId: string) {
    const selection = ++selectionVersion
    if (!sessions.value.some((session) => session.id === sessionId)) {
      const session = await api.getSession(sessionId)
      if (selection !== selectionVersion) return
      sessions.value = [session, ...sessions.value.filter((item) => item.id !== session.id)]
      syncSessionRunStates(sessions.value)
    }
    // 先把历史与事件水位加载完，再切换激活会话：激活会触发重连，
    // 若在此之前切走，重放游标仍是 0，已渲染的历史会被整段重放一遍。
    if (!(await loadMessages(api, sessionId))) throw new Error('会话消息加载失败')
    if (selection === selectionVersion) activeSessionId.value = sessionId
  }

  /** 读取最新一页；保留已加载的旧页及读取期间到达的实时状态。 */
  async function loadMessages(api: AgentApiClient, sessionId: string): Promise<boolean> {
    const version=(historyVersions.get(sessionId) || 0)+1
    historyVersions.set(sessionId,version)
    const previous=historyBySession.value[sessionId]
    const initialEvents=new Map((eventsBySession.value[sessionId] || []).map((event)=>[event.eventId,event]))
    historyBySession.value={...historyBySession.value,[sessionId]:{hasMore:previous?.hasMore || false,beforeSeq:previous?.beforeSeq || null,loading:true,failed:false}}
    loadingMessages.value=true
    try {
      const data=await api.listMessages(sessionId,{limit:100})
      if(historyVersions.get(sessionId)!==version) return false
      const records=data.list || []
      const restored=messagesToEvents(sessionId,records)
      for(const question of data.questions || []) {
        const messageSequence=records.filter((item)=>String(item.run_id || '')===String(question.run_id || '')).at(-1)?.seq
        restored.push(...adaptWsEvent(sessionId,'chat:question',{...question,timestamp:question.created_at},ensureStreamState(sessionId)).events.map((event)=>({...event,messageSequence})))
      }
      const watermark=Number(data.latest_event_sequence || 0)
      const first=Number(data.before_seq || records[0]?.seq || 0)
      const finished=new Set(records.filter((item)=>['completed','failed','cancelled'].includes(String(item.metadata?.run_status || ''))).map((item)=>String(item.run_id || '')))
      const current=eventsBySession.value[sessionId] || []
      const preserved=current.filter((event)=>event.kind === 'approval_request' || (initialEvents.get(event.eventId)!==event && Number(event.messageSequence || 0)>watermark) || (data.has_more && event.messageSequence !== undefined && event.messageSequence<first) || (isBlockingStatus(event) && !finished.has(event.runId || '')))
      preserved.push(...preserveLocalUserMessages(current,restored))
      eventsBySession.value={...eventsBySession.value,[sessionId]:[]}
      appendEvents(sessionId,restored)
      appendEvents(sessionId,preserved)
      const retainedOlder=preserved.some((event)=>event.messageSequence !== undefined && event.messageSequence<first)
      const pageState=rememberHistoryPage(sessionId,first,watermark || Number(records.at(-1)?.seq || first),Boolean(data.has_more),!retainedOlder)
      historyBySession.value={...historyBySession.value,[sessionId]:{...pageState,loading:false,failed:false}}
      if(data.context) contextStatusBySession.value={...contextStatusBySession.value,[sessionId]:data.context}
      if(Number.isFinite(watermark)) seenSequencesBySession.value={...seenSequencesBySession.value,[sessionId]:preserved.reduce((latest,event)=>Math.max(latest,Number(event.messageSequence || 0)),watermark)}
      hydratedBySession.value={...hydratedBySession.value,[sessionId]:true}
      return true
    } catch(error) {
      if(historyVersions.get(sessionId)===version) {
        historyBySession.value={...historyBySession.value,[sessionId]:{hasMore:previous?.hasMore || false,beforeSeq:previous?.beforeSeq || null,loading:false,failed:true}}
        errorMessage.value=error instanceof Error ? error.message : '消息加载失败'
      }
      return false
    } finally {loadingMessages.value=Object.values(historyBySession.value).some((item)=>item.loading)}
  }

  /** 按消息游标追加更早的一页，不改变重连水位或覆盖较新的实时内容。 */
  function loadEarlierMessages(api:AgentApiClient,sessionId:string):Promise<void> {
    const existing=earlierRequests.get(sessionId)
    if(existing) return existing
    const page=historyBySession.value[sessionId]
    if(!page?.hasMore || !page.beforeSeq || page.loading) return Promise.resolve()
    const version=historyVersions.get(sessionId)
    historyBySession.value={...historyBySession.value,[sessionId]:{...page,loading:true,failed:false}}
    const task=(async()=>{
      try {
        const data=await api.listMessages(sessionId,{limit:100,beforeSeq:page.beforeSeq!})
        if(historyVersions.get(sessionId)!==version) return
        const older=messagesToEvents(sessionId,data.list || [])
        for(const question of data.questions || []) {
          const messageSequence=(data.list || []).filter((item)=>String(item.run_id || '')===String(question.run_id || '')).at(-1)?.seq
          older.push(...adaptWsEvent(sessionId,'chat:question',{...question,timestamp:question.created_at},ensureStreamState(sessionId)).events.map((event)=>({...event,messageSequence})))
        }
        const current=eventsBySession.value[sessionId] || []
        eventsBySession.value={...eventsBySession.value,[sessionId]:[]}
        appendEvents(sessionId,older)
        appendEvents(sessionId,current)
        const cursor=Number(data.before_seq || data.list?.[0]?.seq || 0)
        const pageState=rememberHistoryPage(sessionId,cursor,page.beforeSeq!-1,Boolean(data.has_more) && cursor<page.beforeSeq!)
        if(!(data.list || []).length) pageState.hasMore=false
        historyBySession.value={...historyBySession.value,[sessionId]:{...pageState,loading:false,failed:false}}
      } catch {
        if(historyVersions.get(sessionId)===version) historyBySession.value={...historyBySession.value,[sessionId]:{...page,loading:false,failed:true}}
      } finally {earlierRequests.delete(sessionId)}
    })()
    earlierRequests.set(sessionId,task)
    return task
  }

  /**
   * 该会话的历史消息是否已从服务端加载完成。
   *
   * 重连必须发生在历史与事件水位就绪之后，否则服务端会把已渲染的历史整段重放。
   *
   * @param sessionId 目标会话。
   * @returns 历史是否已就绪。
   */
  function isHydrated(sessionId: string): boolean {
    return Boolean(hydratedBySession.value[sessionId])
  }

  /**
   * 确保会话历史与事件水位已加载，供重连前调用。
   *
   * @param sessionId 目标会话。
   * @param api 可选的会话 API 客户端；缺省时跳过加载。
   * @returns 历史是否已就绪。
   */
  async function ensureHydrated(sessionId: string, api?: AgentApiClient): Promise<boolean> {
    if (isHydrated(sessionId)) return true
    if (!api) return false
    await loadMessages(api, sessionId)
    return isHydrated(sessionId)
  }

  function addLocalUserMessage(sessionId: string, content: string, attachments: AttachmentItem[] = []) {
    appendEvents(sessionId, [createUserMessageEvent(sessionId, content, attachments)])
  }

  function markSessionRunning(sessionId: string) {
    runStateBySession.value = {
      ...runStateBySession.value,
      [sessionId]: startRunState({}, runStateBySession.value[sessionId]),
    }
  }

  function clearStreamingRunContent(sessionId: string, runId: string) {
    if (!runId) return
    const current = eventsBySession.value[sessionId] || []
    eventsBySession.value = {
      ...eventsBySession.value,
      [sessionId]: current.filter((event) => (
        (event.kind !== 'assistant_text' && event.kind !== 'assistant_thinking')
        || event.runId !== runId
        || !event.isStreaming
      )),
    }
  }

  /**
   * 把本会话所有残留的流式事件收尾成"已完成"。
   *
   * 终止事件（completed / failed / aborted）到达时必须调用：
   *
   * - `assistant_text.isStreaming` 是光标与 `isBusy` 的唯一依据，
   *   没有收尾路径时它永为 true，界面表现为"回答完了还在运行"。
   * - 迟到的 delta 可能创建了没有对应终态的孤儿事件（runId 形如
   *   `stream:N`），这类事件也必须一并收尾，否则会残留空消息。
   *
   * 为什么放在这里而不是只靠后端快照：快照可能因旧数据、异常路径或
   * 增量已部分落库而缺失；收尾是幂等的兜底，与快照覆盖不冲突。
   *
   * @param sessionId 目标会话。
   * @param runId 本次终态对应的运行；空表示收尾全部残留。
   */
  function finalizeStreamingEvents(sessionId: string, runId: string) {
    const current = eventsBySession.value[sessionId] || []
    let changed = false
    const next = current.map((event) => {
      if (event.kind !== 'assistant_text' && event.kind !== 'assistant_thinking') return event
      if (!event.isStreaming) return event
      if (runId && event.runId && event.runId !== runId) return event
      changed = true
      return { ...event, isStreaming: false, done: true }
    })
    if (!changed) return
    eventsBySession.value = { ...eventsBySession.value, [sessionId]: next }
  }

  /** 终态消息将同一运行内的工具和正文归入持久化分页序号。 */
  function stampRunHistory(sessionId:string,runId:string,sequence:number):void {
    if(!runId || !Number.isSafeInteger(sequence) || sequence<1) return
    const current=eventsBySession.value[sessionId] || []
    eventsBySession.value={...eventsBySession.value,[sessionId]:current.map((event)=>event.runId === runId && event.kind !== 'user_message' ? {...event,messageSequence:sequence} : event)}
  }

  function markRunEventsAborted(sessionId: string, runId: string, message: string) {
    const current = eventsBySession.value[sessionId] || []
    const shouldTouch = (event: AgentEvent) => !runId || !event.runId || event.runId === runId
    const next = current.flatMap((event): AgentEvent[] => {
      if (event.kind === 'approval_request' && shouldTouch(event)) return []
      if (!isBlockingStatus(event) || !shouldTouch(event)) return [event]
      if (event.kind === 'assistant_text') {
        return [{ ...event, done: true, isStreaming: false }]
      }
      if (event.kind === 'assistant_thinking') {
        return [{ ...event, done: true, isStreaming: false }]
      }
      if (event.kind === 'tool_call') {
        return [{ ...event, status: 'failed', error: message }]
      }
      if (event.kind === 'assistant_status') {
        return [{ ...event, phase: 'failed', label: message }]
      }
      return [event]
    })
    eventsBySession.value = { ...eventsBySession.value, [sessionId]: sortByTime(next) }
  }

  function markRunStarted(sessionId: string, payload: Record<string, unknown>) {
    runStateBySession.value = {
      ...runStateBySession.value,
      [sessionId]: startRunState(payload, runStateBySession.value[sessionId]),
    }
  }

  function markRunFinished(sessionId: string, payload: Record<string, unknown>, status: Exclude<AgentSessionRunState['status'], 'running'>) {
    runStateBySession.value = {
      ...runStateBySession.value,
      [sessionId]: completeRunState(payload, runStateBySession.value[sessionId], status),
    }
  }

  function syncSessionRunStates(items: AgentSession[]) {
    const next = { ...runStateBySession.value }
    for (const session of items) {
      const snapshot = normalizeRunStateSnapshot(session.run_state || session.latest_run)
      if (snapshot) next[session.id] = snapshot
    }
    runStateBySession.value = next
  }

  function applyWsMessage(sessionId: string, rawAction: string, rawPayload: Record<string, unknown>) {
    let action = rawAction
    let payload = rawPayload || {}
    if (action === 'chat:reconnected') {
      const messages = Array.isArray(payload.messages) ? payload.messages as AgentMessageDto[] : []
      const pending = Array.isArray(payload.pending_approvals) ? payload.pending_approvals : []
      const activeRun = payload.active_run && typeof payload.active_run === 'object' ? payload.active_run as Record<string, unknown> : null
      const restored = messagesToEvents(sessionId, messages)
      if (activeRun?.id) {
        const runId = String(activeRun.id)
        if (isDetachedRun(activeRun)) {
          runStateBySession.value = {
            ...runStateBySession.value,
            [sessionId]: completeRunState({
              run_id: runId,
              timestamp: new Date().toISOString(),
            }, runStateBySession.value[sessionId], 'failed'),
          }
          restored.push({
            kind: 'assistant_status',
            eventId: `status:${sessionId}:${runId}:detached`,
            sessionId,
            timestamp: new Date().toISOString(),
            runId,
            phase: 'failed',
            label: 'Agent 运行状态已丢失，无法恢复。请重试。',
          })
        } else {
          ensureStreamState(sessionId).activeRunId = runId
          clearStreamingRunContent(sessionId, runId)
          runStateBySession.value = {
            ...runStateBySession.value,
            [sessionId]: {
              running: true,
              status: 'running',
              runId,
              startedAt: String(activeRun.started_at || runStateBySession.value[sessionId]?.startedAt || ''),
            },
          }
          const activeStatus: AssistantStatusEvent = {
            kind: 'assistant_status',
            eventId: `status:${sessionId}:${runId}:reconnected`,
            sessionId,
            timestamp: new Date().toISOString(),
            runId,
            phase: 'generating',
            label: 'Agent 正在后台运行',
          }
          const partialEvent = activeRunPartialToEvent(sessionId, activeRun)
          if (partialEvent) restored.push(partialEvent)
          restored.push(activeStatus)
        }
      }
      for (const item of pending) {
        const approval = item as Record<string, unknown>
        restored.push({
          kind: 'approval_request',
          eventId: `approval:${sessionId}:${String(approval.id || approval.tool_call_id || '')}`,
          sessionId,
          timestamp: new Date().toISOString(),
          approvalId: String(approval.id || ''),
          toolCallId: String(approval.tool_call_id || ''),
          toolName: String(approval.tool_name || approval.tool_call_id || 'tool'),
          args: {},
          riskLevel: String(approval.risk_level || 'write'),
          needsOtp: Boolean(approval.needs_otp),
          expiresAt: String(approval.expires_at || ''),
        })
      }
      appendEvents(sessionId, restored)
      return
    }

    // 统一信封解包：新协议（agent:event）与旧 action 在此收敛为同一套语义。
    const unwrapped = unwrapEventEnvelope(action, payload)
    action = unwrapped.action
    payload = unwrapped.payload

    // 断线重放可能重复投递同一事件，按 (会话, seq) 去重。
    //
    // 判重依据是"已见集合"，不是"单调水位"：直发与组播是两条通道，seq 大的
    // 事件可能先到；用水位比较会把随后到达的 seq 较小事件永久丢弃，终态
    // （run.completed）一旦被丢，运行状态就永远停在 running。
    // 水位（seenSequencesBySession）仍按最大值推进，只用于重连时的 last_seq。
    //
    // 终态事件额外跳过判重：它们必须幂等应用。
    const sequenceNumber = Number(payload.seq)
    const isTerminal = action === 'chat:response_end'
      || action === 'chat:error'
      || action === 'chat:aborted'
      || action === 'chat:truncated'
    if (Number.isFinite(sequenceNumber) && sequenceNumber > 0) {
      const seenSet = seenSequenceSetBySession.value[sessionId] || new Set<number>()
      if (!isTerminal && seenSet.has(sequenceNumber)) return
      if (!seenSet.has(sequenceNumber)) {
        const nextSet = new Set(seenSet)
        nextSet.add(sequenceNumber)
        // 有界保留最近 2000 个序号，避免长会话下无限增长。
        if (nextSet.size > 2000) {
          const oldest = Math.min(...nextSet)
          nextSet.delete(oldest)
        }
        seenSequenceSetBySession.value = {
          ...seenSequenceSetBySession.value,
          [sessionId]: nextSet,
        }
      }
      const seen = seenSequencesBySession.value[sessionId] || 0
      if (sequenceNumber > seen) {
        seenSequencesBySession.value = {
          ...seenSequencesBySession.value,
          [sessionId]: sequenceNumber,
        }
      }
    }

    if(action === 'chat:mode_changed') {
      if(payload.mode === 'build' || payload.mode === 'plan') setMode(sessionId,payload.mode)
      const value=payload.permission_mode
      if(value === 'read_only' || value === 'plan' || value === 'accept_edits' || value === 'full_access') {
        sessions.value=sessions.value.map((session)=>session.id === sessionId ? {...session,permission_mode:value,version:typeof payload.version === 'number' ? payload.version : session.version} : session)
      }
      return
    }
    if (action === 'chat:context_status') {
      // 后端用量位于信封的 context 字段；指示器读扁平结构，这里就地摊平。
      const context = payload.context
      const nested = context && typeof context === 'object' ? context as Record<string, unknown> : {}
      const flattened = { ...payload, ...nested } as Record<string, unknown>
      if (!flattened.model_name && typeof payload.model === 'string') flattened.model_name = payload.model
      contextStatusBySession.value = {
        ...contextStatusBySession.value,
        [sessionId]: flattened as unknown as AgentContextStatus,
      }
      return
    }

    if (action === 'chat:title') {
      const title = String(payload.title || '').trim()
      if (title) {
        sessions.value = sessions.value.map((session) => (
          session.id === sessionId ? { ...session, title } : session
        ))
      }
      return
    }

    if (action === 'chat:truncated') {
      applyUiRevisions(sessionId,payload.ui_revisions)
      historyVersions.set(sessionId,(historyVersions.get(sessionId) || 0)+1)
      questionResponses.delete(sessionId)
      uiResponses.delete(sessionId)
      // 编辑消息导致历史被截断：丢弃 from_seq 起的本地事件，否则会留着
      // 服务端已删除的旧回答。
      //
      // 无分页序号的实时事件（编辑前那轮的本地消息与流式片段）也要一起丢弃，
      // 否则新 run 的回复会追加到同一条 assistant 事件上，表现为两条回答
      // 挤进一个气泡。
      //
      // 例外是**本次编辑刚刚补入的本地用户消息**（eventId 以 `local:` 开头）：
      // 它代表编辑后的新提问，服务端不会把它推回来，截断时误删会让界面上
      // 少掉刚编辑的提问。
      const fromSeq = Number(payload.from_seq || 0)
      seenSequencesBySession.value={...seenSequencesBySession.value,[sessionId]:Math.max(0,fromSeq-1)}
      seenSequenceSetBySession.value={...seenSequenceSetBySession.value,[sessionId]:new Set([...(seenSequenceSetBySession.value[sessionId] || [])].filter((sequence)=>sequence<fromSeq))}
      const page=historyBySession.value[sessionId]
      if(page) historyBySession.value={...historyBySession.value,[sessionId]:{...page,loading:false}}
      historyCoverage.set(sessionId,(historyCoverage.get(sessionId) || []).map((item)=>({...item,end:Math.min(item.end,fromSeq-1)})).filter((item)=>item.end>=item.start))
      const current = eventsBySession.value[sessionId] || []
      const removedIds=new Set(current.filter((event)=>event.kind === 'user_message' && Number(event.messageSequence || 0)>=fromSeq).map((event)=>event.eventId.replace(/^message:/,'')))
      eventsBySession.value = {
        ...eventsBySession.value,
        [sessionId]: current.filter((event) => {
          const seq = Number(event.messageSequence ?? 0)
          // 有分页序号的：序号在截断点之前的保留。
          if (seq > 0) return seq < fromSeq
          // 本地新插入的用户消息保留；其余实时事件丢弃。
          return event.eventId.startsWith('local:')
        }).map((event)=>event.kind === 'tool_call' && event.uiResponse && (Number(event.uiResponse.seq || 0)>=fromSeq || removedIds.has(event.uiResponse.message_id)) ? {...event,uiResponse:undefined,uiExpired:false} : event),
      }
      // 流式合并状态同样要清：它记录着上一轮的 eventId 与序号水位，
      // 留着会让新轮的增量被合并进已删除的事件。
      const streamReset = { ...streamStateBySession.value }
      delete streamReset[sessionId]
      streamStateBySession.value = streamReset
      // 运行状态直接清除：新 run 会用自己的 run.started 重建。残留旧状态
// 会让侧栏继续显示一个已被删除的运行的时长。
      const runReset = { ...runStateBySession.value }
      delete runReset[sessionId]
      runStateBySession.value = runReset
      return
    }

    const streamState = ensureStreamState(sessionId)
    if (action === 'chat:response_start' || action === 'chat:thinking_chunk') {
      markRunStarted(sessionId, payload)
    }
    if (action === 'chat:retry') {
      const runId = String(payload.run_id || streamState.activeRunId || '')
      clearStreamingRunContent(sessionId, runId)
    }
    const abortedRunId = action === 'chat:aborted' ? String(payload.run_id || streamState.activeRunId || '') : ''
    const abortMessage = action === 'chat:aborted' ? String(payload.message || '已停止') : ''
    const result = adaptWsEvent(sessionId, action, payload, streamState)
    streamState.activeRunId = result.activeRunId
    if (typeof result.streamCounter === 'number') streamState.streamCounter = result.streamCounter
    appendEvents(sessionId, result.events)

    if (action === 'chat:response_end') {
      stampRunHistory(sessionId,String(payload.run_id || ''),Number(payload.seq || 0))
      // 先收尾残留流式事件，再落状态：光标与 isBusy 都依赖它们。
      finalizeStreamingEvents(sessionId, String(payload.run_id || ''))
      markRunFinished(sessionId, payload, 'completed')
    } else if (action === 'chat:error') {
      // 命令级错误（模型不可用、上一条还在生成等）不是运行终态：
      // 当成终态会把正在跑的运行标成失败，前后端状态分裂。
      if (payload.run_id || payload.fatal === true) {
        stampRunHistory(sessionId,String(payload.run_id || ''),Number(payload.seq || 0))
        finalizeStreamingEvents(sessionId, String(payload.run_id || ''))
        markRunFinished(sessionId, payload, 'failed')
      }
    } else if (action === 'chat:aborted') {
      stampRunHistory(sessionId,String(payload.run_id || ''),Number(payload.seq || 0))
      finalizeStreamingEvents(sessionId, String(payload.run_id || abortedRunId || ''))
      markRunEventsAborted(sessionId, abortedRunId, abortMessage)
      markRunFinished(sessionId, payload, 'aborted')
    }

    if (action === 'chat:background_result') {
      backgroundTasks.value = [{
        id: String(payload.task_id || `background-${Date.now()}`),
        title: String(payload.title || '后台任务'),
        description: String(payload.description || payload.message || payload.title || ''),
        message: String(payload.message || ''),
        state: (String(payload.state || 'completed') as AgentBackgroundTask['state']),
        createdAt: new Date().toISOString(),
      }, ...backgroundTasks.value].slice(0, 30)
    }
  }

  function markApprovalDecided(sessionId: string, approvalId: string, toolCallId: string, approved: boolean) {
    const current = removeApproval(eventsBySession.value[sessionId] || [], approvalId, toolCallId)
    eventsBySession.value = { ...eventsBySession.value, [sessionId]: current }
    const toolEvent: ToolCallEvent = {
      kind: 'tool_call',
      eventId: `tool:${sessionId}:${toolCallId}`,
      sessionId,
      timestamp: new Date().toISOString(),
      toolCallId,
      toolName: toolCallId || 'tool',
      args: {},
      status: approved ? 'running' : 'failed',
      error: approved ? '' : '用户拒绝执行',
    }
    appendEvents(sessionId, [toolEvent])
  }

  function setMode(sessionId: string, mode: AgentSessionMode) {
    modeBySession.value = { ...modeBySession.value, [sessionId]: mode }
    sessions.value = sessions.value.map((session) => session.id === sessionId ? { ...session, mode } : session)
  }

  function enqueueMessage(sessionId: string, payload: AgentQueuedMessagePayload) {
    const current = queuedMessagesBySession.value[sessionId] || []
    queuedMessagesBySession.value = {
      ...queuedMessagesBySession.value,
      [sessionId]: enqueueQueuedMessage(current, payload),
    }
  }

  function shiftNextQueuedMessage(sessionId: string): AgentQueuedMessage | null {
    const result = shiftQueuedMessage(queuedMessagesBySession.value[sessionId] || [])
    queuedMessagesBySession.value = {
      ...queuedMessagesBySession.value,
      [sessionId]: result.queue,
    }
    return result.item
  }

  function prependMessageToQueue(sessionId: string, item: AgentQueuedMessage) {
    queuedMessagesBySession.value = {
      ...queuedMessagesBySession.value,
      [sessionId]: prependQueuedMessage(queuedMessagesBySession.value[sessionId] || [], item),
    }
  }

  function moveQueuedMessageInSession(sessionId: string, id: string, targetIndex: number) {
    queuedMessagesBySession.value = {
      ...queuedMessagesBySession.value,
      [sessionId]: moveQueuedMessage(queuedMessagesBySession.value[sessionId] || [], id, targetIndex),
    }
  }

  function removeQueuedMessageFromSession(sessionId: string, id: string) {
    queuedMessagesBySession.value = {
      ...queuedMessagesBySession.value,
      [sessionId]: removeQueuedMessage(queuedMessagesBySession.value[sessionId] || [], id),
    }
  }

  function pauseQueueAutoConsume(sessionId: string) {
    queueAutoPausedBySession.value = { ...queueAutoPausedBySession.value, [sessionId]: true }
  }

  function resumeQueueAutoConsume(sessionId: string) {
    queueAutoPausedBySession.value = { ...queueAutoPausedBySession.value, [sessionId]: false }
  }

  function canAutoConsumeQueue(sessionId: string) {
    return Boolean((queuedMessagesBySession.value[sessionId] || []).length) && !queueAutoPausedBySession.value[sessionId]
  }

  return {
    sessions,
    activeSessionId,
    eventsBySession,
    loadingSessions,
    loadingMessages,
    sending,
    errorMessage,
    backgroundTasks,
    contextStatusBySession,
    runStateBySession,
    queuedMessagesBySession,
    queueAutoPausedBySession,
    activeSession,
    activeEvents,
    activeHistory,
    pendingApprovals,
    activeConnection,
    activeMode,
    activeContextStatus,
    activeQueuedMessages,
    isBusy,
    loadSessions,
    loadMoreSessions,
    loadingMoreSessions,
    hasMoreSessions,
    upsertSession,
    forgetSession,
    createSession,
    enterDraft,
    ensureSession,
    setDraftMode,
    deleteSession,
    selectSession,
    loadMessages,
    loadEarlierMessages,
    confirmUiResponse,
    confirmQuestionResponse,
    restoreFormState,
    isHydrated,
    ensureHydrated,
    addLocalUserMessage,
    markSessionRunning,
    applyWsMessage,
    /** 更新本地会话的模型选择（服务端已确认后调用）。 */
    replaceSessionProvider: (sessionId: string, providerKey: string, modelName = '') => {
      sessions.value = sessions.value.map((session) => (
        session.id === sessionId
          ? { ...session, provider_key: providerKey, model_name: modelName }
          : session
      ))
    },
    /** 读取会话已处理到的事件序号，用于重连时携带 last_seq。 */
    lastSequence: (sessionId: string) => seenSequencesBySession.value[sessionId] || 0,
    markApprovalDecided,
    setConnection,
    setMode,
    enqueueMessage,
    shiftNextQueuedMessage,
    prependMessageToQueue,
    moveQueuedMessageInSession,
    removeQueuedMessageFromSession,
    pauseQueueAutoConsume,
    resumeQueueAutoConsume,
    canAutoConsumeQueue,
  }
})
