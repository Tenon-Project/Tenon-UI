import {mount} from '@vue/test-utils'
import {expect,it} from 'vitest'
import i18n from '@/i18n'
import AssistantWorkbench from '@/views/agent/assistant/AssistantWorkbench.vue'
import type {AgentWorkflow,PlanStatus} from '@/views/agent/types/workflow'

it('计划五种状态分开展示，取消不计入待完成总量',()=>{
  i18n.global.locale.value='zh-CN'
  const statuses:PlanStatus[]=['pending','in_progress','completed','blocked','cancelled']
  const workflow:AgentWorkflow={session_id:'1',plan:{version:3,explanation:'等待节点恢复',plan:statuses.map(status=>({step:status,status}))},goals:[],tasks:[],context:null}
  const wrapper=mount(AssistantWorkbench,{props:{events:[],workflow},global:{plugins:[i18n],stubs:{ComposerPrimitiveAddAttachment:true}}})
  const rows=wrapper.findAll('.aui-workbench__plan li')
  expect(rows).toHaveLength(5)
  expect(rows[1]!.find('.mdi-progress-clock').exists()).toBe(true)
  expect(rows[2]!.classes()).toContain('is-done')
  expect(rows[3]!.find('.mdi-pause-circle-outline').exists()).toBe(true)
  expect(rows[4]!.find('.mdi-cancel').exists()).toBe(true)
  expect(wrapper.text()).toContain('等待节点恢复')
  expect(wrapper.text()).toContain('1/4')
  wrapper.unmount()
})
