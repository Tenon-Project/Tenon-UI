import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TerminalCommandAudit from './terminalCommandAudit.vue'
const mocks=vi.hoisted(()=>({nodes:vi.fn(),users:vi.fn(),sessions:vi.fn(),download:vi.fn(),streams:[] as any[]}))
vi.mock('@/shared/api/audit/terminal_command_audit',()=>({default:{
  load_node_list:mocks.nodes,load_node_terminal_user_list:mocks.users,load_user_terminal_session_list:mocks.sessions,
  open_download_session_window:mocks.download}}))
vi.mock('@/shared/realtime/terminalAuditStream',()=>({TerminalAuditStream:class {
  constructor(readonly target:any,readonly event:any){mocks.streams.push(this)}
  start(){} stop(){}
}}))
vi.mock('@/components/audit/TerminalAuditLive.vue',()=>({default:{name:'TerminalAuditLive',props:['nodeUuid','sessionUuid'],template:'<div data-testid="live-fixture">{{sessionUuid}}</div>'}}))
vi.mock('@/components/audit/TerminalSessionReplay.vue',()=>({default:{template:'<div />'}}))
vi.mock('@/components/emptyState/notData.vue',()=>({default:{template:'<div />'}}))
const tree=defineComponent({name:'VTreeview',props:['items','opened','activated','loadChildren'],emits:['update:opened','update:activated'],setup(){return()=>h('div')}})
describe('terminal audit tree',()=>{
 afterEach(()=>vi.unstubAllGlobals())
 it('refreshes the expanded authorized user branch when actual session starts, displays selected active record, clears on revoke',async()=>{
  vi.stubGlobal('IntersectionObserver',undefined)
  const node='4c175320-6808-41de-ad47-8b12468ea423',session='b1c5a1e1-1c6d-4d72-b657-6f5b31a1f133'
  mocks.streams.length=0
  mocks.nodes.mockResolvedValue([{name:'Node',id:node,node_type:'node_select'}])
  mocks.users.mockResolvedValue({data:[{name:'User',id:{node_uuid:node,user_id:2},node_type:'user_select'}]})
  mocks.sessions.mockResolvedValueOnce({data:[]}).mockResolvedValue({data:[{name:'2026-12-31T00:00:00Z',
    id:{node_uuid:node,user_id:2,session_uuid:session},node_type:'select_session',status:'active'}]})
  const wrapper=mount(TerminalCommandAudit,{global:{mocks:{$t:(key:string)=>key},stubs:{VTreeview:tree,VDialog:true,VBtn:true,VIcon:true}}})
  await flushPromises()
  const tw=wrapper.findComponent(tree)
  const nodeItem=(tw.props('items') as any[])[0]
  await tw.props('loadChildren')(nodeItem)
  const userItem=(tw.props('items') as any[])[0].children[0]
  await tw.props('loadChildren')(userItem)
  tw.vm.$emit('update:opened',[nodeItem.key,userItem.key]); await nextTick()
  expect(userItem.children).toHaveLength(0)
  mocks.streams[0].event('changed',{node_uuid:node})
  await flushPromises()
  const live=(tw.props('items') as any[])[0].children[0].children[0]
  expect(live.status).toBe('active')
  tw.vm.$emit('update:activated',[live.key]);await nextTick()
  expect(wrapper.get('[data-testid="live-fixture"]').text()).toBe(session)
  mocks.streams[0].event('revoked',{});await nextTick()
  expect(wrapper.find('[data-testid="live-fixture"]').exists()).toBe(false)
  expect(wrapper.findComponent(tree).exists()).toBe(false)
  wrapper.unmount()
 })
})
