import { describe, expect, it } from 'vitest'
import { parseMarkdownInline, parseSafeMarkdown } from './safeMarkdown'

describe('safeMarkdown', () => {
  it('parses docsify-style headings, lists, tables, code, and rewritten images', () => {
    const blocks = parseSafeMarkdown(`
# 标题

- 第一项
- 第二项

| 字段 | 值 |
| --- | --- |
| GPU | 2 |

![图表](/api/help/assets/plugin/sample/images/chart.png)

\`\`\`bash
echo ok
\`\`\`
`)

    expect(blocks.map(block => block.type)).toEqual(['heading', 'list', 'table', 'image', 'code'])
  })

  it('does not create active links from unsafe protocols', () => {
    const tokens = parseMarkdownInline('[危险链接](javascript:alert(1))')

    expect(tokens).toEqual([{ type: 'text', text: '危险链接' }, { type: 'text', text: ')' }])
    expect(tokens.some(token => token.type === 'link')).toBe(false)
  })

  it('parses emphasis inside list items without using raw html', () => {
    const blocks = parseSafeMarkdown('- **按访问限制筛选**：选择已启用或未启用')

    expect(blocks).toEqual([
      {
        type: 'list',
        ordered: false,
        items: [[
          { type: 'strong', children: [{ type: 'text', text: '按访问限制筛选' }] },
          { type: 'text', text: '：选择已启用或未启用' },
        ]],
      },
    ])
  })
})
