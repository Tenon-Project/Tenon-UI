<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAui } from '@assistant-ui/vue'
import type { TriggerAdapter, TriggerItem } from '@assistant-ui/core'
import ComposerTriggerPopover from '@/components/agent/assistant-ui/composer-trigger-popover.vue'
import { useSlashCommandAdapter, type SlashCommand } from '@/components/agent/assistant-ui/primitives'
import { ASSISTANT_HOST } from '@/views/agent/assistant/types'
import { createAgentApiClient } from '@/views/agent/services/apiClient'
import { listAgentAvailableSkills } from '@/views/agent/services/agentConfigApi'
import { createReadableMentionFormatter } from '@/views/agent/assistant/mentionFormatter'

const host=inject(ASSISTANT_HOST)
const aui=useAui()
const { t }=useI18n()
const tools=ref<TriggerItem[]>([])
const skills=ref<TriggerItem[]>([])
const loading=ref(false)
const catalogFailed=ref(false)
let disposed=false
let catalogGeneration=0
const toolItems=computed(()=>host?.state().completionCatalog?.tools || tools.value)
const skillItems=computed(()=>host?.state().completionCatalog?.skills || skills.value)
const readableMentions=computed(()=>createReadableMentionFormatter([...toolItems.value,...skillItems.value]))
watch(readableMentions,(value)=>host?.setMessageFormatter(value.toModelText,value.formatter),{immediate:true})
const mentions=computed<TriggerAdapter>(()=>{
  const currentTools=toolItems.value
  const currentSkills=skillItems.value
  return {
    categories:()=>[{id:'tools',label:t('agent.assistantUi.tools')},{id:'skills',label:t('agent.assistantUi.skills')}].filter((category)=>category.id === 'tools' ? currentTools.length : currentSkills.length),
    categoryItems:(id)=>id === 'tools' ? currentTools : id === 'skills' ? currentSkills : [],
    search:(query)=>[...currentTools,...currentSkills].filter((item)=>(item.label+' '+item.id+' '+(item.description || '')).toLowerCase().includes(query.toLowerCase())),
  }
})
const commands=computed<SlashCommand[]>(()=>{
  const state=host?.state()
  const entries:SlashCommand[]=[
    {id:'new',description:t('agent.assistantUi.commandNew'),execute:()=>host?.create()},
    {id:'help',description:t('agent.assistantUi.commandHelp'),execute:()=>aui.composer.setText(t('agent.assistantUi.helpPrompt'))},
    {id:'summarize',description:t('agent.assistantUi.commandSummarize'),execute:()=>aui.composer.setText(t('agent.assistantUi.summarizePrompt'))},
  ]
  if(state && !state.busy && !state.disabled) {
    entries.push({id:'plan',description:t('agent.assistantUi.commandPlan'),execute:()=>host?.changeMode('plan')},{id:'build',description:t('agent.assistantUi.commandBuild'),execute:()=>host?.changeMode('build')})
  }
  if(state?.session) entries.push(...['goal','tasks','context','plan-status'].map((id)=>({id,description:t('agent.assistantUi.commandWorkflow.'+id),execute:()=>host?.openWorkflow?.()})))
  if(state && !state.busy && !state.disabled) entries.push({id:'goal-new',description:t('agent.assistantUi.commandGoalNew'),execute:()=>aui.composer.setText(t('agent.assistantUi.goalPrompt'))})
  if(state?.busy && !state.disabled) entries.push({id:'stop',description:t('agent.assistantUi.commandStop'),execute:()=>host?.stop()})
  if(state?.canCompact && !state.compacting) entries.push({id:'compact',description:t('agent.assistantUi.commandCompact'),execute:()=>host?.compact()})
  entries.push(...skillItems.value.map((item)=>({id:'skill.'+item.id,label:'/'+item.label,description:item.description,execute:()=>aui.composer.setText(t('agent.assistantUi.useSkill')+' '+item.label+' ('+item.id+')\n')})))
  return entries
})
const slash=useSlashCommandAdapter({commands,removeOnExecute:true})

/** 从宿主已授权目录加载工具与技能，菜单选择不扩展执行权限。 */
async function loadCatalog():Promise<void> {
  if(!host || host.state().completionCatalog) return
  const generation=++catalogGeneration
  loading.value=true
  catalogFailed.value=false
  tools.value=[];skills.value=[]
  const api=createAgentApiClient(host.state().apiBase)
  const results=await Promise.allSettled([api.listTools(host.state().session?.id),listAgentAvailableSkills(host.state().apiBase)])
  if(disposed || generation!==catalogGeneration) return
  if(results[0].status === 'fulfilled') {
    const entries=new Map<string,TriggerItem>()
    for(const tool of results[0].value.list || []) entries.set(tool.name,{id:tool.name,type:'tool',label:tool.name,description:tool.description})
    tools.value=[...entries.values()].slice(0,500)
  } else catalogFailed.value=true
  if(results[1].status === 'fulfilled') skills.value=results[1].value.filter(item=>item.id).map((item):TriggerItem=>({id:String(item.id),type:'skill',label:item.display_name || item.skill_key,description:item.description})).slice(0,200)
  loading.value=false
}
watch(()=>[host?.state().session?.id,host?.state().session?.permission_mode,host?.state().mode],()=>void loadCatalog(),{immediate:true})
onBeforeUnmount(()=>{disposed=true})
</script>
<template>
  <ComposerTriggerPopover char="@" :adapter="mentions" :formatter="readableMentions.formatter" :is-loading="loading" :load-error="catalogFailed" @retry="loadCatalog" />
  <ComposerTriggerPopover char="/" :adapter="slash.adapter.value" action :remove-on-execute="slash.action.removeOnExecute" @execute="slash.action.onExecute" />
</template>
