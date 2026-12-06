import {mount,flushPromises} from '@vue/test-utils'
import {describe,expect,it,vi} from 'vitest'
import GenerativePanel from '@/views/agent/assistant/GenerativePanel.vue'
import QuestionForm from '@/views/agent/assistant/QuestionForm.vue'
import {ASSISTANT_HOST} from '@/views/agent/assistant/types'
import {formWorkspace} from '@/views/agent/testing/formFixtures'
import {messageToEvents} from '@/views/agent/services/eventAdapter'
import i18n from '@/i18n'

const spec={root:'form',elements:{form:{type:'Form',props:{},children:['name','send'],on:{submit:{action:'respond',params:{values:{$event:''}}}}},name:{type:'Input',props:{name:'name',label:'名称'}},send:{type:'Button',props:{label:'提交',submit:true}}}}
describe('分叉历史的交互边界',()=>{
  it('复制的工具事件不携带可提交的旧运行身份',()=>{
    const events=messageToEvents('fork',{id:'copy-1',role:'assistant',content:'历史结果',metadata:{forked_history:true},tool_calls:[{tool_name:'present_ui',tool_call_id:'original-call',run_id:'77',status:'completed',result:{ui_version:1,ui_spec:spec}}]})
    const tool=events.find(event=>event.kind==='tool_call')
    expect(tool).toMatchObject({historical:true,runId:''})
  })
  it('历史表单展示只读内容，程序化提交也不形成新回答',async()=>{
    i18n.global.locale.value='zh-CN'
    const respondUi=vi.fn();const host={state:()=>formWorkspace(),respondUi}
    const wrapper=mount(GenerativePanel,{props:{spec,callId:'old-call',runId:'77',readonly:true},global:{plugins:[i18n],provide:{[ASSISTANT_HOST as symbol]:host}}})
    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('历史记录')
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(respondUi).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('历史提问不会发送到新会话',async()=>{
    const answer=vi.fn()
    const wrapper=mount(QuestionForm,{props:{requestId:'original-question',questions:[{id:'when',question:'执行时间？',options:[]}],historical:true},global:{plugins:[i18n],provide:{[ASSISTANT_HOST as symbol]:{state:()=>formWorkspace(),answer}}}})
    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(answer).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
