import { describe,expect,it } from 'vitest'
import { renderAssistantMarkdown } from '@/components/agent/assistant-ui/markdown'

/** 通过浏览器 DOM 语义检查 Markdown 输出。 */
function content(source:string):HTMLElement {const element=document.createElement('div');element.innerHTML=renderAssistantMarkdown(source);return element}
describe('assistant Markdown',()=>{
  it('把任务清单渲染成只读复选框，保留嵌套列表与行内格式',()=>{
    const element=content('- [x] **检查节点**\n- [X] 核对配额\n- [ ] 确认配置\n  - [ ] 检查 `timeout`')
    const boxes=[...element.querySelectorAll<HTMLInputElement>('input[type=checkbox]')]
    expect(boxes.map((box)=>box.checked)).toEqual([true,true,false,false])
    expect(boxes.every((box)=>box.disabled)).toBe(true)
    expect(boxes[0]?.closest('label')?.textContent).toContain('检查节点')
    expect(element.querySelector('strong')?.textContent).toBe('检查节点')
    expect(element.querySelector('.task-list-item ul code')?.textContent).toBe('timeout')
    expect(element.textContent).not.toContain('[x]')
    expect(content('普通文字 [ ] 保持原样').querySelector('input')).toBeNull()
  })
  it('渲染表格、代码块、引用、删除线与链接',()=>{
    const element=content('| 节点 | 状态 |\n| --- | --- |\n| A | 在线 |\n\n```ts\nconst node = "A"\n```\n\n> **注意**\n\n~~旧配置~~ [文档](https://example.com/docs)')
    expect(element.querySelector('.aui-md-table table td')?.textContent).toBe('A')
    expect(element.querySelector('pre code.language-ts')?.textContent).toBe('const node = "A"\n')
    expect(element.querySelector('blockquote strong')?.textContent).toBe('注意')
    expect(element.querySelector('s')?.textContent).toBe('旧配置')
    expect(element.querySelector('a')?.rel).toBe('noopener noreferrer')
  })
  it('流式未结束代码块仍安全显示，不在代码块里识别任务标记',()=>{
    const element=content('```md\n- [x] 示例\n<script>alert(1)</script>')
    expect(element.querySelector('input')).toBeNull()
    expect(element.querySelector('script')).toBeNull()
    expect(element.querySelector('code')?.textContent).toContain('- [x] 示例')
  })
  it('拒绝原始 HTML、危险链接与远程图片，任务文字不能注入控件',()=>{
    const element=content('- [x] <input autofocus onfocus="alert(1)">\n\n<script>alert(1)</script>\n\n[执行](javascript:alert(1)) ![远程](https://example.com/track.png)')
    expect(element.querySelectorAll('input')).toHaveLength(1)
    expect(element.querySelector('input')?.disabled).toBe(true)
    expect(element.querySelector('script,img,[onfocus],[autofocus],a[href^="javascript"]')).toBeNull()
  })
})
