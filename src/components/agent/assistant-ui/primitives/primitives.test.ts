import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref, type Component } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuiConfig, AuiProvider, ComposerPrimitiveInput, ThreadPrimitiveMessages } from '@assistant-ui/vue'
import { AssistantRuntimeImpl, ExternalStoreRuntimeCore } from '@assistant-ui/core/internal'
import { RuntimeAdapter } from '@assistant-ui/core/store'
import { flushTapSync } from '@assistant-ui/tap'
import type { ExternalStoreAdapter, ThreadMessageLike, TriggerAdapter, TriggerItem } from '@assistant-ui/core'
import {
  ActionBarPrimitiveFeedbackPositive, ActionBarPrimitiveQuote, ComposerPrimitiveRoot,
  ComposerPrimitiveTriggerPopoverRoot, ComposerPrimitiveTriggerPopover, ComposerPrimitiveTriggerPopoverDirective,
  ComposerPrimitiveTriggerPopoverAction, ComposerPrimitiveTriggerPopoverItems, ComposerPrimitiveTriggerPopoverItem,
  ComposerPrimitiveTriggerPopoverCategories,ComposerPrimitiveTriggerPopoverCategoryItem,
  ComposerPrimitiveDictate, ComposerPrimitiveQueue, ComposerPrimitiveQueueItem, ComposerPrimitiveQueueItemRemove,
  DirectiveText, matchComposerTrigger, useLiveCompletionAdapter,
} from '@/components/agent/assistant-ui/primitives'

const cleanup:Array<()=>void>=[]
afterEach(()=>{cleanup.splice(0).forEach((dispose)=>dispose());vi.useRealTimers()})

/** 通过实际外部运行时挂载组件，不替换官方状态与消息作用域。 */
function harness(component:Component, patch:Partial<ExternalStoreAdapter<ThreadMessageLike>>={}) {
  const send=vi.fn(async()=>{})
  const adapter:ExternalStoreAdapter<ThreadMessageLike>={messages:[],convertMessage:(message)=>message,onNew:send,...patch}
  const core=new ExternalStoreRuntimeCore(adapter)
  const runtime=new AssistantRuntimeImpl(core)
  const config=AuiConfig({threads:RuntimeAdapter(runtime)})
  const wrapper=mount(AuiProvider,{props:{config},slots:{default:()=>h(component)},attachTo:document.body})
  cleanup.push(()=>wrapper.unmount())
  return {wrapper,runtime,core,send}
}

const candidates:TriggerItem[]=[{id:'node_list',type:'tool',label:'节点列表'},{id:'node_status',type:'tool',label:'节点状态'}]
const adapter:TriggerAdapter={categories:()=>[],categoryItems:()=>candidates,search:(query)=>candidates.filter((item)=>item.id.includes(query))}

/** 构建提及或命令的组合组件。 */
function triggerDemo(execute?:(item:TriggerItem)=>void,source:TriggerAdapter=adapter) {
  return defineComponent({setup:()=>()=>h(ComposerPrimitiveTriggerPopoverRoot,{}, {default:()=>[
    h(ComposerPrimitiveRoot,{}, {default:()=>[
      h(ComposerPrimitiveInput,{'aria-label':'draft'}),
      h(ComposerPrimitiveTriggerPopover,{char:execute?'/':'@',adapter:source},{default:()=>[
        execute ? h(ComposerPrimitiveTriggerPopoverAction,{removeOnExecute:true,onExecute:execute}) : h(ComposerPrimitiveTriggerPopoverDirective),
        h(ComposerPrimitiveTriggerPopoverCategories,{}, {default:({categories}:{categories:readonly {id:string;label:string}[]})=>categories.map((category,index)=>h(ComposerPrimitiveTriggerPopoverCategoryItem,{categoryId:category.id,index,key:category.id},()=>category.label))}),
        h(ComposerPrimitiveTriggerPopoverItems,{}, {default:({items}:{items:readonly TriggerItem[]})=>items.map((item,index)=>h(ComposerPrimitiveTriggerPopoverItem,{item,index,key:item.id}))}),
      ]}),
    ]}),
  ]})})
}

describe('Vue trigger primitives',()=>{
  it('识别合法触发边界，忽略邮箱、路径和跨行查询',()=>{
    expect(matchComposerTrigger('联系 a@b.com',10,'@')).toBeNull()
    expect(matchComposerTrigger('path/to',7,'/')).toBeNull()
    expect(matchComposerTrigger('hello /help',11,'/')).toBeNull()
    expect(matchComposerTrigger('hello\n/help',11,'/')).toEqual({query:'help',offset:6,endOffset:11})
    expect(matchComposerTrigger('@节点',3,'@')).toEqual({query:'节点',offset:0,endOffset:3})
  })
  it('键盘选择提及写入官方指令格式，Enter 不发送消息',async()=>{
    const {wrapper,runtime,send}=harness(triggerDemo())
    const input=wrapper.get('textarea')
    await input.setValue('@node')
    await nextTick()
    expect(wrapper.findAll('[role=option]')).toHaveLength(2)
    await input.trigger('keydown',{key:'ArrowDown'})
    await input.trigger('keydown',{key:'Enter'})
    await nextTick()
    expect(runtime.thread.composer.getState().text).toContain('node_status')
    expect(wrapper.find('[role=listbox]').exists()).toBe(false)
    expect(send).not.toHaveBeenCalled()
  })
  it('命令只执行已选回调，移除触发词并保留后缀',async()=>{
    const execute=vi.fn()
    const {wrapper,runtime,send}=harness(triggerDemo(execute))
    const input=wrapper.get('textarea')
    input.element.value='/node tail'
    input.element.setSelectionRange(5,5)
    await input.trigger('input')
    await nextTick()
    await wrapper.findAll('[role=option]')[0]!.trigger('click')
    expect(execute).toHaveBeenCalledExactlyOnceWith(candidates[0])
    expect(runtime.thread.composer.getState().text).toBe(' tail')
    expect(send).not.toHaveBeenCalled()
  })
  it('Escape 保留草稿；输入法组合期间不抢占 Enter',async()=>{
    const {wrapper,runtime,send}=harness(triggerDemo())
    const input=wrapper.get('textarea')
    await input.setValue('@node')
    await input.trigger('keydown',{key:'Escape'})
    expect(runtime.thread.composer.getState().text).toBe('@node')
    expect(wrapper.find('[role=listbox]').exists()).toBe(false)
    await input.trigger('compositionstart')
    await input.trigger('keydown',{key:'Enter',isComposing:true})
    expect(send).not.toHaveBeenCalled()
  })
  it('类别展开后只渲染候选，键盘高亮的 ARIA 身份唯一',async()=>{
    const source:TriggerAdapter={categories:()=>[{id:'tools',label:'Tools'}],categoryItems:()=>candidates}
    const {wrapper,send}=harness(triggerDemo(undefined,source))
    const input=wrapper.get('textarea')
    await input.setValue('@')
    expect(wrapper.findAll('[role=option]')).toHaveLength(1)
    expect(wrapper.find('[id$="-category-0"]').exists()).toBe(true)
    await input.trigger('keydown',{key:'Enter'})
    await nextTick()
    expect(wrapper.findAll('[role=option]')).toHaveLength(2)
    expect(wrapper.find('[id$="-category-0"]').exists()).toBe(false)
    const ids=wrapper.findAll('[id]').map((item)=>item.attributes('id'))
    expect(new Set(ids).size).toBe(ids.length)
    expect(input.attributes('aria-activedescendant')).toBe(wrapper.findAll('[role=option]')[0]!.attributes('id'))
    expect(send).not.toHaveBeenCalled()
  })
  it('程序化替换草稿使旧菜单失效，不能把候选插入旧位置',async()=>{
    const {wrapper,runtime}=harness(triggerDemo())
    await wrapper.get('textarea').setValue('@node')
    expect(wrapper.find('[role=listbox]').exists()).toBe(true)
    flushTapSync(()=>runtime.thread.composer.setText('replacement'))
    await nextTick()
    expect(wrapper.find('[role=listbox]').exists()).toBe(false)
    expect(runtime.thread.composer.getState().text).toBe('replacement')
  })
})

describe('Vue state-bound primitives',()=>{
  it('原生表单只提交一次，并允许调用方取消默认提交',async()=>{
    const demo=defineComponent({setup:()=>()=>h(ComposerPrimitiveRoot,{}, {default:()=>h(ComposerPrimitiveInput)})})
    const {wrapper,send}=harness(demo)
    await wrapper.get('textarea').setValue('hello')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    await wrapper.get('form').trigger('submit')
    expect(send).toHaveBeenCalledTimes(1)
    const cancelled=defineComponent({setup:()=>()=>h(ComposerPrimitiveRoot,{onSubmit:(event:SubmitEvent)=>event.preventDefault()},{default:()=>h(ComposerPrimitiveInput)})})
    const guarded=harness(cancelled)
    await guarded.wrapper.get('textarea').setValue('blocked')
    await guarded.wrapper.get('form').trigger('submit')
    expect(guarded.send).not.toHaveBeenCalled()
  })
  it('反馈通过适配器提交，引用使用当前消息身份',async()=>{
    const feedback=vi.fn()
    const demo=defineComponent({setup:()=>()=>h(ThreadPrimitiveMessages,{}, {default:()=>[
      h(ActionBarPrimitiveFeedbackPositive,{},()=> 'positive'),h(ActionBarPrimitiveQuote,{},()=> 'quote'),
    ]})})
    const {wrapper,runtime}=harness(demo,{messages:[{id:'answer',role:'assistant',content:'answer text'}],adapters:{feedback:{submit:feedback}}})
    await wrapper.findAll('button')[0]!.trigger('click')
    expect(feedback).toHaveBeenCalledWith(expect.objectContaining({message:expect.objectContaining({id:'answer'}),type:'positive'}))
    await wrapper.findAll('button')[1]!.trigger('click')
    expect(runtime.thread.composer.getState().quote).toEqual({messageId:'answer',text:'answer text'})
  })
  it('无语音适配器时不暴露不可用控制',()=>{
    const {wrapper}=harness(defineComponent({setup:()=>()=>h(ComposerPrimitiveDictate,{},()=> 'record')}))
    expect(wrapper.find('button').exists()).toBe(false)
  })
  it('队列项按身份调用删除，不读取其它项',async()=>{
    const remove=vi.fn()
    const demo=defineComponent({setup:()=>()=>h(ComposerPrimitiveQueue,{}, {default:()=>h(ComposerPrimitiveQueueItem,{}, {default:()=>h(ComposerPrimitiveQueueItemRemove,{},()=> 'remove')})})})
    const {wrapper}=harness(demo,{queue:{items:[{id:'queued-a',prompt:'a',parts:[{type:'text',text:'a'}]}],steerItems:[],enqueue:vi.fn(),steer:vi.fn(),move:vi.fn(),edit:vi.fn(),remove}})
    await wrapper.get('button').trigger('click')
    expect(remove).toHaveBeenCalledExactlyOnceWith('queued-a')
  })
  it('指令标签按文本渲染，不能注入 HTML',()=>{
    const {wrapper}=harness(defineComponent({setup:()=>()=>h(DirectiveText,{text:':tool[<img src=x onerror=alert(1)>]{name=evil}'})}))
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.text()).toContain('<img')
  })
})

describe('Vue async completion adapter',()=>{
  it('取消旧检索并丢弃跨作用域结果',async()=>{
    vi.useFakeTimers()
    const scope=ref('one')
    const pending:Array<{resolve:(items:readonly TriggerItem[])=>void;signal:AbortSignal}>=[]
    let completion:ReturnType<typeof useLiveCompletionAdapter> | undefined
    const wrapper=mount(defineComponent({setup(){completion=useLiveCompletionAdapter({cacheKey:scope,debounceMs:0,fetcher:(_,signal)=>new Promise((resolve)=>pending.push({resolve,signal}))});return ()=>h('div')}}))
    cleanup.push(()=>wrapper.unmount())
    completion!.adapter.value.search?.('node')
    await vi.advanceTimersByTimeAsync(1)
    scope.value='two'
    completion!.adapter.value.search?.('node')
    await vi.advanceTimersByTimeAsync(1)
    expect(pending[0]!.signal.aborted).toBe(true)
    pending[0]!.resolve([candidates[0]!])
    pending[1]!.resolve([candidates[1]!])
    await flushPromises()
    expect(completion!.adapter.value.search?.('node')).toEqual([candidates[1]])
  })
})
