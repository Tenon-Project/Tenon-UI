import {mount} from '@vue/test-utils'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {createVuetify} from 'vuetify'
import i18n from '@/i18n'
import AIConfig from '@/views/agent/AIConfig.vue'

const grants=vi.hoisted(()=>new Set<string>())
vi.mock('@/shared/session/user',()=>({hasPermission:(code:string)=>grants.has(code)}))
vi.mock('vue-router',()=>({useRouter:()=>({push:vi.fn()}),onBeforeRouteLeave:vi.fn()}))

beforeEach(()=>{grants.clear();grants.add('agent.use');i18n.global.locale.value='zh-CN'})

describe('全局配置权限入口',()=>{
  it.each([
    {permission:'agent.manage',canManage:false,providers:true},
    {permission:'agent.subagent.manage',canManage:false,providers:false},
    {permission:'agent.instructions.manage',canManage:true,providers:false},
    {permission:'agent.skill.manage',canManage:false,providers:false},
    {permission:'agent.mcp.manage',canManage:false,providers:false},
  ])('$permission 独立控制指令作用域',async({permission,canManage,providers})=>{
    grants.add(permission)
    const wrapper=mount(AIConfig,{props:{dock:true},global:{plugins:[createVuetify(),i18n],stubs:{
      SubagentProfileManager:true,PersonaSettingsPanel:true,ProviderManager:true,ModelGrantManager:true,SkillManager:true,MCPManager:true,
      InstructionDocumentEditor:{props:['canManageSystem'],template:'<div data-test="instruction-permission" :data-can-manage="canManageSystem" />'},
    }}})
    expect(wrapper.find('.aui-settings-return').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('LLM 对话审计')
    await wrapper.setProps({embedded:true})
    await wrapper.get('.aui-settings-return').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(wrapper.findAll('nav button').some(button=>button.text()==='供应商')).toBe(providers)
    await wrapper.findAll('nav button').find(button=>button.text()==='AGENTS.md')!.trigger('click')
    expect(wrapper.get('[data-test="instruction-permission"]').attributes('data-can-manage')).toBe(String(canManage))
    wrapper.unmount()
  })
})
