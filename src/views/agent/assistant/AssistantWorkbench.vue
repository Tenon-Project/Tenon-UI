<script setup lang="ts">
import { computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { ComposerPrimitiveAddAttachment } from '@assistant-ui/vue'
import type { AgentEvent } from '@/views/agent/types/events'
import type { AgentToolActionResult, WorkspaceFile } from '@/views/agent/types/api'
import { buildWorkbench } from '@/views/agent/assistant/workbench'
import type {AgentWorkflow} from '@/views/agent/types/workflow'

const props=withDefaults(defineProps<{steerChild?:(id:string,content:string,key:string)=>Promise<boolean>;events:AgentEvent[];workspaceFiles?:WorkspaceFile[];workspaceLoading?:boolean;workspaceError?:boolean;workspaceBusy?:boolean;disabled?:boolean;title?:string;approvalEntries?:string[];inspectedTask?:AgentToolActionResult | null;workflow?:AgentWorkflow | null;workflowLoading?:boolean;workflowError?:boolean}>(),{workspaceFiles:()=>[],workspaceLoading:false,workspaceError:false,workspaceBusy:false,disabled:false,title:'',approvalEntries:()=>[],inspectedTask:null,workflow:null,workflowLoading:false,workflowError:false})
defineEmits<{'resume-run':[runId:string];'remove-workspace-file':[id:string];'revoke-approval-memory':[key:string];'retry-workspace':[];'retry-workflow':[];close:[]}>()
const {t,locale}=useI18n()
const data=computed(()=>{
  const timeline=buildWorkbench(props.events,props.workspaceFiles,props.workflow?.plan)
  const agents=new Map(timeline.agents.map(item=>[item.id,item]))
  for(const item of props.workflow?.subagents ?? []) {
    const id=String(item.subagent_id)
    const previous=agents.get(id)
    if(previous && ['completed','failed','cancelled'].includes(previous.status)) continue
    agents.set(id,{id,task:item.task,status:item.status,result:item.result || item.error})
  }
  return {...timeline,agents:Array.from(agents.values())}
})
const corrections=reactive<Record<string,{text:string;request:string;sent:string;busy:boolean;error:boolean}>>({})
function correction(id:string) {
  return corrections[id] ??= {text:'',request:'',sent:'',busy:false,error:false}
}
async function sendCorrection(id:string) {
  const state=correction(id)
  const content=state.text.trim()
  if(!content || state.busy || !props.steerChild) return
  if(state.sent!==content) {
    state.request=crypto.randomUUID()
    state.sent=content
  }
  state.busy=true
  state.error=false
  try {
    if(await props.steerChild(id,content,state.request)) {
      state.text=''
      state.sent=''
    } else state.error=true
  } catch {
    state.error=true
  } finally {
    state.busy=false
  }
}
const knownStatuses=['pending','running','completed','failed','cancelled','removed']
const taskOutput=computed(()=>{
  const result=props.inspectedTask?.result
  return typeof result === 'string' ? result : result !== undefined ? JSON.stringify(result,null,2) : props.inspectedTask?.error || ''
})
/** 显示工具名称，审批参数与内部会话标识不进入列表。 */
function approvalTitle(entry:string):string {
  const name=entry.slice(entry.indexOf(':')+1).split(':')[0] || ''
  const event=props.events.find((item)=>item.kind === 'tool_call' && item.toolName === name)
  return event?.kind === 'tool_call' && typeof event.display?.title === 'string' ? event.display.title : name
}
/** 使用本地化单位显示来源文件大小。 */
function size(bytes:number):string {return new Intl.NumberFormat(locale.value,{style:'unit',unit:bytes>=1048576 ? 'megabyte' : bytes>=1024 ? 'kilobyte' : 'byte',maximumFractionDigits:1}).format(bytes/(bytes>=1048576 ? 1048576 : bytes>=1024 ? 1024 : 1))}
</script>
<template>
  <div class="aui-workbench" data-test="assistant-workbench">
    <header class="aui-workbench__header"><strong>{{ title || t('agent.assistantUi.context') }}</strong><button class="aui-icon-button" :aria-label="t('agent.assistantUi.close')" @click="$emit('close')"><i class="mdi mdi-close" aria-hidden="true" /></button></header>
    <p v-if="workflowLoading" role="status">{{ t('agent.assistantUi.loading') }}</p>
    <p v-if="workflowError" role="alert">{{ t('agent.assistantUi.workflowFailed') }} <button type="button" class="aui-text-button" @click="$emit('retry-workflow')">{{ t('agent.assistantUi.retryLoad') }}</button></p>
    <section v-if="workflow?.interrupted_run_id">
      <h3>{{ t('agent.assistantUi.runInterrupted') }}</h3>
      <button type="button" class="aui-text-button" :disabled="disabled" data-test="resume-run" @click="$emit('resume-run', workflow.interrupted_run_id)">{{ t('agent.assistantUi.resumeRun') }}</button>
    </section>
    <section v-if="workflow">
      <h3>{{ t('agent.assistantUi.workflowGoals') }}</h3>
      <p v-if="!workflow.goals.length">{{ t('agent.assistantUi.workflowNoGoal') }}</p>
      <details v-for="goal in workflow.goals" :key="goal.goal_id" class="aui-workbench__agent"><summary><span>{{ goal.objective }}</span><small>{{ t('agent.assistantUi.workflowStatus.'+goal.status) }}</small></summary><p>{{ goal.success_criteria }}</p><p v-if="goal.blocked_reason">{{ goal.blocked_reason }}</p></details>
      <h3>{{ t('agent.assistantUi.workflowTasks') }}</h3>
      <p v-if="!workflow.tasks.length">{{ t('agent.assistantUi.workflowNoTasks') }}</p>
      <details v-for="task in workflow.tasks" :key="task.task_id" class="aui-workbench__agent"><summary><span>{{ task.command }}</span><small>{{ t('agent.assistantUi.workflowStatus.'+task.status) }}</small></summary></details>
      <h3>{{ t('agent.assistantUi.workflowContext') }}</h3>
      <p v-if="workflow.context">{{ new Intl.NumberFormat(locale).format(workflow.context.current_tokens || 0) }} / {{ workflow.context.window_tokens ? new Intl.NumberFormat(locale).format(workflow.context.window_tokens) : '—' }}</p>
      <p v-else>{{ t('agent.assistantUi.workflowNoContext') }}</p>
    </section>
    <section v-if="data.changes.length">
      <h3>{{ t('agent.assistantUi.workbenchChanges') }}<span class="aui-workbench__counts"><b>+{{ data.additions }}</b><em>−{{ data.deletions }}</em></span></h3>
      <details v-for="change in data.changes" :key="change.path" class="aui-workbench__change"><summary><span :title="change.path">{{ change.path.split('/').at(-1) }}</span><small>{{ change.path }}</small></summary><pre v-if="change.diff">{{ change.diff }}</pre><p v-else>{{ t('agent.assistantUi.diffUnavailable') }}</p></details>
    </section>
    <section v-if="data.todos.length">
      <h3>{{ t('agent.assistantUi.workbenchPlan') }}<span>{{ data.completed }}/{{ data.total }}</span></h3>
      <p v-if="data.explanation">{{ data.explanation }}</p>
      <ol class="aui-workbench__plan"><li v-for="(item,index) in data.todos" :key="index" :class="{'is-done':item.done}"><i class="mdi" :class="item.done ? 'mdi-check' : item.status==='in_progress' ? 'mdi-progress-clock' : item.status==='blocked' ? 'mdi-pause-circle-outline' : item.status==='cancelled' ? 'mdi-cancel' : 'mdi-circle-outline'" aria-hidden="true" /><span><small v-if="item.id">{{ item.id }} · </small>{{ item.text }}<small v-if="item.status && !['pending','completed'].includes(item.status)"> · {{ t('agent.assistantUi.workflowStatus.'+item.status) }}</small>
        <small v-if="item.dependencies?.length"> ← {{ item.dependencies.join(', ') }}</small>
        <small v-for="path in item.artifacts" :key="path" class="d-block"><i class="mdi mdi-file-outline" aria-hidden="true" /> {{ path }}</small>
      </span></li></ol>
    </section>
    <section v-if="data.agents.length">
      <h3>{{ t('agent.assistantUi.workbenchAgents') }}<span>{{ t('agent.assistantUi.agentsCompleted',{count:data.agents.filter(item=>item.status === 'completed').length}) }}</span></h3>
      <details v-for="agent in data.agents" :key="agent.id" class="aui-workbench__agent"><summary><span>{{ agent.task || t('agent.assistantUi.workbenchAgents') }}</span><small>{{ ['pending','running'].includes(agent.status) ? t('agent.assistantUi.agentDispatched') : knownStatuses.includes(agent.status) ? t('agent.task.status.'+agent.status) : agent.status }}</small></summary><p v-if="agent.result">{{ agent.result }}</p>
        <form v-if="steerChild && ['pending','running'].includes(agent.status)" @submit.prevent="sendCorrection(agent.id)">
          <textarea v-model="correction(agent.id).text" :aria-label="t('agent.assistantUi.childCorrection')" :placeholder="t('agent.assistantUi.childCorrection')" :disabled="correction(agent.id).busy" rows="2" />
          <button class="aui-text-button" type="submit" :disabled="correction(agent.id).busy || !correction(agent.id).text.trim()">{{ t('agent.assistantUi.steer') }}</button>
          <small v-if="correction(agent.id).error" role="alert">{{ t('agent.assistantUi.childFailed') }}</small>
          <small v-else-if="correction(agent.id).request && !correction(agent.id).sent && !correction(agent.id).text" role="status">{{ t('agent.assistantUi.childReceived') }}</small>
        </form>
      </details>
    </section>
    <section v-if="inspectedTask?.task_id">
      <h3>{{ t('agent.workspace.contextPanel.taskDetail') }}<span>{{ knownStatuses.includes(inspectedTask.status || '') ? t('agent.task.status.'+inspectedTask.status) : inspectedTask.status }}</span></h3>
      <p v-if="inspectedTask.description">{{ inspectedTask.description }}</p><pre v-if="taskOutput">{{ taskOutput }}</pre>
    </section>
    <section v-if="approvalEntries.length">
      <h3>{{ t('agent.workspace.contextPanel.approvalMemory') }}</h3>
      <ul class="aui-workbench__sources"><li v-for="entry in approvalEntries" :key="entry"><span>{{ approvalTitle(entry) }}</span><button class="aui-text-button" @click="$emit('revoke-approval-memory',entry)">{{ t('agent.assistantUi.revoke') }}</button></li></ul>
    </section>
    <section>
      <h3>{{ t('agent.assistantUi.workbenchSources') }}<ComposerPrimitiveAddAttachment class="aui-icon-button" :disabled="disabled" :aria-label="t('agent.assistantUi.addAttachment')"><i class="mdi mdi-plus" aria-hidden="true" /></ComposerPrimitiveAddAttachment></h3>
      <p v-if="workspaceLoading" class="aui-workbench__empty" role="status">{{ t('agent.workspace.contextPanel.workspaceLoading') }}</p>
      <p v-else-if="workspaceError" class="aui-workbench__empty" role="status">{{ t('agent.assistantUi.sourcesLoadFailed') }} <button class="aui-text-button" @click="$emit('retry-workspace')">{{ t('agent.assistantUi.retryLoad') }}</button></p>
      <ul v-if="data.sources.length" class="aui-workbench__sources"><li v-for="source in data.sources" :key="source.id"><i class="mdi mdi-file-outline" aria-hidden="true" /><span :title="source.name">{{ source.name }}</span><small>{{ size(source.size) }}</small><button v-if="source.removable" class="aui-icon-button" :disabled="workspaceBusy || disabled" :aria-label="t('agent.workspace.contextPanel.removeFile',{name:source.name})" @click="$emit('remove-workspace-file',source.id)"><i class="mdi mdi-close" aria-hidden="true" /></button></li></ul>
      <p v-else-if="!workspaceLoading && !workspaceError" class="aui-workbench__empty">{{ t('agent.workspace.contextPanel.workspaceEmpty') }}</p>
    </section>
  </div>
</template>
<style scoped>
.aui-workbench { display:flex; flex-direction:column; min-width:0; font-size:12px; }
.aui-workbench__header { display:flex; align-items:center; justify-content:space-between; gap:8px; padding-bottom:14px; }
.aui-workbench__header strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:13px; font-weight:500; }
.aui-workbench section { padding-block:16px; border-top:1px solid var(--aui-border); }
.aui-workbench h3 { display:flex; align-items:center; justify-content:space-between; gap:8px; margin:0 0 10px; color:var(--aui-muted-foreground); font-size:12px; font-weight:500; }
.aui-workbench h3 > span { font-size:11px; font-variant-numeric:tabular-nums; }
.aui-workbench__counts { display:flex; gap:6px; }
.aui-workbench__counts b { color:var(--aui-success, rgb(var(--v-theme-success, 22, 160, 106))); font-weight:500; }.aui-workbench__counts em { color:var(--aui-destructive); font-style:normal; }
.aui-workbench details { margin-block:4px; border-radius:8px; }
.aui-workbench summary { display:flex; align-items:center; gap:8px; min-height:32px; padding:6px 8px; cursor:pointer; list-style:none; }
.aui-workbench summary::-webkit-details-marker { display:none; }
.aui-workbench summary:hover { background:var(--aui-muted); border-radius:8px; }
.aui-workbench summary > span { min-width:0; flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.aui-workbench small { color:var(--aui-muted-foreground); font-size:10px; }
.aui-workbench__change summary { flex-wrap:wrap; gap:2px; }.aui-workbench__change summary small { width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.aui-workbench pre { max-height:260px; overflow:auto; margin:4px 0; padding:10px; border-radius:8px; background:var(--aui-muted); font:10px/1.6 ui-monospace,monospace; white-space:pre; }
.aui-workbench details p { padding:8px; overflow-wrap:anywhere; white-space:pre-wrap; color:var(--aui-muted-foreground); }
.aui-workbench__plan,.aui-workbench__sources { margin:0; padding:0; list-style:none; }
.aui-workbench__plan li { display:flex; align-items:baseline; gap:8px; padding:6px 0; line-height:1.6; }.aui-workbench__plan li.is-done { color:var(--aui-muted-foreground); }.aui-workbench__plan i { flex-shrink:0; }
.aui-workbench__sources li { display:flex; align-items:center; gap:7px; min-height:34px; }.aui-workbench__sources li > span { min-width:0; flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }.aui-workbench__sources li > i { color:var(--aui-muted-foreground); }.aui-workbench__sources .aui-icon-button { width:22px; height:24px; }
.aui-workbench__empty { margin:0; color:var(--aui-muted-foreground); line-height:1.6; }
</style>

<style scoped>
.aui-workbench__agent textarea {
  width: 100%;
  color: inherit;
  padding: 8px;
  border: 1px solid currentColor;
  border-radius: 8px;
  resize: vertical;
}
</style>
