/**
 * 补全解析的单元测试。
 *
 * 这类"光标处文本"逻辑几乎不可能靠点页面测全，必须逐条覆盖边界。
 */
import { describe, expect, it } from 'vitest'

import {
  applyCompletion,
  filterCompletionItems,
  resolveCompletionContext,
} from './useCompletion'
import type { CompletionItem } from './useCompletion'

/** 构造候选。 */
function item(value: string, label = value): CompletionItem {
  return { value, label, description: '', group: 'test' }
}

describe('completion context', () => {
  it('识别 @ 提及', () => {
    const context = resolveCompletionContext('帮我用 @node')
    expect(context?.trigger).toBe('mention')
    expect(context?.query).toBe('node')
    expect(context?.start).toBe(4)
  })

  it('识别行首 / 命令', () => {
    const context = resolveCompletionContext('/rep')
    expect(context?.trigger).toBe('command')
    expect(context?.query).toBe('rep')
  })

  it('邮箱与路径不触发补全', () => {
    expect(resolveCompletionContext('发给 user@example.com')).toBeNull()
    expect(resolveCompletionContext('路径是 usr/local')).toBeNull()
  })

  it('句中的斜杠不当作命令', () => {
    // "3/4" 与 "and / or" 里的斜杠都不是命令。
    expect(resolveCompletionContext('比例是 3/4')).toBeNull()
    expect(resolveCompletionContext('行内 / 号')).toBeNull()
  })

  it('查询串遇到空格即结束', () => {
    expect(resolveCompletionContext('@node list')).toBeNull()
  })

  it('触发符后无内容时仍给出空查询（便于列出全部候选）', () => {
    const context = resolveCompletionContext('@')
    expect(context?.trigger).toBe('mention')
    expect(context?.query).toBe('')
  })

  it('中文查询串可识别', () => {
    const context = resolveCompletionContext('@节点')
    expect(context?.query).toBe('节点')
  })
})

describe('completion filtering', () => {
  it('前缀匹配优先于子串匹配', () => {
    const items = [item('get_node_status'), item('node_list'), item('list_nodes')]
    const result = filterCompletionItems(items, 'node')
    expect(result.map((entry) => entry.value)).toEqual(['node_list', 'get_node_status', 'list_nodes'])
  })

  it('空查询返回前 N 个（保持业务顺序）', () => {
    const items = [item('a'), item('b'), item('c')]
    expect(filterCompletionItems(items, '', 2).map((entry) => entry.value)).toEqual(['a', 'b'])
  })

  it('匹配 label 也能命中', () => {
    const items = [{ value: 'node_list', label: '节点列表', description: '', group: 'g' }]
    expect(filterCompletionItems(items, '节点')).toHaveLength(1)
  })

  it('无匹配返回空数组', () => {
    expect(filterCompletionItems([item('node_list')], 'zzz')).toEqual([])
  })

  it('结果数量受 limit 限制', () => {
    const items = Array.from({ length: 20 }, (_, index) => item(`node_${index}`))
    expect(filterCompletionItems(items, 'node', 5)).toHaveLength(5)
  })
})

describe('applyCompletion', () => {
  it('替换触发符与查询串，并在末尾补空格', () => {
    const text = '帮我用 @nod 列出节点'
    const context = resolveCompletionContext(text, 8)
    expect(context).not.toBeNull()
    if (!context) return

    const result = applyCompletion(text, context, 'node_list')
    expect(result.text).toBe('帮我用 node_list  列出节点')
    // 光标停在补全词 + 空格之后，用户可直接继续输入。
    expect(result.cursor).toBe('帮我用 node_list '.length)
  })

  it('保留触发符之后的原文', () => {
    const text = '@n'
    const context = resolveCompletionContext(text)
    if (!context) return
    const result = applyCompletion(text, context, 'node_list')
    expect(result.text).toBe('node_list ')
  })
})