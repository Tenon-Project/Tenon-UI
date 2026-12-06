import { describe, expect, it, vi } from 'vitest'
import { createAttachmentAdapter } from '@/views/agent/assistant/attachmentAdapter'
import { clipboardFiles } from '@/components/agent/assistant-ui/clipboard'
import type { PendingAttachment } from '@assistant-ui/core'

describe('Agent attachment scope', () => {
  it('旧会话已上传的文件不能由新会话发送，即使外层漏掉取消', async () => {
    let session = 'a'
    const file = new File(['report'], 'report.txt', { type: 'text/plain' })
    const control = createAttachmentAdapter({ upload: async () => ({ artifact_id: 'artifact-a', name: file.name, mime_type: file.type, size: file.size, progress: 100, status: 'ready' }), remove: vi.fn() }, async () => session, () => session, (key) => key)
    const source = control.adapter.add({ file })
    let ready: PendingAttachment | undefined
    if (Symbol.asyncIterator in source) for await (const value of source) ready = value
    session = 'b'
    await expect(control.adapter.send(ready!)).rejects.toThrow('attachmentCancelled')
  })
  it('剪贴板只读取浏览器提供的File，不把HTML、URL或本地路径当文件上传', () => {
    const data = new DataTransfer()
    data.setData('text/plain', '/private/report.txt')
    data.setData('text/html', '<img src="https://example.com/private">')
    expect(clipboardFiles(data)).toEqual([])
    const file = new File(['image'], 'image.png', { type: 'image/png' })
    data.items.add(file)
    expect(clipboardFiles(data)).toEqual([file])
  })
})
