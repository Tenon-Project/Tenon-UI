/**
 * LLM 对话审计的报文解析、指标计算与格式化工具。
 *
 * 兼容以下多种审计报文落块形态：
 * 1. PydanticAI `ModelMessagesTypeAdapter` 快照（`kind: 'request' | 'response'` + `parts[]`）
 * 2. OpenAI Chat Completions（`messages[]` / `choices[]`）
 * 3. OpenAI Responses API（`instructions` / `input` / `output`）
 * 4. Anthropic Messages（`system` / `messages[]` / `content[]`）
 * 5. 纯文本与通用 `{ output, blocks }` 结构
 */
import type { AgentRequestSummary } from '../services/agentConfigApi'

export type TranscriptRole = 'system' | 'user' | 'assistant' | 'thinking' | 'tool'

export interface TranscriptItem {
  id: string
  role: TranscriptRole
  side: 'request' | 'response'
  label?: string
  text: string
  toolName?: string
  toolCallId?: string
  toolArgs?: string
  toolResult?: string
  isError?: boolean
  defaultCollapsed?: boolean
}

export interface ParsedTranscript {
  items: TranscriptItem[]
  counts: Record<TranscriptRole | 'all', number>
}

export interface PhaseShareMetrics {
  hasTimingBreakdown: boolean
  totalMs: number
  ttftMs: number | null
  decodeMs: number | null
  ttftPct: number
  decodePct: number
  outputSpeedTps: number | null
  cacheHitRatePct: number | null
  totalTokens: number
  uncachedInputTokens: number
  cachedTokens: number
  outputTokens: number
  reasoningTokens: number
  uncachedInputPct: number
  cachedPct: number
  outputPct: number
  rawPayloadBytes: number
  storedBytes: number
  sharedBytes: number
  savedBytes: number
  savingsPct: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function stringifyCompact(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return ''
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function extractTextContent(content: unknown): string {
  if (content === null || content === undefined) return ''
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    const chunks: string[] = []
    for (const part of content) {
      if (typeof part === 'string') {
        if (part) chunks.push(part)
        continue
      }
      if (!isRecord(part)) {
        chunks.push(stringifyCompact(part))
        continue
      }
      const kind = String(part.type || part.kind || part.part_kind || '')
      if (typeof part.text === 'string') {
        chunks.push(part.text)
      } else if (typeof part.content === 'string') {
        chunks.push(part.content)
      } else if (kind === 'image_url' || kind === 'image-url' || kind === 'binary') {
        const rawUrl = isRecord(part.image_url) ? part.image_url.url : part.url
        chunks.push(rawUrl ? `[媒体内容: ${String(rawUrl)}]` : `[二进制内容${part.media_type ? `: ${String(part.media_type)}` : ''}]`)
      } else {
        chunks.push(stringifyCompact(part))
      }
    }
    return chunks.filter(Boolean).join('\n')
  }
  return stringifyCompact(content)
}

function formatToolPayload(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return ''
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2)
      } catch {
        return value
      }
    }
    return value
  }
  return stringifyCompact(value)
}

/** 将块容器展开为平铺消息列表，用于前缀去重。 */
function unwrapContainers(blocks: unknown[]): unknown[] {
  const result: unknown[] = []
  for (const block of blocks) {
    if (Array.isArray(block)) {
      result.push(...block)
    } else if (isRecord(block) && Array.isArray(block.messages) && !('parts' in block)) {
      if (typeof block.system === 'string' && block.system.trim()) {
        result.push({ role: 'system', content: block.system })
      } else if (Array.isArray(block.system) && block.system.length > 0) {
        result.push({ role: 'system', content: block.system })
      }
      if (typeof block.instructions === 'string' && block.instructions.trim()) {
        result.push({ role: 'system', content: block.instructions })
      }
      result.push(...block.messages)
    } else {
      result.push(block)
    }
  }
  return result
}

function normalizeMessageFingerprint(item: unknown): string {
  if (!isRecord(item)) return stringifyCompact(item)
  if (Array.isArray(item.parts)) {
    const cleanParts = item.parts.map((part) => {
      if (!isRecord(part)) return part
      const { timestamp: _ts, id: _id, ...rest } = part
      return rest
    })
    return JSON.stringify({
      kind: item.kind || '',
      instructions: item.instructions || '',
      parts: cleanParts,
    })
  }
  const { timestamp: _ts, id: _id, ...rest } = item
  return JSON.stringify(rest)
}

function stripRepeatedPrefix(requestBlocks: unknown[], responseBlocks: unknown[]): unknown[] {
  const reqFlat = unwrapContainers(requestBlocks)
  const respFlat = unwrapContainers(responseBlocks)
  if (!reqFlat.length || respFlat.length <= reqFlat.length) {
    return responseBlocks
  }
  for (let i = 0; i < reqFlat.length; i += 1) {
    if (normalizeMessageFingerprint(reqFlat[i]) !== normalizeMessageFingerprint(respFlat[i])) {
      return responseBlocks
    }
  }
  return respFlat.slice(reqFlat.length)
}

function pushPydanticMessage(
  msg: Record<string, unknown>,
  side: 'request' | 'response',
  items: TranscriptItem[],
  seenInstructions: Set<string>,
  nextId: () => string,
) {
  const instructions = typeof msg.instructions === 'string' ? msg.instructions.trim() : ''
  if (instructions && !seenInstructions.has(instructions)) {
    seenInstructions.add(instructions)
    items.push({
      id: nextId(),
      role: 'system',
      side,
      label: 'Instructions',
      text: instructions,
      defaultCollapsed: true,
    })
  }

  const parts = Array.isArray(msg.parts) ? msg.parts : []
  for (const rawPart of parts) {
    if (!isRecord(rawPart)) continue
    const partKind = String(rawPart.part_kind || rawPart.type || rawPart.kind || '')
    if (partKind === 'system-prompt') {
      const text = extractTextContent(rawPart.content)
      if (!text.trim()) continue
      items.push({
        id: nextId(),
        role: 'system',
        side,
        label: 'System Prompt',
        text,
        defaultCollapsed: true,
      })
    } else if (partKind === 'user-prompt') {
      const text = extractTextContent(rawPart.content)
      if (!text.trim()) continue
      items.push({
        id: nextId(),
        role: 'user',
        side,
        label: 'User',
        text,
        defaultCollapsed: false,
      })
    } else if (partKind === 'thinking') {
      const text = extractTextContent(rawPart.content ?? rawPart.thinking)
      if (!text.trim()) continue
      items.push({
        id: nextId(),
        role: 'thinking',
        side,
        label: 'Thinking',
        text,
        defaultCollapsed: true,
      })
    } else if (partKind === 'text') {
      const text = extractTextContent(rawPart.content ?? rawPart.text)
      if (!text.trim()) continue
      items.push({
        id: nextId(),
        role: 'assistant',
        side,
        label: 'Assistant',
        text,
        defaultCollapsed: false,
      })
    } else if (partKind === 'tool-call' || partKind === 'builtin-tool-call') {
      const toolName = String(rawPart.tool_name || rawPart.name || 'tool')
      const callId = String(rawPart.tool_call_id || rawPart.id || '')
      const argsText = formatToolPayload(rawPart.args ?? rawPart.arguments ?? rawPart.input)
      items.push({
        id: nextId(),
        role: 'tool',
        side,
        label: toolName,
        text: argsText,
        toolName,
        toolCallId: callId || undefined,
        toolArgs: argsText,
        defaultCollapsed: true,
      })
    } else if (partKind === 'tool-return' || partKind === 'builtin-tool-return' || partKind === 'retry-prompt') {
      const toolName = String(rawPart.tool_name || rawPart.name || (partKind === 'retry-prompt' ? 'retry-prompt' : 'tool'))
      const callId = String(rawPart.tool_call_id || rawPart.id || '')
      const resultText = formatToolPayload(rawPart.content ?? rawPart.result)
      items.push({
        id: nextId(),
        role: 'tool',
        side,
        label: toolName,
        text: resultText,
        toolName,
        toolCallId: callId || undefined,
        toolResult: resultText,
        isError: partKind === 'retry-prompt',
        defaultCollapsed: true,
      })
    }
  }
}

function pushOpenAiChatMessage(
  msg: Record<string, unknown>,
  side: 'request' | 'response',
  items: TranscriptItem[],
  nextId: () => string,
) {
  const roleRaw = String(msg.role || '').toLowerCase()
  const reasoning = extractTextContent(msg.reasoning_content ?? msg.reasoning)
  if (reasoning.trim()) {
    items.push({
      id: nextId(),
      role: 'thinking',
      side,
      label: 'Reasoning',
      text: reasoning,
      defaultCollapsed: true,
    })
  }

  if (roleRaw === 'tool') {
    const toolName = String(msg.name || 'tool')
    const callId = String(msg.tool_call_id || '')
    const resultText = formatToolPayload(msg.content)
    items.push({
      id: nextId(),
      role: 'tool',
      side,
      label: toolName,
      text: resultText,
      toolName,
      toolCallId: callId || undefined,
      toolResult: resultText,
      defaultCollapsed: true,
    })
    return
  }

  const contentParts = Array.isArray(msg.content) ? msg.content : null
  if (contentParts && contentParts.some((entry) => isRecord(entry) && ('type' in entry))) {
    const textChunks: string[] = []
    for (const part of contentParts) {
      if (!isRecord(part)) {
        if (typeof part === 'string') textChunks.push(part)
        continue
      }
      const pType = String(part.type || '')
      if (pType === 'thinking') {
        const thought = extractTextContent(part.thinking ?? part.text ?? part.content)
        if (thought.trim()) {
          items.push({
            id: nextId(),
            role: 'thinking',
            side,
            label: 'Thinking',
            text: thought,
            defaultCollapsed: true,
          })
        }
      } else if (pType === 'tool_use') {
        const toolName = String(part.name || 'tool')
        const argsText = formatToolPayload(part.input)
        items.push({
          id: nextId(),
          role: 'tool',
          side,
          label: toolName,
          text: argsText,
          toolName,
          toolCallId: part.id ? String(part.id) : undefined,
          toolArgs: argsText,
          defaultCollapsed: true,
        })
      } else if (pType === 'tool_result') {
        const resultText = formatToolPayload(part.content)
        items.push({
          id: nextId(),
          role: 'tool',
          side,
          label: 'tool_result',
          text: resultText,
          toolName: 'tool_result',
          toolCallId: part.tool_use_id ? String(part.tool_use_id) : undefined,
          toolResult: resultText,
          isError: Boolean(part.is_error),
          defaultCollapsed: true,
        })
      } else {
        const chunk = extractTextContent(part)
        if (chunk) textChunks.push(chunk)
      }
    }
    if (textChunks.length > 0) {
      const mappedRole: TranscriptRole =
        roleRaw === 'system' || roleRaw === 'developer'
          ? 'system'
          : roleRaw === 'assistant'
            ? 'assistant'
            : 'user'
      items.push({
        id: nextId(),
        role: mappedRole,
        side,
        label: roleRaw || 'Message',
        text: textChunks.join('\n'),
        defaultCollapsed: mappedRole === 'system',
      })
    }
  } else {
    const text = extractTextContent(msg.content)
    if (text.trim()) {
      const mappedRole: TranscriptRole =
        roleRaw === 'system' || roleRaw === 'developer'
          ? 'system'
          : roleRaw === 'assistant'
            ? 'assistant'
            : 'user'
      items.push({
        id: nextId(),
        role: mappedRole,
        side,
        label: roleRaw || 'Message',
        text,
        defaultCollapsed: mappedRole === 'system',
      })
    }
  }

  const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : []
  for (const tc of toolCalls) {
    if (!isRecord(tc)) continue
    const fn = isRecord(tc.function) ? tc.function : tc
    const toolName = String(fn.name || tc.name || 'tool')
    const argsText = formatToolPayload(fn.arguments ?? tc.arguments ?? tc.input)
    items.push({
      id: nextId(),
      role: 'tool',
      side,
      label: toolName,
      text: argsText,
      toolName,
      toolCallId: tc.id ? String(tc.id) : undefined,
      toolArgs: argsText,
      defaultCollapsed: true,
    })
  }
}

function parseNode(
  node: unknown,
  side: 'request' | 'response',
  items: TranscriptItem[],
  seenInstructions: Set<string>,
  nextId: () => string,
) {
  if (node === null || node === undefined) return
  if (typeof node === 'string') {
    if (!node.trim()) return
    items.push({
      id: nextId(),
      role: side === 'request' ? 'user' : 'assistant',
      side,
      text: node,
      defaultCollapsed: false,
    })
    return
  }
  if (Array.isArray(node)) {
    for (const entry of node) {
      parseNode(entry, side, items, seenInstructions, nextId)
    }
    return
  }
  if (!isRecord(node)) {
    items.push({
      id: nextId(),
      role: side === 'request' ? 'user' : 'assistant',
      side,
      text: stringifyCompact(node),
      defaultCollapsed: false,
    })
    return
  }

  // PydanticAI ModelMessage
  if (Array.isArray(node.parts)) {
    pushPydanticMessage(node, side, items, seenInstructions, nextId)
    return
  }

  // OpenAI Chat Response `{ choices: [...] }`
  if (Array.isArray(node.choices)) {
    for (const choice of node.choices) {
      if (!isRecord(choice)) continue
      if (isRecord(choice.message)) {
        pushOpenAiChatMessage(choice.message, 'response', items, nextId)
      } else if (isRecord(choice.delta)) {
        pushOpenAiChatMessage(choice.delta, 'response', items, nextId)
      } else if (typeof choice.text === 'string' && choice.text.trim()) {
        items.push({
          id: nextId(),
          role: 'assistant',
          side: 'response',
          text: choice.text,
          defaultCollapsed: false,
        })
      }
    }
    return
  }

  // Anthropic system / OpenAI Responses instructions
  const sysText = extractTextContent(node.system ?? node.instructions)
  if (sysText.trim() && !seenInstructions.has(sysText.trim())) {
    seenInstructions.add(sysText.trim())
    items.push({
      id: nextId(),
      role: 'system',
      side,
      label: node.instructions ? 'Instructions' : 'System',
      text: sysText,
      defaultCollapsed: true,
    })
  }

  // OpenAI / Anthropic `messages`
  if (Array.isArray(node.messages)) {
    for (const entry of node.messages) {
      if (isRecord(entry) && Array.isArray(entry.parts)) {
        pushPydanticMessage(entry, side, items, seenInstructions, nextId)
      } else if (isRecord(entry)) {
        pushOpenAiChatMessage(entry, side, items, nextId)
      }
    }
    return
  }

  // Anthropic response `{ role: 'assistant', content: [...] }`
  if (typeof node.role === 'string' && ('content' in node || 'tool_calls' in node || 'reasoning_content' in node)) {
    pushOpenAiChatMessage(node, side, items, nextId)
    return
  }

  // OpenAI Responses `input`
  if ('input' in node && node.input !== undefined) {
    if (typeof node.input === 'string' && node.input.trim()) {
      items.push({ id: nextId(), role: 'user', side: 'request', text: node.input, defaultCollapsed: false })
    } else if (Array.isArray(node.input)) {
      parseNode(node.input, 'request', items, seenInstructions, nextId)
    }
  }

  // Generic `{ output }` or `{ output_text }` or `{ text }` or `{ content }`
  if (typeof node.output_text === 'string' && node.output_text.trim()) {
    items.push({ id: nextId(), role: 'assistant', side: 'response', text: node.output_text, defaultCollapsed: false })
    return
  }
  if ('output' in node && node.output !== undefined) {
    if (Array.isArray(node.output)) {
      parseNode(node.output, 'response', items, seenInstructions, nextId)
    } else {
      const outputText = extractTextContent(node.output)
      if (outputText.trim()) {
        items.push({ id: nextId(), role: 'assistant', side: 'response', text: outputText, defaultCollapsed: false })
      }
    }
    return
  }
  if (Array.isArray(node.content)) {
    pushOpenAiChatMessage({ role: side === 'request' ? 'user' : 'assistant', content: node.content }, side, items, nextId)
    return
  }
  if (typeof node.text === 'string' && node.text.trim()) {
    items.push({ id: nextId(), role: side === 'request' ? 'user' : 'assistant', side, text: node.text, defaultCollapsed: false })
    return
  }

  // 兜底 JSON 展示（避免隐藏非标准结构体）
  const fallback = stringifyCompact(node)
  if (fallback.trim() && fallback !== '{}') {
    items.push({
      id: nextId(),
      role: side === 'request' ? 'user' : 'assistant',
      side,
      text: fallback,
      defaultCollapsed: false,
    })
  }
}

/** 将同一 `toolCallId` 的调用与返回配对合并成一张完整工具卡片。 */
function pairToolItems(rawItems: TranscriptItem[]): TranscriptItem[] {
  const paired: TranscriptItem[] = []
  const byCallId = new Map<string, TranscriptItem>()

  for (const item of rawItems) {
    if (item.role !== 'tool' || !item.toolCallId) {
      paired.push(item)
      continue
    }
    const existing = byCallId.get(item.toolCallId)
    if (existing && existing.toolArgs !== undefined && existing.toolResult === undefined && item.toolResult !== undefined) {
      existing.toolResult = item.toolResult
      existing.isError = existing.isError || item.isError
      existing.text = [existing.toolArgs, existing.toolResult].filter(Boolean).join('\n\n')
      continue
    }
    const clone = { ...item }
    paired.push(clone)
    if (clone.toolArgs !== undefined && clone.toolResult === undefined) {
      byCallId.set(item.toolCallId, clone)
    }
  }
  return paired
}

/**
 * 将审计详情中的请求与响应正文块解析为统一的时间线转录列表，
 * 自动剥离 `all_messages()` 回显的重复请求前缀并配对工具调用与返回。
 */
export function buildConversationTranscript(
  requestBlocks: unknown[] = [],
  responseBlocks: unknown[] = [],
): ParsedTranscript {
  let seq = 0
  const nextId = () => `t_${++seq}`
  const seenInstructions = new Set<string>()
  const rawItems: TranscriptItem[] = []

  parseNode(requestBlocks, 'request', rawItems, seenInstructions, nextId)
  const dedupedResponse = stripRepeatedPrefix(requestBlocks, responseBlocks)
  parseNode(dedupedResponse, 'response', rawItems, seenInstructions, nextId)

  const items = pairToolItems(rawItems)
  const counts: Record<TranscriptRole | 'all', number> = {
    all: items.length,
    system: 0,
    user: 0,
    assistant: 0,
    thinking: 0,
    tool: 0,
  }
  for (const item of items) {
    counts[item.role] += 1
  }
  return { items, counts }
}

/** 格式化原始 JSON/文本报文供 Payload 标签页展示。 */
export function formatAuditPayload(blocks: unknown[], pretty = true): string {
  if (!Array.isArray(blocks) || blocks.length === 0) return ''
  const target = blocks.length === 1 ? blocks[0] : blocks
  if (typeof target === 'string') return target
  try {
    return JSON.stringify(target, null, pretty ? 2 : undefined)
  } catch {
    return String(target)
  }
}

export function formatBytes(bytes?: number | null): string {
  const num = Number(bytes || 0)
  if (!Number.isFinite(num) || num <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let idx = 0
  let val = num
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx += 1
  }
  return `${idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`
}

export function formatDurationMs(ms?: number | null): string {
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return '-'
  const val = Math.max(0, Number(ms))
  if (val === 0) return '0 ms'
  if (val < 1000) return `${Math.round(val)} ms`
  const sec = val / 1000
  if (sec < 60) return `${sec.toFixed(2)} s`
  const min = Math.floor(sec / 60)
  const rem = sec % 60
  return `${min}m ${rem.toFixed(1)}s`
}

export function formatNumber(value?: number | null): string {
  const num = Number(value || 0)
  return Number.isFinite(num) ? num.toLocaleString() : '0'
}

export function formatCostUsd(cost?: string | number | null, costEstimated = true): string {
  if (cost === null || cost === undefined || cost === '') return '-'
  const num = Number(cost)
  if (!Number.isFinite(num)) return '-'
  if (num === 0) return costEstimated ? '$0.00' : '-'
  if (num < 0.0001) return '<$0.0001'
  return `$${num.toFixed(4)}`
}

export function computeCacheHitRate(inputTokens?: number | null, cachedTokens?: number | null): number | null {
  const input = Number(inputTokens || 0)
  const cached = Number(cachedTokens || 0)
  if (input <= 0) return null
  if (cached <= 0) return 0
  return Math.min(100, Math.round((cached / input) * 1000) / 10)
}

export function computeOutputSpeedTps(
  outputTokens?: number | null,
  durationMs?: number | null,
  firstTokenMs?: number | null,
): number | null {
  const output = Number(outputTokens || 0)
  const total = durationMs == null ? 0 : Number(durationMs)
  if (output <= 0 || total <= 0) return null
  const ttft = firstTokenMs != null && Number(firstTokenMs) > 0 && Number(firstTokenMs) < total ? Number(firstTokenMs) : 0
  const decodeMs = total - ttft
  if (decodeMs <= 0) return null
  return Math.round((output / (decodeMs / 1000)) * 10) / 10
}

export function computePhaseShare(activity: AgentRequestSummary): PhaseShareMetrics {
  const totalMs = Math.max(0, Number(activity.duration_ms || 0))
  const rawTtft = activity.first_token_ms
  const hasTimingBreakdown =
    totalMs > 0 && rawTtft !== null && rawTtft !== undefined && Number(rawTtft) > 0 && Number(rawTtft) <= totalMs
  const ttftMs = hasTimingBreakdown ? Number(rawTtft) : null
  const decodeMs = hasTimingBreakdown && ttftMs !== null ? Math.max(0, totalMs - ttftMs) : totalMs > 0 ? totalMs : null
  const ttftPct = hasTimingBreakdown && ttftMs !== null ? Math.round((ttftMs / totalMs) * 1000) / 10 : 0
  const decodePct = hasTimingBreakdown ? Math.round((100 - ttftPct) * 10) / 10 : totalMs > 0 ? 100 : 0

  const inputTokens = Math.max(0, Number(activity.input_tokens || 0))
  const outputTokens = Math.max(0, Number(activity.output_tokens || 0))
  const cachedTokens = Math.min(inputTokens, Math.max(0, Number(activity.cached_tokens || 0)))
  const reasoningTokens = Math.max(0, Number(activity.reasoning_tokens || 0))
  const uncachedInputTokens = Math.max(0, inputTokens - cachedTokens)
  const totalTokens = inputTokens + outputTokens

  const uncachedInputPct = totalTokens > 0 ? Math.round((uncachedInputTokens / totalTokens) * 1000) / 10 : 0
  const cachedPct = totalTokens > 0 ? Math.round((cachedTokens / totalTokens) * 1000) / 10 : 0
  const outputPct = totalTokens > 0 ? Math.max(0, Math.round((100 - uncachedInputPct - cachedPct) * 10) / 10) : 0

  const rawPayloadBytes = Math.max(0, Number(activity.request_bytes || 0)) + Math.max(0, Number(activity.response_bytes || 0))
  const storedBytes = Math.max(0, Number(activity.stored_bytes || 0))
  const sharedBytes = Math.max(0, Number(activity.shared_bytes || 0))
  const savedBytes = Math.max(0, rawPayloadBytes - storedBytes)
  const savingsPct = rawPayloadBytes > 0 ? Math.round((savedBytes / rawPayloadBytes) * 1000) / 10 : 0

  return {
    hasTimingBreakdown,
    totalMs,
    ttftMs,
    decodeMs,
    ttftPct,
    decodePct,
    outputSpeedTps: computeOutputSpeedTps(outputTokens, activity.duration_ms, activity.first_token_ms),
    cacheHitRatePct: computeCacheHitRate(inputTokens, cachedTokens),
    totalTokens,
    uncachedInputTokens,
    cachedTokens,
    outputTokens,
    reasoningTokens,
    uncachedInputPct,
    cachedPct,
    outputPct,
    rawPayloadBytes,
    storedBytes,
    sharedBytes,
    savedBytes,
    savingsPct,
  }
}

/** 安全复制文本到剪贴板，兼容非 HTTPS 本地开发上下文。 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // 尝试回退方案
  }
  if (typeof document === 'undefined') return false
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  } catch {
    return false
  }
}
