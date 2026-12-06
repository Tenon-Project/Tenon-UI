import type { AgentMessageDto } from '../types/api.ts'
import type {
  AgentEvent,
  AssistantThinkingEvent,
  ApprovalRequestEvent,
  AssistantStatusEvent,
  AssistantTextEvent,
  FileChangeEvent,
  RunPhase,
  ToolCallEvent,
  UserMessageEvent,
} from '../types/events.ts'
import type { AttachmentItem } from '../types/session.ts'

export interface StreamState {
  activeRunId?: string
  streamCounter: number
  runStartedAt?: string
  thinkingSegment?: number
  /**
   * 当前正文段序号。
   *
   * 一轮回答的正文会被工具调用切成多段：每次工具**开始**就进入下一段。
   * 段序号决定正文事件 id（见 `textEventId`），让文本块与工具卡按调用
   * 顺序交替排列，而不是"整块正文 + 末尾一堆工具卡"。
   */
  textSegment?: number
  terminalToolCallIds?: string[]
}

export interface WsAdapterResult {
  events: AgentEvent[]
  activeRunId?: string
  streamCounter?: number
}

function nowIso() {
  return new Date().toISOString()
}

function recordValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function textValue(value: unknown, fallback = '') {
  return typeof value === 'string' && value.trim() ? value : fallback
}

function defaultSourcePluginId(toolName: string, fallback = '') {
  return toolName === 'task' ? 'agent-core' : fallback
}

function sourcePluginId(value: unknown, toolName: string, fallback = '') {
  return textValue(value, defaultSourcePluginId(toolName, fallback))
}

function toolStatusValue(value: unknown, success: boolean): ToolCallEvent['status'] {
  const status = textValue(value)
  if (status === 'idle' || status === 'running' || status === 'completed' || status === 'failed' || status === 'waiting_approval') {
    return status
  }
  return success ? 'completed' : 'failed'
}

function attachmentItems(value: unknown): AttachmentItem[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const normalized = recordValue(item)
    const artifactId = textValue(normalized.artifact_id, textValue(normalized.id))
    if (!artifactId) return []
    return [{
      artifact_id: artifactId,
      name: textValue(normalized.name, textValue(normalized.file_name, '未命名文件')),
      mime_type: textValue(normalized.mime_type, textValue(normalized.content_type)),
      size: Number(normalized.size || normalized.size_bytes || 0),
    }]
  })
}

function numberValue(value: unknown, fallback = 0) {
  const number = Number(value ?? fallback)
  return Number.isFinite(number) ? number : fallback
}

function optionalNumber(value: unknown): number | undefined {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : undefined
}

function thinkingEventId(sessionId: string, runKey: string, segment = 0) {
  return segment > 0 ? `thinking:${sessionId}:${runKey}:${segment}` : `thinking:${sessionId}:${runKey}`
}

/**
 * 正文事件 id：按段编号。
 *
 * 每段是独立事件，段序号来自工具调用边界（见 `StreamState.textSegment`）。
 * 段 0 沿用无后缀的 id，与既有的"无工具调用的回答"保持同一事件身份——
 * 这样没有工具的普通回答行为完全不变。
 */
function textEventId(sessionId: string, runKey: string, segment = 0) {
  return segment > 0 ? `assistant:${sessionId}:${runKey}:${segment}` : `assistant:${sessionId}:${runKey}`
}

function textArrayValue(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const text = typeof item === 'string' ? item.trim() : ''
    return text ? [text] : []
  })
}

/**
 * 读取正文段（`text_segments`）。与 `textArrayValue` 不同：**空串有语义**，
 * 不能按空过滤。
 *
 * 后端把每次工具调用记成一个切段边界，正文被切成「工具数 + 1」段；工具在
 * 正文**开始之前**调用时对应的段是空串（边界在 0），工具在正文**全部结束之后**
 * 调用时末段是空串（边界在正文长度）。前端历史投影靠"第 i 段之后插第 i 个
 * 工具卡"还原调用位置，因此段的个数必须严格等于工具数 + 1——一旦把空段过滤
 * 掉，段数缩水、索引右移，工具卡就会漂到正文之后，且最后几张卡丢失。
 *
 * 只丢弃非字符串项（防御异常数据），保留空串。
 */
function textSegmentValue(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

function persistedThinkingSegments(metadata: Record<string, unknown>, fallbackContent: string) {
  const segments = textArrayValue(metadata.thinking_segments)
  if (segments.length) return segments
  return fallbackContent ? [fallbackContent] : []
}

function isTerminalToolStatus(status: ToolCallEvent['status']) {
  return status === 'completed' || status === 'failed'
}

function advanceThinkingSegmentAfterTerminalTool(state: StreamState, toolCallId: string, status: ToolCallEvent['status']) {
  if (!isTerminalToolStatus(status)) return
  if (toolCallId) {
    const seen = state.terminalToolCallIds || []
    if (seen.includes(toolCallId)) return
    state.terminalToolCallIds = [...seen, toolCallId]
  }
  state.thinkingSegment = (state.thinkingSegment || 0) + 1
}

function durationMs(startedAt: unknown, endedAt: unknown) {
  const start = Date.parse(textValue(startedAt))
  const end = Date.parse(textValue(endedAt))
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return undefined
  return end - start
}

/**
 * 把终态快照拆成正文段事件。
 *
 * 后端在工具调用处记下正文偏移，随 `run.completed` 下发 `text_segments`。
 * 快照是"一次性重发整轮正文"的收尾事件：若拆成单一大段（沿用段 0 的
 * 事件 id），流式期间已按工具调用分出的段 1..N 会被**孤立**——它们不与
 * 任何收尾事件合并，光标停在半路，且整块快照正文（时间戳晚于工具卡）
 * 又跑到工具卡之后。按段拆分让每一段都有对应的收尾事件，与流式呈现一致。
 *
 * 无 `text_segments`（纯文本回答、旧数据）时回退为单段（段 0），行为与
 * 既有实现一致。
 *
 * 空段（工具在正文开始/结束处调用产生）直接跳过：流式期没有给空段发过
 * 任何文本事件，收尾时再补一个空文本块只会凭空多出一个空白段落。段的
 * 事件 id 仍按原始索引取，不与流式事件错位。
 *
 * @param sessionId 会话 id。
 * @param runId 运行 id。
 * @param snapshot 终态正文快照。
 * @param segments 后端切好的正文段；为空表示整块。
 * @param timestamp 收尾时间戳。
 * @returns 各段对应的 `assistant_text` 事件（done=true）。
 */
function snapshotTextEvents(
  sessionId: string,
  runId: string,
  snapshot: string,
  segments: string[],
  timestamp: string,
): AssistantTextEvent[] {
  if (!segments.length) {
    return [{
      kind: 'assistant_text',
      eventId: textEventId(sessionId, runId, 0),
      sessionId,
      timestamp,
      runId,
      content: snapshot,
      done: true,
      isStreaming: false,
      append: false,
    }]
  }
  return segments
    .map((segment, index): AssistantTextEvent => ({
      kind: 'assistant_text' as const,
      eventId: textEventId(sessionId, runId, index),
      sessionId,
      timestamp,
      runId,
      content: segment,
      done: true,
      isStreaming: false,
      append: false,
    }))
    .filter((event) => event.content.length > 0)
}

function fileChangeEvent(sessionId: string, payload: Record<string, unknown>, timestamp: string, runId: string): FileChangeEvent | null {
  const rawChanges = Array.isArray(payload.changes) ? payload.changes : []
  const changes = rawChanges.flatMap((item) => {
    const normalized = recordValue(item)
    const path = textValue(normalized.path, textValue(normalized.file))
    if (!path) return []
    const rawType = textValue(normalized.change_type, textValue(normalized.changeType, 'modified'))
    const changeType: 'added' | 'removed' | 'modified' = rawType === 'added' || rawType === 'removed' || rawType === 'modified' ? rawType : 'modified'
    return [{
      path,
      changeType,
      additions: numberValue(normalized.additions),
      deletions: numberValue(normalized.deletions),
      diff: textValue(normalized.diff),
    }]
  })
  if (!changes.length) return null
  const summary = recordValue(payload.summary)
  return {
    kind: 'file_change',
    eventId: `file-change:${sessionId}:${textValue(payload.change_id, timestamp)}`,
    sessionId,
    timestamp,
    runId,
    changes,
    summary: {
      added: numberValue(summary.added, changes.filter((item) => item.changeType === 'added').length),
      removed: numberValue(summary.removed, changes.filter((item) => item.changeType === 'removed').length),
      modified: numberValue(summary.modified, changes.filter((item) => item.changeType === 'modified').length),
    },
  }
}

function eventTime(message?: AgentMessageDto) {
  return message?.created_at || nowIso()
}

export function createUserMessageEvent(sessionId: string, content: string, attachments: AttachmentItem[] = []): UserMessageEvent {
  const timestamp = nowIso()
  return {
    kind: 'user_message',
    eventId: `local:user:${sessionId}:${timestamp}`,
    sessionId,
    timestamp,
    content,
    attachments,
  }
}

export function messageToEvents(sessionId: string, message: AgentMessageDto): AgentEvent[] {
  const timestamp = eventTime(message)
  const sequence = typeof message.seq === 'number' && message.seq > 0 ? message.seq : undefined
  if (message.role === 'user') {
    const metadata = recordValue(message.metadata)
    return [{
      kind: 'user_message',
      eventId: `message:${message.id}`,
      sessionId,
      timestamp,
      content: message.content || '',
      attachments: attachmentItems(metadata.attachments),
      messageSequence: sequence,
    } as UserMessageEvent]
  }

  if (message.role !== 'assistant') return []

  const metadata = recordValue(message.metadata)
  const runId = textValue(message.run_id, textValue(metadata.run_id))
  const content = message.content || ''
  const events: AgentEvent[] = []
  const runStartedAt = textValue(metadata.run_started_at)
  const runCompletedAt = textValue(metadata.run_completed_at)
  const runStatus = textValue(metadata.run_status)
  const thinkingContent = textValue(metadata.thinking_content)
  const thinkingSegments = persistedThinkingSegments(metadata, thinkingContent)
  const toolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : []
  if (content && runId && (runStatus === 'completed' || (!runStatus && runStartedAt && runCompletedAt))) {
    events.push({
      kind: 'assistant_status',
      eventId: `status:${sessionId}:${runId}:start`,
      sessionId,
      timestamp,
      runId,
      phase: 'completed',
      label: '已处理',
      startedAt: runStartedAt,
      endedAt: runCompletedAt,
      durationMs: durationMs(runStartedAt, runCompletedAt),
    })
  }

  const pushThinking = (index: number, segment: string) => {
    events.push({
      kind: 'assistant_thinking',
      eventId: thinkingEventId(sessionId, runId || message.id, index),
      sessionId,
      timestamp,
      runId,
      content: segment,
      done: true,
      isStreaming: false,
      durationMs: durationMs(runStartedAt, runCompletedAt),
    })
  }

  const pushToolCall = (index: number, call: Record<string, unknown>) => {
    const normalized = recordValue(call)
    const toolName = textValue(normalized.tool_name, textValue(normalized.name, `tool_${index + 1}`))
    const toolCallId = textValue(normalized.tool_call_id, textValue(normalized.call_id, `${message.id}:${index}`))
    const response=recordValue(recordValue(metadata.ui_responses)[toolCallId])
    events.push({
      kind: 'tool_call',
      eventId: `tool:${sessionId}:${toolCallId}`,
      sessionId,
      timestamp,
      runId: metadata.forked_history===true ? '':textValue(normalized.run_id, runId),
      historical:metadata.forked_history===true,
      toolCallId,
      toolName,
      uiVersion:Number(recordValue(metadata.ui_versions)[toolCallId]) || Number(response.version) || 0,
      ...(typeof response.message_id === 'string' && Number(response.version)>0 ? {uiResponse:{message_id:response.message_id,version:Number(response.version),seq:Number(response.seq) || undefined}} : {}),
      sourcePluginId: sourcePluginId(normalized.source_plugin_id, toolName),
      args: recordValue(normalized.args || normalized.arguments),
      result: normalized.result,
      error: textValue(normalized.error),
      status: textValue(normalized.status, 'completed') as ToolCallEvent['status'],
      riskLevel: textValue(normalized.risk_level),
      display: recordValue(normalized.display),
    })
  }

  const pushTextSegment = (index: number, segment: string) => {
    // 事件 id 必须与实时流的 `textEventId` 同方案：同一轮回答的正文事件在
    // 「刷新前（实时 chunk / 终态快照）」与「刷新后（历史投影）」是**同一段
    // 正文**，id 不一致会导致去重 / 合并失效、段重复或丢失。runId 缺失
    // （异常历史数据）时回落 message.id 保持唯一。
    events.push({
      kind: 'assistant_text',
      eventId: textEventId(sessionId, runId || message.id, index),
      sessionId,
      timestamp,
      runId,
      content: segment,
      done: true,
      isStreaming: false,
    })
  }

  // 思考段：折叠的过程段。
  // - 有正文段（新数据）时：思考段全部投在正文之前（过程内容），正文段与
  //   工具卡交错在后；
  // - 旧数据（只有 `thinking_segments` 没有 `text_segments`）：沿用既有的
  //   「思考段与工具卡交错」投影，保持旧会话刷新后的呈现不变。
  //
  // 正文段：后端把每次工具调用记成一个切段边界，正文被切成「工具数 + 1」
  // 段，有段且有工具调用时按「段0 → 工具0 → 段1 → 工具1 → …」交错还原，
  // 与实时流一致——工具卡停在被调用的位置，而不是整块正文之后。空段有
  // 位置语义（工具在正文开始前调用 → 首段空串，工具卡应排在正文**之前**），
  // 所以读取器保留空串——一旦按空过滤，段数缩水、插卡索引右移，工具卡会
  // 漂到正文之后且末卡丢失。
  const textSegments = textSegmentValue(metadata.text_segments)
  // 段数必须严格等于「工具数 + 1」，否则交错还原会错位（多段时末段正文
  // 丢失、少段时末张工具卡丢失）。异常数据（截断、手工改库）回落整块
  // 正文 + 尾部工具卡的保守投影，宁可位置不精确也不丢内容。
  const segmentsAligned = textSegments.length === toolCalls.length + 1
  const hasTextSegments = segmentsAligned && toolCalls.length > 0
  const shouldInterleaveThinking = !hasTextSegments
    && content && thinkingSegments.length > 1 && toolCalls.length > 0

  if (hasTextSegments) {
    thinkingSegments.forEach((segment, index) => {
      if (segment) pushThinking(index, segment)
    })
    // 交错：段 i 之后插第 i 个工具调用（它在该段的正文写完后触发）。
    textSegments.forEach((segment, index) => {
      if (segment) pushTextSegment(index, segment)
      const call = toolCalls[index]
      if (call) pushToolCall(index, call)
    })
  } else if (shouldInterleaveThinking) {
    // 旧数据：思考段与工具卡按位置交错，正文整体在最后。
    const timelineCount = Math.max(thinkingSegments.length, toolCalls.length)
    for (let index = 0; index < timelineCount; index += 1) {
      const segment = thinkingSegments[index]
      if (segment) pushThinking(index, segment)
      const call = toolCalls[index]
      if (call) pushToolCall(index, call)
    }
    if (content) pushTextSegment(0, content)
  } else {
    thinkingSegments.forEach((segment, index) => {
      if (segment) pushThinking(index, segment)
    })
    // 纯文本：整块正文，工具卡排在后面（与既有行为一致）。
    if (content) pushTextSegment(0, content)
    toolCalls.forEach((call, index) => {
      if (call) pushToolCall(index, call)
    })
  }

  const runError = textValue(metadata.run_error)
  if ((runStatus === 'failed' || runStatus === 'cancelled') && runError) {
    events.push({
      kind: 'assistant_status',
      eventId: `status:${sessionId}:${runId || message.id}:history`,
      sessionId,
      timestamp,
      runId,
      phase: 'failed',
      label: runError,
      startedAt: runStartedAt,
      endedAt: runCompletedAt,
      durationMs: durationMs(runStartedAt, runCompletedAt),
    })
    events.push({
      kind: 'error',
      eventId: `error:${sessionId}:${runId || message.id}:history`,
      sessionId,
      timestamp,
      runId,
      message: runError,
      retryable: true,
    })
  }

  // 历史投影的所有子事件共享同一条消息的分页序号，供「加载更早」求游标。
  for (const event of events) event.messageSequence = sequence
  return events
}

export function messagesToEvents(sessionId: string, messages: AgentMessageDto[]): AgentEvent[] {
  return messages.flatMap((message) => messageToEvents(sessionId, message))
}

export function activeRunPartialToEvent(sessionId: string, activeRun: Record<string, unknown>): AssistantTextEvent | null {
  const runId = textValue(activeRun.id, textValue(activeRun.run_id))
  const content = textValue(activeRun.partial_response, textValue(activeRun.partialResponse))
  if (!runId || !content) return null
  return {
    kind: 'assistant_text',
    eventId: `assistant:${sessionId}:${runId}`,
    sessionId,
    timestamp: textValue(activeRun.updated_at, textValue(activeRun.started_at, nowIso())),
    runId,
    content,
    done: false,
    isStreaming: true,
  }
}

/**
 * 事件信封 → 内部渲染语义的映射。
 *
 * 后端已统一为 `agent:event` 信封；这里保留与既有分支等价的 action 名称，
 * 让渲染层不必感知协议演进。``payload`` 会与信封解包后的字段合并。
 */
const ENVELOPE_TYPE_TO_ACTION: Record<string, string> = {
  'run.started': 'chat:response_start',
  'assistant.delta': 'chat:response_chunk',
  'assistant.thinking': 'chat:thinking_chunk',
  // 工具调用的实时开始 / 结束。后端在工具**被调用的当下**就发 started
  // （running），结束时发 finished（终态 + 结果）。前端按 toolCallId 把
  // 两者合并成同一张卡，卡片因此出现在调用发生处而不是运行末尾。
  // 旧的 `tool.started` / `tool.finished` 保留兼容（历史客户端载荷）。
  'tool_call.started': 'chat:tool_started',
  'tool_call.finished': 'chat:tool_result',
  'tool.started': 'chat:tool_started',
  'tool.finished': 'chat:tool_result',
  // 审批请求：后端 EventType 的权威值是 `approval.required`（contracts.py）。
  // 历史上这里只映射了 `approval.requested`，而后端根本不发这个名字——
  // 审批卡在实时链路上**静默不渲染**（信封被原样丢弃），用户感知就是
  // "卡死"。两个名字都收，兼容历史版本错配。
  'approval.required': 'chat:deferred_tool',
  'approval.requested': 'chat:deferred_tool',
  'approval.resolved': 'chat:tool_result',
  'context.usage': 'chat:context_status',
  'run.completed': 'chat:response_end',
  'run.failed': 'chat:error',
  'run.cancelled': 'chat:aborted',
  'file.changed': 'chat:file_change',
  'artifact.added': 'chat:file_change',
  'subagent.started': 'chat:subagent',
  'subagent.progress': 'chat:subagent',
  'subagent.finished': 'chat:subagent',
  // 宿主 EventType 里实际在发、但没有映射就会被整体丢弃的类型。
  // 缺 `error` 时，模型不可用等命令失败前端完全无感——界面停在
  // "处理中"，直到 55s 看门狗才报"响应超时"，用户感知就是"卡死"。
  'error': 'chat:error',
  'run.aborting': 'chat:run_aborting',
  'session.mode_changed': 'chat:mode_changed',
  'compaction.completed': 'chat:compaction',
  'compaction.skipped': 'chat:compaction',
  'context.compacted': 'chat:compacted',
  'session.title': 'chat:title',
  'question.asked': 'chat:question',
  // 历史被截断（编辑消息导致）。必须映射，否则前端会留着已被删除的回答，
  // 出现"提问改了、旧回答还在"的矛盾画面。
  'session.truncated': 'chat:truncated',
}

/**
 * 把统一信封解包为内部 (action, payload)。
 *
 * 非信封消息原样返回，保持与旧客户端的兼容。
 *
 * @param action WebSocket 消息的 action。
 * @param payload WebSocket 消息的 data。
 * @returns 内部使用的 action 与合并后的 payload。
 */
export function unwrapEventEnvelope(
  action: string,
  payload: Record<string, unknown>,
): { action: string; payload: Record<string, unknown> } {
  if (action !== 'agent:event') return { action, payload }

  const type = textValue(payload.type)
  const mapped = type === 'approval.resolved' && recordValue(payload.payload).request_id
    ? 'chat:question_answered' : ENVELOPE_TYPE_TO_ACTION[type]
  if (!mapped) return { action, payload }

  const body = recordValue(payload.payload)
  return {
    action: mapped,
    payload: {
      ...body,
      // 信封字段是服务端权威值，覆盖载荷里的同名副本，避免拼错的历史载荷误导渲染。
      run_id: textValue(payload.run_id, textValue(body.run_id)),
      seq: payload.seq,
      event_type: type,
    },
  }
}

export function adaptWsEvent(
  sessionId: string,
  rawAction: string,
  rawPayload: Record<string, unknown>,
  state: StreamState,
): WsAdapterResult {
  const { action, payload } = unwrapEventEnvelope(rawAction, rawPayload ?? {})
  const timestamp = textValue(payload.timestamp, nowIso())
  const runId = textValue(payload.run_id, state.activeRunId || `stream:${++state.streamCounter}`)

  if (action === 'chat:question' || action === 'chat:question_answered') {
    const requestId = textValue(payload.request_id)
    if (!requestId) return { events: [], activeRunId: state.activeRunId, streamCounter: state.streamCounter }
    return {
      events: [{ kind: 'tool_call', eventId: `question:${sessionId}:${requestId}`, sessionId, timestamp, runId,
        toolCallId: `question:${requestId}`, toolName: 'ask_user',
        args: action === 'chat:question' ? payload : {},
        status: 'completed', result: action === 'chat:question_answered' || payload.answered === true ? { answered: true, request_id: requestId, answers:recordValue(payload.answers) } : undefined }],
      activeRunId: state.activeRunId, streamCounter: state.streamCounter,
    }
  }

  if (action === 'chat:response_start') {
    state.runStartedAt = timestamp
    state.thinkingSegment = 0
    state.textSegment = 0
    state.terminalToolCallIds = []
    const status: AssistantStatusEvent = {
      kind: 'assistant_status',
      eventId: `status:${sessionId}:${runId}:start`,
      sessionId,
      timestamp,
      runId,
      phase: 'generating',
      label: 'Agent 正在生成回复',
      startedAt: timestamp,
    }
    return { events: [status], activeRunId: runId, streamCounter: state.streamCounter }
  }

  if (action === 'chat:thinking_chunk') {
    const thinking: AssistantThinkingEvent = {
      kind: 'assistant_thinking',
      eventId: thinkingEventId(sessionId, runId, state.thinkingSegment || 0),
      sessionId,
      timestamp,
      runId,
      content: textValue(payload.delta, textValue(payload.content)),
      done: Boolean(payload.done),
      isStreaming: !payload.done,
      append: payload.append !== false,
      sequence: optionalNumber(payload.sequence),
      durationMs: durationMs(state.runStartedAt, timestamp),
    }
    return { events: [thinking], activeRunId: runId, streamCounter: state.streamCounter }
  }

  if (action === 'chat:response_chunk') {
    const text: AssistantTextEvent = {
      kind: 'assistant_text',
      eventId: textEventId(sessionId, runId, state.textSegment || 0),
      sessionId,
      timestamp,
      runId,
      content: textValue(payload.delta, textValue(payload.content)),
      done: Boolean(payload.done),
      isStreaming: !payload.done,
      append: payload.append !== false,
      sequence: optionalNumber(payload.sequence),
    }
    return { events: [text], activeRunId: runId, streamCounter: state.streamCounter }
  }

  if (action === 'chat:retry') {
    state.thinkingSegment = 0
    state.terminalToolCallIds = []
    const attempt = Number(payload.attempt || 0)
    const maxAttempts = Number(payload.max_attempts || 0)
    const waitSeconds = Number(payload.wait_seconds || 0)
    const suffix = maxAttempts > 0 ? `（${attempt}/${maxAttempts}）` : ''
    const waitText = waitSeconds > 0 ? `，${waitSeconds.toFixed(1)} 秒后重试` : ''
    const status: AssistantStatusEvent = {
      kind: 'assistant_status',
      eventId: `status:${sessionId}:${runId}:start`,
      sessionId,
      timestamp,
      runId,
      phase: 'generating',
      label: `LLM 调用失败，正在自动重试${suffix}${waitText}`,
    }
    return { events: [status], activeRunId: runId, streamCounter: state.streamCounter }
  }

  if (action === 'chat:response_end') {
    const content = textValue(payload.snapshot, textValue(payload.content))
    const events: AgentEvent[] = []
    if (content) {
      // 终态快照按后端切好的 `text_segments` 拆段收尾：与流式期间的分段
      // 一一对应，工具卡因此停在"段与段之间"，而不是整块正文之后。
      const segments = Array.isArray(payload.text_segments)
        ? payload.text_segments.filter((item) => typeof item === 'string') as string[]
        : []
      events.push(...snapshotTextEvents(sessionId, runId, content, segments, timestamp))
    }
    // 断线重放会把整轮的工具调用随终态一起补发（后端从消息内联结构投影），
    // 不消费它们的话重连后工具卡会消失——而历史投影路径在同一次会话里
    // 已经渲染过这些卡片，两边不一致会表现为"刷新后卡片回来了、断线重连
    // 反而丢了"。
    const replayedCalls = Array.isArray(payload.tool_calls) ? payload.tool_calls : []
    replayedCalls.forEach((call, index) => {
      const normalized = recordValue(call)
      const toolName = textValue(normalized.tool_name, textValue(normalized.name, `tool_${index + 1}`))
      const toolCallId = textValue(normalized.tool_call_id, textValue(normalized.call_id, `${runId}:${index}`))
      events.push({
        kind: 'tool_call',
        eventId: `tool:${sessionId}:${toolCallId}`,
        sessionId,
        timestamp,
        runId,
        toolCallId,
        toolName,
        sourcePluginId: sourcePluginId(normalized.source_plugin_id, toolName),
        args: recordValue(normalized.args || normalized.arguments),
        result: normalized.result,
        error: textValue(normalized.error),
        status: textValue(normalized.status, 'completed') as ToolCallEvent['status'],
        riskLevel: textValue(normalized.risk_level),
        display: recordValue(normalized.display),
      })
    })
    const startedAt = textValue(payload.started_at, state.runStartedAt || timestamp)
    events.push({
      kind: 'assistant_status',
      eventId: `status:${sessionId}:${runId}:start`,
      sessionId,
      timestamp: startedAt,
      runId,
      phase: 'completed',
      label: '已处理',
      startedAt,
      endedAt: timestamp,
      durationMs: durationMs(startedAt, timestamp),
    })
    state.runStartedAt = undefined
    state.thinkingSegment = undefined
    state.terminalToolCallIds = undefined
    return { events, activeRunId: undefined, streamCounter: state.streamCounter }
  }

  if (action === 'chat:deferred_tool') {
    const toolCallId = textValue(payload.call_id)
    const toolName = textValue(payload.tool_name, 'tool')
    const args = recordValue(payload.args)
    const riskLevel = textValue(payload.risk_level, 'write')
    const tool: ToolCallEvent = {
      kind: 'tool_call',
      eventId: `tool:${sessionId}:${toolCallId}`,
      sessionId,
      timestamp,
      runId,
      toolCallId,
      toolName,
      args,
      status: 'waiting_approval',
      riskLevel,
      display: recordValue(payload.display),
      sourcePluginId: sourcePluginId(payload.source_plugin_id, toolName, 'agent-ops-module'),
    }
    const approval: ApprovalRequestEvent = {
      kind: 'approval_request',
      eventId: `approval:${sessionId}:${textValue(payload.approval_id, toolCallId)}`,
      sessionId,
      timestamp,
      runId,
      approvalId: textValue(payload.approval_id),
      toolCallId,
      toolName,
      args,
      riskLevel,
      display: recordValue(payload.display),
      warning: textValue(payload.warning),
      needsOtp: Boolean(payload.needs_otp),
      expiresAt: textValue(payload.expires_at),
    }
    return { events: [tool, approval], activeRunId: runId, streamCounter: state.streamCounter }
  }

  if (action === 'chat:tool_started') {
    // 工具被调用的**当下**：在调用发生处插一张运行中的卡。随后的
    // `chat:tool_result`（finished）按 toolCallId 原地合并，更新状态与
    // 结果，但**保留本事件的 timestamp**——卡片锚定在调用时刻，不会被
    // 结束事件或 run.completed 的批量补发推到时间线末尾。
    //
    // 同时把正文推进到下一段：后端在工具开始处记下了正文偏移（切段点），
    // 此后的正文属于新段。这样文本块与工具卡按调用顺序交替排列。
    const toolCallId = textValue(payload.call_id)
    if (!toolCallId) return { events: [], activeRunId: state.activeRunId, streamCounter: state.streamCounter }
    state.textSegment = (state.textSegment || 0) + 1
    const toolName = textValue(payload.tool_name, 'tool')
    const tool: ToolCallEvent = {
      kind: 'tool_call',
      eventId: `tool:${sessionId}:${toolCallId}`,
      sessionId,
      timestamp,
      runId,
      toolCallId,
      toolName,
      args: recordValue(payload.args),
      status: 'running',
      sourcePluginId: sourcePluginId(payload.source_plugin_id, toolName),
    }
    return { events: [tool], activeRunId: state.activeRunId, streamCounter: state.streamCounter }
  }

  if (action === 'chat:tool_result') {
    const toolCallId = textValue(payload.call_id)
    const toolName = textValue(payload.tool_name, toolCallId || 'tool')
    const payloadStatus = textValue(payload.status)
    const success = payload.success !== false
    const status = toolStatusValue(payloadStatus, success)
    advanceThinkingSegmentAfterTerminalTool(state, toolCallId, status)
    const tool: ToolCallEvent = {
      kind: 'tool_call',
      eventId: `tool:${sessionId}:${toolCallId}`,
      sessionId,
      timestamp,
      runId,
      toolCallId,
      toolName,
      args: recordValue(payload.args),
      result: payload,
      error: success ? '' : textValue(payload.error, textValue(payload.message, '工具调用失败')),
      status,
      sourcePluginId: sourcePluginId(payload.source_plugin_id, toolName, 'agent-ops-module'),
    }
    return { events: [tool], activeRunId: state.activeRunId, streamCounter: state.streamCounter }
  }

  if (action === 'chat:subagent') {
    // 子代理生命周期统一投影成一行状态：用户只关心它在做什么、是否还在进行。
    const taskId = textValue(payload.task_id, textValue(payload.description, 'subagent'))
    const status = textValue(payload.status)
    const finished = status === 'completed' || status === 'failed'
    const label = textValue(
      payload.description,
      textValue(payload.message, textValue(payload.error, '子智能体')),
    )
    const phase: RunPhase = status === 'failed' ? 'failed' : (finished ? 'completed' : 'executing_tool')
    return {
      events: [{
        kind: 'assistant_status',
        eventId: `subagent:${sessionId}:${taskId}`,
        sessionId,
        timestamp,
        runId,
        phase,
        label,
      }],
      activeRunId: state.activeRunId,
      streamCounter: state.streamCounter,
    }
  }

  if (action === 'chat:compacted') {
    const compacted = payload.compacted !== false
    return {
      events: [{
        kind: 'assistant_status',
        eventId: `compacted:${sessionId}:${textValue(payload.reason, 'manual')}:${timestamp}`,
        sessionId,
        timestamp,
        runId,
        phase: compacted ? 'completed' : 'failed',
        label: compacted ? '已整理较早的对话内容' : '本次未能整理对话内容',
      }],
      activeRunId: state.activeRunId,
      streamCounter: state.streamCounter,
    }
  }

  if (action === 'chat:title') {
    // 标题变更没有对应的时间线事件，由 store 直接更新会话列表。
    return { events: [], activeRunId: state.activeRunId, streamCounter: state.streamCounter }
  }

  if (action === 'chat:background_result') {
    return {
      events: [{
        kind: 'assistant_status',
        eventId: `background:${sessionId}:${textValue(payload.task_id, timestamp)}`,
        sessionId,
        timestamp,
        phase: textValue(payload.state) === 'failed' ? 'failed' : 'executing_tool',
        label: textValue(payload.description, textValue(payload.message, textValue(payload.title, '后台任务更新'))),
      }],
      activeRunId: state.activeRunId,
      streamCounter: state.streamCounter,
    }
  }

  if (action === 'chat:file_change') {
    const event = fileChangeEvent(sessionId, payload, timestamp, runId)
    return { events: event ? [event] : [], activeRunId: state.activeRunId, streamCounter: state.streamCounter }
  }

  if (action === 'chat:aborted') {
    state.runStartedAt = undefined
    state.thinkingSegment = undefined
    state.terminalToolCallIds = undefined
    return {
      events: [{
        kind: 'assistant_status',
        eventId: `status:${sessionId}:${runId}:start`,
        sessionId,
        timestamp,
        runId,
        phase: 'failed',
        label: textValue(payload.message, '已停止'),
      }],
      activeRunId: undefined,
      streamCounter: state.streamCounter,
    }
  }

  if (action === 'chat:error') {
    const message = textValue(payload.message, 'Agent 运行失败')
    const startedAt = textValue(payload.started_at, state.runStartedAt || timestamp)
    state.runStartedAt = undefined
    state.thinkingSegment = undefined
    state.terminalToolCallIds = undefined
    return {
      events: [
        {
          kind: 'assistant_status',
          eventId: `status:${sessionId}:${runId}:start`,
          sessionId,
          timestamp: startedAt,
          runId,
          phase: 'failed',
          label: message,
          startedAt,
          endedAt: timestamp,
          durationMs: durationMs(startedAt, timestamp),
        },
        {
          kind: 'error',
          eventId: `error:${sessionId}:${timestamp}`,
          sessionId,
          timestamp,
          runId,
          message,
          retryable: true,
        },
      ],
      activeRunId: undefined,
      streamCounter: state.streamCounter,
    }
  }

  return { events: [], activeRunId: state.activeRunId, streamCounter: state.streamCounter }
}
