import { computed, onBeforeUnmount, ref, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'
import type { TriggerAdapter, TriggerItem } from '@assistant-ui/core'

export interface SlashCommand {
  id:string
  label?:string
  description?:string
  execute:()=>void
}

/** 将显式命令声明转换成纯 Vue 的同步检索与动作适配器。 */
export function useSlashCommandAdapter(options:{commands:MaybeRefOrGetter<readonly SlashCommand[]>;removeOnExecute?:boolean}) {
  const commands=computed(()=>toValue(options.commands))
  const adapter=computed<TriggerAdapter>(()=>{
    const items:TriggerItem[]=commands.value.map((command)=>({id:command.id,type:'command',label:command.label || '/'+command.id,description:command.description}))
    return {categories:()=>[],categoryItems:()=>items,search:(query)=>items.filter((item)=>(item.id+' '+item.label+' '+(item.description || '')).toLowerCase().includes(query.toLowerCase()))}
  })
  /** 只执行当前声明中存在的命令，不接受菜单项携带的函数。 */
  function execute(item:TriggerItem):void {if(item.type === 'command') commands.value.find((command)=>command.id === item.id)?.execute()}
  return {adapter,action:{removeOnExecute:options.removeOnExecute ?? false,onExecute:execute}}
}

export interface LiveCompletionOptions {
  fetcher:(query:string,signal:AbortSignal)=>Promise<readonly TriggerItem[]>
  debounceMs?:number
  cacheKey?:MaybeRefOrGetter<string>
}

/** 异步候选检索带防抖、取消、作用域隔离与过期结果丢弃。 */
export function useLiveCompletionAdapter(options:LiveCompletionOptions) {
  const results=shallowRef<readonly TriggerItem[]>([])
  const isLoading=ref(false)
  const error=shallowRef<Error | null>(null)
  let timer:ReturnType<typeof setTimeout> | undefined
  let controller:AbortController | undefined
  let generation=0
  let lastQuery:string | undefined
  let lastScope:string | undefined
  /** 读取同步快照，同时调度当前检索。 */
  function search(query:string):readonly TriggerItem[] {
    const scope=options.cacheKey === undefined ? '' : toValue(options.cacheKey)
    if(query === lastQuery && scope === lastScope) return results.value
    const current=++generation
    clearTimeout(timer)
    controller?.abort()
    lastQuery=query;lastScope=scope;results.value=[];error.value=null;isLoading.value=true
    controller=new AbortController()
    const signal=controller.signal
    timer=setTimeout(()=>{
      void Promise.resolve().then(()=>options.fetcher(query,signal)).then((items)=>{
        if(current !== generation || signal.aborted) return
        results.value=items.slice(0,50)
      }).catch((reason:unknown)=>{
        if(current === generation && !signal.aborted) error.value=reason instanceof Error ? reason : new Error('Completion unavailable')
      }).finally(()=>{if(current === generation) isLoading.value=false})
    },options.debounceMs ?? 150)
    return results.value
  }
  const adapter=computed<TriggerAdapter>(()=>{
    const snapshot=results.value
    if(options.cacheKey !== undefined) toValue(options.cacheKey)
    return {categories:()=>[],categoryItems:()=>snapshot,search}
  })
  onBeforeUnmount(()=>{generation++;clearTimeout(timer);controller?.abort()})
  return {adapter,isLoading,error}
}
