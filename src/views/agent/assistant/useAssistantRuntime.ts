import { computed, onBeforeUnmount, watch } from 'vue'
import { AssistantRuntimeImpl, ExternalStoreRuntimeCore } from '@assistant-ui/core/internal'
import { RuntimeAdapter } from '@assistant-ui/core/store'
import { AuiConfig } from '@assistant-ui/vue'
import type { AppendMessage, ExternalStoreAdapter, ThreadMessageLike } from '@assistant-ui/core'
import { WebSpeechDictationAdapter } from '@assistant-ui/core'
import { useAttachmentUpload } from '@/views/agent/composables/useAttachmentUpload'
import { createMessageProjector, toAssistantMessages } from '@/views/agent/assistant/messageAdapter'
import type { AssistantHost } from '@/views/agent/assistant/types'
import type { AgentQueuedMessagePayload } from '@/views/agent/types/session'
import { createAttachmentAdapter } from '@/views/agent/assistant/attachmentAdapter'

/** 将官方输入消息转换为宿主请求；附件只传已上传制品引用。 */
function payloadFrom(message: AppendMessage, host: AssistantHost): AgentQueuedMessagePayload {
  const draft=message.content.filter((part) => part.type === 'text').map((part) => part.text).join('\n')
  const quote=message.metadata.custom.quote
  const content=quote && typeof quote === 'object' && 'text' in quote && typeof quote.text === 'string'
    ? quote.text.split('\n').map((line)=>'> '+line).join('\n')+'\n\n'+draft : draft
  return {
    content:host.formatMessage(content),
    attachments: (message.attachments || []).map((item) => ({
      artifact_id: item.id, name: item.name, mime_type: item.contentType || 'application/octet-stream', size: item.file?.size || 0,
    })),
    thinkingMode: host.thinkingMode(),
  }
}

/** 将现有会话、消息和上传链路接入官方 Vue 运行时。 */
export function useAssistantRuntime(host: AssistantHost, text: (key: string) => string, language:()=>string=()=>navigator.language) {
  const projectMessages=createMessageProjector()
  const suggestions=computed(()=>['Analyze','Plan','Organize'].map((kind)=>({title:text('agent.assistantUi.suggest'+kind),prompt:text('agent.assistantUi.suggest'+kind+'Prompt')})))
  const upload = useAttachmentUpload(host.state().apiBase, () => host.state().session?.id || '')
  const dictation=computed(()=>typeof window !== 'undefined' && WebSpeechDictationAdapter.isSupported() ? new WebSpeechDictationAdapter({language:language()}) : undefined)
  let draftThreadId = crypto.randomUUID()
  let materializingDraft: { id: string; existing: Set<string> } | undefined
  const localIds = new Map<string, string>()
  const remoteIds = new Map<string, string>()
  /** 草稿创建为服务端会话时，保留同一输入框的文字与附件作用域。 */
  async function ensureUploadSession(): Promise<string> {
    if (!host.state().session) materializingDraft = { id: draftThreadId, existing: new Set(host.state().sessions.map((session) => session.id)) }
    try { return await host.ensureSession() }
    finally { materializingDraft = undefined }
  }
  const attachments = createAttachmentAdapter(upload, ensureUploadSession, () => host.state().session?.id || '', text)

  /** 构建当前快照，不在运行时建立第二份业务状态。 */
  function adapter(): ExternalStoreAdapter<ThreadMessageLike> {
    const state = host.state()
    return {
      messages: projectMessages(state.events, state.busy),
      convertMessage: (message) => message,
      isRunning: state.busy,
      suggestions: state.events.some((event)=>event.kind === 'user_message') ? [] : suggestions.value,
      isDisabled: state.disabled,
      // 草稿态（还没有会话）也允许发送：首条消息发出时才物化会话。
      isSendDisabled: state.disabled || attachments.blocked.value,
      onNew: async (message) => { host.send(payloadFrom(message, host)) },
      onCancel: async () => { host.stop() },
      /**
       * 编辑消息。
       *
       * `sourceId` 是被编辑的源消息 id（我们的 `eventId`）。后端只允许编辑
       * 最新一条用户消息；编辑会删除该轮回复及其后所有消息并重新运行，
       * 因此这里必须走宿主的编辑通道，而不是"再发一条新消息"。
       */
      onEdit: async (message) => {
        const target = state.events.find((event) => event.eventId === message.sourceId)
        if (target?.kind !== 'user_message') return
        host.edit(target.eventId, payloadFrom(message, host).content)
      },
      onReload: async (parentId) => {
        if (state.busy || state.disabled) return
        const messages = toAssistantMessages(state.events, false)
        const parent = parentId ? messages.findIndex((item) => item.id === parentId) : messages.length - 1
        const prompt = [...messages.slice(0, parent < 0 ? messages.length : parent + 1)].reverse().find((item) => item.role === 'user')
        if (!prompt) return
        const original = state.events.find((event) => event.eventId === prompt.id)
        if (original?.kind === 'user_message') host.send({ content: original.content, attachments: original.attachments, thinkingMode: host.thinkingMode() })
      },
      queue: {
        items: state.queuedMessages.map((item) => ({ id: item.id, prompt: item.content, parts: [{ type: 'text', text: item.content }] })),
        steerItems: [],
        enqueue: (message) => host.send(payloadFrom(message, host)),
        steer: (message) => host.send(payloadFrom(message, host)),
        remove: host.queueRemove,
        edit: (id, message) => host.queueEdit(id, payloadFrom(message, host)),
        move: (id, placement) => {
          if(placement.lane === 'steer' && !placement.insertBefore && !placement.insertAfter) {
            host.queueSend(id)
            return
          }
          const anchor = placement.insertBefore || placement.insertAfter
          const index = anchor ? state.queuedMessages.findIndex((item) => item.id === anchor) : 0
          host.queueMove(id, Math.max(0, index + (placement.insertAfter ? 1 : 0)))
        },
      },
      adapters: {
        attachments: attachments.adapter,
        dictation:dictation.value,
        threadList: {
          threadId: state.session ? localIds.get(state.session.id) || state.session.id : draftThreadId,
          threads: state.sessions.filter(session=>session.state!=='archived').map((session) => ({
            id: localIds.get(session.id) || session.id,
            remoteId: session.id,
            status: 'regular' as const,
            title: session.title,
            // `custom` 是官方留给宿主业务字段的透传位：侧栏据此显示
            // "运行中"标记，不需要另开一份状态。
            custom: {
              updatedAt: session.updated_at,
              running: Boolean(state.runStateBySession[session.id]?.running),
              pinned:Boolean(session.pinned),
            },
          })),
          archivedThreads:state.sessions.filter(session=>session.state==='archived').map(session=>({id:localIds.get(session.id)||session.id,remoteId:session.id,status:'archived' as const,title:session.title,custom:{updatedAt:session.updated_at,pinned:Boolean(session.pinned),running:false}})),
          onSwitchToThread: (id) => host.select(remoteIds.get(id) || id),
          onSwitchToNewThread: host.create,
          onDelete: (id) => host.remove(remoteIds.get(id) || id),
        },
      },
    }
  }

  const core = new ExternalStoreRuntimeCore(adapter())
  const runtime = new AssistantRuntimeImpl(core)
  const config = AuiConfig({ threads: RuntimeAdapter(runtime) })
  const stopUploadWatch = watch(attachments.blocked, () => core.setAdapter(adapter()), { flush: 'sync' })
  const stopSessionWatch = watch(() => host.state().session?.id, (sessionId, previous) => {
    if (!previous && sessionId && materializingDraft && !materializingDraft.existing.has(sessionId)) {
      localIds.set(sessionId, materializingDraft.id)
      remoteIds.set(materializingDraft.id, sessionId)
    }
    if (previous && previous !== sessionId) attachments.clear()
    if (previous && !sessionId) draftThreadId = crypto.randomUUID()
  }, { flush: 'sync' })
  let frame:number | undefined
  const stopWatch = watch(() => [host.state().events, host.state().sessions, host.state().session, host.state().busy, host.state().disabled, host.state().queuedMessages,suggestions.value, host.state().runStateBySession], () => {
    if(frame === undefined) frame=requestAnimationFrame(()=>{frame=undefined;core.setAdapter(adapter())})
  }, { flush:'post' })
  onBeforeUnmount(() => { stopWatch(); stopUploadWatch(); stopSessionWatch(); if(frame !== undefined) cancelAnimationFrame(frame); attachments.clear(); upload.clear() })
  return { config, runtime }
}
