import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { AuiProvider } from '@assistant-ui/vue'
import { ComposerPrimitiveQueue, ComposerPrimitiveQueueItemSend } from '@/components/agent/assistant-ui/primitives'
import { useAssistantRuntime } from '@/views/agent/assistant/useAssistantRuntime'
import type { AssistantHost, AssistantWorkspaceProps } from '@/views/agent/assistant/types'
import {questionReceipt,uiReceipt} from '@/views/agent/testing/formFixtures'
import ThreadList from '@/components/agent/assistant-ui/thread-list.vue'
import {createPinia} from 'pinia'
import {createVuetify} from 'vuetify'
import i18n from '@/i18n'

describe('Agent runtime queue integration',()=>{
  it('发送已暂停队列项调用宿主发送链路，排序操作保持排序语义',async()=>{
    const state:AssistantWorkspaceProps={apiBase:'/api/agent',session:{id:'session',title:'test'},sessions:[{id:'session',title:'test'}],events:[],mode:'build',busy:false,disabled:false,dock:false,sidebarVisible:false,contextVisible:false,compact:false,providerKey:'',modelOptions:[],modelsDisabled:false,queuedMessages:[{id:'queued',content:'run next',attachments:[],thinkingMode:'auto',createdAt:new Date().toISOString()}],contextStatus:null,canCompact:false,compacting:false,searchApi:async()=>[],answerQuestion:async()=>questionReceipt(),submitUiResponse:async()=>uiReceipt(),ensureSession:async()=> 'session',runStateBySession:{}}
    const host:AssistantHost={state:()=>state,thinkingMode:()=> 'auto',changeMode:vi.fn(),compact:vi.fn(),setMessageFormatter:vi.fn(),formatMessage:(text)=>text,send:vi.fn(),ensureSession:async()=> 'session',edit:vi.fn(),stop:vi.fn(),create:vi.fn(),select:vi.fn(),remove:vi.fn(),queueRemove:vi.fn(),queueMove:vi.fn(),queueSend:vi.fn(),queueEdit:vi.fn(),answer:vi.fn(async()=>questionReceipt()),respondUi:vi.fn(async()=>uiReceipt()),approve:vi.fn(),reject:vi.fn(),allowSession:vi.fn(),toolAction:vi.fn(),findTool:()=>undefined,findApproval:()=>undefined}
    const demo=defineComponent({setup(){
      const {config,runtime}=useAssistantRuntime(host,(key)=>key)
      return ()=>h(AuiProvider,{config},{default:()=>h('div',[
        h(ThreadList,{searchApi:async()=>[]}),
        h(ComposerPrimitiveQueue,{}, {default:()=>h(ComposerPrimitiveQueueItemSend,{},()=> 'send queued')}),
        h('button',{onClick:()=>runtime.thread.composer.moveQueueItem('queued',{lane:'queue',insertBefore:'other'})},'reorder'),
      ])})
    }})
    const wrapper=mount(demo,{global:{plugins:[createPinia(),createVuetify(),i18n]}})
    try {
      expect(wrapper.find('[role="search"] input[type="search"]').exists()).toBe(true)
      await wrapper.findAll('button').find((item)=>item.text()==='send queued')!.trigger('click')
      expect(host.queueSend).toHaveBeenCalledExactlyOnceWith('queued')
      expect(host.queueMove).not.toHaveBeenCalled()
      await wrapper.findAll('button').find((item)=>item.text()==='reorder')!.trigger('click')
      expect(host.queueMove).toHaveBeenCalledExactlyOnceWith('queued',0)
      expect(host.send).not.toHaveBeenCalled()
    } finally {wrapper.unmount()}
  })
})
