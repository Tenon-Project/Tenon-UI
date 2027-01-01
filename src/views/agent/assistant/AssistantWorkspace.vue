<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, provide, ref, shallowRef } from 'vue'
import { defaultDirectiveFormatter } from '@assistant-ui/core'
import { useI18n } from 'vue-i18n'
import { useTheme } from 'vuetify'
import { AuiProvider } from '@assistant-ui/vue'
import Thread from '@/components/agent/assistant-ui/thread.vue'
import ThreadList from '@/components/agent/assistant-ui/thread-list.vue'
import ModelPicker from '@/views/agent/assistant/ModelPicker.vue'
import AccessModeSelector from '@/views/agent/assistant/AccessModeSelector.vue'
import ContextUsage from '@/views/agent/assistant/ContextUsage.vue'
import { ASSISTANT_HOST } from '@/views/agent/assistant/types'
import type { AssistantHost, AssistantWorkspaceProps } from '@/views/agent/assistant/types'
import { useAssistantRuntime } from '@/views/agent/assistant/useAssistantRuntime'
import type { ApprovalRequestEvent, ToolCallEvent, ToolCardActionEvent } from '@/views/agent/types/events'
import type { AgentQueuedMessagePayload, AgentSessionMode, AgentPermissionMode, AgentThinkingMode } from '@/views/agent/types/session'
import type {SessionMenuRequest} from '@/views/agent/types/sessionActions'
import '@/components/agent/assistant-ui/styles.css'

const props = defineProps<AssistantWorkspaceProps>()
const emit = defineEmits<{
  create: []; select: [id: string]; 'load-earlier':[];
  'session-action':[request:SessionMenuRequest];'load-more-sessions':[];
  send: [payload: AgentQueuedMessagePayload]; stop: [];
  'edit-message': [payload: { messageId: string; content: string }];
  'mode-change': [mode: AgentSessionMode]; 'model-change': [key: string];
  'permission-mode-change':[mode:AgentPermissionMode];
  'toggle-sidebar': []; 'toggle-context': []; 'open-workflow':[]; 'open-settings':[]; minimize: []; 'toggle-fullscreen': []; close: [];
  'drag-start': [event: PointerEvent];
  approve: [payload: { event: ApprovalRequestEvent; otpCode: string; trustSeconds?: number }]; reject: [event: ApprovalRequestEvent];
  'allow-session': [payload: { event: ApprovalRequestEvent; otpCode: string; trustSeconds?: number; remember?: boolean; grantLifetime?: 'session' | 'until' | 'forever' }];
  'tool-action': [payload: ToolCardActionEvent];
  'queued-steer': [id: string]; 'queued-send': [id: string]; 'queued-remove': [id: string]; 'queued-move': [payload: { id: string; targetIndex: number }];
  'queued-edit': [payload: { id: string; message: AgentQueuedMessagePayload }]; compact: [];
}>()
const { t, locale } = useI18n()
const theme = useTheme()
const isDark = computed(() => theme.current.value.dark)
const surface=ref<HTMLElement>()
const surfaceWidth=ref(0)
const compactLayout=computed(()=>props.compact || surfaceWidth.value>0 && surfaceWidth.value<900)
let surfaceObserver:ResizeObserver | undefined
onMounted(()=>{
  if(!surface.value) return
  surfaceWidth.value=surface.value.getBoundingClientRect().width
  surfaceObserver=new ResizeObserver((entries)=>{const entry=entries[0];if(entry) surfaceWidth.value=entry.contentRect.width})
  surfaceObserver.observe(surface.value)
})
onBeforeUnmount(()=>surfaceObserver?.disconnect())
const savedThinking = localStorage.getItem('agent-core.thinking-mode')
const levels: AgentThinkingMode[] = ['off', 'auto', 'low', 'medium', 'high', 'max', 'xhigh']
const thinkingMode = ref<AgentThinkingMode>(levels.includes(savedThinking as AgentThinkingMode) ? savedThinking as AgentThinkingMode : 'auto')
let messageFormatter=(text:string)=>text
const inputFormatter=shallowRef(defaultDirectiveFormatter)
const host: AssistantHost = {
  state: () => props, thinkingMode: () => thinkingMode.value,
  changeMode: (mode) => emit('mode-change',mode), compact: () => emit('compact'),
  openWorkflow:()=>emit('open-workflow'),
  setMessageFormatter:(formatter,input)=>{messageFormatter=formatter;if(input) inputFormatter.value=input},formatMessage:(text)=>messageFormatter(text),
  send: (message) => emit('send', message),
  ensureSession: () => props.ensureSession(), stop: () => emit('stop'),
  edit: (messageId, content) => emit('edit-message', { messageId, content }),
  create: () => emit('create'), select: (id) => emit('select', id), remove: (id) => emit('session-action',{id,action:'delete'}),
  queueRemove: (id) => emit('queued-remove', id), queueMove: (id, targetIndex) => emit('queued-move', { id, targetIndex }),
  queueSend: (id) => emit('queued-send', id), queueEdit: (id, message) => emit('queued-edit', { id, message }),
  answer: (requestId, answers) => props.answerQuestion(requestId, answers),
  respondUi:(data)=>props.submitUiResponse(data),
  approve: (event, otpCode, trustSeconds) => emit('approve', { event, otpCode, trustSeconds }), reject: (event) => emit('reject', event),
  allowSession: (event, otpCode, grantLifetime, trustSeconds) => emit('allow-session', { event, otpCode, trustSeconds, remember: true, grantLifetime }), toolAction: (payload) => emit('tool-action', payload),
  findTool: (id) => props.events.find((event): event is ToolCallEvent => event.kind === 'tool_call' && event.toolCallId === id),
  findApproval: (id) => props.events.find((event): event is ApprovalRequestEvent => event.kind === 'approval_request' && event.toolCallId === id),
}
provide(ASSISTANT_HOST, host)
const { config, runtime } = useAssistantRuntime(host, t, ()=>locale.value)

/** 只在标题空白区启动浮窗拖动。 */
function startDrag(event: PointerEvent): void {
  if (props.dock && event.target instanceof Element && !event.target.closest('button')) emit('drag-start', event)
}

/** 持久化当前用户选择的思考强度。 */
function changeThinking(value: AgentThinkingMode): void {
  thinkingMode.value = value
  try { localStorage.setItem('agent-core.thinking-mode', value) } catch { /* 存储不可用时保持当前会话选择。 */ }
}
</script>

<template>
  <AuiProvider :config="config">
    <div ref="surface" class="aui-root aui-workspace" :class="{ 'aui-dark': isDark, 'aui-workspace--dock': dock, 'aui-workspace--compact': compactLayout }" data-test="assistant-workspace">
      <header class="aui-header" @pointerdown="startDrag">
        <button class="aui-icon-button" :aria-label="t('agent.assistantUi.sidebar')" :aria-expanded="sidebarVisible" @click="emit('toggle-sidebar')"><i class="mdi mdi-dock-left" aria-hidden="true" /></button>
        <span class="aui-header__title">{{ session?.title || t('agent.assistantUi.newThread') }}</span>
        <button class="aui-icon-button" :aria-label="t('agent.assistantUi.context')" :aria-expanded="contextVisible" @click="emit('toggle-context')"><i class="mdi mdi-tune-variant" aria-hidden="true" /></button>
        <button class="aui-icon-button" :aria-label="t('agent.settings.title')" @click="emit('open-settings')"><i class="mdi mdi-cog-outline" aria-hidden="true" /></button>
        <template v-if="dock">
          <span class="aui-header__divider" />
          <button class="aui-icon-button" :aria-label="t('agent.assistantUi.minimize')" @click="emit('minimize')"><i class="mdi mdi-minus" aria-hidden="true" /></button>
          <button class="aui-icon-button" :aria-label="t('agent.assistantUi.fullscreen')" @click="emit('toggle-fullscreen')"><i class="mdi mdi-checkbox-blank-outline" aria-hidden="true" /></button>
          <button class="aui-icon-button" :aria-label="t('agent.assistantUi.close')" @click="emit('close')"><i class="mdi mdi-close" aria-hidden="true" /></button>
        </template>
      </header>
      <div class="aui-workspace__body">
        <button v-if="compactLayout && (sidebarVisible || contextVisible)" class="aui-backdrop" :aria-label="t('agent.assistantUi.close')" @click="sidebarVisible ? emit('toggle-sidebar') : emit('toggle-context')" />
        <aside v-if="sidebarVisible" class="aui-sidebar"><ThreadList :search-api="searchApi" :actions-disabled="sessionActionBusy" :has-more="moreSessions" :loading-more="loadingMoreSessions" @select="emit('select',$event)" @action="emit('session-action',$event)" @load-more="emit('load-more-sessions')" /></aside>
        <main class="aui-main">
          <Thread :mode="mode" :formatter="inputFormatter" :history="history" :readonly="session?.state==='archived'" @load-earlier="emit('load-earlier')">
            <template #archived-actions><p>{{ t('agent.sessions.archivedNotice') }}</p><button class="aui-text-button" :disabled="sessionActionBusy" @click="session && emit('session-action',{id:session.id,action:'unarchive'})">{{ t('agent.sessions.unarchive') }}</button></template>
            <template #before-composer>
              <div v-if="queuedMessages.length && session?.state!=='archived'" class="aui-queue">
                <div v-for="(item,index) in queuedMessages" :key="item.id" class="aui-queue__item">
                  <span class="aui-queue__number">{{ index + 1 }}</span><span class="aui-queue__text">{{ item.content }}</span>
                  <button v-if="busy && !item.attachments.length" type="button" class="aui-text-button" @click="emit('queued-steer',item.id)">{{ t('agent.assistantUi.steer') }}</button>
                  <button class="aui-icon-button" :aria-label="t('agent.assistantUi.sendNow')" @click="emit('queued-send',item.id)"><i class="mdi mdi-arrow-up" aria-hidden="true" /></button>
                  <button class="aui-icon-button" :disabled="index === 0" :aria-label="t('agent.assistantUi.moveUp')" @click="emit('queued-move',{id:item.id,targetIndex:index-1})"><i class="mdi mdi-chevron-up" aria-hidden="true" /></button>
                  <button class="aui-icon-button" :aria-label="t('agent.assistantUi.remove')" @click="emit('queued-remove',item.id)"><i class="mdi mdi-close" aria-hidden="true" /></button>
                </div>
              </div>
            </template>
            <template #composer-left>
              <AccessModeSelector :mode="session?.permission_mode || (mode === 'plan' ? 'plan' : 'accept_edits')" :disabled="disabled || busy || policyBusy" @update:mode="emit('permission-mode-change',$event)" />
            </template>
            <template #composer-right>
              <ContextUsage :status="contextStatus" :can-compact="canCompact" :compacting="compacting" @compact="emit('compact')" />
              <ModelPicker :model-value="providerKey" :options="modelOptions" :thinking-mode="thinkingMode" :disabled="modelsDisabled" @update:model-value="emit('model-change',$event)" @update:thinking-mode="changeThinking" />
            </template>
          </Thread>
        </main>
        <aside v-if="contextVisible" class="aui-context"><slot name="context" /></aside>
      </div>
    </div>
  </AuiProvider>
</template>

<style scoped>
.aui-workspace { display:flex; flex-direction:column; width:100%; height:100%; min-width:0; min-height:0; overflow:hidden; container-type:inline-size; }
.aui-header { display:flex; align-items:center; flex-shrink:0; min-height:52px; gap:4px; padding:8px 12px; border-bottom:1px solid var(--aui-border); user-select:none; }
.aui-header__title { flex:1; min-width:0; overflow:hidden; padding-inline:6px; font-weight:500; text-overflow:ellipsis; white-space:nowrap; }
.aui-header__divider { width:1px; height:16px; margin-inline:4px; background:var(--aui-border); }
.aui-workspace__body { position:relative; display:flex; flex:1; min-height:0; min-width:0; }
.aui-sidebar { width:224px; flex-shrink:0; padding:12px 8px; overflow:hidden; background:color-mix(in srgb,var(--aui-muted) 55%,var(--aui-background)); border-right:1px solid var(--aui-border); }
.aui-main { flex:1; min-width:0; min-height:0; overflow:hidden; }
.aui-context { width:288px; flex-shrink:0; padding:14px 16px; overflow:auto; border-left:1px solid var(--aui-border); }
.aui-workspace--dock .aui-sidebar { width:208px; }
.aui-queue { margin-bottom:8px; padding:4px; border:1px solid var(--aui-border); border-radius:12px; background:var(--aui-muted); }
.aui-queue__item { display:flex; align-items:center; gap:6px; padding-inline:6px; }
.aui-queue__number { font-size:11px; color:var(--aui-muted-foreground); }
.aui-queue__text { flex:1; min-width:0; overflow:hidden; font-size:12px; text-overflow:ellipsis; white-space:nowrap; }
.aui-backdrop { position:absolute; z-index:2; inset:0; background:#0004; }
.aui-workspace--compact .aui-sidebar, .aui-workspace--compact .aui-context { position:absolute; z-index:3; inset-block:0; background:var(--aui-background); box-shadow:0 8px 24px #0002; }
.aui-workspace--compact .aui-sidebar { left:0; max-width:85%; }
.aui-workspace--compact .aui-context { right:0; max-width:85%; }
@container (max-width:520px) { .aui-header { padding-inline:8px; } }
</style>
