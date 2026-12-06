import { describe,expect,it } from 'vitest'
import { renderAssistantMarkdown } from '@/components/agent/assistant-ui/markdown'

describe('Agent message rendering boundary',()=>{
  it('仅生成只读任务控件，拒绝脚本、事件属性、危险URL及远程资源',()=>{
    const root=document.createElement('div')
    root.innerHTML=renderAssistantMarkdown('- [x] <input autofocus onfocus="alert(1)">\n\n<script>alert(1)</script>\n\n[执行](javascript:alert(1))\n\n![图片](https://example.com/track.png)')
    expect(root.querySelectorAll('input')).toHaveLength(1)
    expect(root.querySelector('input')?.disabled).toBe(true)
    expect(root.querySelector('script,img,[onfocus],[autofocus],a[href^="javascript"]')).toBeNull()
  })
  it('HTML和任务标记在代码块中保持原样，不成为可执行节点',()=>{
    const root=document.createElement('div')
    root.innerHTML=renderAssistantMarkdown('```html\n- [x] 示例\n<img src=x onerror=alert(1)>\n```')
    expect(root.querySelector('input,img')).toBeNull()
    expect(root.querySelector('code')?.textContent).toContain('<img src=x onerror=alert(1)>')
  })
})
