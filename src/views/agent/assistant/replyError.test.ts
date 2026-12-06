import { mount,flushPromises } from '@vue/test-utils'
import { h } from 'vue'
import { describe,expect,it,vi } from 'vitest'
import { AuiConfig,AuiProvider,ThreadPrimitiveMessages } from '@assistant-ui/vue'
import { AssistantRuntimeImpl,ExternalStoreRuntimeCore } from '@assistant-ui/core/internal'
import { RuntimeAdapter } from '@assistant-ui/core/store'
import type { ThreadMessageLike } from '@assistant-ui/core'
import Message from '@/components/agent/assistant-ui/message.vue'
import { replyErrorKey } from '@/views/agent/assistant/replyError'
import { toAssistantMessages } from '@/views/agent/assistant/messageAdapter'
import i18n from '@/i18n'

describe('assistant reply errors',()=>{
  it.each([['status_code: 400, tools.44.function.parameters must be a JSON Schema of type object','replyToolSchemaError'],['status_code: 401, invalid_api_key','replyAuthenticationError'],['HTTP 429 too many requests','replyRateLimitError'],['HTTP 503 service unavailable','replyUnavailableError'],['read timed out','replyTimeoutError'],['something else','replyUnknownError']])('错误类别 %s 具有对应提示',(value,key)=>{expect(replyErrorKey(value)).toBe(key)})
  it('实际消息组件使用独立错误卡和折叠详情，重试走官方运行时',async()=>{
    i18n.global.locale.value='zh-CN'
    const raw='status_code: 400, tools.44.function.parameters must be a JSON Schema of type object'
    const messages=toAssistantMessages([{kind:'user_message',eventId:'u',sessionId:'s',timestamp:'2026-11-12T01:00:00Z',content:'你好',attachments:[]},{kind:'error',eventId:'e1',sessionId:'s',runId:'r',timestamp:'2026-11-12T01:00:01Z',message:raw,retryable:true},{kind:'error',eventId:'e2',sessionId:'s',runId:'r',timestamp:'2026-11-12T01:00:02Z',message:raw,retryable:true}],false)
    const reload=vi.fn(async()=>{})
    const core=new ExternalStoreRuntimeCore({messages,convertMessage:(value:ThreadMessageLike)=>value,onNew:async()=>{},onReload:reload})
    const runtime=new AssistantRuntimeImpl(core)
    const config=AuiConfig({threads:RuntimeAdapter(runtime)})
    const wrapper=mount(AuiProvider,{props:{config},slots:{default:()=>h(ThreadPrimitiveMessages,{}, {default:()=>h(Message)})},global:{plugins:[i18n]}})
    try {
      const card=wrapper.get('[data-test=assistant-reply-error]')
      expect(wrapper.findAll('[data-test=assistant-reply-error]')).toHaveLength(1)
      expect(card.get('strong').text()).toBe('回复失败')
      expect(card.get('p').text()).toContain('模型未接受工具定义')
      expect(card.get('details').attributes('open')).toBeUndefined()
      expect(card.get('pre').text()).toBe(raw)
      await card.get('button').trigger('click')
      await flushPromises()
      expect(reload).toHaveBeenCalledOnce()
      expect(wrapper.findAll('.aui-md').some((element)=>element.text().includes('status_code'))).toBe(false)
    } finally {wrapper.unmount()}
  })
  it('未知错误不直接展示原始文本，无详情时隐藏展开入口',async()=>{
    i18n.global.locale.value='zh-CN'
    const raw='NodeError: connection reset by peer 10.0.0.7'
    const messages=toAssistantMessages([{kind:'user_message',eventId:'u',sessionId:'s',timestamp:'2026-11-14T01:00:00Z',content:'跑一下',attachments:[]},{kind:'error',eventId:'e1',sessionId:'s',runId:'r',timestamp:'2026-11-14T01:00:01Z',message:raw,retryable:true}],false)
    const core=new ExternalStoreRuntimeCore({messages,convertMessage:(value:ThreadMessageLike)=>value,onNew:async()=>{},onReload:vi.fn(async()=>{})})
    const runtime=new AssistantRuntimeImpl(core)
    const config=AuiConfig({threads:RuntimeAdapter(runtime)})
    const wrapper=mount(AuiProvider,{props:{config},slots:{default:()=>h(ThreadPrimitiveMessages,{}, {default:()=>h(Message)})},global:{plugins:[i18n]}})
    try {
      const card=wrapper.get('[data-test=assistant-reply-error]')
      expect(card.get('p').text()).toBe('未能完成回复，请展开详情查看原因。')
      expect(card.get('p').text()).not.toContain('NodeError')
      expect(card.get('details').get('pre').text()).toBe(raw)
    } finally {wrapper.unmount()}
    const empty=toAssistantMessages([{kind:'user_message',eventId:'u',sessionId:'s',timestamp:'2026-11-14T01:00:00Z',content:'跑一下',attachments:[]},{kind:'error',eventId:'e1',sessionId:'s',runId:'r',timestamp:'2026-11-14T01:00:01Z',message:'',retryable:true}],false)
    const core2=new ExternalStoreRuntimeCore({messages:empty,convertMessage:(value:ThreadMessageLike)=>value,onNew:async()=>{},onReload:vi.fn(async()=>{})})
    const wrapper2=mount(AuiProvider,{props:{config:AuiConfig({threads:RuntimeAdapter(new AssistantRuntimeImpl(core2))})},slots:{default:()=>h(ThreadPrimitiveMessages,{}, {default:()=>h(Message)})},global:{plugins:[i18n]}})
    try {
      const card2=wrapper2.get('[data-test=assistant-reply-error]')
      expect(card2.get('p').text()).toBe('未能完成回复。')
      expect(card2.find('details').exists()).toBe(false)
    } finally {wrapper2.unmount()}
  })
})
