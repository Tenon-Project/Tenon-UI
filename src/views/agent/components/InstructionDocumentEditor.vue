<script setup lang="ts">
import {computed,onBeforeUnmount,reactive,ref,watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {createAgentApiClient} from '@/views/agent/services/apiClient'
import {getApiMessage} from '@/scripts/utils/apiMessage'
import message from '@/scripts/utils/message'
import type {ConfigScope,InstructionDocument} from '@/views/agent/types/configuration'

const props=withDefaults(defineProps<{apiBase:string;canManageSystem?:boolean}>(),{canManageSystem:false})
const emit=defineEmits<{dirty:[value:boolean];busy:[value:boolean]}>()
const {t}=useI18n()
const api=computed(()=>createAgentApiClient(props.apiBase))
const scope=ref<ConfigScope>('user')
const busy=ref(false)
const states=reactive<Record<ConfigScope,{document:InstructionDocument | null;draft:string;loading:boolean;error:string}>>({user:{document:null,draft:'',loading:false,error:''},system:{document:null,draft:'',loading:false,error:''}})
const current=computed(()=>states[scope.value])
const dirty=computed(()=>Object.values(states).some(state=>state.document?.can_edit && state.draft!==state.document.content))
const generations={system:0,user:0}
let disposed=false
watch(dirty,value=>emit('dirty',value))
watch(busy,value=>emit('busy',value))
/** 每个作用域独立保留草稿，切换时不丢失尚未保存的内容。 */
async function load(target:ConfigScope):Promise<void> {
  const generation=++generations[target]
  const state=states[target]
  state.loading=true;state.error=''
  try {const document=await api.value.readInstructions(target);if(disposed || generation!==generations[target]) return;state.document=document;state.draft=document.content}
  catch(reason) {if(!disposed && generation===generations[target]) state.error=getApiMessage(reason,'agent.settings.loadFailed')}
  finally {if(!disposed && generation===generations[target]) state.loading=false}
}
/** 保存当前作用域，冲突和服务错误保留原输入。 */
async function save():Promise<void> {
  const target=scope.value
  const state=states[target]
  if(busy.value || !state.document?.can_edit) return
  busy.value=true;state.error=''
  try {const document=await api.value.writeInstructions(target,state.draft,state.document.version);if(disposed) return;state.document=document;state.draft=document.content;void message.showSuccess(null,t('agent.settings.saved'))}
  catch(reason) {if(!disposed) state.error=getApiMessage(reason,'agent.settings.saveFailed')}
  finally {if(!disposed) busy.value=false}
}
watch(scope,target=>{if(!states[target].document) void load(target)},{immediate:true})
watch(()=>props.canManageSystem,allowed=>{if(!allowed) scope.value='user'})
onBeforeUnmount(()=>{disposed=true;generations.user++;generations.system++;emit('dirty',false);emit('busy',false)})
</script>
<template>
  <section class="aui-settings-panel" data-test="instruction-document-editor">
    <header class="aui-settings-page-header"><h2>AGENTS.md</h2></header>
    <div v-if="canManageSystem" class="aui-settings-toolbar"><label class="aui-settings-scope"><span class="aui:sr-only">{{ t('agent.settings.scope') }}</span><select v-model="scope" name="instruction-scope" :disabled="busy"><option value="user">{{ t('agent.settings.userScope') }}</option><option value="system">{{ t('agent.settings.systemScope') }}</option></select></label></div>
    <p class="aui-settings-muted">{{ t(scope==='user' ? 'agent.settings.userInstructionsHelp' : 'agent.settings.systemInstructionsHelp') }}</p>
    <p v-if="current.loading" role="status">{{ t('agent.assistantUi.loading') }}</p>
    <form v-if="current.document" :aria-label="t('agent.settings.instructions')" :aria-busy="busy" class="aui-settings-instruction-form" @submit.prevent="save">
      <label class="aui-settings-field"><span>AGENTS.md</span><textarea v-model="current.draft" name="instructions" rows="20" maxlength="64000" spellcheck="false" autocapitalize="none" autocorrect="off" :readonly="!current.document.can_edit" :disabled="busy" class="aui-settings-instruction-code" /></label>
      <footer class="aui-settings-form-actions"><span v-if="current.draft!==current.document.content" class="aui-settings-muted">{{ t('agent.settings.unsaved') }}</span><template v-if="current.document.can_edit"><button type="button" class="aui-settings-text-button" :disabled="busy" @click="current.draft=current.document.content">{{ t('agent.settings.cancel') }}</button><button type="submit" class="aui-settings-primary" :disabled="busy">{{ t(busy ? 'agent.settings.saving' : 'agent.settings.save') }}</button></template></footer>
    </form>
    <p v-if="current.error" role="alert" class="aui-settings-error">{{ current.error }}<button v-if="!current.document" type="button" class="aui-settings-text-button" @click="load(scope)">{{ t('agent.assistantUi.retryLoad') }}</button></p>
  </section>
</template>
