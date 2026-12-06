import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, reactive, nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuiProvider, ComposerPrimitiveAttachments, ComposerPrimitiveAddAttachment } from '@assistant-ui/vue'
import { flushTapSync } from '@assistant-ui/tap'
import { AssistantRuntimeImpl } from '@assistant-ui/core/internal'
import ComposerInput from '@/components/agent/assistant-ui/composer-input.vue'
import ComposerAttachment from '@/components/agent/assistant-ui/composer-attachment.vue'
import { useAssistantRuntime } from '@/views/agent/assistant/useAssistantRuntime'
import { ComposerPrimitiveRoot } from '@/components/agent/assistant-ui/primitives'
import type { AssistantHost, AssistantWorkspaceProps } from '@/views/agent/assistant/types'
import {questionReceipt,uiReceipt} from '@/views/agent/testing/formFixtures'
import i18n from '@/i18n'
import {useAttachmentUpload} from '@/views/agent/composables/useAttachmentUpload'
import {createAttachmentAdapter} from '@/views/agent/assistant/attachmentAdapter'
import type {PendingAttachment} from '@assistant-ui/core'

const request = vi.hoisted(() => vi.fn())
vi.mock('@/shared/api/http', () => ({ default: { request } }))

class UploadRequest {
  static pending: UploadRequest[] = []
  upload: { onprogress?: (event: { lengthComputable: boolean; loaded: number; total: number }) => void } = {}
  onload?: () => void
  onerror?: () => void
  onabort?: () => void
  ontimeout?: () => void
  status = 200
  timeout = 0
  open(): void {}
  setRequestHeader(): void {}
  send(): void { UploadRequest.pending.push(this) }
  abort(): void { this.onabort?.() }
}

const cleanup: Array<() => void> = []
afterEach(() => { cleanup.splice(0).forEach((dispose) => dispose()); vi.unstubAllGlobals(); vi.restoreAllMocks(); request.mockReset(); UploadRequest.pending = [] })

/** 使用真实官方 runtime、原生输入框和附件卡，仅控制网络边界。 */
function harness(draft = false) {
  i18n.global.locale.value = 'zh-CN'
  vi.stubGlobal('XMLHttpRequest', UploadRequest)
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:attachment-preview')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  let next = 0
  request.mockImplementation(async (options: { url: string }) => options.url.endsWith('/complete')
    ? { data: { data: { artifact_id: 'artifact-' + next, file_name: 'image.png', content_type: 'image/png', size_bytes: 5 } } }
    : { data: { data: { artifact: { artifact_id: 'artifact-' + ++next, version: 1 }, upload: { url: 'https://storage.example/upload' } } } })
  const state = reactive<AssistantWorkspaceProps>({ apiBase: '/api/agent', session: draft ? null : { id: 'session', title: 'test' }, sessions: draft ? [] : [{ id: 'session', title: 'test' }], events: [], mode: 'build', busy: false, disabled: false, dock: false, sidebarVisible: false, contextVisible: false, compact: false, providerKey: '', modelOptions: [], modelsDisabled: false, queuedMessages: [], contextStatus: null, canCompact: false, compacting: false, searchApi: async () => [], answerQuestion: async () => questionReceipt(), submitUiResponse: async () => uiReceipt(), ensureSession: async () => 'session', runStateBySession: {} })
  const host: AssistantHost = { state: () => state, thinkingMode: () => 'auto', changeMode: vi.fn(), compact: vi.fn(), setMessageFormatter: vi.fn(), formatMessage: (value) => value, send: vi.fn(), ensureSession: async () => {
    if (!state.session) { state.sessions = [{ id: 'session', title: 'created' }]; state.session = state.sessions[0]!; await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())) }
    return 'session'
  }, edit: vi.fn(), stop: vi.fn(), create: vi.fn(), select: vi.fn(), remove: vi.fn(), queueRemove: vi.fn(), queueMove: vi.fn(), queueSend: vi.fn(), queueEdit: vi.fn(), answer: vi.fn(async () => questionReceipt()), respondUi: vi.fn(async () => uiReceipt()), approve: vi.fn(), reject: vi.fn(), allowSession: vi.fn(), toolAction: vi.fn(), findTool: () => undefined, findApproval: () => undefined }
  let runtime: AssistantRuntimeImpl
  const demo = defineComponent({ setup() {
    const result = useAssistantRuntime(host, (key) => String(i18n.global.t(key)))
    runtime = result.runtime
    return () => h(AuiProvider, { config: result.config }, { default: () => h(ComposerPrimitiveRoot, {}, { default: () => [h(ComposerPrimitiveAttachments, {}, { default: () => h(ComposerAttachment) }), h(ComposerInput, { 'aria-label': 'draft' }), h(ComposerPrimitiveAddAttachment, {}, () => 'add file')] }) })
  } })
  const wrapper = mount(demo, { attachTo: document.body, global: { plugins: [i18n] } })
  cleanup.push(() => wrapper.unmount())
  return { wrapper, host, state, runtime: () => runtime! }
}

/** 在组件测试中构造浏览器提供的粘贴载荷。 */
function paste(files: File[], itemsOnly = false): ClipboardEvent {
  const data = new DataTransfer()
  for (const file of files) data.items.add(file)
  if (itemsOnly) Object.defineProperty(data, 'files', { value: [] })
  return new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
}

/** 等待官方 store 的异步附件更新及 Vue 的渲染帧。 */
async function settle():Promise<void> {
  await flushPromises()
  await new Promise<void>((resolve)=>requestAnimationFrame(()=>resolve()))
  flushTapSync(()=>{})
  await nextTick()
}

describe('composer attachments', () => {
  it('实际上传服务在PUT失败后删除附件会释放失败项及File引用',async()=>{
    harness()
    const upload=useAttachmentUpload('/api/agent',()=> 'session')
    const control=createAttachmentAdapter(upload,async()=> 'session',()=> 'session',(key)=>key)
    const file=new File(['image'],'image.png',{type:'image/png'})
    const states:PendingAttachment[]=[]
    const task=(async()=>{const source=control.adapter.add({file});if(Symbol.asyncIterator in source) for await(const value of source) states.push(value)})()
    await settle()
    UploadRequest.pending[0]!.onerror?.()
    await task
    expect(upload.items.value).toHaveLength(1)
    expect(upload.items.value[0]?.artifact_id).toBe('artifact-1')
    await control.adapter.remove(states.at(-1)!)
    expect(upload.items.value).toEqual([])
    expect(control.blocked.value).toBe(false)
  })
  it('官方文件选择器可添加普通文件，SVG作为文件显示而不创建活动预览',async()=>{
    const {wrapper,runtime}=harness()
    vi.spyOn(HTMLInputElement.prototype,'click').mockImplementation(()=>{})
    await wrapper.get('button').trigger('click')
    const picker=document.querySelector<HTMLInputElement>('input[type=file]')!
    expect(picker).not.toBeNull()
    const transfer=new DataTransfer()
    transfer.items.add(new File(['report'],'report.txt',{type:'text/plain'}))
    transfer.items.add(new File(['<svg onload="alert(1)"></svg>'],'unsafe.svg',{type:'image/svg+xml'}))
    Object.defineProperty(picker,'files',{value:transfer.files})
    picker.dispatchEvent(new Event('change',{bubbles:true}))
    await settle()
    expect(runtime().thread.composer.getState().attachments).toHaveLength(2)
    expect(wrapper.findAll('[data-test=composer-attachment]')).toHaveLength(2)
    expect(wrapper.text()).toContain('report.txt')
    expect(wrapper.text()).toContain('unsafe.svg')
    expect(wrapper.find('img,svg').exists()).toBe(false)
    expect(UploadRequest.pending).toHaveLength(2)
  })
  it('粘贴图片立即显示上传进度，完成前不能发送，完成后发送真实制品ID', async () => {
    const { wrapper, runtime, host } = harness()
    await wrapper.get('textarea').setValue('保留输入文字')
    const event = paste([new File(['image'], 'image.png', { type: 'image/png' })])
    wrapper.get('textarea').element.dispatchEvent(event)
    await settle()
    expect(event.defaultPrevented).toBe(true)
    expect(wrapper.findAll('[data-test=composer-attachment]')).toHaveLength(1)
    expect(runtime().thread.composer.getState().canSend).toBe(false)
    UploadRequest.pending[0]!.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 })
    await settle()
    expect(wrapper.get('[role=progressbar]').attributes('aria-valuenow')).toBe('50')
    UploadRequest.pending[0]!.onload?.()
    await settle()
    expect(wrapper.find('[role=progressbar]').exists()).toBe(false)
    expect(runtime().thread.composer.getState().text).toBe('保留输入文字')
    expect(runtime().thread.composer.getState().canSend).toBe(true)
    await runtime().thread.composer.send()
    await settle()
    expect(runtime().thread.composer.getState().attachments.map((item)=>item.status)).toEqual([])
    expect(host.send).toHaveBeenCalledWith(expect.objectContaining({ content: '保留输入文字', attachments: [expect.objectContaining({ artifact_id: 'artifact-1' })] }))
    expect(request).toHaveBeenCalledTimes(2)
  })
  it('从草稿粘贴文件并物化会话后，输入文字与附件不会被运行时切换丢弃', async () => {
    const { wrapper, runtime } = harness(true)
    await wrapper.get('textarea').setValue('草稿内容')
    wrapper.get('textarea').element.dispatchEvent(paste([new File(['text'], 'report.txt', { type: 'text/plain' })], true))
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    await settle()
    expect(runtime().thread.composer.getState().text).toBe('草稿内容')
    expect(runtime().thread.composer.getState().attachments).toHaveLength(1)
    expect(UploadRequest.pending).toHaveLength(1)
    const creation = request.mock.calls[0]?.[0] as { data: { session_id: string } }
    expect(creation.data.session_id).toBe('session')
  })
  it('失败显示错误并允许重试，重试保留文字且不会重复提交消息', async () => {
    const { wrapper, runtime, host } = harness()
    await wrapper.get('textarea').setValue('不要丢失')
    wrapper.get('textarea').element.dispatchEvent(paste([new File(['image'], 'image.png', { type: 'image/png' })]))
    await settle()
    UploadRequest.pending[0]!.onerror?.()
    await settle()
    expect(wrapper.get('[role=alert]').text()).toContain('上传失败')
    expect(runtime().thread.composer.getState().canSend).toBe(false)
    await wrapper.get('button[aria-label="重试附件上传"]').trigger('click')
    await settle()
    expect(UploadRequest.pending).toHaveLength(2)
    UploadRequest.pending[1]!.onload?.()
    await settle()
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    expect(runtime().thread.composer.getState().text).toBe('不要丢失')
    expect(runtime().thread.composer.getState().attachments).toHaveLength(1)
    expect(host.send).not.toHaveBeenCalled()
  })
  it('普通文字和禁用状态不劫持粘贴，切换会话会取消上传', async () => {
    const { wrapper, runtime, state } = harness()
    const text = new ClipboardEvent('paste', { bubbles: true, cancelable: true })
    wrapper.get('textarea').element.dispatchEvent(text)
    expect(text.defaultPrevented).toBe(false)
    state.disabled = true
    await settle()
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    wrapper.get('textarea').element.dispatchEvent(paste([new File(['text'], 'report.txt')]))
    await settle()
    expect(request).not.toHaveBeenCalled()
    state.disabled = false
    await settle()
    expect(runtime().thread.getState().isDisabled).toBe(false)
    flushTapSync(() => runtime().thread.composer.setText('text'))
    wrapper.get('textarea').element.dispatchEvent(paste([new File(['image'], 'image.png', { type: 'image/png' })]))
    await settle()
    const abort = vi.spyOn(UploadRequest.pending[0]!, 'abort')
    state.session = { id: 'other', title: 'other' }
    await settle()
    expect(abort).toHaveBeenCalledOnce()
  })
})
