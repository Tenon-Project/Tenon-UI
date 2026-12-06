import { computed, defineComponent, h, type PropType } from 'vue'
import { useAuiState } from '@assistant-ui/vue'
import { defaultDirectiveFormatter, type DirectiveFormatter } from '@assistant-ui/core'

export const DirectiveText=defineComponent({
  name:'DirectiveText',inheritAttrs:false,
  props:{text:{type:String,default:undefined},formatter:{type:Object as PropType<DirectiveFormatter>,default:()=>defaultDirectiveFormatter}},
  setup(props,{attrs,slots}) {
    const partText=useAuiState((state)=>{
      const part=state.optional.part
      return part?.type === 'text' ? part.text : ''
    })
    const segments=computed(()=>props.formatter.parse(props.text ?? partText.value))
    return ()=>h('span',attrs,segments.value.map((segment,index)=>segment.kind === 'text' ? segment.text : slots.mention?.({segment}) || h('span',{
      key:index,'data-directive-type':segment.type,'data-directive-id':segment.id,class:'aui-directive-chip',
    },segment.label)))
  },
})
