import { defineComponent, h, mergeProps } from 'vue'
import { useAuiState } from '@assistant-ui/vue'
import { attrDisabled, scopeButton } from '@/components/agent/assistant-ui/primitives/scope-button'

export const ActionBarPrimitiveRoot = defineComponent({
  name:'ActionBarPrimitiveRoot', inheritAttrs:false,
  props:{ hideWhenRunning:{type:Boolean,default:true} },
  setup(props,{attrs,slots}) {
    const running=useAuiState((state)=>state.message.status?.type === 'running')
    return ()=>props.hideWhenRunning && running.value ? null : h('div',mergeProps({role:'toolbar'},attrs),slots.default?.())
  },
})

export const ActionBarPrimitiveFeedbackPositive = scopeButton('ActionBarPrimitiveFeedbackPositive',{
  visible:(state)=>state.thread.capabilities.feedback && state.message.role === 'assistant',
  disabled:(state)=>state.thread.isDisabled || state.message.status?.type === 'running',
  pressed:(state)=>state.message.metadata.submittedFeedback?.type === 'positive',
  action:(aui)=>aui.message.submitFeedback({type:'positive'}),
})
export const ActionBarPrimitiveFeedbackNegative = scopeButton('ActionBarPrimitiveFeedbackNegative',{
  visible:(state)=>state.thread.capabilities.feedback && state.message.role === 'assistant',
  disabled:(state)=>state.thread.isDisabled || state.message.status?.type === 'running',
  pressed:(state)=>state.message.metadata.submittedFeedback?.type === 'negative',
  action:(aui)=>aui.message.submitFeedback({type:'negative'}),
})
export const ActionBarPrimitiveSpeak = scopeButton('ActionBarPrimitiveSpeak',{
  visible:(state)=>state.thread.capabilities.speech && state.message.role === 'assistant' && !state.message.speech,
  disabled:(state)=>state.thread.isDisabled || state.message.status?.type === 'running',
  action:(aui)=>aui.message.speak(),
})
export const ActionBarPrimitiveStopSpeaking = scopeButton('ActionBarPrimitiveStopSpeaking',{
  visible:(state)=>state.thread.capabilities.speech && Boolean(state.message.speech),
  action:(aui)=>aui.message.stopSpeaking(),
})
export const ActionBarPrimitiveExport = defineComponent({
  name:'ActionBarPrimitiveExport',inheritAttrs:false,
  props:{filename:{type:String,default:'message.md'}},
  setup(props,{attrs,slots}) {
    const content=useAuiState((state)=>state.message.content)
    const running=useAuiState((state)=>state.message.status?.type === 'running')
    return ()=>h('button',mergeProps({type:'button'},attrs,{
      disabled:running.value || attrDisabled(attrs.disabled),
      onClick:(event:MouseEvent)=>{
        if(event.defaultPrevented || running.value || attrDisabled(attrs.disabled)) return
        const text=content.value.filter((part)=>part.type === 'text').map((part)=>part.text).join('\n\n')
        const url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}))
        const anchor=document.createElement('a')
        anchor.href=url
        anchor.download=props.filename.replace(/[\\/\x00-\x1f]/g,'_').slice(0,160) || 'message.md'
        anchor.click()
        setTimeout(()=>URL.revokeObjectURL(url),0)
      },
    }),slots.default?.())
  },
})

export const ActionBarPrimitiveQuote = scopeButton('ActionBarPrimitiveQuote',{
  disabled:(state)=>state.thread.isDisabled || state.message.status?.type === 'running',
  action:(aui)=>{
    const message=aui.message.getState()
    const text=message.content.filter((part)=>part.type === 'text').map((part)=>part.text).join('\n')
    if(text) aui.thread.composer().setQuote({text,messageId:message.id})
  },
})
