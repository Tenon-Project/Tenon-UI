import { defineComponent, h, mergeProps } from 'vue'
import { useAui, useAuiState } from '@assistant-ui/vue'
import { composerSendDisabled } from '@assistant-ui/core/store/internal'
import { scopeButton } from '@/components/agent/assistant-ui/primitives/scope-button'

export const ComposerPrimitiveRoot=defineComponent({
  name:'ComposerPrimitiveRoot',inheritAttrs:false,
  setup(_, {attrs,slots}) {
    const aui=useAui()
    const disabled=useAuiState(composerSendDisabled)
    return ()=>h('form',mergeProps(attrs,{
      onSubmit:(event:SubmitEvent)=>{
        const cancelled=event.defaultPrevented
        event.preventDefault()
        if(!cancelled && !disabled.value) aui.composer.send()
      },
    }),slots.default?.())
  },
})

export const ComposerPrimitiveDictate=scopeButton('ComposerPrimitiveDictate',{
  visible:(state)=>state.thread.capabilities.dictation && !state.composer.dictation,
  disabled:(state)=>state.thread.isDisabled || state.thread.isRunning,
  action:(aui)=>aui.composer.startDictation(),
})
export const ComposerPrimitiveStopDictation=scopeButton('ComposerPrimitiveStopDictation',{
  visible:(state)=>state.thread.capabilities.dictation && Boolean(state.composer.dictation),
  action:(aui)=>aui.composer.stopDictation(),
})
export const ComposerPrimitiveQuote=defineComponent({
  name:'ComposerPrimitiveQuote',inheritAttrs:false,
  setup(_, {attrs,slots}) {
    const quote=useAuiState((state)=>state.composer.quote)
    return ()=>quote.value ? h('blockquote',attrs,slots.default?.({quote:quote.value}) || quote.value.text) : null
  },
})
export const ComposerPrimitiveRemoveQuote=scopeButton('ComposerPrimitiveRemoveQuote',{
  visible:(state)=>Boolean(state.composer.quote),
  action:(aui)=>aui.composer.setQuote(undefined),
})
