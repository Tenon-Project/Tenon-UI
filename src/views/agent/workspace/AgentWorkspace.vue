<template>
  <section class="agent-workspace" :class="{ 'agent-workspace--dock': dock }">
    <div v-show="!settingsOpen || !settingsTakeover" class="agent-assistant-host">
    <AssistantWorkspace
      :api-base="apiBase"
      :session="store.activeSession"
      :sessions="store.sessions"
      :events="store.activeEvents"
      :history="store.activeHistory"
      :mode="store.activeMode"
      :busy="store.isBusy"
      :disabled="composerDisabled"
      :dock="dock"
      :sidebar-visible="showSidebar"
      :context-visible="showContext"
      :compact="isCompact"
      :provider-key="effectiveSelectionKey"
      :model-options="modelOptions"
      :models-disabled="store.isBusy || composerDisabled"
      :queued-messages="store.activeQueuedMessages"
      :context-status="store.activeContextStatus"
      :can-compact="canCompact"
      :compacting="compacting"
      :search-api="searchSessions"
      :answer-question="agentWs.answerQuestion"
      :submit-ui-response="agentWs.submitUiResponse"
      :ensure-session="materializeSession"
      :policy-busy="policyBusy"
      :session-action-busy="sessionMenuBusy"
      :more-sessions="store.hasMoreSessions"
      :loading-more-sessions="store.loadingMoreSessions"
      :run-state-by-session="store.runStateBySession"
      @create="handleCreateSession"
      @select="handleSelectSession"
      @session-action="requestSessionAction"
      @load-more-sessions="store.loadMoreSessions(api)"
      @load-earlier="handleLoadEarlier"
      @send="handleSend"
      @stop="handleStop"
      @mode-change="handleModeChange"
      @permission-mode-change="handlePermissionModeChange"
      @model-change="changeModel"
      @toggle-sidebar="toggleSidebarPanel"
      @toggle-context="toggleContextPanel"
      @open-workflow="openWorkflowPanel"
      @open-settings="settingsOpen=true"
      @drag-start="$emit('drag-start', $event)"
      @minimize="$emit('minimize')"
      @toggle-fullscreen="$emit('toggle-fullscreen')"
      @close="$emit('close')"
      @approve="handleApprove"
      @reject="handleReject"
      @allow-session="handleAllowSession"
      @tool-action="handleToolAction"
      @edit-message="handleEditMessage"
      @queued-steer="handleQueuedSteer"
      @queued-send="handleQueuedSend"
      @queued-remove="handleQueuedRemove"
      @queued-move="handleQueuedMove"
      @queued-edit="handleQueuedEdit"
      @compact="handleCompact"
    >
      <template #context>
        <AssistantWorkbench
          :key="store.activeSessionId || 'empty'"
          :steer-child="handleChildSteer"
          :workflow="workflow"
          :workflow-loading="workflowLoading"
          :workflow-error="workflowError"
          @retry-workflow="loadWorkflow"
          @resume-run="handleResumeRun"
          :events="store.activeEvents"
          :approval-entries="approvalEntries"
          :inspected-task="inspectedTask"
          :title="store.activeSession?.title"
          :disabled="composerDisabled"
          :closable="isCompact"
          :workspace-files="workspaceFiles"
          :workspace-loading="workspaceLoading"
          :workspace-error="workspaceError"
          :workspace-busy="workspaceBusy"
          @close="closeContextPanel"
          @retry-workspace="loadWorkspace"
          @revoke-approval-memory="approvalMemory.revoke"
          @remove-workspace-file="handleRemoveWorkspaceFile"
        />
      </template>
    </AssistantWorkspace>
    </div>
    <SessionActions :api-base="apiBase" :request="sessionMenuRequest" @busy="sessionMenuBusy=$event" @close="sessionMenuRequest=null" @updated="handleManagedSession" @deleted="handleDeletedSession" @select="handleSelectSession" />
    <dialog ref="settingsDialog" class="aui-root aui-agent-settings-dialog" :class="{'aui-dark':settingsTheme.current.value.dark,'is-takeover':settingsTakeover}" :aria-label="t('agent.settings.title')" closedby="closerequest" @cancel.prevent="settingsPanel?.requestClose()">
      <AIConfig v-if="settingsOpen" ref="settingsPanel" :api-base="apiBase" embedded :dock="dock" :portal-target="settingsDialog" @close="settingsOpen=false" @minimize="$emit('minimize')" @fullscreen="$emit('toggle-fullscreen')" @close-window="$emit('close')" @drag-start="$emit('drag-start',$event)" />
    </dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {useTheme} from 'vuetify'
import { useI18n } from 'vue-i18n'
import { agentApiPath } from '@/shared/api/paths'
import { useRouter } from 'vue-router'
import SessionActions from '@/views/agent/components/SessionActions.vue'
import type {SessionMenuRequest} from '@/views/agent/types/sessionActions'
import type {AgentSession} from '@/views/agent/types/session'
import message from '@/scripts/utils/message'
import type { AgentQueuedMessagePayload, AgentSessionMode, AgentPermissionMode, AgentThinkingMode, AttachmentItem } from '../types/session.ts'
import type { ApprovalRequestEvent, ToolCallEvent, ToolCardAction, ToolCardActionEvent } from '../types/events.ts'
import type { AgentSearchHit, AgentToolActionResult } from '../types/api.ts'
import { modelSelectionKey } from '../types/api.ts'
import { createAgentApiClient } from '../services/apiClient.ts'
import { useAgentStore } from '../composables/useAgentStore.ts'
import { useAgentWS } from '../composables/useAgentWS.ts'
import { useLayoutPrefs } from '../composables/useLayoutPrefs.ts'
import { useHostAppBarHeight } from '../composables/useHostAppBarHeight.ts'
import { useApprovalMemory } from '../composables/useApprovalMemory.ts'
import { useWorkspaceFiles } from '../composables/useWorkspaceFiles.ts'
import { useModelSelection } from '../composables/useModelSelection.ts'
import { useToolActions } from '../composables/useToolActions.ts'
import {
  readActionText,
  readEventText,
  readNestedResultText,
  readTaskId,
  resolveToolActionRoute,
} from '../services/toolActionRouter.ts'
import AssistantWorkspace from '@/views/agent/assistant/AssistantWorkspace.vue'
import AssistantWorkbench from '@/views/agent/assistant/AssistantWorkbench.vue'
import AIConfig from '@/views/agent/AIConfig.vue'

const props = withDefaults(defineProps<{
  apiBase?: string
  dock?: boolean
  showTitleBar?: boolean
}>(), {
  // 与后端模块清单的 url_prefix（api/agent/）对齐：空串会让所有请求
  // 落到站点根路径，直接 404。
  apiBase: agentApiPath(),
  dock: false,
  showTitleBar: true,
})

const emit = defineEmits<{
  'drag-start': [event: PointerEvent]
  minimize: []
  'toggle-fullscreen': []
  close: []
  'message-sent': [payload: { sessionId: string; content: string }]
}>()

const apiBase = String(props.apiBase || '').replace(/\/$/, '')
const { t } = useI18n()
const router = useRouter()
const api = createAgentApiClient(apiBase)
const store = useAgentStore()
const agentWs = useAgentWS(apiBase)
const sessionMenuRequest=ref<SessionMenuRequest | null>(null)
const sessionMenuBusy=ref(false)
function requestSessionAction(request:SessionMenuRequest):void {if(!sessionMenuBusy.value) sessionMenuRequest.value=request}
function handleManagedSession(session:AgentSession):void {store.upsertSession(session);void store.loadSessions(api)}
function handleDeletedSession(id:string):void {approvalMemory.clearSession(id);store.forgetSession(id);void store.loadSessions(api);closeMobilePanels()}
// 浮窗与工作台共享业务状态，但布局偏好分开持久化：
// 浮窗空间有限，侧栏与环境面板默认都收起，把宽度留给消息与输入区。
const layout = useLayoutPrefs({
  scope: props.dock ? 'dock' : 'page',
  defaultSidebarCollapsed: props.dock,
  defaultContextCollapsed: true,
})
const approvalMemory = useApprovalMemory()
useHostAppBarHeight()
const isMobile = layout.isMobile
const isCompact = layout.isCompact
const settingsTheme=useTheme()
const settingsOpen=ref(false)
const settingsDialog=ref<HTMLDialogElement>()
const settingsPanel=ref<InstanceType<typeof AIConfig>>()
const settingsTakeover=computed(()=>props.dock || isMobile.value)
watch([settingsOpen,settingsTakeover],async([open,takeover],previous)=>{
  await nextTick()
  const dialog=settingsDialog.value
  if(!dialog) return
  if(!open) {if(dialog.open) dialog.close();return}
  if(dialog.open && takeover===previous?.[1]) return
  if(dialog.open) dialog.close()
  if(takeover) dialog.show();else dialog.showModal()
})
onBeforeUnmount(()=>{if(settingsDialog.value?.open) settingsDialog.value.close()})
const approvalEntries = approvalMemory.entries
const mobileSidebarOpen = ref(false)
const mobileContextOpen = ref(false)

// 模型选择由独立 composable 管理（复合键规则、失败回滚都收在那里）。
const {
  options: modelOptions,
  selected: selectedProviderKey,
  load: loadModels,
  change: changeModel,
  sync: syncSelectedModel,
} = useModelSelection({
  api,
  session: () => store.activeSession,
  sessionId: () => store.activeSessionId || '',
  onProviderReplaced: (sessionId, providerKey, modelName, updated) => {
    store.replaceSessionProvider(sessionId, providerKey, modelName)
    // PATCH 会推进乐观版本号；同步回本地，避免后续策略更新撞版本冲突。
    if (Number.isSafeInteger(updated?.version)) {
      const nextVersion = Number(updated?.version)
      store.sessions = store.sessions.map((item) => item.id === sessionId ? { ...item, version: nextVersion } : item)
    }
  },
  notify: notifyToolAction,
  switchFailedText: t('agent.workspace.model.switchFailed'),
})

/**
 * 选择器实际使用的选中值。
 *
 * 会话已记录选择时以会话为准（供应商 + 具体模型），否则用本地选择。
 * 两者都归一化成 `provider::model` 复合键，和 ModelSelector 的判定一致。
 */
const effectiveSelectionKey = computed(() => {
  const session = store.activeSession
  if (session?.provider_key) {
    return modelSelectionKey({
      provider_key: session.provider_key,
      model_name: session.model_name || '',
      display_name: '',
      context_window: 0,
      supports_tools: true,
    })
  }
  return selectedProviderKey.value
})
// 会话临时文件由独立 composable 管理，本组件只把它接到面板上。
const {
  files: workspaceFiles,
  loading: workspaceLoading,
  error: workspaceError,
  busy: workspaceBusy,
  load: loadWorkspace,
  removeFile: handleRemoveWorkspaceFile,
  clear: handleClearWorkspace,
} = useWorkspaceFiles({
  sessionId: () => store.activeSessionId || '',
  api,
  translate: (key, fallback) => {
    const translated = t(key)
    return translated && translated !== key ? translated : fallback
  },
  notify: notifyToolAction,
})

const compacting = ref(false)
const policyBusy = ref(false)

/**
 * 输入区是否禁用。
 *
 * 草稿态（还没有会话）下输入必须可用——首条消息发出时才物化会话；
 * 已有会话时沿用既有语义：连接未就绪则禁用。
 */
const composerDisabled = computed(() => store.activeSession?.state==='archived' || Boolean(store.activeSessionId) && store.activeConnection !== 'open')

/**
 * 草稿态下把首个写动作物化为真实会话；已有会话时直接返回。
 *
 * 物化后把草稿期选择的模型补写到会话（本地模型选择只有会话存在后才能
 * 落库）。模型补写与建会话一样做单飞：并发触发（如发送同时上传附件）
 * 共享同一次 PATCH，避免第二个请求携带过期版本号撞冲突。失败向上抛出，
 * 由调用方提示。
 */
let pendingModelSync: Promise<void> | null = null
async function materializeSession(): Promise<string> {
  const sessionId = await store.ensureSession(api)
  pendingModelSync ??= syncSelectedModel().finally(() => { pendingModelSync = null })
  await pendingModelSync
  return sessionId
}

/** 按真实会话版本更新访问策略，失败时保留服务端已确认的状态。 */
async function handlePermissionModeChange(mode: AgentPermissionMode): Promise<void> {
  const wasDraft = !store.activeSessionId
  if (wasDraft) {
    // 草稿态下选择访问策略同样视为"开始这个会话"：先物化再落库。
    try {
      await materializeSession()
    } catch {
      notifyToolAction(t('agent.workspace.session.createFailed'), 'error')
      return
    }
  }
  const session=store.activeSession
  if(!session || store.isBusy || policyBusy.value || !session.version) return
  // 草稿态刚物化时 WebSocket 还在握手；REST 更新自带版本号，可安全写入。
  if(!wasDraft && store.activeConnection !== 'open') return
  policyBusy.value=true
  try {
    const updated=await api.updateSessionPermissionMode(session.id,mode,session.version)
    store.sessions=store.sessions.map((item)=>item.id === updated.id ? updated : item)
    store.setMode(updated.id,updated.mode || 'build')
  } catch {
    notifyToolAction(t('agent.assistantUi.policyFailed'),'error')
  } finally {policyBusy.value=false}
}

/** 跨会话内容搜索：供侧栏在标题过滤之外展示消息命中片段。 */
async function searchSessions(query: string): Promise<AgentSearchHit[]> {
  const payload = await api.searchSessions(query)
  return Array.isArray(payload.list) ? payload.list : []
}
const canCompact = computed(() => Boolean(store.activeSessionId) && store.activeSession?.state!=='archived' && !store.isBusy)
const showSidebar = computed(() => {
  if (isMobile.value) return mobileSidebarOpen.value
  return !layout.sidebarCollapsed.value
})
// 窄屏（<1024）默认收起环境面板，避免一进页面就挤占消息区；
// 与移动端共用同一份开关状态，保证紧凑区（768–1023px，面板参与网格列）
// 和移动端（<768，底部抽屉）都能真正打开。
const showContext = computed(() => {
  if (isMobile.value || isCompact.value) return mobileContextOpen.value
  return !layout.contextCollapsed.value
})
const showMobileBackdrop = computed(() => isMobile.value && (mobileSidebarOpen.value || mobileContextOpen.value))

function closeMobilePanels() {
  mobileSidebarOpen.value = false
  mobileContextOpen.value = false
}

/** 浮层态的显式关闭入口，避免用户只能靠刷新退出面板。 */
function closeContextPanel() {
  mobileContextOpen.value = false
  if (!layout.contextCollapsed.value) layout.toggleContext()
}

/** 移动端与紧凑区走浮层开关，宽屏走持久化折叠状态。 */
function toggleSidebarPanel() {
  if (isMobile.value) {
    mobileSidebarOpen.value = !mobileSidebarOpen.value
    if (mobileSidebarOpen.value) mobileContextOpen.value = false
    return
  }
  layout.toggleSidebar()
}

function toggleContextPanel() {
  if (isMobile.value || isCompact.value) {
    mobileContextOpen.value = !mobileContextOpen.value
    if (mobileContextOpen.value) mobileSidebarOpen.value = false
    return
  }
  layout.toggleContext()
}

const workflow=ref<import('@/views/agent/types/workflow').AgentWorkflow | null>(null)
const workflowLoading=ref(false)
const workflowError=ref(false)
let workflowGeneration=0
/** 读取当前会话的实际工作流状态，拒绝切换后的迟到响应。 */
async function loadWorkflow():Promise<void> {
  const current=++workflowGeneration
  const id=store.activeSessionId
  workflow.value=null;workflowError.value=false;workflowLoading.value=Boolean(id)
  if(!id) return
  try {const state=await api.getWorkflow(id);if(current===workflowGeneration && id===store.activeSessionId) workflow.value=state}
  catch {if(current===workflowGeneration) workflowError.value=true}
  finally {if(current===workflowGeneration) workflowLoading.value=false}
}
/** 打开会话信息并刷新计划、目标及任务。 */
function openWorkflowPanel():void {
  const visible=showContext.value
  if(isMobile.value || isCompact.value) {mobileContextOpen.value=true;mobileSidebarOpen.value=false}
  else if(layout.contextCollapsed.value) layout.toggleContext()
  if(visible) void loadWorkflow()
}
watch([()=>store.activeSessionId,showContext,()=>store.isBusy],([id,visible,busy],previous)=>{
  if(id!==previous?.[0]) {workflowGeneration++;workflow.value=null;workflowError.value=false;workflowLoading.value=false}
  if(visible && !busy) void loadWorkflow()
},{flush:'sync'})

/**
 * 点击"新会话"：只切换到草稿态（欢迎页 + 可输入），不创建任何资源。
 *
 * 真实会话在用户发出首条消息（或上传附件）时由 `materializeSession`
 * 创建，避免反复点击留下多个空的"新会话"记录。
 */
function handleCreateSession() {
  store.enterDraft()
  closeMobilePanels()
}

async function handleSelectSession(sessionId: string) {
  try { await store.selectSession(api, sessionId); closeMobilePanels() }
  catch { notifyToolAction(t('agent.assistantUi.sessionUnavailable'),'error') }
}

/** 加载历史失败时保留当前会话和阅读位置。 */
async function handleLoadEarlier():Promise<void> {
  const id=store.activeSessionId
  if(!id) return
  if(!store.isHydrated(id)) await store.loadMessages(api,id)
  else await store.loadEarlierMessages(api,id)
}

/** 请求后端整理当前会话上下文。 */
async function handleCompact() {
  if (!store.activeSessionId || store.isBusy || compacting.value) return
  compacting.value = true
  try {
    agentWs.requestCompact()
  } finally {
    // 后端随后推送新的用量事件；这里只解除按钮的进行中状态。
    compacting.value = false
  }
}

/** 投递一条消息；返回是否已交给通道。失败时在时间线上展示错误事件。 */
async function sendMessagePayload(payload: AgentQueuedMessagePayload): Promise<boolean> {
  if (!store.activeSessionId) return false
  if (!agentWs.sendMessage(payload.content, payload.attachments, store.activeMode, payload.thinkingMode)) {
    store.applyWsMessage(store.activeSessionId, 'chat:error', { message: t('agent.workspace.toolAction.wsNotConnected') })
    return false
  }
  store.markSessionRunning(store.activeSessionId)
  emit('message-sent', { sessionId: store.activeSessionId, content: payload.content })
  return true
}

/**
 * 发送一条消息。
 *
 * 草稿态（还没有会话）下发送即物化：先创建会话并等连接就绪，再投递。
 * 会话运行中则进入排队，由队列在运行结束后自动消费。
 */
async function handleSend(payload: AgentQueuedMessagePayload) {
  if (!store.activeSessionId) {
    try {
      await materializeSession()
    } catch {
      notifyToolAction(t('agent.workspace.session.createFailed'), 'error')
      return
    }
  }
  const sessionId = store.activeSessionId
  if (!sessionId) return
  if (store.isBusy) {
    store.enqueueMessage(sessionId, payload)
    return
  }
  store.resumeQueueAutoConsume(sessionId)
  // 物化刚发生时连接还在握手；等就绪再投递，否则消息会被丢弃。
  if (!(await agentWs.ensureConnected(sessionId))) {
    store.applyWsMessage(sessionId, 'chat:error', { message: t('agent.workspace.toolAction.wsNotConnected') })
    return
  }
  await sendMessagePayload(payload)
}

async function sendQueuedMessage() {
  const sessionId = store.activeSessionId
  if (!sessionId || steering.has(sessionId) || store.isBusy || !store.canAutoConsumeQueue(sessionId) || store.activeConnection !== 'open') return false
  const queued = store.shiftNextQueuedMessage(sessionId)
  if (!queued) return false
  const sent = await sendMessagePayload(queued)
  if (!sent) store.prependMessageToQueue(sessionId, queued)
  return sent
}

function handleStop() {
  if (store.activeSessionId) store.pauseQueueAutoConsume(store.activeSessionId)
  agentWs.abort()
}

function handleResumeRun(runId: string) {
  const sessionId = store.activeSessionId
  if (!sessionId || store.isBusy || workflow.value?.session_id !== sessionId || workflow.value.interrupted_run_id !== runId) return
  if (agentWs.resumeRun(sessionId, runId)) workflow.value.interrupted_run_id = null
  else notifyToolAction(t('agent.assistantUi.resumeFailed'), 'error')
}

const steering = new Set<string>()

async function handleChildSteer(subagent_id:string,content:string,request_id:string) {
  const session=store.activeSessionId
  if (!session) return false
  try {
    const receipt=await api.steerChild(session,{subagent_id,content,request_id})
    return String(receipt.subagent_id)===subagent_id
  } catch {
    if (store.activeSessionId===session) void loadWorkflow()
    return false
  }
}

async function handleQueuedSteer(id:string) {
  const sessionId=store.activeSessionId
  const item=store.activeQueuedMessages.find(message=>message.id===id)
  const runId=sessionId && store.runStateBySession[sessionId]?.runId
  if(!sessionId || !runId || !item || item.attachments.length || steering.has(sessionId)) return
  steering.add(sessionId)
  try {
    const receipt=await api.steerRun(sessionId,{run_id:runId,request_id:id,content:item.content})
    store.removeQueuedMessageFromSession(sessionId,id)
    store.addLocalUserMessage(sessionId,receipt.content)
  } catch {
    notifyToolAction(t('agent.assistantUi.steerFailed'),'error')
  } finally {
    steering.delete(sessionId)
    if(sessionId===store.activeSessionId && !store.isBusy) void sendQueuedMessage()
  }
}

function handleQueuedSend(id: string) {
  const sessionId = store.activeSessionId
  if (!sessionId) return
  store.moveQueuedMessageInSession(sessionId, id, 0)
  store.resumeQueueAutoConsume(sessionId)
  if (!store.isBusy) void sendQueuedMessage()
}

function handleQueuedRemove(id: string) {
  if (!store.activeSessionId) return
  store.removeQueuedMessageFromSession(store.activeSessionId, id)
}

function handleQueuedMove(payload: { id: string; targetIndex: number }) {
  if (!store.activeSessionId) return
  store.moveQueuedMessageInSession(store.activeSessionId, payload.id, payload.targetIndex)
}

/** 更新尚未发送的队列项，保留其位置与标识。 */
function handleQueuedEdit(payload: { id: string; message: AgentQueuedMessagePayload }): void {
  const sessionId = store.activeSessionId
  if (!sessionId) return
  store.queuedMessagesBySession[sessionId] = (store.queuedMessagesBySession[sessionId] || []).map((item) =>
    item.id === payload.id ? { ...item, ...payload.message } : item)
}

function handleApprove(payload: { event: ApprovalRequestEvent; otpCode: string; trustSeconds?: number }) {
  agentWs.sendConfirmation(
    payload.event.approvalId, payload.event.toolCallId, true,
    payload.otpCode, { trustSeconds: payload.trustSeconds },
  )
}

function handleReject(event: ApprovalRequestEvent) {
  agentWs.sendConfirmation(event.approvalId, event.toolCallId, false)
}

function handleAllowSession(payload: {
  event: ApprovalRequestEvent
  otpCode: string
  trustSeconds?: number
  remember?: boolean
  grantLifetime?: 'session' | 'until' | 'forever'
}) {
  if (!store.activeSessionId) return
  // 记忆落到**后端**（Redis）：此前只写本地内存，后端门控根本不读它，
  // 表现为"点了本会话允许、下一次还是要批"。这里同时带上 remember
  // 让服务端登记，本地记录仅用于展示"本会话已允许"。
  approvalMemory.allowForSession(store.activeSessionId, payload.event.toolName, payload.event.args)
  agentWs.sendConfirmation(
    payload.event.approvalId, payload.event.toolCallId, true,
    payload.otpCode, {
      trustSeconds: payload.trustSeconds,
      remember: payload.remember ?? true,
      grantLifetime: payload.grantLifetime,
    },
  )
}

// 工具卡动作交给 composable：这里只注入工作区能力与页面级副作用。
const {
  inspectedTask,
  handleToolAction: runToolAction,
  confirm: confirmToolAction,
} = useToolActions({
  api,
  workspace: {
    activeSessionId: store.activeSessionId,
    pendingApprovals: store.pendingApprovals,
    loadMessages: async (client, sessionId) => { await store.loadMessages(client, sessionId) },
    sendConfirmation: (approvalId, callId, approved, otpCode, options) => {
      agentWs.sendConfirmation(approvalId, callId, approved, otpCode, options)
    },
  },
  notify: notifyToolAction,
  readActionText,
  readEventText,
  readNestedResultText,
  readTaskId,
  stopGeneration: handleStop,
  resolveRoute: resolveToolActionRoute,
  navigate: navigateToolActionRoute,
  texts: {
    noApproval: t('agent.workspace.toolAction.noApproval'),
    nothingToCopy: t('agent.workspace.toolAction.nothingToCopy'),
    copied: t('agent.workspace.toolAction.copied'),
    copyFailed: t('agent.workspace.toolAction.copyFailed'),
    retryDone: t('agent.workspace.toolAction.retryDone'),
    stopRequested: t('agent.workspace.toolAction.stopRequested'),
    stopTaskRequested: t('agent.workspace.toolAction.stopTaskRequested'),
    missingTaskIdInspect: t('agent.workspace.toolAction.missingTaskIdInspect'),
    taskInspected: t('agent.workspace.toolAction.taskInspected'),
    missingTaskIdRemove: t('agent.workspace.toolAction.missingTaskIdRemove'),
    taskRemoved: t('agent.workspace.toolAction.taskRemoved'),
    missingRequestId: t('agent.workspace.toolAction.missingRequestId'),
    nodeResultQueried: t('agent.workspace.toolAction.nodeResultQueried'),
    actionFailed: t('agent.workspace.toolAction.actionFailed'),
    noRoute: t('agent.workspace.toolAction.noRoute', { label: '{label}' }),
    noRouteGeneric: t('agent.workspace.toolAction.noRouteGeneric'),
    downloadStarted: t('agent.workspace.toolAction.downloadStarted'),
    downloadUnavailable: t('agent.workspace.toolAction.downloadUnavailable'),
  },
})

/**
 * 路由跳转的页面级副作用。
 *
 * 放在组件里而不是 composable：它驱动宿主路由，属于页面职责。
 *
 * @param route 目标路由。
 */
async function navigateToolActionRoute(route: Record<string, unknown>) {
  await router.push(route as never)
}

function handleToolAction(payload: ToolCardActionEvent) {
  const action = payload.action || { type: 'unknown' }
  if (action.type === 'help-highlight' || action.type === 'help-focus') {
    void runHelpTargetAction(action)
    return
  }
  runToolAction({ event: payload.event, action })
}

/**
 * 编辑最新一条用户消息并重新运行。
 *
 * assistant-ui 的运行时已负责复制、重新生成与内联编辑的 UI；这里只把
 * 「保存编辑」这一步落到后端。后端会删除该轮回复及其后所有消息并重新
 * 运行，因此本地不插入新消息——由 `session.truncated` 与 `run.started`
 * 事件同步，避免本地与服务端各存一份造成重复渲染。
 */
function handleEditMessage(payload: { messageId: string; content: string }) {
  const sessionId = store.activeSessionId
  if (!sessionId) return
  if (store.isBusy) {
    notifyToolAction(t('agent.workspace.messageActions.editBusy'), 'warning')
    return
  }
  if (!agentWs.editMessage(payload.messageId, payload.content)) {
    notifyToolAction(t('agent.workspace.messageActions.editDisconnected'), 'warning')
    return
  }
  store.markSessionRunning(sessionId)
}


async function copyToolAction(action: ToolCardAction) {
  const text = readActionText(action, 'text')
  if (!text) {
    notifyToolAction(t('agent.workspace.toolAction.nothingToCopy'), 'warning')
    return
  }
  try {
    await navigator.clipboard?.writeText(text)
    notifyToolAction(t('agent.workspace.toolAction.copied'), 'success')
  } catch {
    notifyToolAction(t('agent.workspace.toolAction.copyFailed'), 'error')
  }
}

function findHelpTarget(target: string): HTMLElement | null {
  const elements = document.querySelectorAll<HTMLElement>('[data-help-id]')
  return Array.from(elements).find(element => element.dataset.helpId === target) || null
}

async function waitForHelpTarget(target: string): Promise<HTMLElement | null> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const element = findHelpTarget(target)
    if (element) return element
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  return null
}

async function runHelpTargetAction(action: ToolCardAction): Promise<void> {
  const target = readActionText(action, 'target')
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(target)) {
    notifyToolAction(t('agent.workspace.toolAction.helpMissingTarget'), 'warning')
    return
  }
  const element = await waitForHelpTarget(target)
  if (!element) {
    notifyToolAction(t('agent.workspace.toolAction.helpNoElement'), 'info')
    return
  }
  element.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
  element.classList.add('tenon-help-target')
  if (action.type === 'help-focus') {
    const focusable = element.matches('input, textarea, select, button, a[href], [tabindex]')
      ? element
      : element.querySelector<HTMLElement>('input, textarea, select, button, a[href], [tabindex]')
    focusable?.focus({ preventScroll: true })
  }
  window.setTimeout(() => element.classList.remove('tenon-help-target'), 4200)
  notifyToolAction(action.label || t('agent.workspace.toolAction.helpLocated'), 'success')
}

function notifyToolAction(text: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') {
  // 宿主 message 工具签名为 (el, message)，el 传 null 表示走全局容器。
  if (type === 'error') {
    void message.showError(null, text)
    return
  }
  if (type === 'warning') {
    void message.showWarning(null, text)
    return
  }
  if (type === 'success') {
    void message.showSuccess(null, text)
    return
  }
  void message.showInfo(null, text)
}

function handleModeChange(mode: AgentSessionMode) {
  // 草稿态先记住档位：物化时随会话一起创建，首条消息即按该档位执行。
  if (!store.activeSessionId) store.setDraftMode(mode)
  void handlePermissionModeChange(mode === 'plan' ? 'plan' : 'accept_edits')
}

onMounted(async () => {
  const shouldConnectAfterInitialLoad = Boolean(store.activeSessionId)
  await store.loadSessions(api)
  void loadModels()
  if (store.activeSessionId) {
    await store.loadMessages(api, store.activeSessionId)
    if (shouldConnectAfterInitialLoad && store.activeSessionId) {
      void agentWs.connect(store.activeSessionId, api)
    }
  }
})

watch(() => store.activeSessionId, () => {
  inspectedTask.value = null
  void loadWorkspace()
}, { immediate: true, flush: 'sync' })

watch(() => store.activeSessionId, (sessionId) => {
  if (sessionId) {
    void agentWs.connect(sessionId, api)
  } else {
    agentWs.close()
  }
}, { immediate: false })

watch(() => store.isBusy, (busy, wasBusy) => {
  if (!busy && wasBusy) queueMicrotask(() => { void sendQueuedMessage() })
})

watch(isMobile, (mobile) => {
  if (!mobile) closeMobilePanels()
})
</script>

<style scoped>
/* Agent 设计令牌权威定义。
 * 静态化后本文件由宿主构建，token 在这里定义一次即可。
 * styles/agent-theme.scss 只是预览页用的镜像，必须与本处键集一致，
 * 由 tests/unit/agent/agentThemeTokens.spec.ts 校验。 */
:global(.agent-workspace) {
  --agent-bg: #ffffff;
  --agent-bg-raised: #ffffff;
  --agent-bg-subtle: rgba(24, 24, 27, 0.04);
  --agent-surface-variant: rgba(24, 24, 27, 0.06);
  --agent-sidebar-bg: #f6f7f9;
  --agent-panel: #f4f5f7;
  /* 消息区版式：时间线统一按这一组令牌排布，避免各气泡组件各写一套数值。
     参照 assistant-ui：用户消息右对齐气泡，助手消息无边栏、通栏正文。 */
  --agent-timeline-max-width: 760px;
  --agent-message-font-size: 14px;
  --agent-message-line-height: 1.68;
  --agent-bubble-radius: 16px;
  --agent-user-bubble-bg: #f4f5f7;
  --agent-row-gap: 6px;
  --agent-border: rgba(24, 24, 27, 0.1);
  --agent-border-strong: rgba(24, 24, 27, 0.2);
  --agent-text: #18181b;
  --agent-muted: #71717a;
  --agent-text-muted: #52525b;
  --agent-pre-bg: #f4f5f7;
  --agent-accent: rgb(var(--v-theme-primary, 24 103 192));
  --agent-success: #17803d;
  --agent-warning: #ed6c02;
  --agent-error: #c62828;
  --agent-danger: #c62828;
  --agent-running: #52525b;
  --agent-radius: 8px;
  --agent-radius-lg: 12px;
  --agent-z-base: 2500;
  /* 标题栏实际高度；移动端抽屉与浮层用它让出顶部控制条。 */
  --agent-titlebar-height: 52px;
  --agent-motion-fast: 120ms;
  --agent-motion-base: 200ms;
  --agent-motion-ease: cubic-bezier(0.2, 0, 0.2, 1);
}

:global(.v-theme--dark .agent-workspace),
:global(.agent-workspace.agent-workspace--dark) {
  --agent-bg: #252629;
  --agent-bg-raised: #2a2b30;
  --agent-bg-subtle: rgba(255, 255, 255, 0.05);
  --agent-surface-variant: rgba(255, 255, 255, 0.08);
  --agent-sidebar-bg: #1e2024;
  --agent-panel: rgba(255, 255, 255, 0.04);
  --agent-border: #3a3d42;
  --agent-border-strong: rgba(255, 255, 255, 0.2);
  --agent-text: #e6e6e8;
  --agent-muted: #9aa0a6;
  --agent-text-muted: #b4b8bd;
  --agent-pre-bg: rgba(255, 255, 255, 0.045);
  --agent-accent: rgb(var(--v-theme-primary, 155 183 212));
  --agent-success: #81c784;
  --agent-warning: #ffb74d;
  --agent-error: #ef5350;
  --agent-danger: #ef5350;
  --agent-running: #64b5f6;
  --agent-user-bubble-bg: rgba(255, 255, 255, 0.07);
}

.agent-workspace {
  position: relative;
  display: grid;
  /* 默认单行：标题栏在桌面工作台模式下不渲染，多留一行会在底部产生空白带。 */
  grid-template-rows: minmax(0, 1fr);
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  color: var(--agent-text);
  background: var(--agent-bg);
}

/* 渲染标题栏时才切成两行，让内容区吃掉剩余高度。 */
.agent-workspace.has-title-bar {
  grid-template-rows: auto minmax(0, 1fr);
}

.agent-workspace__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
}

/* 浮窗里三栏同开会把主区压到不可用宽度，因此 dock 收紧两侧列宽。 */
.agent-workspace--dock .agent-workspace__body.has-sidebar.has-context {
  grid-template-columns: minmax(160px, 200px) minmax(0, 1fr) minmax(160px, 200px);
}

.agent-workspace--dock .agent-workspace__body.has-sidebar:not(.has-context) {
  grid-template-columns: minmax(160px, 220px) minmax(0, 1fr);
}

.agent-workspace--dock .agent-workspace__body.has-context:not(.has-sidebar) {
  grid-template-columns: minmax(0, 1fr) minmax(160px, 220px);
}

/* 列模板按实际可见面板生成：v-show 隐藏的元素仍占 grid 单元格，
 * 若固定三列会把主内容挤进第一列的窄槽。
 * 这些规则必须高于基础单列规则，因此不能用 :where()（会把特异性压到 0）。
 *
 * 两侧列用 minmax(180px, 240px)：三栏同开时优先保证对话区宽度，
 * 窄视口下不会把消息区压到 400px 左右而影响阅读。 */
.agent-workspace__body.has-sidebar.has-context {
  grid-template-columns: minmax(180px, 240px) minmax(0, 1fr) minmax(180px, 240px);
}

.agent-workspace__body.has-sidebar:not(.has-context) {
  grid-template-columns: minmax(200px, 264px) minmax(0, 1fr);
}

.agent-workspace__body.has-context:not(.has-sidebar) {
  grid-template-columns: minmax(0, 1fr) minmax(200px, 264px);
}

.agent-workspace__sidebar,
.agent-workspace__context {
  min-width: 0;
  min-height: 0;
}

.agent-workspace__mobile-backdrop {
  display: none;
}

:global(.tenon-help-target) {
  position: relative;
  z-index: 2;
  outline: 3px solid rgb(var(--v-theme-warning));
  outline-offset: 4px;
  border-radius: 6px;
  animation: tenon-help-pulse 1s ease-in-out 3;
  scroll-margin: 96px;
}

/* 共享动画工具类。
 * 插件 SFC 各自 scoped，时间线/输入区/侧栏需要同一套过渡节奏，
 * 因此把动画类放在工作区级别共享；已有 tenon-help-target 先例。 */
:global(.agent-motion-fade-enter-active),
:global(.agent-motion-fade-leave-active) {
  transition: opacity var(--agent-motion-fast, 120ms) var(--agent-motion-ease, ease-out);
}

:global(.agent-motion-fade-enter-from),
:global(.agent-motion-fade-leave-to) {
  opacity: 0;
}

:global(.agent-motion-rise-enter-active) {
  transition:
    opacity var(--agent-motion-base, 200ms) var(--agent-motion-ease, ease-out),
    transform var(--agent-motion-base, 200ms) var(--agent-motion-ease, ease-out);
}

:global(.agent-motion-rise-leave-active) {
  position: absolute;
  transition: opacity var(--agent-motion-fast, 120ms) var(--agent-motion-ease, ease-out);
}

:global(.agent-motion-rise-enter-from) {
  opacity: 0;
  transform: translateY(6px);
}

:global(.agent-motion-rise-leave-to) {
  opacity: 0;
}

/* 折叠容器：0fr → 1fr 过渡，避免用 max-height 猜值造成跳变。
 * 用法：外层 .agent-collapse + 内层单个 grid 子元素。
 * 折叠态用 visibility 隐藏，避免键盘 Tab 进入 0 高度区域。 */
:global(.agent-collapse) {
  display: grid;
  grid-template-rows: 0fr;
  visibility: hidden;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

:global(.agent-collapse.is-open) {
  grid-template-rows: 1fr;
  visibility: visible;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

:global(.agent-collapse > *) {
  min-height: 0;
  overflow: hidden;
}

/* 助手正文的富文本排版。
 *
 * 放在工作区级别共享：消息正文、错误提示、导出预览、工具卡里的 Markdown
 * 结果都要用同一套排版；此前这些规则散落在 AssistantMessage.vue 的 scoped
 * 样式里，只有一处能用到，其它地方各写一份就会漂移。
 *
 * 选择器必须是 `:global(.agent-markdown) X` 这种单层形式：用
 * `:global(.agent-markdown) :deep(X)` 在 SFC 里编译后能工作，但工作区这份
 * 样式是普通 CSS（非 scoped），直接写后代选择器即可。 */
:global(.agent-markdown) {
  min-width: 0;
  overflow-wrap: anywhere;
}

:global(.agent-markdown p) {
  margin: 0 0 10px;
}

:global(.agent-markdown p:last-child) {
  margin-bottom: 0;
}

:global(.agent-markdown h1),
:global(.agent-markdown h2),
:global(.agent-markdown h3),
:global(.agent-markdown h4),
:global(.agent-markdown h5),
:global(.agent-markdown h6) {
  margin: 16px 0 8px;
  font-weight: 600;
  line-height: 1.4;
}

:global(.agent-markdown h1:first-child),
:global(.agent-markdown h2:first-child),
:global(.agent-markdown h3:first-child) {
  margin-top: 0;
}

:global(.agent-markdown ul),
:global(.agent-markdown ol) {
  margin: 0 0 10px;
  padding-left: 22px;
}

:global(.agent-markdown li) {
  margin: 2px 0;
}

:global(.agent-markdown blockquote) {
  margin: 0 0 10px;
  padding: 8px 10px;
  border-left: 3px solid var(--agent-border-strong);
  border-radius: 0 var(--agent-radius) var(--agent-radius) 0;
  background: var(--agent-bg-subtle);
  color: var(--agent-text-muted);
}

:global(.agent-markdown blockquote p:last-child) {
  margin-bottom: 0;
}

:global(.agent-markdown a) {
  color: var(--agent-accent);
  text-decoration: underline;
  text-underline-offset: 2px;
}

:global(.agent-markdown .markdown-table-wrap) {
  max-width: 100%;
  margin: 0 0 10px;
  overflow-x: auto;
}

:global(.agent-markdown table) {
  width: max-content;
  min-width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

:global(.agent-markdown th),
:global(.agent-markdown td) {
  padding: 6px 8px;
  border: 1px solid var(--agent-border);
  text-align: left;
  vertical-align: top;
}

:global(.agent-markdown th) {
  background: var(--agent-bg-subtle);
  font-weight: 700;
}

:global(.agent-markdown .markdown-task-item) {
  list-style: none;
}

:global(.agent-markdown .markdown-task-item input) {
  width: 14px;
  height: 14px;
  margin: 0 6px 0 -20px;
  vertical-align: -2px;
}

:global(.agent-markdown pre) {
  overflow: auto;
  max-height: 340px;
  margin: 0 0 10px;
  padding: 12px;
  border: 1px solid var(--agent-border);
  border-radius: var(--agent-radius);
  background: var(--agent-pre-bg);
}

:global(.agent-markdown pre:last-child) {
  margin-bottom: 0;
}

:global(.agent-markdown code) {
  font-family: ui-monospace, SFMono-Regular, "SF Mono", Consolas, monospace;
}

/* 行内代码与代码块区分：块内 code 不重复上底色。 */
:global(.agent-markdown :not(pre) > code) {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--agent-bg-subtle);
  font-size: 0.92em;
}

@keyframes tenon-help-pulse {
  0%, 100% { opacity: 0.72; transform: scale(1); }
  50% { opacity: 1; transform: scale(1.03); }
}

@media (prefers-reduced-motion: reduce) {
  .agent-workspace,
  .agent-workspace * {
    transition-duration: 0.001ms !important;
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
  }
}

/* 1024px 以下环境面板改为右侧浮层：待审批、审批记忆与后台任务详情只在这里可达。
 * 关键：浮层必须让出顶部控制条，否则会盖住头部的切换按钮与发送按钮，导致无法关闭。 */
/* 与 JS 的 isCompact（< 1024）对齐：1024px 本身走三栏，避免该宽度下
 * JS 判宽屏、CSS 判紧凑而产生「浮层覆盖但状态认为已展开」的分裂。 */
@media (max-width: 1023.98px) {
  .agent-workspace__body.has-sidebar {
    grid-template-columns: minmax(200px, 248px) minmax(0, 1fr);
  }

  .agent-workspace__body.has-sidebar.has-context {
    grid-template-columns: minmax(180px, 220px) minmax(0, 1fr) minmax(180px, 240px);
  }

  .agent-workspace__body.has-context:not(.has-sidebar) {
    grid-template-columns: minmax(0, 1fr) minmax(180px, 240px);
  }

  /* 紧凑区让面板继续参与网格（收窄主区而不是覆盖），
   * 只在移动端才退化为覆盖式浮层。 */
  .agent-workspace__context {
    border-left: 1px solid var(--agent-border);
  }
}

@media (max-width: 767px) {
  /* 只有渲染了窗口标题栏才需要两行；工作台模式无标题栏时必须单行，
   * 否则 body 落在 auto 行会让短会话把工作区压成几十像素高。 */
  .agent-workspace.has-title-bar {
    grid-template-rows: auto minmax(0, 1fr);
  }

  /* 必须覆盖紧凑区（<1024）的组合规则——其中 `.has-context:not(.has-sidebar)`
   * 特异性高达 (0,3,0)，因此这里把 `:not()` 变体也逐一列出。
   * 移动端的侧栏与抽屉都是绝对定位浮层，body 必须单列。 */
  .agent-workspace__body,
  .agent-workspace__body.has-sidebar,
  .agent-workspace__body.has-context,
  .agent-workspace__body.has-context:not(.has-sidebar),
  .agent-workspace__body.has-sidebar:not(.has-context),
  .agent-workspace__body.has-sidebar.has-context,
  .agent-workspace--dock .agent-workspace__body,
  .agent-workspace--dock .agent-workspace__body.has-sidebar,
  .agent-workspace--dock .agent-workspace__body.has-context,
  .agent-workspace--dock .agent-workspace__body.has-context:not(.has-sidebar),
  .agent-workspace--dock .agent-workspace__body.has-sidebar:not(.has-context),
  .agent-workspace--dock .agent-workspace__body.has-sidebar.has-context {
    grid-template-columns: minmax(0, 1fr);
  }

  /* 浮层从标题栏下沿开始；工作台模式没有标题栏时由 :not(.has-title-bar) 归零。 */
  .agent-workspace__mobile-backdrop {
    position: absolute;
    inset: var(--agent-titlebar-height, 52px) 0 0;
    z-index: 3;
    display: block;
    border: 0;
    background: rgba(24, 24, 27, 0.18);
  }

  .agent-workspace:not(.has-title-bar) .agent-workspace__mobile-backdrop {
    inset: 0;
  }

  .agent-workspace__sidebar {
    position: absolute;
    inset: var(--agent-titlebar-height, 52px) auto 0 0;
    z-index: 4;
    width: min(86vw, 320px);
    background: var(--agent-sidebar-bg);
    box-shadow: 12px 0 28px rgba(0, 0, 0, 0.18);
  }

  .agent-workspace:not(.has-title-bar) .agent-workspace__sidebar {
    inset: 0 auto 0 0;
  }

  /* 用父级前缀提高特异性：ContextPanel 自带 position: relative，
   * 同为单类选择器时胜负取决于样式注入顺序，不可靠。 */
  .agent-workspace .agent-workspace__context {
    position: absolute;
    inset: auto 0 0 0;
    z-index: 5;
    display: grid;
    width: auto;
    /* 底部抽屉必须留在视口内：扣掉标题栏与底部安全区，避免内容把面板顶出屏幕。 */
    max-height: calc(100% - var(--agent-titlebar-height, 52px) - env(safe-area-inset-bottom, 0px));
    height: auto;
    overflow: auto;
    padding-bottom: env(safe-area-inset-bottom, 0px);
    border-top: 1px solid var(--agent-border);
    border-left: 0;
    background: var(--agent-bg-raised);
    box-shadow: 0 -16px 32px rgba(0, 0, 0, 0.16);
  }
}
</style>
