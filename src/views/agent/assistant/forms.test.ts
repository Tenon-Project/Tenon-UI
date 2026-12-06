import {mount,flushPromises} from '@vue/test-utils'
import {reactive} from 'vue'
import {describe,expect,it,vi} from 'vitest'
import GenerativePanel from '@/views/agent/assistant/GenerativePanel.vue'
import QuestionForm from '@/views/agent/assistant/QuestionForm.vue'
import {ASSISTANT_HOST} from '@/views/agent/assistant/types'
import {formWorkspace,questionReceipt,uiReceipt} from '@/views/agent/testing/formFixtures'
import type {UiResponseReceipt} from '@/views/agent/types/forms'
import i18n from '@/i18n'

const spec={root:'form',elements:{form:{type:'Form',props:{},children:['name','send'],on:{submit:{action:'respond',params:{message:'配置参数',values:{$event:''}}}}},name:{type:'Input',props:{name:'name',label:'任务名称',required:true,maxLength:100}},send:{type:'Button',props:{label:'提交参数',submit:true,buttonStyle:'primary'}}}}

describe('表单确认与恢复',()=>{
  it('服务端确认前显示提交中，失败保留输入并可重试',async()=>{
    i18n.global.locale.value='zh-CN'
    const state=reactive(formWorkspace())
    let reject:(error:Error)=>void=()=>{}
    const respondUi=vi.fn().mockImplementationOnce(()=>new Promise<UiResponseReceipt>((_resolve,fail)=>{reject=fail})).mockResolvedValueOnce(uiReceipt())
    const wrapper=mount(GenerativePanel,{props:{spec,callId:'ui-call-1',runId:'1'},global:{plugins:[i18n],provide:{[ASSISTANT_HOST as symbol]:{state:()=>state,respondUi}}}})
    try {
      await wrapper.get('input').setValue('保留这个名称')
      await wrapper.get('form').trigger('submit')
      await flushPromises()
      expect(wrapper.text()).toContain('正在提交')
      expect(wrapper.text()).not.toContain('已提交')
      expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined()
      reject(new Error('服务暂不可用'))
      await flushPromises()
      expect(wrapper.get('[role=alert]').text()).toBe('服务暂不可用')
      expect((wrapper.get('input').element as HTMLInputElement).value).toBe('保留这个名称')
      expect(wrapper.get('fieldset').attributes('disabled')).toBeUndefined()
      await wrapper.get('form').trigger('submit')
      await flushPromises()
      expect(wrapper.text()).toContain('已提交')
      expect(wrapper.find('form').exists()).toBe(false)
      expect(respondUi).toHaveBeenCalledTimes(2)
      expect(respondUi.mock.calls[0]?.[0]).toMatchObject({run_id:'1',tool_call_id:'ui-call-1',element_id:'form',event:'submit',values:{name:'保留这个名称'}})
    } finally {wrapper.unmount()}
  })
  it('历史页按已保存的指针显示提交结果，不重新开放表单',()=>{
    const state=formWorkspace()
    state.events=[{kind:'user_message',eventId:'message:2',sessionId:'1',timestamp:'2026-11-13T00:00:00Z',content:'任务名称: 已保存名称',attachments:[]}]
    const respondUi=vi.fn()
    const wrapper=mount(GenerativePanel,{props:{spec,callId:'ui-call-1',runId:'1',answered:true,receiptMessageId:'2'},global:{plugins:[i18n],provide:{[ASSISTANT_HOST as symbol]:{state:()=>state,respondUi}}}})
    expect(wrapper.text()).toContain('已提交')
    expect(wrapper.text()).toContain('已保存名称')
    expect(wrapper.find('input').exists()).toBe(false)
    expect(respondUi).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('已提交的回答被改写后，原表单重新开放',async()=>{
    const state=formWorkspace()
    const wrapper=mount(GenerativePanel,{props:{spec,callId:'ui-call-1',runId:'1'},global:{plugins:[i18n],provide:{[ASSISTANT_HOST as symbol]:{state:()=>state,respondUi:vi.fn().mockResolvedValue(uiReceipt())}}}})
    await wrapper.get('input').setValue('原名称')
    await wrapper.get('form').trigger('submit');await flushPromises()
    await wrapper.setProps({answered:true,receiptMessageId:'2'})
    expect(wrapper.find('form').exists()).toBe(false)
    await wrapper.setProps({answered:false,receiptMessageId:undefined})
    expect(wrapper.find('form').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('已提交')
    wrapper.unmount()
  })
  it('问答等待保存确认，刷新后的答案使用只读结果显示',async()=>{
    const state=reactive(formWorkspace())
    state.busy=true
    let finish:(value:unknown)=>void=()=>{}
    const answer=vi.fn(()=>new Promise((resolve)=>{finish=resolve}))
    const questions=[{id:'q1',question:'任务名称是什么？'}]
    const wrapper=mount(QuestionForm,{props:{requestId:'question',questions},global:{plugins:[i18n],provide:{[ASSISTANT_HOST as symbol]:{state:()=>state,answer}}}})
    await wrapper.get('textarea').setValue('训练任务')
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(wrapper.text()).toContain('正在提交')
    expect(wrapper.text()).not.toContain('已提交')
    finish(questionReceipt('question',{q1:'训练任务'}));await flushPromises()
    await wrapper.setProps({answered:true,answers:{q1:'训练任务'}})
    expect(wrapper.text()).toContain('训练任务')
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(answer).toHaveBeenCalledExactlyOnceWith('question',{q1:'训练任务'})
    wrapper.unmount()
  })
})
