import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import { renderMarkdown } from './markdown'

const ROOT = resolve(__dirname, '..')

describe('agent markdown renderer', () => {
  it('renders unfinished inline markdown while assistant text is streaming', () => {
    expect(renderMarkdown('**当前系统节点', { streaming: true })).toContain('<strong>当前系统节点</strong>')
    expect(renderMarkdown('执行 `df -h', { streaming: true })).toContain('<code>df -h</code>')
  })

  it('keeps unfinished inline markdown literal when rendering persisted text', () => {
    expect(renderMarkdown('**当前系统节点')).toContain('**当前系统节点')
    expect(renderMarkdown('执行 `df -h')).toContain('执行 `df -h')
  })

  it('renders block markdown while assistant text is still streaming', () => {
    expect(renderMarkdown('| 节点 | 状态 |\n| --', { streaming: true })).toContain('<table>')
    expect(renderMarkdown('> **注意', { streaming: true })).toContain('<blockquote><p><strong>注意</strong></p></blockquote>')
    expect(renderMarkdown('- [ ] 检查磁盘', { streaming: true })).toContain('type="checkbox"')
    expect(renderMarkdown('1.', { streaming: true })).toContain('<ol><li></li></ol>')
    expect(renderMarkdown('-', { streaming: true })).toContain('<ul><li></li></ul>')
  })

  it('uses streaming markdown mode for live assistant messages', () => {
    const source = readFileSync(resolve(ROOT, 'workspace/ChatWorkspace/MessageTimeline/AssistantMessage.vue'), 'utf-8')

    expect(source).toContain("renderMarkdown(props.event.content || '', { streaming: props.event.isStreaming })")
  })

  it('styles markdown blocks rendered through assistant message v-html', () => {
    // 富文本排版已从 AssistantMessage.vue 的 scoped 样式上移到工作区级的
    // `.agent-markdown`（消息正文、错误提示、导出预览共用一套，避免多处漂移），
    // 因此断言目标改为权威定义处；断言意图不变：这些块必须真的有样式。
    const source = readFileSync(resolve(ROOT, 'workspace/AgentWorkspace.vue'), 'utf-8')

    expect(source).toContain(':global(.agent-markdown blockquote)')
    expect(source).toContain(':global(.agent-markdown table)')
    expect(source).toContain(':global(.agent-markdown .markdown-table-wrap)')
    expect(source).toContain(':global(.agent-markdown .markdown-task-item)')

    // 正文容器必须挂上共享类，否则上面的规则整体失效。
    const message = readFileSync(
      resolve(ROOT, 'workspace/ChatWorkspace/MessageTimeline/AssistantMessage.vue'),
      'utf-8',
    )
    expect(message).toContain('agent-markdown')
  })

  it('removes model-generated HTML tags outside code blocks', () => {
    const rendered = renderMarkdown([
      '| 节点 | 状态 |',
      '| --- | --- |',
      '| sdsds | <span style="color:red">离线</span> |',
    ].join('\n'))

    expect(rendered).toContain('<td>离线</td>')
    expect(rendered).not.toContain('&lt;span')
    expect(rendered).not.toContain('style=')
  })

  it('keeps HTML examples escaped inside fenced code blocks', () => {
    const rendered = renderMarkdown('```html\n<span>离线</span>\n```')

    expect(rendered).toContain('&lt;span&gt;离线&lt;/span&gt;')
  })

  it('normalizes streaming block markers before final newlines arrive', () => {
    const rendered = renderMarkdown(
      '摘要正文。--##摘要(Abstract)人工智能改变世界。---##目录(Table of Contents)1.引言 1.1研究背景与意义',
      { streaming: true },
    )

    expect(rendered).toContain('<h4>摘要(Abstract)</h4>')
    expect(rendered).toContain('<p>人工智能改变世界。</p>')
    expect(rendered).toContain('<h4>目录(Table of Contents)</h4>')
    expect(rendered).toContain('<ol><li>引言</li></ol>')
    expect(rendered).toContain('<p>1.1研究背景与意义</p>')
    expect(rendered).not.toContain('--##')
    expect(rendered).not.toContain('---##')
  })

  it('splits streaming heading bodies that arrive before markdown newlines', () => {
    const rendered = renderMarkdown(
      '您可以将以下内容作为论文的基础骨架。---#论文题目：人工智能的演进、伦理困境与社会重构：从技术奇点到人类共生##摘要(Abstract)摘要内容示范：人工智能（Artificial Intelligence, AI）作为21世纪最具颠覆性的技术范式，正以前所未有的速度重塑全球经济结构。###',
      { streaming: true },
    )

    expect(rendered).toContain('<h3>论文题目：人工智能的演进、伦理困境与社会重构：从技术奇点到人类共生</h3>')
    expect(rendered).toContain('<h4>摘要(Abstract)</h4>')
    expect(rendered).toContain('<p>摘要内容示范：人工智能')
    expect(rendered).not.toContain('---#')
    expect(rendered).not.toContain('##摘要(Abstract)摘要内容示范')
    expect(rendered).not.toContain('<p>###</p>')
  })
})
