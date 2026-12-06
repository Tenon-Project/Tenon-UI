import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { PendingAttachment } from '@assistant-ui/core'
import type { AttachmentUploadOptions, UploadItem } from '@/views/agent/composables/useAttachmentUpload'
import { createAttachmentAdapter } from '@/views/agent/assistant/attachmentAdapter'

const file = new File(['report'], 'report.txt', { type: 'text/plain' })
const uploaded: UploadItem = { artifact_id: 'artifact', name: file.name, mime_type: file.type, size: file.size, progress: 100, status: 'ready', file }

/** 收集官方异步附件适配器的状态，不替换其生命周期。 */
async function collect(source: ReturnType<ReturnType<typeof createAttachmentAdapter>['adapter']['add']>, values: PendingAttachment[]): Promise<void> {
  if (Symbol.asyncIterator in source) for await (const value of source) values.push(value)
  else values.push(await source)
}

describe('Agent attachment adapter', () => {
  it('添加时上传并报告进度，草稿ID稳定，发送只使用已校验制品引用', async () => {
    let options: AttachmentUploadOptions | undefined
    let finish: (item: UploadItem) => void = () => {}
    const upload = vi.fn((_file: File, value?: AttachmentUploadOptions) => { options = value; return new Promise<UploadItem>((resolve) => { finish = resolve }) })
    const service = { upload, remove: vi.fn() }
    const control = createAttachmentAdapter(service, async () => 'session', () => 'session', (key) => key)
    const values: PendingAttachment[] = []
    const task = collect(control.adapter.add({ file }), values)
    await flushPromises()
    expect(values[0]?.status.type).toBe('running')
    expect(control.blocked.value).toBe(true)
    options?.onProgress?.({ ...uploaded, status: 'uploading', progress: 50 })
    await flushPromises()
    expect(values.at(-1)?.status).toEqual({ type: 'running', reason: 'uploading', progress: .5 })
    finish(uploaded)
    await task
    expect(new Set(values.map((value) => value.id)).size).toBe(1)
    expect(values.at(-1)?.status.type).toBe('requires-action')
    expect(control.blocked.value).toBe(false)
    const result = await control.adapter.send(values.at(-1)!)
    expect(result).toMatchObject({ id: 'artifact', contentType: 'text/plain', status: { type: 'complete' } })
    expect(upload).toHaveBeenCalledOnce()
    expect(options?.sessionId).toBe('session')
  })
  it('失败保留文件与错误信息，禁止把未上传附件作为消息提交', async () => {
    const control = createAttachmentAdapter({ upload: vi.fn(async () => { throw new Error('存储暂不可用') }), remove: vi.fn() }, async () => 'session', () => 'session', (key) => key)
    const values: PendingAttachment[] = []
    await collect(control.adapter.add({ file }), values)
    expect(values.at(-1)).toMatchObject({ file, status: { type: 'incomplete', message: '存储暂不可用' } })
    expect(control.blocked.value).toBe(true)
    await expect(control.adapter.send(values.at(-1)!)).rejects.toThrow()
    await control.adapter.remove(values.at(-1)!)
    expect(control.blocked.value).toBe(false)
  })
  it('对象存储失败后移除卡片，按服务端上传ID清理文件引用', async () => {
    const remove = vi.fn()
    const control = createAttachmentAdapter({ upload: vi.fn(async (_file, options) => { options?.onProgress?.({ ...uploaded, artifact_id: 'allocated-id', status: 'uploading', progress: 5 }); throw new Error('PUT failed') }), remove }, async () => 'session', () => 'session', (key) => key)
    const values: PendingAttachment[] = []
    await collect(control.adapter.add({ file }), values)
    await control.adapter.remove(values.at(-1)!)
    expect(remove).toHaveBeenCalledWith('allocated-id')
    expect(control.blocked.value).toBe(false)
  })
  it('移除正在上传的附件会立即终止状态流，迟到结果不恢复附件', async () => {
    let options: AttachmentUploadOptions | undefined
    let finish: (item: UploadItem) => void = () => {}
    const control = createAttachmentAdapter({ upload: vi.fn((_file, value) => { options = value; return new Promise<UploadItem>((resolve) => { finish = resolve }) }), remove: vi.fn() }, async () => 'session', () => 'session', (key) => key)
    const values: PendingAttachment[] = []
    const task = collect(control.adapter.add({ file }), values)
    await flushPromises()
    await control.adapter.remove(values[0]!)
    await task
    expect(options?.signal?.aborted).toBe(true)
    finish(uploaded)
    await flushPromises()
    expect(values).toHaveLength(1)
    expect(control.blocked.value).toBe(false)
  })
  it('会话创建失败可见，切换后的会话不接收旧上传', async () => {
    const upload = vi.fn(async () => uploaded)
    const control = createAttachmentAdapter({ upload, remove: vi.fn() }, async () => 'old-session', () => 'new-session', (key) => key)
    const values: PendingAttachment[] = []
    await collect(control.adapter.add({ file }), values)
    expect(upload).not.toHaveBeenCalled()
    expect(values.at(-1)?.status.type).toBe('incomplete')
  })
  it('并发附件的进度、取消和制品ID相互独立',async()=>{
    const pending=new Map<File,{options?:AttachmentUploadOptions;finish:(value:UploadItem)=>void}>()
    const second=new File(['second'],'second.txt',{type:'text/plain'})
    const control=createAttachmentAdapter({upload:(value,options)=>new Promise<UploadItem>((finish)=>pending.set(value,{options,finish})),remove:vi.fn()},async()=> 'session',()=> 'session',(key)=>key)
    const firstStates:PendingAttachment[]=[]
    const secondStates:PendingAttachment[]=[]
    const firstTask=collect(control.adapter.add({file}),firstStates)
    const secondTask=collect(control.adapter.add({file:second}),secondStates)
    await flushPromises()
    pending.get(file)?.options?.onProgress?.({...uploaded,progress:50,status:'uploading'})
    pending.get(second)?.options?.onProgress?.({...uploaded,artifact_id:'second-artifact',progress:20,status:'uploading'})
    await flushPromises()
    expect(firstStates.at(-1)?.status).toMatchObject({progress:.5})
    expect(secondStates.at(-1)?.status).toMatchObject({progress:.2})
    await control.adapter.remove(firstStates[0]!)
    await firstTask
    expect(pending.get(file)?.options?.signal?.aborted).toBe(true)
    expect(pending.get(second)?.options?.signal?.aborted).toBe(false)
    expect(control.blocked.value).toBe(true)
    pending.get(second)?.finish({...uploaded,artifact_id:'second-artifact',name:second.name,file:second})
    await secondTask
    expect(control.blocked.value).toBe(false)
    expect((await control.adapter.send(secondStates.at(-1)!)).id).toBe('second-artifact')
    pending.get(file)?.finish(uploaded)
    await flushPromises()
    await expect(control.adapter.send(firstStates[0]!)).rejects.toThrow()
  })
})
