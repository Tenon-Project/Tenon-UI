/**
 * 时间线分组投影。
 *
 * 后端事件流是扁平的：一轮回答里会依次出现状态行（thinking/executing）、
 * 思考正文、若干工具卡、更多状态行……如果直接把每一条都渲染成独立行，
 * 一轮长任务会占满整屏，而用户真正要读的只有最终回答。
 *
 * assistant-ui 的做法是把这些「过程性内容」收进一个可折叠的 reasoning 段：
 * 折叠时只显示一行摘要（"思考中 · 调用了 3 个工具"），展开才铺开细节。
 *
 * 这里只做**投影**，不改 store 里的事件数据：输入扁平事件数组，输出
 * 渲染条目数组（原文条目 + 派生的过程段条目）。这样流式合并、去重、
 * 虚拟滚动都不需要知道分组的存在。
 */
import type { AgentEvent } from '../../../types/events.ts'

/**
 * 过程段的成员事件类型：只有这些会被吸进折叠段。
 *
 * 刻意**不含** `tool_call`：工具调用是用户要看到的实际动作（参考
 * Zcode / Codex 的展示），必须常驻在时间线里、出现在被调用的位置，
 * 不能被折叠成一行"处理过程"藏起来。只有思考 / 状态这类纯过程内容
 * 才收进折叠段。
 */
export type ProcessMemberKind = 'assistant_thinking' | 'assistant_status'

/** 过程段的成员事件。 */
export type ProcessMemberEvent = Extract<AgentEvent, { kind: ProcessMemberKind }>

/**
 * 过程段渲染条目。
 *
 * `eventId` 参与虚拟滚动的 key，必须稳定：用段内第一条成员的事件 id 派生，
 * 后续成员到达（流式）不会改变 key，从而不会让整段重建。
 */
export interface ProcessGroupEntry {
  kind: 'process_group'
  eventId: string
  sessionId: string
  timestamp: string
  /** 段内成员，保持原始顺序。 */
  members: ProcessMemberEvent[]
  /** 是否仍有尚未结束的成员（思考流式中 / 运行进行中）。 */
  active: boolean
}

/** 非过程类事件原样透传。 */
export type TimelineEntry = Exclude<AgentEvent, { kind: ProcessMemberKind }> | ProcessGroupEntry

/** 判断事件是否属于过程段。 */
export function isProcessMember(event: AgentEvent): event is ProcessMemberEvent {
  return event.kind === 'assistant_thinking' || event.kind === 'assistant_status'
}

/** 判断一个过程段成员是否还在进行中。 */
function isMemberActive(event: ProcessMemberEvent): boolean {
  if (event.kind === 'assistant_thinking') return event.isStreaming
  return event.phase === 'generating' || event.phase === 'executing_tool' ||
    event.phase === 'waiting_approval' || event.phase === 'aborting'
}

/**
 * 审批请求要不要打断过程段。
 *
 * 审批卡是**必须立即看到**的交互（有超时、有二次验证），把它藏进折叠段
 * 会让人错过。因此审批事件会终止当前过程段，自己独立成行，之后的过程
 * 内容另起一段。
 */
function isProcessBoundary(event: AgentEvent): boolean {
  if (event.kind === 'approval_request') return true
  // 助手正文开始输出即意味着「过程结束、结果开始」，正文不应被折叠。
  if (event.kind === 'assistant_text') return true
  // 用户消息、错误、文件变更、产物、连接状态都属于段外内容。
  return event.kind === 'user_message' || event.kind === 'error' ||
    event.kind === 'file_change' || event.kind === 'artifact' ||
    event.kind === 'connection'
}

/**
 * 把扁平事件列表投影成渲染条目列表。
 *
 * 规则：
 * - 连续的过程类事件（思考 / 状态行）合并为一个 `process_group`；
 * - 工具调用**不进折叠段**：作为顶层条目按时间戳插在调用发生处（常驻
 *   可见），与正文、思考段交替出现——"什么时候调用就显示在哪"；
 * - 遇到段外事件（正文 / 审批 / 用户消息 / 错误…）就切断当前段；
 * - 单个过程事件也会成段。
 *
 * Parameters
 * ----------
 * events:
 *   时间线事件，按时间升序。
 *
 * Returns
 * -------
 * TimelineEntry[]
 *   渲染条目；段外事件保持原对象引用，便于上层继续按 `eventId` 匹配。
 */
export function groupTimelineEvents(events: AgentEvent[]): TimelineEntry[] {
  const entries: TimelineEntry[] = []
  let members: ProcessMemberEvent[] = []

  const flush = () => {
    if (!members.length) return
    const first = members[0]
    entries.push({
      kind: 'process_group',
      // 用首成员事件 id 派生：流式追加成员不会改变段 key。
      eventId: `process:${first.eventId}`,
      sessionId: first.sessionId,
      timestamp: first.timestamp,
      members,
      active: members.some(isMemberActive),
    })
    members = []
  }

  for (const event of events) {
    if (isProcessMember(event)) {
      members.push(event)
      continue
    }
    if (isProcessBoundary(event)) {
      flush()
      entries.push(event)
      continue
    }
    // 工具卡、未知类型等按段外内容处理：先收口当前过程段，再原样透传，
    // 让工具卡按自身时间戳落在调用发生处。
    flush()
    entries.push(event)
  }
  flush()
  return entries
}