<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,provide,ref,watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useTheme} from 'vuetify'
import {onBeforeRouteLeave,useRouter} from 'vue-router'
import {hasPermission} from '@/shared/session/user'
import { agentApiPath } from '@/shared/api/paths'
import SubagentProfileManager from '@/views/agent/components/SubagentProfileManager.vue'
import PersonaSettingsPanel from '@/views/agent/components/PersonaSettingsPanel.vue'
import InstructionDocumentEditor from '@/views/agent/components/InstructionDocumentEditor.vue'
import AuditLogViewer from '@/views/agent/components/AuditLogViewer.vue'
import SkillManager from '@/views/agent/components/SkillManager.vue'
import MCPManager from '@/views/agent/components/MCPManager.vue'
import ProviderManager from '@/views/agent/components/ProviderManager.vue'
import ModelGrantManager from '@/views/agent/components/ModelGrantManager.vue'
import '@/components/agent/assistant-ui/styles.css'
import '@/views/agent/settings.css'

const props=withDefaults(defineProps<{apiBase?:string;embedded?:boolean;dock?:boolean;portalTarget?:HTMLElement}>(),{apiBase:agentApiPath(),embedded:false,dock:false})
const emit=defineEmits<{close:[];minimize:[];fullscreen:[];'close-window':[];'drag-start':[event:PointerEvent]}>()
const {t}=useI18n()
const theme=useTheme()
const router=useRouter()
const surface=ref<HTMLElement>()
const confirmation=ref<HTMLDialogElement>()
const activeTab=ref('subagents')
const grantManagerRef=ref<InstanceType<typeof ModelGrantManager> | null>(null)
const dirty=ref(false)
const busy=ref(false)
const notice=ref('')
let pending:(()=>void) | null=null
let routeDecision:((allow:boolean)=>void) | null=null
const canUseAgent=computed(()=>hasPermission('agent.use'))
const canManageAgent=computed(()=>hasPermission('agent.manage'))
const canManageInstructions=computed(()=>hasPermission('agent.instructions.manage'))
const canManageSkills=computed(()=>hasPermission('agent.skill.manage'))
const canManageMcp=computed(()=>hasPermission('agent.mcp.manage'))
const overlayTarget=computed(()=>props.portalTarget || surface.value)
provide('agent-settings-portal',overlayTarget)
const tabs=computed(()=>[
  canUseAgent.value ? {id:'persona',label:t('agent.settings.persona.title'),icon:'mdi-account-cog-outline'} : null,
  canUseAgent.value ? {id:'subagents',label:t('agent.settings.subagents'),icon:'mdi-robot-outline'} : null,
  canUseAgent.value ? {id:'instructions',label:'AGENTS.md',icon:'mdi-file-document-outline'} : null,
  canManageAgent.value ? {id:'providers',label:t('agent.config.providers.title'),icon:'mdi-tune'} : null,
  canUseAgent.value || canManageSkills.value ? {id:'skills',label:t('agent.config.skills.title'),icon:'mdi-lightbulb-on-outline'} : null,
  canUseAgent.value || canManageMcp.value ? {id:'mcp',label:t('agent.config.mcp.title'),icon:'mdi-connection'} : null,
  canManageAgent.value ? {id:'audit',label:t('agent.config.audit.title'),icon:'mdi-shield-check-outline'} : null,
].filter((item):item is {id:string;label:string;icon:string}=>Boolean(item)))
/** 离开前保留已编辑输入；保存进行中不丢弃已发出的写请求。 */
async function guard(action:()=>void):Promise<void> {
  if(busy.value) {notice.value=t('agent.settings.saving');return}
  if(!dirty.value) {action();return}
  pending=action
  await nextTick()
  confirmation.value?.showModal()
}
/** 返回会话由外层容器处理，页面与浮窗共享同一入口。 */
function requestClose():void {void guard(()=>{if(props.embedded) emit('close');else void router.push({name:'agent'})})}
/** 拖动标题区域时忽略其内的按钮和输入控件。 */
function startDrag(event:PointerEvent):void {if(event.button!==0 || event.target instanceof Element && event.target.closest('button,input,select,textarea')) return;emit('drag-start',event)}
/** 导航仅切换已经授权且真实存在的配置模块。 */
function navigate(id:string):void {
  if(id===activeTab.value || !tabs.value.some(item=>item.id===id)) return
  void guard(()=>{dirty.value=false;notice.value='';activeTab.value=id})
}
/** 明确确认后丢弃当前编辑并继续原操作。 */
function discard():void {const action=pending;pending=null;dirty.value=false;confirmation.value?.close();action?.()}
/** 保留编辑时也结束等待中的路由导航。 */
function keepEditing():void {pending=null;routeDecision?.(false);routeDecision=null;confirmation.value?.close()}
async function canLeaveSection():Promise<boolean> {
  if(busy.value) {notice.value=t('agent.settings.saving');return false}
  if(!dirty.value) return true
  return new Promise<boolean>(resolve=>{
    routeDecision?.(false)
    routeDecision=resolve
    void guard(()=>{routeDecision=null;resolve(true)})
  })
}
if(!props.dock) onBeforeRouteLeave((to,from)=>to.fullPath===from.fullPath || canLeaveSection())
/** 刷新与关闭窗口交由浏览器提供原生未保存提示。 */
function beforeUnload(event:BeforeUnloadEvent):void {if(dirty.value || busy.value) {event.preventDefault();event.returnValue=''}}
window.addEventListener('beforeunload',beforeUnload)
watch(tabs,value=>{if(!value.some(item=>item.id===activeTab.value)) activeTab.value=value[0]?.id || ''},{immediate:true})
watch(busy,value=>{if(!value) notice.value=''})
onBeforeUnmount(()=>{window.removeEventListener('beforeunload',beforeUnload);keepEditing()})
defineExpose({requestClose,canLeaveSection})
</script>
<template>
  <div ref="surface" class="aui-root aui-settings" :class="{'aui-dark':theme.current.value.dark,'aui-settings--embedded':embedded,'aui-settings--dock':dock}" data-test="agent-settings">
    <div class="aui-settings-layout">
    <aside class="aui-settings-sidebar">
      <button type="button" class="aui-settings-return" @click="requestClose"><i class="mdi mdi-arrow-left" aria-hidden="true" />{{ t('agent.settings.returnToChat') }}</button>
      <nav :aria-label="t('agent.settings.title')"><button v-for="tab in tabs" :key="tab.id" type="button" :aria-current="activeTab===tab.id ? 'page' : undefined" @click="navigate(tab.id)"><i class="mdi" :class="tab.icon" aria-hidden="true" /><span>{{ tab.label }}</span></button></nav>
    </aside>
    <main class="aui-settings-content">
      <header v-if="dock" class="aui-settings-window-controls" @pointerdown="startDrag"><span>{{ t('agent.settings.title') }}</span><button type="button" class="aui-icon-button" :aria-label="t('agent.assistantUi.minimize')" @click="$emit('minimize')"><i class="mdi mdi-minus" aria-hidden="true" /></button><button type="button" class="aui-icon-button" :aria-label="t('agent.assistantUi.fullscreen')" @click="$emit('fullscreen')"><i class="mdi mdi-checkbox-blank-outline" aria-hidden="true" /></button><button type="button" class="aui-icon-button" :aria-label="t('agent.assistantUi.close')" @click="guard(()=>emit('close-window'))"><i class="mdi mdi-close" aria-hidden="true" /></button></header>
      <p v-if="notice" role="status" class="aui-settings-notice">{{ notice }}</p>
        <PersonaSettingsPanel v-if="activeTab==='persona'" :api-base="apiBase" @dirty="dirty=$event" @busy="busy=$event" />
        <SubagentProfileManager v-else-if="activeTab==='subagents'" :api-base="apiBase" @dirty="dirty=$event" @busy="busy=$event" @manage-models="navigate('providers')" />
        <InstructionDocumentEditor v-else-if="activeTab==='instructions'" :api-base="apiBase" :can-manage-system="canManageInstructions" @dirty="dirty=$event" @busy="busy=$event" />
        <template v-else>
          <ProviderManager v-if="activeTab==='providers'" :api-base="apiBase" :can-manage-global="canManageAgent" @dirty="dirty=$event" @busy="busy=$event" @saved="grantManagerRef?.reload()" />
          <ModelGrantManager v-if="activeTab==='providers'" ref="grantManagerRef" :api-base="apiBase" :can-manage="canManageAgent" @dirty="dirty=$event" @busy="busy=$event" />
          <SkillManager v-if="activeTab==='skills'" :api-base="apiBase" :can-manage-global="canManageSkills" @dirty="dirty=$event" @busy="busy=$event" />
          <MCPManager v-if="activeTab==='mcp'" :api-base="apiBase" :can-manage-global="canManageMcp" @dirty="dirty=$event" @busy="busy=$event" />
          <AuditLogViewer v-if="activeTab==='audit'" :api-base="apiBase" />
        </template>
    </main>
    </div>
    <dialog ref="confirmation" class="aui-settings-confirm" :aria-label="t('agent.settings.discardTitle')" @cancel="keepEditing"><h3>{{ t('agent.settings.discardTitle') }}</h3><p>{{ t('agent.settings.discardDescription') }}</p><footer><button type="button" class="aui-settings-text-button" autofocus @click="keepEditing">{{ t('agent.settings.keepEditing') }}</button><button type="button" class="aui-settings-danger" @click="discard">{{ t('agent.settings.discard') }}</button></footer></dialog>
  </div>
</template>
