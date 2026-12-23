import {flushPromises,mount} from '@vue/test-utils'
import {createRouter,createMemoryHistory,RouterView} from 'vue-router'
import {createVuetify} from 'vuetify'
import {beforeEach,expect,it,vi} from 'vitest'
import i18n from '@/i18n'
import AIConfig from '@/views/agent/AIConfig.vue'
import {agentModule} from '@/modules/agent/manifest'

it('Agent 配置只在系统设置中提供管理入口',()=>{
  const route=agentModule.routes?.find(item=>item.name==='agent-settings')
  expect(route?.meta?.menu).toBeUndefined()
  expect(agentModule.menuItems?.some(item=>item.route==='/agent/settings')).toBe(false)
  expect(route?.meta?.settingsEmbed).toMatchObject({
    section:'host',permission:['agent.manage','agent.skill.manage','agent.mcp.manage'],
  })
})

vi.mock('@/shared/session/user',()=>({hasPermission:()=>true}))
beforeEach(()=>{i18n.global.locale.value='zh-CN'})
async function settings(){
  const router=createRouter({history:createMemoryHistory(),routes:[{path:'/settings',component:AIConfig},{path:'/other',component:{template:'<p>其他页面</p>'}}]})
  const globalGuard=vi.fn()
  router.beforeEach(globalGuard)
  await router.push('/settings')
  const wrapper=mount(RouterView,{attachTo:document.body,global:{plugins:[router,i18n,createVuetify()],stubs:{
    SubagentProfileManager:{template:'<input name="draft" @input="$emit(\'dirty\',true)">',emits:['dirty','busy']},
    InstructionDocumentEditor:true,ProviderManager:true,SkillManager:true,MCPManager:true,AuditLogViewer:true,
  }}})
  await flushPromises()
  await wrapper.get('[name=draft]').setValue('未保存的配置')
  globalGuard.mockClear()
  return {wrapper,router,globalGuard}
}

it('宿主导航可以保留编辑，确认丢弃后才离开',async()=>{
  const {wrapper,router,globalGuard}=await settings()
  let navigation=router.push('/other')
  await flushPromises()
  expect(router.currentRoute.value.path).toBe('/settings')
  expect(wrapper.get('dialog').attributes('open')).toBeDefined()
  expect(globalGuard).not.toHaveBeenCalled()
  await wrapper.findAll('button').find(button=>button.text()==='继续编辑')!.trigger('click')
  await navigation
  expect(wrapper.get('[name=draft]').element).toHaveProperty('value','未保存的配置')
  navigation=router.push('/other');await flushPromises()
  await wrapper.findAll('button').find(button=>button.text()==='放弃更改')!.trigger('click')
  await navigation;await flushPromises()
  expect(router.currentRoute.value.path).toBe('/other')
  expect(globalGuard).toHaveBeenCalledOnce()
  expect(wrapper.text()).toContain('其他页面')
  wrapper.unmount()
})

it('刷新保护仅在草稿未保存时启用，卸载后移除',async()=>{
  const {wrapper}=await settings()
  const event=new Event('beforeunload',{cancelable:true})
  window.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  wrapper.unmount()
  const after=new Event('beforeunload',{cancelable:true})
  window.dispatchEvent(after)
  expect(after.defaultPrevented).toBe(false)
})
