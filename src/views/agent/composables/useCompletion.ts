/**
 * 输入框补全（@ 提及 / `/` 命令）的解析与候选计算。
 *
 * 抽成纯函数的原因：这两套补全都由「光标前的文本」决定候选，而这部分
 * 逻辑最容易出边界错误（光标在词中间、多个 @ 连续、@ 出现在代码块里等）。
 * 放在纯函数里可以逐条测，不用挂载输入框。
 *
 * 设计取舍：**不改变消息语义**。补全只负责把「工具名 / 技能名」输入得更
 * 方便；它不注入隐藏上下文、不替换发送内容。这样即使补全失效，用户手打
 * 同样的文字也得到完全一致的请求，不会出现"用了补全和没用一个样"的困惑。
 */

/** 补全触发类型。 */
export type CompletionTrigger = 'mention' | 'command'

/** 一个补全候选项。 */
export interface CompletionItem {
  /** 插入文本里使用的标识（工具名 / 技能 key）。 */
  value: string
  /** 展示名（可读标签）。 */
  label: string
  /** 副标题：工具用途或技能描述。 */
  description: string
  /** 分组标题的 i18n key。 */
  group: string
}

/** 当前正在进行的补全上下文。 */
export interface CompletionContext {
  /** 触发类型。 */
  trigger: CompletionTrigger
  /** 已输入的查询串（不含触发符）。 */
  query: string
  /** 触发符在文本里的起始下标（含触发符本身）。 */
  start: number
  /** 光标位置。 */
  end: number
}

/** 触发符到类型的映射。 */
const TRIGGER_TYPES: Record<string, CompletionTrigger> = {
  '@': 'mention',
  '/': 'command',
}

/**
 * 计算光标处的补全上下文。
 *
 * 规则（与常见编辑器一致，但刻意更保守）：
 * - 只看光标**之前**同一段的文本；
 * - 触发符必须在行首或空白之后（避免把邮箱 `a@b.com`、路径 `a/b` 当成补全）；
 * - 查询串只允许字母、数字、下划线、连字符、点与中文，遇到空格即结束；
 * - `/` 命令额外要求位于**行首**（命令是整条消息的意图，不能出现在句中）。
 *
 * @param text 输入框全文。
 * @param cursor 光标位置（默认文末）。
 * @returns 补全上下文；不在补全中返回 null。
 */
export function resolveCompletionContext(text: string, cursor?: number): CompletionContext | null {
  const position = typeof cursor === 'number' ? Math.max(0, Math.min(cursor, text.length)) : text.length
  const before = text.slice(0, position)

  // 从光标往前找到最近的触发符；遇到换行或空白界限即停止。
  for (let index = before.length - 1; index >= 0; index -= 1) {
    const char = before[index]
    if (char !== '@' && char !== '/') {
      // 查询串允许的字符；其它字符（空格、换行、标点）说明不在补全里。
      if (/[\s]/.test(char)) return null
      continue
    }
    const trigger = TRIGGER_TYPES[char]
    if (!trigger) return null

    // 触发符前必须是边界：行首、空白。`a@b` 与 `a/b` 不算。
    const beforeTrigger = index > 0 ? before[index - 1] : ''
    if (beforeTrigger && !/\s/.test(beforeTrigger)) return null

    // `/` 命令只在行首生效：句中输入斜杠（如 "3/4"）不应弹命令面板。
    if (trigger === 'command' && index !== 0) {
      const lineStart = before.lastIndexOf('\n') + 1
      if (index !== lineStart) return null
    }

    const query = before.slice(index + 1)
    // 查询串不允许包含空白（已由上面的扫描保证），但可能是纯标点。
    if (!/^[\w.\-\u4e00-\u9fff]*$/.test(query)) return null
    return { trigger, query, start: index, end: position }
  }
  return null
}

/**
 * 按查询串过滤候选项。
 *
 * 排序规则：前缀匹配优先于子串匹配，匹配位置越靠前越优先，同分保持原顺序
 * （调用方传入的顺序即业务优先级）。这样输入 `node` 时 `node_list` 排在
 * `get_node_status` 前面，符合直觉。
 *
 * @param items 全部候选。
 * @param query 查询串（大小写不敏感）。
 * @param limit 最多返回条目数。
 * @returns 过滤排序后的候选。
 */
export function filterCompletionItems(
  items: CompletionItem[],
  query: string,
  limit = 8,
): CompletionItem[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return items.slice(0, limit)

  const scored: Array<{ item: CompletionItem; score: number; index: number }> = []
  items.forEach((item, index) => {
    const value = item.value.toLowerCase()
    const label = item.label.toLowerCase()
    const prefixAt = value.startsWith(needle) ? 0 : (label.startsWith(needle) ? 0 : -1)
    if (prefixAt === 0) {
      scored.push({ item, score: 0, index })
      return
    }
    const valueIndex = value.indexOf(needle)
    const labelIndex = label.indexOf(needle)
    if (valueIndex >= 0) {
      scored.push({ item, score: 1 + valueIndex / 100, index })
      return
    }
    if (labelIndex >= 0) {
      scored.push({ item, score: 2 + labelIndex / 100, index })
    }
  })

  scored.sort((left, right) => (left.score - right.score) || (left.index - right.index))
  return scored.slice(0, limit).map((entry) => entry.item)
}

/**
 * 把选中的候选项写回文本。
 *
 * 补全只替换「触发符 + 查询串」这一段，光标停在其后并补一个空格：
 * 用户接着就能继续写自然语言，不用再手动敲空格。
 *
 * @param text 原文。
 * @param context 补全上下文。
 * @param value 选中的标识。
 * @returns 新文本与新的光标位置。
 */
export function applyCompletion(
  text: string,
  context: CompletionContext,
  value: string,
): { text: string; cursor: number } {
  const prefix = text.slice(0, context.start)
  const suffix = text.slice(context.end)
  const inserted = `${prefix}${value} `
  return { text: `${inserted}${suffix}`, cursor: inserted.length }
}