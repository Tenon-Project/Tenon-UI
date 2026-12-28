<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import {computed,inject,nextTick,onBeforeUnmount,onMounted,ref,watch,type Ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {createAgentApiClient} from '@/views/agent/services/apiClient'
import {getApiMessage} from '@/scripts/utils/apiMessage'
import message from '@/scripts/utils/message'
import ProfileModelPicker from '@/views/agent/components/ProfileModelPicker.vue'
import type {AgentModelOption} from '@/views/agent/types/api'
import type {ConfigScope,SubagentProfile,SubagentProfileData,SubagentOptions} from '@/views/agent/types/configuration'

const props=defineProps<{apiBase:string}>()
const emit=defineEmits<{dirty:[value:boolean];busy:[value:boolean];manageModels:[]}>()
const {t,te}=useI18n()
const api=computed(()=>createAgentApiClient(props.apiBase))
const profiles=ref<SubagentProfile[]>([])
const options=ref<SubagentOptions>({models:[],tools:[],can_manage_system:false})
const scope=ref<ConfigScope>('user')
const query=ref('')
const toolQuery=ref('')
const loading=ref(false)
const busy=ref(false)
const error=ref('')
const editing=ref(false)
const selected=ref<SubagentProfile | null>(null)
const baseline=ref('')
const pendingDelete=ref<SubagentProfile | null>(null)
const deleteDialog=ref<HTMLDialogElement>()
const editorHeading=ref<HTMLElement>()
const palette:Record<string,string>={yellow:'#9c853c',rose:'#a15160',orange:'#a2622d',green:'#287c63',cyan:'#287f88',blue:'#326f93',purple:'#78629a',pink:'#985b84'}
let generation=0
let disposed=false
let creationId=''
/** 创建不携带内部标识的表单默认值。 */
function empty():SubagentProfileData {return {scope:options.value.can_manage_system ? scope.value : 'user',name:'',description:'',color:'yellow',provider_key:'',model_name:'',thinking_mode:'auto',tool_mode:'all',allowed_tools:[],system_prompt:'',inject_instructions:true,enabled:true}}
const draft=ref<SubagentProfileData>(empty())
const canEdit=computed(()=>draft.value.scope==='user' || options.value.can_manage_system)
const availableToolNames=computed(()=>new Set(options.value.tools.map(item=>item.name)))
watch(()=>options.value.can_manage_system,allowed=>{if(!allowed) scope.value='user'})
const visible=computed(()=>profiles.value.filter(item=>item.scope===(options.value.can_manage_system ? scope.value : 'user') && (item.name+' '+item.description).toLowerCase().includes(query.value.trim().toLowerCase())).map(item=>({...item,allowed_tools:item.allowed_tools.filter(name=>availableToolNames.value.has(name))})))
const model=computed(()=>options.value.models.find(item=>item.provider_key===draft.value.provider_key && item.model_name===draft.value.model_name))
const thinkingLevels=computed(()=>['auto','off',...(model.value?.reasoning_levels || [])].filter((item,index,all)=>all.indexOf(item)===index))
const shownTools=computed(()=>{
  return options.value.tools.filter(item=>(item.name+' '+item.description+' '+toolLabel(item.name)).toLowerCase().includes(toolQuery.value.toLowerCase()))
})
const dirty=computed(()=>editing.value && JSON.stringify(draft.value)!==baseline.value)
watch(dirty,value=>emit('dirty',value))
watch(busy,value=>emit('busy',value))
/** 仅复制可写字段，防止把 id、归属或版本混进配置载荷。 */
function dataOf(item:SubagentProfile):SubagentProfileData {return {scope:item.scope,name:item.name,description:item.description,color:item.color,provider_key:item.provider_key,model_name:item.model_name,thinking_mode:item.thinking_mode,tool_mode:item.tool_mode,allowed_tools:[...item.allowed_tools],system_prompt:item.system_prompt,inject_instructions:item.inject_instructions,enabled:item.enabled}}
/** 读取真实配置和选项，迟到结果不恢复已卸载页面。 */
async function load():Promise<void> {
  const current=++generation
  loading.value=true;error.value=''
  try {const [list,choices]=await Promise.all([api.value.listSubagentProfiles(),api.value.subagentProfileOptions()]);if(disposed || current!==generation) return;profiles.value=list.list;options.value=choices}
  catch(reason) {if(!disposed && current===generation) error.value=getApiMessage(reason,'agent.settings.loadFailed')}
  finally {if(!disposed && current===generation) loading.value=false}
}
/** 进入新建或编辑表单。 */
async function edit(item:SubagentProfile | null):Promise<void> {
  selected.value=item;draft.value=item ? dataOf(item) : empty();baseline.value=JSON.stringify(draft.value);editing.value=true;toolQuery.value='';error.value='';creationId=crypto.randomUUID()
  await nextTick();editorHeading.value?.focus()
}
/** 取消本次编辑，保留列表和搜索。 */
function cancel():void {editing.value=false;selected.value=null;error.value='';emit('dirty',false)}
/** 原子保存当前表单，失败保留输入。 */
async function save():Promise<void> {
  if(busy.value || !canEdit.value) return
  busy.value=true;error.value=''
  try {
    const data={...draft.value,allowed_tools:draft.value.tool_mode==='all' ? [] : [...draft.value.allowed_tools]}
    const result=selected.value ? await api.value.updateSubagentProfile(selected.value.id,{...data,expected_version:selected.value.version}) : await api.value.createSubagentProfile({...data,client_request_id:creationId})
    if(disposed) return
    profiles.value=[result,...profiles.value.filter(item=>item.id!==result.id)];scope.value=result.scope;cancel();void message.showSuccess(null,t('agent.settings.saved'))
  } catch(reason) {if(!disposed) error.value=getApiMessage(reason,'agent.settings.saveFailed')}
  finally {if(!disposed) busy.value=false}
}
/** 启停也是带版本的完整配置更新，不乐观伪造开关状态。 */
async function toggle(item:SubagentProfile):Promise<void> {
  if(busy.value) return
  busy.value=true;error.value=''
  try {const result=await api.value.updateSubagentProfile(item.id,{...dataOf(item),enabled:!item.enabled,expected_version:item.version});if(!disposed) profiles.value=profiles.value.map(row=>row.id===result.id ? result : row)}
  catch(reason) {if(!disposed) error.value=getApiMessage(reason,'agent.settings.saveFailed')}
  finally {if(!disposed) busy.value=false}
}
/** 明确展示删除对象并使用原生确认对话框。 */
async function askDelete(item:SubagentProfile):Promise<void> {pendingDelete.value=item;await nextTick();deleteDialog.value?.showModal()}
/** 删除失败保留原列表，成功后移除对应项。 */
async function remove():Promise<void> {
  const item=pendingDelete.value
  if(!item || busy.value) return
  busy.value=true;error.value=''
  try {await api.value.deleteSubagentProfile(item.id,item.version);if(!disposed) {profiles.value=profiles.value.filter(row=>row.id!==item.id);deleteDialog.value?.close();pendingDelete.value=null}}
  catch(reason) {if(!disposed) error.value=getApiMessage(reason,'agent.settings.saveFailed')}
  finally {if(!disposed) busy.value=false}
}
/** 模型变更时重置思考级别，继承选项不绑定任何供应商。 */
function selectModel(value:AgentModelOption | null):void {draft.value.provider_key=value?.provider_key || '';draft.value.model_name=value?.model_name || '';draft.value.thinking_mode='auto'}
/** 优先使用本地化动作名称，插件工具保留其公开名称。 */
function toolLabel(name:string):string {const key='agent.toolNames.'+name;return te(key) ? t(key) : name}
onMounted(()=>void load())
onBeforeUnmount(()=>{disposed=true;generation++;if(deleteDialog.value?.open) deleteDialog.value.close();emit('dirty',false)})
</script>
<template>
  <section class="aui-settings-panel" data-test="subagent-profile-manager">
    <template v-if="!editing">
      <header class="aui-settings-page-header"><h2>{{ t('agent.settings.subagents') }}</h2></header>
      <div class="aui-settings-toolbar">
        <label v-if="options.can_manage_system" class="aui-settings-scope"><span class="aui:sr-only">{{ t('agent.settings.scope') }}</span><select v-model="scope" name="profile-scope"><option value="user">{{ t('agent.settings.userScope') }}</option><option value="system">{{ t('agent.settings.systemScope') }}</option></select></label>
        <span class="aui-settings-muted">{{ t('agent.settings.profileCount',{count:visible.length}) }}</span>
        <label class="aui-settings-search"><span class="aui:sr-only">{{ t('agent.settings.searchProfiles') }}</span><input v-model="query" type="search" name="profile-search" :placeholder="t('agent.settings.searchProfiles')" autocapitalize="none" autocorrect="off" :spellcheck="false"></label>
      </div>
      <div class="aui-settings-list-actions"><span>{{ t('agent.settings.configuredCount',{count:visible.length}) }}</span><button type="button" class="aui-icon-button" :disabled="loading || busy" :aria-label="t('agent.settings.refresh')" @click="load"><i class="mdi mdi-refresh" aria-hidden="true" /></button><button v-if="scope==='user' || options.can_manage_system" type="button" class="aui-settings-primary" :disabled="loading || busy" @click="edit(null)">{{ t('agent.settings.newProfile') }}</button></div>
      <p v-if="loading" role="status">{{ t('agent.assistantUi.loading') }}</p>
      <div v-else-if="visible.length" class="aui-settings-profile-list">
        <article v-for="item in visible" :key="item.id" class="aui-settings-profile-row">
          <span class="aui-settings-profile-icon" :style="{'--profile-color':palette[item.color] || palette.yellow}"><i class="mdi mdi-robot-outline" aria-hidden="true" /><span /></span>
          <button type="button" class="aui-settings-profile-info" @click="edit(item)"><span class="aui-settings-profile-title"><strong>{{ item.name }}</strong><small>{{ item.model_name || t('agent.settings.inheritModel') }}</small><small>{{ item.tool_mode==='all' ? t('agent.settings.allTools') : t('agent.settings.toolCount',{count:item.allowed_tools.length}) }}</small></span><span v-if="item.description" class="aui-settings-profile-description">{{ item.description }}</span></button>
          <button type="button" role="switch" :aria-checked="item.enabled" :aria-label="t('agent.settings.profileEnabled',{name:item.name})" class="aui-settings-switch" :disabled="busy || item.scope==='system' && !options.can_manage_system" @click="toggle(item)" />
          <button v-if="!item.builtin_key && (item.scope==='user' || options.can_manage_system)" type="button" class="aui-icon-button" :disabled="busy" :aria-label="t('agent.settings.deleteProfile',{name:item.name})" @click="askDelete(item)"><i class="mdi mdi-trash-can-outline" aria-hidden="true" /></button>
        </article>
      </div>
      <p v-else-if="!error" class="aui-settings-empty text-center">
        <StateIllustration :name="query ? 'no-search-results' : 'no-roles'" :width="140" class="mb-3" />
        {{ t(query ? 'agent.settings.noMatchingProfiles' : 'agent.settings.noProfiles') }}
      </p>
    </template>
    <template v-else>
      <header class="aui-settings-page-header"><h2 ref="editorHeading" tabindex="-1">{{ t(selected ? (canEdit ? 'agent.settings.editProfile' : 'agent.settings.viewProfile') : 'agent.settings.newProfile') }}</h2></header>
      <form class="aui-settings-profile-form" :aria-label="t('agent.settings.subagents')" :aria-busy="busy" @submit.prevent="save">
        <fieldset :disabled="busy || !canEdit" class="aui-settings-form-fields"><legend class="aui:sr-only">{{ t('agent.settings.profileFields') }}</legend>
          <div v-if="options.can_manage_system" class="aui-settings-form-scope"><label>{{ t('agent.settings.scope') }} <select v-model="draft.scope" name="scope" :disabled="Boolean(selected)"><option value="user">{{ t('agent.settings.userScope') }}</option><option value="system">{{ t('agent.settings.systemScope') }}</option></select></label></div>
          <div class="aui-settings-form-columns">
            <label class="aui-settings-field"><span>{{ t('agent.settings.name') }}</span><input v-model="draft.name" name="name" required maxlength="80" placeholder="code-reviewer" autocomplete="off" autocapitalize="none" autocorrect="off"></label>
            <fieldset class="aui-settings-color-field"><legend>{{ t('agent.settings.color') }}</legend><div class="aui-settings-colors"><label v-for="(color,key) in palette" :key="key" :style="{'--choice-color':color}"><input v-model="draft.color" class="aui:sr-only" type="radio" name="color" :value="key" :aria-label="t('agent.settings.colors.'+key)"><span aria-hidden="true" :title="t('agent.settings.colors.'+key)" /></label></div></fieldset>
            <div class="aui-settings-model-fields"><div class="aui-settings-field"><span>{{ t('agent.settings.model') }}</span><ProfileModelPicker :options="options.models" :provider-key="draft.provider_key" :model-name="draft.model_name" :disabled="busy || !canEdit" :can-manage="options.can_manage_system" @select="selectModel" @manage="emit('manageModels')" /></div><label v-if="model?.reasoning_levels?.length" class="aui-settings-field"><span>{{ t('agent.settings.thinking') }}</span><select v-model="draft.thinking_mode" name="thinking_mode"><option v-for="level in thinkingLevels" :key="level" :value="level">{{ t('agent.workspace.thinking.'+level+'.label') }}</option></select></label></div>
          </div>
          <label class="aui-settings-field"><span>{{ t('agent.settings.description') }}</span><input v-model="draft.description" name="description" maxlength="1000" :placeholder="t('agent.settings.descriptionPlaceholder')"></label>
          <div class="aui-settings-field"><span>{{ t('agent.settings.availableTools') }}</span><div class="aui-settings-tools-head"><select v-model="draft.tool_mode" name="tool_mode" :aria-label="t('agent.settings.availableTools')"><option value="all">{{ t('agent.settings.allTools') }}</option><option value="custom">{{ t('agent.settings.customTools') }}</option></select><small>{{ t('agent.settings.toolBoundary') }}</small></div></div>
          <fieldset v-if="draft.tool_mode==='custom'" class="aui-settings-tools"><legend class="aui:sr-only">{{ t('agent.settings.availableTools') }}</legend><label class="aui-settings-field aui-settings-tool-search"><span class="aui:sr-only">{{ t('agent.settings.searchTools') }}</span><input v-model="toolQuery" type="search" name="tool-search" :placeholder="t('agent.settings.searchTools')" autocapitalize="none" autocorrect="off"></label><div class="aui-settings-tool-grid"><label v-for="tool in shownTools" :key="tool.name" :title="tool.description"><input v-model="draft.allowed_tools" type="checkbox" name="allowed_tools" :value="tool.name"><span>{{ toolLabel(tool.name) }}</span><i v-if="tool.risk_level==='write'" class="aui-settings-write-dot" :aria-label="t('agent.settings.writeTool')" /></label></div></fieldset>
          <label class="aui-settings-field"><span>{{ t('agent.settings.systemPrompt') }}</span><textarea v-model="draft.system_prompt" name="system_prompt" rows="5" maxlength="32000" :placeholder="t('agent.settings.promptPlaceholder')" /></label>
          <label class="aui-settings-toggle-row"><span>{{ t('agent.settings.injectInstructions') }}</span><input v-model="draft.inject_instructions" type="checkbox" role="switch" name="inject_instructions"></label>
        </fieldset>
        <footer class="aui-settings-form-actions"><button v-if="canEdit" type="submit" class="aui-settings-primary" :disabled="busy">{{ t(busy ? 'agent.settings.saving' : 'agent.settings.save') }}</button><button type="button" class="aui-settings-text-button" :disabled="busy" @click="cancel">{{ t('agent.settings.cancel') }}</button></footer>
      </form>
    </template>
    <p v-if="error" role="alert" class="aui-settings-error">{{ error }}<button v-if="!editing" type="button" class="aui-settings-text-button" :disabled="busy" @click="load">{{ t('agent.assistantUi.retryLoad') }}</button></p>
    <dialog ref="deleteDialog" class="aui-settings-confirm" :aria-label="t('agent.settings.deleteTitle')" @cancel="pendingDelete=null"><h3>{{ t('agent.settings.deleteTitle') }}</h3><p>{{ t('agent.settings.deleteDescription',{name:pendingDelete?.name || ''}) }}</p><p v-if="error" role="alert" class="aui-settings-error">{{ error }}</p><footer><button type="button" autofocus class="aui-settings-text-button" :disabled="busy" @click="deleteDialog?.close();pendingDelete=null">{{ t('agent.settings.cancel') }}</button><button type="button" class="aui-settings-danger" :disabled="busy" @click="remove">{{ t('agent.settings.delete') }}</button></footer></dialog>
  </section>
</template>
