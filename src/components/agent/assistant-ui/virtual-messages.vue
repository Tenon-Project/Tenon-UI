<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, watch, type ComputedRef } from 'vue'
import { useVirtualizer } from '@tanstack/vue-virtual'
import { MessageByIdProvider, useAuiState } from '@assistant-ui/vue'
import Message from '@/components/agent/assistant-ui/message.vue'
import { useSelectionSpan } from '@/components/agent/assistant-ui/use-selection-span'

const props=defineProps<{scrollElement:HTMLElement | null}>()
const messages=useAuiState((state)=>state.thread.messages)
/**
 * 选区跨度：拖选/复制跨视口的长文本时，跨度内强制保持挂载，锚点不塌陷。
 */
const { span, rangeExtractor }=useSelectionSpan({scrollElement:computed(()=>props.scrollElement) as ComputedRef<HTMLElement|null>,messages})
const virtualizer=useVirtualizer(computed(()=>({count:messages.value.length,getScrollElement:()=>props.scrollElement,estimateSize:()=>160,overscan:6,gap:24,getItemKey:(index:number)=>messages.value[index]?.id || index,anchorTo:'end' as const,followOnAppend:true,scrollEndThreshold:80,useAnimationFrameWithResizeObserver:true,rangeExtractor})))
const rows=computed(()=>virtualizer.value.getVirtualItems().flatMap((item)=>{
  const message=messages.value[item.index]
  return message ? [{id:message.id,index:item.index,top:item.start}] : []
}))
let initialized=false
let disposed=false
let frame:number | undefined
watch(()=>[props.scrollElement,messages.value.length],async()=>{
  if(initialized || !props.scrollElement || !messages.value.length) return
  initialized=true
  await nextTick()
  if(disposed) return
  frame=requestAnimationFrame(()=>{virtualizer.value.scrollToEnd();frame=undefined})
},{immediate:true,flush:'post'})
onBeforeUnmount(()=>{disposed=true;if(frame !== undefined) cancelAnimationFrame(frame)})
/** 测量实际行高，由虚拟列表维护视口外占位和阅读锚点。 */
function measure(element:unknown):void {if(element instanceof HTMLElement) virtualizer.value.measureElement(element)}
/** 记录首个可见消息及其视口偏移。 */
function captureAnchor():{id:string;offset:number} | null {
  const viewport=props.scrollElement
  if(!viewport) return null
  const top=viewport.getBoundingClientRect().top
  const row=Array.from(viewport.querySelectorAll<HTMLElement>('.aui-virtual-message')).find((element)=>element.getBoundingClientRect().bottom>top)
  const message=row ? messages.value[Number(row.dataset.index)] : undefined
  return row && message ? {id:message.id,offset:row.getBoundingClientRect().top-top} : null
}
/** 前插历史后回到同一消息，不以总高度估算替代阅读锚点。 */
async function restoreAnchor(anchor:{id:string;offset:number}):Promise<void> {
  const index=messages.value.findIndex((message)=>message.id === anchor.id)
  if(index<0 || disposed) return
  virtualizer.value.scrollToIndex(index,{align:'start'})
  await nextTick()
  if(disposed) return
  requestAnimationFrame(()=>{
    const viewport=props.scrollElement
    const row=viewport?.querySelector<HTMLElement>('.aui-virtual-message[data-index="'+index+'"]')
    if(!disposed && viewport && row) viewport.scrollTop+=row.getBoundingClientRect().top-viewport.getBoundingClientRect().top-anchor.offset
  })
}
defineExpose({captureAnchor,restoreAnchor})
</script>
<template>
  <ol v-if="messages.length" class="aui-virtual-messages" :style="{height:virtualizer.getTotalSize()+'px'}" data-test="assistant-message-list">
    <li v-for="row in rows" :key="row.id" :ref="measure" :data-index="row.index" class="aui-virtual-message" :style="{transform:'translateY('+row.top+'px)'}"><MessageByIdProvider :id="row.id"><Message as="div" /></MessageByIdProvider></li>
  </ol>
</template>
<style scoped>
.aui-virtual-messages { position:relative; width:100%; flex-shrink:0; margin:0 0 16px; padding:0; list-style:none; }
.aui-virtual-message { position:absolute; inset-inline:0; top:0; width:100%; padding:0; margin:0; }
</style>
