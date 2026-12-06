import {mount,flushPromises} from '@vue/test-utils'
import {beforeEach,describe,expect,it,vi} from 'vitest'
import i18n from '@/i18n'
import SubagentProfileManager from '@/views/agent/components/SubagentProfileManager.vue'
import InstructionDocumentEditor from '@/views/agent/components/InstructionDocumentEditor.vue'
import type {SubagentProfile} from '@/views/agent/types/configuration'

const api=vi.hoisted(()=>({listSubagentProfiles:vi.fn(),subagentProfileOptions:vi.fn(),createSubagentProfile:vi.fn(),updateSubagentProfile:vi.fn(),deleteSubagentProfile:vi.fn(),readInstructions:vi.fn(),writeInstructions:vi.fn()}))
const notifications=vi.hoisted(()=>({showSuccess:vi.fn()}))
vi.mock('@/views/agent/services/apiClient',()=>({createAgentApiClient:()=>api}))
vi.mock('@/scripts/utils/message',()=>({default:notifications}))
const record:SubagentProfile={id:'1',role_key:'profile:1',builtin_key:'',scope:'user',name:'Research',description:'核对事实',color:'blue',provider_key:'',model_name:'',thinking_mode:'auto',tool_mode:'custom',allowed_tools:['read_plan'],system_prompt:'报告核对证据',inject_instructions:true,enabled:true,version:1}
beforeEach(()=>{
  vi.resetAllMocks();i18n.global.locale.value='zh-CN'
  api.listSubagentProfiles.mockResolvedValue({list:[record,{...record,id:'2',scope:'system',name:'Shared'}],can_manage_system:false})
  api.subagentProfileOptions.mockResolvedValue({models:[],tools:[{name:'read_plan',description:'查看计划',category:'planning',risk_level:'read'}],can_manage_system:false})
})
describe('Agent 配置表单',()=>{
  it('失败保留输入，重试复用请求标识且只发送允许字段',async()=>{
    api.createSubagentProfile.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({...record,id:'3',name:'Verifier',tool_mode:'all'})
    const wrapper=mount(SubagentProfileManager,{props:{apiBase:'/api/agent'},global:{plugins:[i18n],stubs:{ProfileModelPicker:true}}})
    await flushPromises()
    await wrapper.findAll('button').find(button=>button.text()==='新建 Subagent')!.trigger('click')
    await wrapper.get('[name=name]').setValue('Verifier')
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(wrapper.find('[role=alert]').exists()).toBe(true)
    expect((wrapper.get('[name=name]').element as HTMLInputElement).value).toBe('Verifier')
    await wrapper.get('form').trigger('submit');await flushPromises()
    const first=api.createSubagentProfile.mock.calls[0]![0]
    const second=api.createSubagentProfile.mock.calls[1]![0]
    expect(first.client_request_id).toBe(second.client_request_id)
    expect(first).toMatchObject({scope:'user',name:'Verifier',allowed_tools:[],inject_instructions:true,enabled:true})
    expect(Object.keys(first)).not.toContain('id');expect(Object.keys(first)).not.toContain('owner_id')
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).toContain('Verifier')
    wrapper.unmount()
  })
  it('普通用户只管理个人配置，不显示系统入口与无权使用的工具',async()=>{
    api.listSubagentProfiles.mockResolvedValue({list:[{...record,allowed_tools:['read_plan','forbidden-tool']},{...record,id:'2',scope:'system',name:'Shared'}],can_manage_system:false})
    api.updateSubagentProfile.mockResolvedValue(record)
    const wrapper=mount(SubagentProfileManager,{props:{apiBase:'/api/agent'},global:{plugins:[i18n],stubs:{ProfileModelPicker:true}}})
    await flushPromises()
    expect(wrapper.find('[name=profile-scope]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Shared')
    expect(wrapper.find('[aria-label="删除 Shared"]').exists()).toBe(false)
    await wrapper.get('.aui-settings-profile-info').trigger('click')
    expect(wrapper.find('[name=scope]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('forbidden-tool')
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(api.updateSubagentProfile.mock.calls[0]![1].allowed_tools).toEqual(['read_plan'])
    wrapper.unmount()
  })
  it('普通用户指令页没有系统作用域入口',async()=>{
    api.readInstructions.mockResolvedValue({name:'AGENTS.md',scope:'user',content:'',version:0,can_edit:true})
    const wrapper=mount(InstructionDocumentEditor,{props:{apiBase:'/api/agent'},global:{plugins:[i18n]}})
    await flushPromises()
    expect(wrapper.find('[name=instruction-scope]').exists()).toBe(false)
    expect(api.readInstructions).toHaveBeenCalledExactlyOnceWith('user')
    wrapper.unmount()
  })
  it('用户与系统 AGENTS.md 独立保留草稿，冲突不清空内容',async()=>{
    api.readInstructions.mockImplementation(async(scope:string)=>({name:'AGENTS.md',scope,content:scope==='user' ? 'PERSONAL' : 'SYSTEM',version:1,can_edit:scope==='user'}))
    api.writeInstructions.mockRejectedValueOnce(new Error('conflict')).mockResolvedValueOnce({name:'AGENTS.md',scope:'user',content:'MY CHANGE',version:2,can_edit:true})
    const wrapper=mount(InstructionDocumentEditor,{props:{apiBase:'/api/agent',canManageSystem:true},global:{plugins:[i18n]}})
    await flushPromises();await wrapper.get('textarea').setValue('MY CHANGE')
    await wrapper.get('[name=instruction-scope]').setValue('system');await flushPromises()
    expect(wrapper.get('textarea').attributes('readonly')).toBeDefined()
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('SYSTEM')
    expect(wrapper.find('button[type=submit]').exists()).toBe(false)
    await wrapper.get('[name=instruction-scope]').setValue('user');await flushPromises()
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('MY CHANGE')
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(wrapper.find('[role=alert]').exists()).toBe(true)
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('MY CHANGE')
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(api.writeInstructions).toHaveBeenLastCalledWith('user','MY CHANGE',1)
    expect(notifications.showSuccess).toHaveBeenLastCalledWith(null,'已保存')
    expect(wrapper.text()).not.toContain('已保存')
    expect(wrapper.text()).not.toContain('AGENT.md')
    wrapper.unmount()
  })
})
