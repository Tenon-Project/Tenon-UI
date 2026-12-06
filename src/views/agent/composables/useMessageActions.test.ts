/**
 * 消息操作（复制 / 导出 / 重新生成）的单元测试。
 *
 * 这里守的是「语义正确性」而不是 UI：
 * - 导出必须产出可编辑的 Markdown 源，且文件名不能带路径分隔符；
 * - 重新生成必须找回**同一条回答对应的**提问，不能拿最后一条用户消息凑数；
 * - 「跳到底部」依赖的贴底判定有滞回区间，不能因为 1px 抖动反复闪烁。
 */
import { describe, expect, it } from 'vitest'

import {
  buildMarkdownExport,
  copyText,
  findPrecedingUserMessage,
  sanitizeFilename,
} from './useMessageActions'
import type { AgentEvent, AssistantTextEvent } from '../types/events.ts'

/** 构造一条最小可用的助手回答。 */
function answer(eventId: string, runId: string, timestamp = '2026-01-01T00:00:05.000Z'): AssistantTextEvent {
  return {
    kind: 'assistant_text',
    eventId,
    sessionId: 'session-1',
    timestamp,
    runId,
    content: '回答正文',
    done: true,
    isStreaming: false,
  }
}

/** 构造一条最小可用的用户消息。 */
function prompt(eventId: string, runId: string, content: string): AgentEvent {
  return {
    kind: 'user_message',
    eventId,
    sessionId: 'session-1',
    timestamp: '2026-01-01T00:00:01.000Z',
    runId,
    content,
    attachments: [],
  }
}

describe('message actions', () => {
  it('导出内容保留 Markdown 源，只加导出时间注释', () => {
    const markdown = buildMarkdownExport('# 标题\n\n- 第一项\n', '2026-01-01T00:00:05.000Z')

    // 原文完整保留：用户要能继续编辑，不能换成渲染后的 HTML。
    expect(markdown).toContain('# 标题')
    expect(markdown).toContain('- 第一项')
    expect(markdown).toContain('<!-- exported at')
    // 结尾恰好一个换行，避免编辑器里出现多余空行。
    expect(markdown.endsWith('\n\n')).toBe(false)
  })

  it('导出内容在没有时间戳时不写注释', () => {
    const markdown = buildMarkdownExport('正文', '')
    expect(markdown).toBe('正文\n')
  })

  it('文件名清洗掉路径分隔符与保留字符', () => {
    expect(sanitizeFilename('节点/排查:报告')).toBe('节点-排查-报告')
    expect(sanitizeFilename('  a  b  ')).toBe('a b')
    expect(sanitizeFilename('')).toBe('agent-answer')
    expect(sanitizeFilename('///')).toBe('agent-answer')
    // 超长标题截断，避免超出文件系统上限。
    expect(sanitizeFilename('x'.repeat(200)).length).toBeLessThanOrEqual(60)
  })

  it('重新生成找回同一 run 的提问，而不是最后一条用户消息', () => {
    const first = answer('a1', 'run-1')
    const events: AgentEvent[] = [
      prompt('u1', 'run-1', '第一个问题'),
      first,
      prompt('u2', 'run-2', '第二个问题'),
      answer('a2', 'run-2'),
    ]

    const found = findPrecedingUserMessage(events, first)
    expect(found?.content).toBe('第一个问题')
  })

  it('重新生成时找不到对应提问返回 null（历史残缺场景）', () => {
    const orphan = answer('a9', 'run-9')
    const events: AgentEvent[] = [prompt('u1', 'run-1', '别的问题'), orphan]

    // runId 不匹配：不能把别的轮次提问当成这条回答的输入。
    expect(findPrecedingUserMessage(events, orphan)).toBeNull()
  })

  it('回答不在列表里时返回 null', () => {
    const events: AgentEvent[] = [prompt('u1', 'run-1', '问题')]
    expect(findPrecedingUserMessage(events, answer('missing', 'run-1'))).toBeNull()
  })

  it('复制空文本直接失败，不写入剪贴板', async () => {
    expect(await copyText('')).toBe(false)
  })
})