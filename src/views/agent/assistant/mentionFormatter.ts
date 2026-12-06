import { defaultDirectiveFormatter, type DirectiveFormatter, type DirectiveSegment, type TriggerItem } from '@assistant-ui/core'

/** 为输入框提供可读提及，同时保留发送时的类型和真实标识。 */
export function createReadableMentionFormatter(items:readonly TriggerItem[]):{formatter:DirectiveFormatter;toModelText:(text:string)=>string} {
  const counts=new Map<string,number>()
  for(const item of items) counts.set(item.label,(counts.get(item.label) || 0)+1)
  const aliases=items.map((item)=>({item,alias:'@'+item.label+((counts.get(item.label) || 0)>1 ? ' ('+item.id+')' : '')})).sort((left,right)=>right.alias.length-left.alias.length)
  /** 只把完整、位于文本边界的可读提及转换成指令。 */
  function parse(text:string):readonly DirectiveSegment[] {
    const segments:DirectiveSegment[]=[]
    let start=0
    let index=0
    while(index<text.length) {
      if(text[index] !== '@' || (index>0 && !/[\s([（]/u.test(text[index-1]!))) {index++;continue}
      const found=aliases.find(({alias})=>text.startsWith(alias,index) && (index+alias.length === text.length || /[\s.,!?;:，。！？；：)\]）]/u.test(text[index+alias.length]!)))
      if(!found) {index++;continue}
      if(index>start) segments.push({kind:'text',text:text.slice(start,index)})
      segments.push({kind:'mention',type:found.item.type,label:found.item.label,id:found.item.id})
      index+=found.alias.length
      start=index
    }
    if(start<text.length) segments.push({kind:'text',text:text.slice(start)})
    return segments
  }
  const formatter:DirectiveFormatter={
    serialize:(item)=>aliases.find((entry)=>entry.item.id === item.id && entry.item.type === item.type)?.alias || '@'+item.label,
    parse,
  }
  return {formatter,toModelText:(text)=>parse(text).map((segment)=>segment.kind === 'text' ? segment.text : defaultDirectiveFormatter.serialize({id:segment.id,type:segment.type,label:segment.label})).join('')}
}
