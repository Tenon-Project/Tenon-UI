import { flushPromises, mount } from '@vue/test-utils'
import { describe,expect,it,vi } from 'vitest'
import AssistantWorkbench from '@/views/agent/assistant/AssistantWorkbench.vue'
import { createTestI18n } from '@/tests/createTestI18n'

describe('Assistant workbench actions',()=>{
  it('保留会话授权撤销和任务检查结果，不显示内部会话标识',async()=>{
    const entry='private-session:command_execute:{"command":"pwd"}'
    const wrapper=mount(AssistantWorkbench,{props:{events:[],approvalEntries:[entry],inspectedTask:{task_id:'internal-task',status:'failed',description:'检查发布任务',error:'节点暂时离线'}},global:{plugins:[createTestI18n()],stubs:{ComposerPrimitiveAddAttachment:true}}})
    expect(wrapper.text()).toContain('检查发布任务')
    expect(wrapper.text()).toContain('节点暂时离线')
    expect(wrapper.text()).not.toContain('private-session')
    expect(wrapper.text()).not.toContain('internal-task')
    await wrapper.get('.aui-workbench__sources .aui-text-button').trigger('click')
    expect(wrapper.emitted('revoke-approval-memory')).toEqual([[entry]])
    wrapper.unmount()
  })
  it('读取失败显示重试，保留已有来源并阻止禁用状态下删除',async()=>{
    const wrapper=mount(AssistantWorkbench,{props:{events:[],workspaceError:true,workspaceFiles:[{artifact_id:'file',name:'report.txt',size_bytes:120}],disabled:true},global:{plugins:[createTestI18n()],stubs:{ComposerPrimitiveAddAttachment:true}}})
    expect(wrapper.text()).toContain('report.txt')
    await wrapper.get('[role=status] button').trigger('click')
    expect(wrapper.emitted('retry-workspace')).toEqual([[]])
    expect(wrapper.get('.aui-workbench__sources button').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})

it('子任务纠偏失败后保留内容并复用请求编号',async()=>{
  const steerChild=vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  const wrapper=mount(AssistantWorkbench,{props:{events:[],steerChild,workflow:{
    session_id:'1',goals:[],tasks:[],context:null,plan:{plan:[],version:0,explanation:''},
    subagents:[{subagent_id:2,task:'检查节点',role:'general',status:'running',result:'',error:''}],
  }},global:{plugins:[createTestI18n()],stubs:{ComposerPrimitiveAddAttachment:true}}})
  const input=wrapper.get('textarea')
  await input.setValue('只检查节点 A')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(wrapper.find('[role=alert]').exists()).toBe(true)
  expect(input.element.value).toBe('只检查节点 A')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(steerChild.mock.calls[0]).toEqual(['2','只检查节点 A',expect.any(String)])
  expect(steerChild.mock.calls[1]).toEqual(steerChild.mock.calls[0])
  expect(input.element.value).toBe('')
  wrapper.unmount()
})
