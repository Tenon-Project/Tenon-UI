import { computed, defineComponent, h, inject, mergeProps, provide, type ComputedRef, type InjectionKey } from 'vue'
import { useAui, useAuiState } from '@assistant-ui/vue'
import type { QueueItemState } from '@assistant-ui/core/store'
import { attrDisabled } from '@/components/agent/assistant-ui/primitives/scope-button'

const QUEUE_ITEM:InjectionKey<ComputedRef<QueueItemState | undefined>>=Symbol('aui-vue-queue-item')

/** 读取当前队列项作用域，禁止脱离迭代器调用。 */
export function useComposerQueueItem():ComputedRef<QueueItemState | undefined> {
  const item=inject(QUEUE_ITEM)
  if(!item) throw new Error('Queue item primitives require ComposerPrimitiveQueue')
  return item
}

const QueueItemProvider=defineComponent({
  name:'ComposerQueueItemProvider',props:{id:{type:String,required:true}},
  setup(props,{slots}) {
    const queue=useAuiState((state)=>state.composer.queue)
    const item=computed(()=>queue.value.find((entry)=>entry.id === props.id))
    provide(QUEUE_ITEM,item)
    return ()=>item.value ? slots.default?.({item:item.value}) : null
  },
})

export const ComposerPrimitiveQueue=defineComponent({
  name:'ComposerPrimitiveQueue',
  setup(_, {slots}) {
    const queue=useAuiState((state)=>state.composer.queue)
    return ()=>queue.value.map((item)=>h(QueueItemProvider,{id:item.id,key:item.id},{default:slots.default}))
  },
})
export const ComposerPrimitiveQueueItem=defineComponent({
  name:'ComposerPrimitiveQueueItem',inheritAttrs:false,
  setup(_, {attrs,slots}) {
    const item=useComposerQueueItem()
    return ()=>item.value ? h('div',mergeProps(attrs,{'data-queue-item-id':item.value.id}),slots.default?.({item:item.value})) : null
  },
})
export const ComposerPrimitiveQueueItemText=defineComponent({
  name:'ComposerPrimitiveQueueItemText',
  setup(_, {slots}) {
    const item=useComposerQueueItem()
    const text=computed(()=>item.value?.parts.filter((part)=>part.type === 'text').map((part)=>part.text).join('\n') || '')
    return ()=>slots.default?.({text:text.value}) || text.value
  },
})

/** 创建通过官方队列作用域执行的按钮。 */
function queueButton(name:string,action:'remove'|'send') {
  return defineComponent({
    name,inheritAttrs:false,
    setup(_, {attrs,slots}) {
      const aui=useAui()
      const item=useComposerQueueItem()
      const disabled=useAuiState((state)=>state.thread.isDisabled)
      return ()=>item.value ? h('button',mergeProps({type:'button'},attrs,{
        disabled:disabled.value || attrDisabled(attrs.disabled),
        onClick:(event:MouseEvent)=>{
          if(event.defaultPrevented || disabled.value || attrDisabled(attrs.disabled) || !item.value) return
          const queueItem=aui.composer.queueItem({id:item.value.id})
          if(action === 'remove') queueItem.remove()
          else queueItem.move({lane:'steer',insertAfter:null})
        },
      }),slots.default?.()) : null
    },
  })
}
export const ComposerPrimitiveQueueItemRemove=queueButton('ComposerPrimitiveQueueItemRemove','remove')
export const ComposerPrimitiveQueueItemSend=queueButton('ComposerPrimitiveQueueItemSend','send')
