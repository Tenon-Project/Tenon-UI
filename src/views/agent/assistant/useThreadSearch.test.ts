import {mount,flushPromises} from '@vue/test-utils'
import {defineComponent,h,ref,nextTick} from 'vue'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {useThreadSearch} from '@/views/agent/assistant/useThreadSearch'
import type {AgentSearchHit} from '@/views/agent/types/api'

afterEach(()=>vi.useRealTimers())
describe('服务端会话搜索',()=>{
  it('账号变化清空检索内容并拒绝前一个账号的迟到结果',async()=>{
    vi.useFakeTimers()
    const query=ref('')
    const owner=ref(1)
    let finish:(value:AgentSearchHit[])=>void=()=>{}
    let state:ReturnType<typeof useThreadSearch>
    const wrapper=mount(defineComponent({setup(){state=useThreadSearch(query,()=>new Promise((resolve)=>{finish=resolve}),owner);return()=>h('div')}}))
    query.value='私人';await nextTick();await vi.advanceTimersByTimeAsync(250)
    owner.value=2
    finish([{session_id:'1',session_title:'私人会话',message_id:'1',match_type:'content',snippet:'私人正文',role:'assistant',created_at:''}]);await flushPromises()
    expect(query.value).toBe('')
    expect(state!.results.value).toEqual([])
    wrapper.unmount()
  })
  it('防抖并忽略旧查询返回，清空输入后结果不复活',async()=>{
    vi.useFakeTimers()
    const query=ref('')
    const pending=new Map<string,(value:AgentSearchHit[])=>void>()
    const search=vi.fn((value:string)=>new Promise<AgentSearchHit[]>((resolve)=>pending.set(value,resolve)))
    let state:ReturnType<typeof useThreadSearch>
    const wrapper=mount(defineComponent({setup(){state=useThreadSearch(query,search);return()=>h('div')}}))
    query.value='old'
    await nextTick();await vi.advanceTimersByTimeAsync(250)
    query.value='new'
    await nextTick();await vi.advanceTimersByTimeAsync(250)
    const hit:AgentSearchHit={session_id:'new',session_title:'匹配',message_id:'1',match_type:'content',snippet:'正文命中',role:'assistant',created_at:''}
    pending.get('new')?.([hit]);await flushPromises()
    pending.get('old')?.([{...hit,session_id:'old'}]);await flushPromises()
    expect(state!.results.value.map((item)=>item.session_id)).toEqual(['new'])
    query.value='';await nextTick()
    expect(state!.results.value).toEqual([])
    wrapper.unmount()
  })
  it('失败状态可重试，卸载后不更新结果',async()=>{
    vi.useFakeTimers()
    const query=ref('')
    const search=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([])
    let state:ReturnType<typeof useThreadSearch>
    const wrapper=mount(defineComponent({setup(){state=useThreadSearch(query,search);return()=>h('div')}}))
    query.value='query';await nextTick();await vi.advanceTimersByTimeAsync(250)
    expect(state!.failed.value).toBe(true)
    await state!.retry()
    expect(state!.failed.value).toBe(false)
    wrapper.unmount()
  })
})
