/**
 * 消息级操作的实现：复制、导出 Markdown、重新生成。
 *
 * 抽成 composable 而不是写在时间线组件里，原因有两点：
 * 1. 时间线是虚拟滚动的，每个消息组件都会实例化一次；把处理函数放在
 *    时间线父级只有一个，避免 N 份闭包。
 * 2. 这些操作都有「失败要告知用户」的分支（剪贴板被拒、导出失败、
 *    连接断开），集中处理比在每个气泡里各写一遍更不容易漏。
 */
import type { AgentEvent, AssistantTextEvent, UserMessageEvent } from '../types/events.ts'

/** 消息操作的副作用出口，由调用方注入。 */
export interface MessageActionNotifier {
  /** 展示一条提示。 */
  notify: (message: string, kind: 'success' | 'warning' | 'error') => void
}

/** 文案来源（调用方传入 i18n 函数）。 */
export interface MessageActionMessages {
  copied: string
  nothingToCopy: string
  copyFailed: string
  exported: string
  exportFailed: string
  regenerateUnavailable: string
  notConnected: string
}

/**
 * 把助手正文转成可导出的 Markdown 文本。
 *
 * 直接导出原始 Markdown 源而不是渲染后的 HTML：用户要的是能继续编辑的
 * 文件，粘一段带内联样式的 HTML 没有意义。
 *
 * @param content 助手正文（已是 Markdown 源）。
 * @returns 带标题的 Markdown 文档。
 */
export function buildMarkdownExport(content: string, timestamp: string): string {
  const when = timestamp ? new Date(timestamp).toLocaleString() : ''
  const header = when ? `<!-- exported at ${when} -->\n\n` : ''
  return `${header}${content.trim()}\n`
}

/**
 * 触发浏览器下载一个文本文件。
 *
 * 用 Blob + 临时 `<a>`，不依赖任何后端端点：导出是纯前端行为，为此新增
 * 一个 API 会让"导出"在有网络问题时也失败。
 *
 * @param filename 文件名（含扩展名）。
 * @param text 文件内容。
 * @param mime MIME 类型。
 */
export function downloadTextFile(filename: string, text: string, mime = 'text/markdown;charset=utf-8'): void {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  // 立刻 revoke 会让部分浏览器（Safari）下载到空文件，延迟一拍更稳。
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * 从文件名里剔除不安全的字符。
 *
 * 导出文件名会带上会话标题，标题来自用户输入或模型生成，可能含 `/`、
 * `:`、换行等；直接当文件名会被系统拒绝或产生意外目录。
 *
 * @param raw 原始名字。
 * @param fallback 清洗后为空时的兜底名。
 * @returns 安全的文件名片段。
 */
export function sanitizeFilename(raw: string, fallback = 'agent-answer'): string {
  const cleaned = raw
    .replace(/[/\\:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  // 只有分隔符/空白时清洗结果是一串连字符（如 `---`），这不是有意义的
  // 文件名，应先去掉首尾连字符再判空，否则会得到 `.md` 之外的怪名字。
  const meaningful = cleaned.replace(/^-+|-+$/g, '')
  return meaningful || fallback
}

/**
 * 找出某条助手回答对应的用户提问，用于「重新生成」。
 *
 * 后端没有独立的 regenerate 命令：重新生成＝把同一段提问再发一次。因此
 * 必须准确找回**紧邻该回答之前**的那条用户消息，不能简单取最后一条用户
 * 消息（多轮会话里那会是别的轮次）。
 *
 * @param events 时间线事件（升序）。
 * @param answer 目标助手回答。
 * @returns 对应的用户消息；找不到时返回 null。
 */
export function findPrecedingUserMessage(
  events: AgentEvent[],
  answer: AssistantTextEvent,
): UserMessageEvent | null {
  const answerIndex = events.findIndex((event) => event.eventId === answer.eventId)
  if (answerIndex < 0) return null

  for (let index = answerIndex - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event.kind !== 'user_message') continue
    // 同一 run 内的提问优先：runId 一致说明就是这轮回答的输入。
    if (answer.runId && event.runId && event.runId !== answer.runId) continue
    return event
  }
  return null
}

/**
 * 复制一段文本到剪贴板。
 *
 * `navigator.clipboard` 在非安全上下文（纯 HTTP 局域网部署）下不存在，
 * 此时退回到 `document.execCommand('copy')`——项目确实有纯 HTTP 部署场景
 * （见 aarch64 单板部署记录），直接失败会让"复制"在那里永久不可用。
 *
 * @param text 要复制的文本。
 * @returns 是否成功。
 */
export async function copyText(text: string): Promise<boolean> {
  if (!text) return false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // 落到下面的兜底路径。
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(textarea)
    return ok
  } catch {
    return false
  }
}