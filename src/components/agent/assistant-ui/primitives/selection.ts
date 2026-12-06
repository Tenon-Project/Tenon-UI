import { computed, defineComponent, h, inject, mergeProps, onBeforeUnmount, onMounted, provide, ref, type InjectionKey, type Ref } from 'vue'
import { useAui, useAuiState } from '@assistant-ui/vue'
import { attrDisabled } from '@/components/agent/assistant-ui/primitives/scope-button'

interface SelectionScope {
  text: Ref<string>
  messageId: Ref<string>
  position: Ref<{left:number;top:number}>
  close:()=>void
}
const SELECTION:InjectionKey<SelectionScope>=Symbol('aui-vue-selection-toolbar')

/** 读取由工具栏根组件限定的文本选择。 */
export function useSelectionToolbar():SelectionScope {
  const scope=inject(SELECTION)
  if(!scope) throw new Error('Selection toolbar parts require SelectionToolbarPrimitiveRoot')
  return scope
}

export const SelectionToolbarPrimitiveRoot=defineComponent({
  name:'SelectionToolbarPrimitiveRoot',inheritAttrs:false,
  setup(_, {attrs,slots}) {
    const root=ref<HTMLElement>()
    const text=ref('')
    const messageId=ref('')
    const position=ref({left:0,top:0})
    const close=()=>{text.value='';messageId.value=''}
    /** 只接受本根组件内、同一消息中的文本选择。 */
    function evaluate():void {
      const selection=document.getSelection()
      if(!selection || selection.isCollapsed || !selection.rangeCount || !root.value) { close(); return }
      const range=selection.getRangeAt(0)
      if(!root.value.contains(range.startContainer) || !root.value.contains(range.endContainer)) { close(); return }
      const start=range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement
      const end=range.endContainer instanceof Element ? range.endContainer : range.endContainer.parentElement
      const startId=start?.closest('[data-message-id]')?.getAttribute('data-message-id')
      const endId=end?.closest('[data-message-id]')?.getAttribute('data-message-id')
      if(!startId || startId !== endId) { close(); return }
      text.value=selection.toString().trim().slice(0,8000)
      messageId.value=startId
      const rect=range.getBoundingClientRect()
      position.value={left:Math.max(8,Math.min(rect.left,window.innerWidth-240)),top:Math.max(8,rect.top-44)}
    }
    /**
     * 拖选过程中只负责收起（点空白、选区塌陷），**不显示**：
     * `selectionchange` 在按住拖动时逐字符触发，若在这里显示，工具条会
     * 跟着光标一路闪现。显示统一交给松手后的 `evaluate`（mouseup/touchend），
     * 键盘选择由 keyup 兜底。
     */
    function onSelectionChange():void {
      const selection=document.getSelection()
      if(!selection || selection.isCollapsed || !selection.rangeCount) close()
    }
    onMounted(()=>{
      document.addEventListener('selectionchange',onSelectionChange)
      document.addEventListener('mouseup',evaluate)
      document.addEventListener('touchend',evaluate,{passive:true})
      document.addEventListener('keyup',evaluate)
      document.addEventListener('scroll',close,{capture:true,passive:true})
    })
    onBeforeUnmount(()=>{
      document.removeEventListener('selectionchange',onSelectionChange)
      document.removeEventListener('mouseup',evaluate)
      document.removeEventListener('touchend',evaluate)
      document.removeEventListener('keyup',evaluate)
      document.removeEventListener('scroll',close,{capture:true})
    })
    provide(SELECTION,{text,messageId,position,close})
    return ()=>h('div',mergeProps(attrs,{ref:root,onKeydown:(event:KeyboardEvent)=>{if(event.key === 'Escape') close()}}),slots.default?.())
  },
})
export const SelectionToolbarPrimitiveContent=defineComponent({
  name:'SelectionToolbarPrimitiveContent',inheritAttrs:false,
  setup(_, {attrs,slots}) {
    const scope=useSelectionToolbar()
    return ()=>scope.text.value ? h('div',mergeProps({role:'toolbar',style:{position:'fixed',left:scope.position.value.left+'px',top:scope.position.value.top+'px'}},attrs,{onMousedown:(event:MouseEvent)=>event.preventDefault()}),slots.default?.({text:scope.text.value})) : null
  },
})
export const SelectionToolbarPrimitiveQuote=defineComponent({
  name:'SelectionToolbarPrimitiveQuote',inheritAttrs:false,
  setup(_, {attrs,slots}) {
    const scope=useSelectionToolbar()
    const aui=useAui()
    const disabled=useAuiState((state)=>state.thread.isDisabled)
    const available=computed(()=>Boolean(scope.text.value && scope.messageId.value))
    return ()=>h('button',mergeProps({type:'button'},attrs,{
      disabled:disabled.value || !available.value || attrDisabled(attrs.disabled),
      onClick:(event:MouseEvent)=>{
        if(event.defaultPrevented || disabled.value || !available.value || attrDisabled(attrs.disabled)) return
        aui.thread.composer().setQuote({text:scope.text.value,messageId:scope.messageId.value})
        scope.close()
      },
    }),slots.default?.())
  },
})
