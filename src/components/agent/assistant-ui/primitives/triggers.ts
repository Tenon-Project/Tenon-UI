import { computed, defineComponent, h, inject, mergeProps, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch, type ComputedRef, type InjectionKey, type PropType, type SlotsType, type VNodeChild } from 'vue'
import { useAui, useAuiState } from '@assistant-ui/vue'
import { defaultDirectiveFormatter, type DirectiveFormatter, type TriggerAdapter, type TriggerCategory, type TriggerItem } from '@assistant-ui/core'
import { attrDisabled } from '@/components/agent/assistant-ui/primitives/scope-button'

export interface TriggerMatch { query:string; offset:number; endOffset:number }
export type TriggerMatcher=(text:string,cursor:number,char:string)=>TriggerMatch | null
interface DirectiveBehavior { kind:'directive'; formatter:DirectiveFormatter; inserted:(item:TriggerItem)=>void }
interface ActionBehavior { kind:'action'; formatter:DirectiveFormatter; removeOnExecute:boolean; execute:(item:TriggerItem)=>void }
type TriggerBehavior=DirectiveBehavior | ActionBehavior
interface TriggerEntry { id:string; char:string; adapter:TriggerAdapter; matcher:TriggerMatcher; isLoading:boolean; behavior?:TriggerBehavior }
export interface TriggerPopoverState {
  open:boolean; query:string; categoryId:string | null; categories:readonly TriggerCategory[]; items:readonly TriggerItem[]; highlightedIndex:number; isLoading:boolean; error:boolean
}
interface TriggerRootScope {
  state:ComputedRef<TriggerPopoverState>
  activeId:ComputedRef<string | null>
  register:(entry:TriggerEntry)=>void
  unregister:(id:string)=>void
  behavior:(id:string,value:TriggerBehavior | undefined)=>void
  select:(item:TriggerItem)=>void
  category:(id:string | null)=>void
  highlight:(index:number)=>void
  close:()=>void
  openTrigger:(char:string)=>void
}
interface TriggerScope { root:TriggerRootScope; id:string; state:ComputedRef<TriggerPopoverState> }
const ROOT:InjectionKey<TriggerRootScope>=Symbol('aui-vue-trigger-root')
const TRIGGER:InjectionKey<TriggerScope>=Symbol('aui-vue-trigger')
let nextTriggerId=0

/** 从输入区工具菜单打开已注册的触发器。 */
export function useComposerTriggerController():{open:(char:string)=>void;close:()=>void} {
  const root=inject(ROOT)
  if(!root) throw new Error('Trigger controller requires ComposerPrimitiveTriggerPopoverRoot')
  return {open:root.openTrigger,close:root.close}
}

/** 匹配光标前的触发词；斜杠只匹配行首，提及不会匹配邮件地址。 */
export const matchComposerTrigger:TriggerMatcher=(text,cursor,char)=>{
  if(char.length !== 1) return null
  const end=Math.max(0,Math.min(text.length,cursor))
  const before=text.slice(0,end)
  const offset=before.lastIndexOf(char)
  if(offset < 0) return null
  if(char === '/' ? offset > 0 && text[offset-1] !== '\n' : offset > 0 && !/\s/.test(text[offset-1]!)) return null
  const query=before.slice(offset+1)
  if(!/^[\p{L}\p{N}_.-]*$/u.test(query)) return null
  return {query,offset,endOffset:end}
}

/** 读取当前触发菜单，供样式组件实现加载、空结果和键盘高亮状态。 */
export function useComposerTriggerPopover():ComputedRef<TriggerPopoverState> {
  const scope=inject(TRIGGER)
  if(!scope) throw new Error('Trigger popover parts require ComposerPrimitiveTriggerPopover')
  return scope.state
}

/** 读取内部触发上下文。 */
function triggerScope():TriggerScope {
  const scope=inject(TRIGGER)
  if(!scope) throw new Error('Trigger popover parts require ComposerPrimitiveTriggerPopover')
  return scope
}

export const ComposerPrimitiveTriggerPopoverRoot=defineComponent({
  name:'ComposerPrimitiveTriggerPopoverRoot',inheritAttrs:false,
  setup(_, {attrs,slots}) {
    const aui=useAui()
    const disabled=useAuiState((state)=>state.thread.isDisabled)
    const composerText=useAuiState((state)=>state.composer.text)
    const threadId=useAuiState((state)=>state.threads.mainThreadId)
    const element=ref<HTMLElement>()
    const input=shallowRef<HTMLTextAreaElement | HTMLInputElement>()
    const entries=new Map<string,TriggerEntry>()
    const active=ref<string | null>(null)
    const query=ref('')
    const selectedCategory=ref<string | null>(null)
    const categories=shallowRef<readonly TriggerCategory[]>([])
    const items=shallowRef<readonly TriggerItem[]>([])
    const highlighted=ref(0)
    const loading=ref(false)
    const error=ref(false)
    const composing=ref(false)
    let nativeEditText:string | undefined
    let match:TriggerMatch | null=null
    const state=computed<TriggerPopoverState>(()=>({open:active.value !== null,query:query.value,categoryId:selectedCategory.value,categories:categories.value,items:items.value,highlightedIndex:highlighted.value,isLoading:loading.value,error:error.value}))
    /** 关闭菜单，保留用户输入。 */
    function close():void {active.value=null;match=null;highlighted.value=0;selectedCategory.value=null}
    /** 从已注册适配器读取同步数据，错误只影响当前菜单。 */
    function lookup():void {
      const entry=active.value ? entries.get(active.value) : undefined
      if(!entry) return
      loading.value=entry.isLoading
      error.value=false
      try {
        const selected=selectedCategory.value
        categories.value=query.value || selected ? [] : entry.adapter.categories()
        const source=selected ? entry.adapter.categoryItems(selected) : query.value && entry.adapter.search ? entry.adapter.search(query.value) : categories.value.length ? [] : entry.adapter.search?.(query.value) || entry.adapter.categoryItems('')
        items.value=source.slice(0,50)
        highlighted.value=Math.max(0,Math.min(highlighted.value,Math.max(0,items.value.length-1)))
      } catch {categories.value=[];items.value=[];error.value=true}
    }
    /** 输入、光标或适配器变化后重新计算匹配。 */
    function refresh():void {
      if(disabled.value || composing.value || !input.value || input.value.disabled) {close();return}
      for(const entry of entries.values()) {
        const found=entry.matcher(input.value.value,input.value.selectionStart || 0,entry.char)
        if(!found) continue
        if(active.value !== entry.id || query.value !== found.query) {selectedCategory.value=null;highlighted.value=0}
        active.value=entry.id;query.value=found.query;match=found;lookup();return
      }
      close()
    }
    /** 插入指令或执行已声明命令，保留光标后的原文。 */
    function select(item:TriggerItem):void {
      const entry=active.value ? entries.get(active.value) : undefined
      if(!entry || !match || disabled.value || !input.value || !items.value.some((candidate)=>candidate.id === item.id && candidate.type === item.type)) return
      const current=aui.composer.getState().text
      const actual=entry.matcher(current,input.value.selectionStart || 0,entry.char)
      if(input.value.value !== current || !actual || actual.offset !== match.offset || actual.endOffset !== match.endOffset || actual.query !== match.query) {close();return}
      const behavior=entry.behavior
      const insertion=behavior?.kind === 'action' && behavior.removeOnExecute ? '' : (behavior?.formatter || defaultDirectiveFormatter).serialize(item)+' '
      const value=input.value.value
      const position=match.offset+insertion.length
      const inserted=value.slice(0,match.offset)+insertion+value.slice(match.endOffset)
      aui.composer.setText(inserted,{origin:'external'})
      close()
      if(behavior?.kind === 'action') behavior.execute(item)
      else if(behavior?.kind === 'directive') behavior.inserted(item)
      void nextTick(()=>{
        const current=aui.composer.getState().text
        const caret=current === inserted ? position : current.length
        input.value?.focus();input.value?.setSelectionRange(caret,caret)
      })
    }
    /** 捕获阶段处理菜单键盘事件，避免 Enter 先触发消息发送。 */
    function keydown(event:KeyboardEvent):void {
      if(!active.value || composing.value || event.isComposing || event.keyCode === 229) return
      if(event.key === 'Escape') {event.preventDefault();event.stopPropagation();close();return}
      if(!['ArrowDown','ArrowUp','Enter','Tab'].includes(event.key)) return
      if(!items.value.length && !categories.value.length) return
      event.preventDefault();event.stopPropagation()
      const length=items.value.length || categories.value.length
      if(event.key === 'ArrowDown') highlighted.value=(highlighted.value+1)%length
      else if(event.key === 'ArrowUp') highlighted.value=(highlighted.value-1+length)%length
      else if(items.value.length) select(items.value[highlighted.value]!)
      else {selectedCategory.value=categories.value[highlighted.value]!.id;highlighted.value=0;lookup()}
    }
    const root:TriggerRootScope={state,activeId:computed(()=>active.value),close,select,
      openTrigger:(char)=>{
        if(disabled.value || ![...entries.values()].some((entry)=>entry.char === char)) return
        const editor=input.value || element.value?.querySelector<HTMLTextAreaElement>('textarea')
        if(!editor || editor.disabled) return
        input.value=editor
        const current=aui.composer.getState().text
        const cursor=editor.selectionStart ?? current.length
        const prefix=cursor>0 && !/\s/.test(current[cursor-1]!) ? ' ' : ''
        aui.composer.setText(current.slice(0,cursor)+prefix+char+current.slice(cursor))
        void nextTick(()=>{editor.focus();editor.setSelectionRange(cursor+prefix.length+char.length,cursor+prefix.length+char.length);refresh()})
      },
      register:(entry)=>{const previous=entries.get(entry.id);entries.set(entry.id,{...entry,behavior:previous?.behavior});if(active.value === entry.id) lookup()},
      unregister:(id)=>{entries.delete(id);if(active.value === id) close()},
      behavior:(id,value)=>{
        const entry=entries.get(id)
        if(entry && value && entry.behavior && entry.behavior.kind !== value.kind) throw new Error('A trigger accepts one directive or action behavior')
        if(entry) entry.behavior=value
      },
      category:(id)=>{selectedCategory.value=id;highlighted.value=0;lookup()},
      highlight:(index)=>{highlighted.value=index},
    }
    provide(ROOT,root)
    /** 点击根组件外部时收起菜单。 */
    function outside(event:PointerEvent):void {if(event.target instanceof Node && !element.value?.contains(event.target)) close()}
    onMounted(()=>document.addEventListener('pointerdown',outside))
    onBeforeUnmount(()=>document.removeEventListener('pointerdown',outside))
    watch(()=>[active.value,highlighted.value,selectedCategory.value,items.value,categories.value],()=>{
      void nextTick(()=>{
        const editor=input.value
        if(!editor) return
        editor.setAttribute('aria-autocomplete','list')
        editor.setAttribute('aria-expanded',String(Boolean(active.value)))
        if(!active.value) {editor.removeAttribute('aria-controls');editor.removeAttribute('aria-activedescendant');return}
        editor.setAttribute('aria-controls',active.value)
        const id=active.value+(items.value.length ? '-item-' : '-category-')+highlighted.value
        const selected=document.getElementById(id)
        if(selected) {
          editor.setAttribute('aria-activedescendant',id)
          if(typeof selected.scrollIntoView === 'function') selected.scrollIntoView({block:'nearest'})
        } else editor.removeAttribute('aria-activedescendant')
      })
    })
    watch(disabled,(value)=>{if(value) close()})
    watch(composerText,(value)=>{
      if(nativeEditText === value) {nativeEditText=undefined;return}
      close()
    },{flush:'sync'})
    watch(threadId,close,{flush:'sync'})
    return ()=>h('div',mergeProps(attrs,{
      ref:element,onKeydownCapture:keydown,
      onInputCapture:(event:Event)=>{if(event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) nativeEditText=event.target.value},
      onInput:(event:Event)=>{if(event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) {input.value=event.target;refresh()}},
      onClick:(event:MouseEvent)=>{if(event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) {input.value=event.target;refresh()}},
      onKeyup:(event:KeyboardEvent)=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) refresh()},
      onCompositionstart:()=>{composing.value=true;close()},
      onCompositionend:()=>{composing.value=false;refresh()},
    }),slots.default?.())
  },
})

export const ComposerPrimitiveTriggerPopover=defineComponent({
  name:'ComposerPrimitiveTriggerPopover',inheritAttrs:false,
  slots:Object as SlotsType<{default?:(scope:{state:TriggerPopoverState})=>VNodeChild[]}>,
  props:{char:{type:String,default:'@'},adapter:{type:Object as PropType<TriggerAdapter>,required:true},matcher:{type:Function as PropType<TriggerMatcher>,default:matchComposerTrigger},isLoading:Boolean},
  setup(props,{attrs,slots}) {
    const root=inject(ROOT)
    if(!root) throw new Error('ComposerPrimitiveTriggerPopover requires ComposerPrimitiveTriggerPopoverRoot')
    const id='aui-vue-trigger-'+(++nextTriggerId)
    const state=computed(()=>({...root.state.value,open:root.activeId.value === id}))
    provide(TRIGGER,{root,id,state})
    watch(()=>[props.char,props.adapter,props.matcher,props.isLoading],()=>root.register({id,char:props.char,adapter:props.adapter,matcher:props.matcher,isLoading:props.isLoading}),{immediate:true})
    onBeforeUnmount(()=>root.unregister(id))
    return ()=>state.value.open ? h('div',mergeProps({role:'listbox',id},attrs,{onMousedown:(event:MouseEvent)=>event.preventDefault()}),slots.default?.({state:state.value})) : null
  },
})
export const ComposerPrimitiveTriggerPopoverDirective=defineComponent({
  name:'ComposerPrimitiveTriggerPopoverDirective',props:{formatter:{type:Object as PropType<DirectiveFormatter>,default:()=>defaultDirectiveFormatter}},emits:['inserted'],
  setup(props,{emit}) {
    const scope=triggerScope()
    watch(()=>props.formatter,()=>scope.root.behavior(scope.id,{kind:'directive',formatter:props.formatter,inserted:(item)=>emit('inserted',item)}),{immediate:true})
    onBeforeUnmount(()=>scope.root.behavior(scope.id,undefined))
    return ()=>null
  },
})
export const ComposerPrimitiveTriggerPopoverAction=defineComponent({
  name:'ComposerPrimitiveTriggerPopoverAction',props:{formatter:{type:Object as PropType<DirectiveFormatter>,default:()=>defaultDirectiveFormatter},removeOnExecute:Boolean},emits:['execute'],
  setup(props,{emit}) {
    const scope=triggerScope()
    watch(()=>[props.formatter,props.removeOnExecute],()=>scope.root.behavior(scope.id,{kind:'action',formatter:props.formatter,removeOnExecute:props.removeOnExecute,execute:(item)=>emit('execute',item)}),{immediate:true})
    onBeforeUnmount(()=>scope.root.behavior(scope.id,undefined))
    return ()=>null
  },
})
export const ComposerPrimitiveTriggerPopoverItems=defineComponent({
  slots:Object as SlotsType<{default?:(scope:{items:readonly TriggerItem[]})=>VNodeChild[]}>,
  name:'ComposerPrimitiveTriggerPopoverItems',setup(_, {slots}) {const scope=triggerScope();return ()=>slots.default?.({items:scope.state.value.items})},
})
export const ComposerPrimitiveTriggerPopoverCategories=defineComponent({
  slots:Object as SlotsType<{default?:(scope:{categories:readonly TriggerCategory[]})=>VNodeChild[]}>,
  name:'ComposerPrimitiveTriggerPopoverCategories',setup(_, {slots}) {const scope=triggerScope();return ()=>slots.default?.({categories:scope.state.value.categories})},
})
export const ComposerPrimitiveTriggerPopoverItem=defineComponent({
  name:'ComposerPrimitiveTriggerPopoverItem',inheritAttrs:false,props:{item:{type:Object as PropType<TriggerItem>,required:true},index:{type:Number,required:true}},
  setup(props,{attrs,slots}) {
    const scope=triggerScope()
    return ()=>h('button',mergeProps({type:'button',role:'option'},attrs,{
      'aria-selected':scope.state.value.highlightedIndex === props.index,
      id:scope.id+'-item-'+props.index,
      'data-highlighted':scope.state.value.highlightedIndex === props.index ? '' : undefined,
      onMousemove:()=>scope.root.highlight(props.index),
      onClick:(event:MouseEvent)=>{if(!event.defaultPrevented && !attrDisabled(attrs.disabled)) scope.root.select(props.item)},
    }),slots.default?.({item:props.item}) || props.item.label)
  },
})
export const ComposerPrimitiveTriggerPopoverCategoryItem=defineComponent({
  name:'ComposerPrimitiveTriggerPopoverCategoryItem',inheritAttrs:false,props:{categoryId:{type:String,required:true},index:{type:Number,default:0}},
  setup(props,{attrs,slots}) {
    const scope=triggerScope()
    return ()=>h('button',mergeProps({type:'button',role:'option'},attrs,{
      'aria-selected':scope.state.value.highlightedIndex === props.index,
      id:scope.id+'-category-'+props.index,
      'data-highlighted':scope.state.value.highlightedIndex === props.index ? '' : undefined,
      onMousemove:()=>scope.root.highlight(props.index),
      onClick:(event:MouseEvent)=>{if(!event.defaultPrevented && !attrDisabled(attrs.disabled)) scope.root.category(props.categoryId)},
    }),slots.default?.())
  },
})
export const ComposerPrimitiveTriggerPopoverBack=defineComponent({
  name:'ComposerPrimitiveTriggerPopoverBack',inheritAttrs:false,
  setup(_, {attrs,slots}) {
    const scope=triggerScope()
    return ()=>scope.state.value.categoryId ? h('button',mergeProps({type:'button'},attrs,{onClick:(event:MouseEvent)=>{if(!event.defaultPrevented) scope.root.category(null)}}),slots.default?.()) : null
  },
})
