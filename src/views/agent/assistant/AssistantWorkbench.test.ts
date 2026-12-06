import { mount } from '@vue/test-utils'
import { describe,expect,it } from 'vitest'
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
