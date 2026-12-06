import {mount,flushPromises} from '@vue/test-utils'
import {defineComponent,h} from 'vue'
import {createPinia} from 'pinia'
import {createVuetify} from 'vuetify'
import {AuiConfig,AuiProvider} from '@assistant-ui/vue'
import {AssistantRuntimeImpl,ExternalStoreRuntimeCore} from '@assistant-ui/core/internal'
import {RuntimeAdapter} from '@assistant-ui/core/store'
import {afterEach,describe,expect,it,vi} from 'vitest'
import ThreadList from '@/components/agent/assistant-ui/thread-list.vue'
import i18n from '@/i18n'

const wrappers:Array<{unmount:()=>void}>=[]
afterEach(()=>{for(const wrapper of wrappers.splice(0)) wrapper.unmount();document.body.innerHTML=''})
async function setup(running=false){
  i18n.global.locale.value='zh-CN'
  const core=new ExternalStoreRuntimeCore({messages:[],onNew:async()=>{},adapters:{threadList:{threadId:'regular',threads:[{id:'regular',remoteId:'101',status:'regular',title:'当前会话',custom:{pinned:true,running}}],archivedThreads:[{id:'old',remoteId:'102',status:'archived',title:'旧会话',custom:{pinned:false,running:false}}],onSwitchToThread:async()=>{},onSwitchToNewThread:async()=>{}}}})
  const config=AuiConfig({threads:RuntimeAdapter(new AssistantRuntimeImpl(core))})
  const action=vi.fn()
  const Root=defineComponent({setup:()=>()=>h(AuiProvider,{config},()=>h(ThreadList,{onAction:action}))})
  const wrapper=mount(Root,{attachTo:document.body,global:{plugins:[createPinia(),createVuetify(),i18n]}})
  wrappers.push(wrapper);await flushPromises()
  return {wrapper,action}
}
async function contextMenu(wrapper:ReturnType<typeof mount>){
  await wrapper.get('[data-slot=aui_thread-list-item]').trigger('contextmenu',{clientX:20,clientY:20,button:2})
  await flushPromises()
  return document.querySelector<HTMLElement>('[role=menu]')!
}
describe('会话菜单',()=>{
  it('右键包含完整动作，复制使用持久会话 ID',async()=>{
    const {wrapper,action}=await setup()
    const menu=await contextMenu(wrapper)
    expect(menu.textContent).toContain('复制会话 ID')
    for(const label of ['重命名','取消置顶','归档会话','分叉会话','分享','删除会话']) expect(menu.textContent).toContain(label)
    const item=Array.from(menu.querySelectorAll<HTMLElement>('[role=menuitem]')).find(item=>item.textContent?.includes('复制会话 ID'))!
    item.click();await flushPromises()
    expect(action).toHaveBeenCalledWith({id:'101',action:'copy-id'})
  })
  it('归档页使用官方 archived provider 并提供恢复动作',async()=>{
    const {wrapper}=await setup()
    await wrapper.findAll('[role=tab]').find(tab=>tab.text()==='已归档')!.trigger('click')
    expect(wrapper.text()).toContain('旧会话')
    expect(wrapper.text()).not.toContain('当前会话')
    const menu=await contextMenu(wrapper)
    expect(menu.textContent).toContain('取消归档')
  })
  it('运行中禁止归档、分叉和删除',async()=>{
    const {wrapper}=await setup(true)
    const menu=await contextMenu(wrapper)
    const items=Array.from(menu.querySelectorAll<HTMLElement>('[role=menuitem]'))
    for(const label of ['归档会话','分叉会话','删除会话']) expect(items.find(item=>item.textContent?.includes(label))?.hasAttribute('data-disabled')).toBe(true)
  })
})
