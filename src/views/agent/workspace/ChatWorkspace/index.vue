<template>
  <main class="chat-workspace">
    <ChatHeader
      :session="session"
      :mode="mode"
      :connection="connection"
      :compact="true"
      :hide-title="showWindowTitle"
      :sidebar-visible="sidebarVisible"
      :context-visible="contextVisible"
      @refresh="$emit('refresh')"
      @toggle-sidebar="$emit('toggle-sidebar')"
      @toggle-context="$emit('toggle-context')"
    />

    <MessageTimeline
      v-if="session && hasRenderableEvents"
      :events="events"
      @approve="$emit('approve', $event)"
      @reject="$emit('reject', $event)"
      @allow-session="$emit('allow-session', $event)"
      @tool-action="$emit('tool-action', $event)"
      @message-action="$emit('message-action', $event)"
    />

    <!-- 已有会话但还没有任何消息时，同样需要引导，避免大片空白。 -->
    <WelcomeState
      v-else-if="session"
      has-session
      @create="$emit('create')"
      @suggest="handleSuggestion"
    />
    <WelcomeState v-else @create="$emit('create')" @suggest="handleSuggestion" />

    <ChatComposer
      v-if="session"
      :key="`composer-${prefillNonce}`"
      :api-base="apiBase"
      :session-id="session.id"
      :initial-content="prefilledContent"
      :events="events"
      :busy="busy"
      :disabled="disabled"
      :mode="mode"
      :context-status="contextStatus"
      :can-compact="canCompact"
      :compacting="compacting"
      :queued-messages="queuedMessages"
      :provider-key="providerKey"
      :model-options="modelOptions"
      :models-disabled="modelsDisabled"
      @send="$emit('send', $event)"
      @stop="$emit('stop')"
      @model-change="$emit('model-change', $event)"
      @mode-change="$emit('mode-change', $event)"
      @queued-send="$emit('queued-send', $event)"
      @queued-remove="$emit('queued-remove', $event)"
      @queued-move="$emit('queued-move', $event)"
      @compact="$emit('compact')"
    />
  </main>
</template>

<script setup lang="ts">
import type { AgentEvent, ApprovalRequestEvent, ToolCardActionEvent } from '../../types/events.ts'
import type {
  AgentConnectionState,
  AgentContextStatus,
  AgentQueuedMessage,
  AgentSession,
  AgentSessionMode,
  AgentThinkingMode,
  AttachmentItem,
} from '../../types/session.ts'
import type { AgentModelOption } from '../../types/api.ts'
import { computed, ref } from 'vue'
import ChatHeader from './ChatHeader.vue'
import MessageTimeline from './MessageTimeline/index.vue'
import type { MessageActionEvent } from './MessageTimeline/index.vue'
import ChatComposer from './ChatComposer/index.vue'
import WelcomeState from '../WelcomeState.vue'

const props = withDefaults(defineProps<{
  apiBase: string
  session?: AgentSession | null
  events?: AgentEvent[]
  mode?: AgentSessionMode
  connection?: AgentConnectionState
  contextStatus?: AgentContextStatus | null
  queuedMessages?: AgentQueuedMessage[]
  busy?: boolean
  disabled?: boolean
  compact?: boolean
  sidebarVisible?: boolean
  contextVisible?: boolean
  /** 窗口标题栏已展示会话名时，头部不再重复渲染标题。 */
  showWindowTitle?: boolean
  /** 会话当前选择的模型。 */
  providerKey?: string
  /** 当前用户可选的模型列表。 */
  modelOptions?: AgentModelOption[]
  /** 模型选择是否暂不可用。 */
  modelsDisabled?: boolean
  /** 是否可以手动整理上下文。 */
  canCompact?: boolean
  /** 上下文整理进行中。 */
  compacting?: boolean
}>(), {
  session: null,
  events: () => [],
  mode: 'build',
  connection: 'idle',
  contextStatus: null,
  queuedMessages: () => [],
  busy: false,
  disabled: false,
  compact: false,
  sidebarVisible: true,
  contextVisible: true,
  showWindowTitle: false,
  providerKey: '',
  modelOptions: () => [],
  modelsDisabled: false,
  canCompact: false,
  compacting: false,
})

// 事件流里存在不渲染时间线的条目（如上下文用量）；空会话判定必须看
// 是否有真正会出现在时间线上的事件，否则引导永远不显示。
const RENDERABLE_KINDS = new Set([
  'user_message',
  'assistant_text',
  'assistant_thinking',
  'assistant_status',
  'tool_call',
  'approval_request',
  'artifact',
  'file_change',
  'error',
])
const hasRenderableEvents = computed(() => props.events.some((event) => RENDERABLE_KINDS.has(event.kind)))

/**
 * 建议提示的预填内容。
 *
 * 通过 `initialContent` 传给 composer；每次点击都换一个新值（即使文案
 * 相同也要生效），因此用一个自增序号参与 key，强制 composer 重新接收。
 */
const prefilledContent = ref('')
const prefillNonce = ref(0)

/**
 * 建议提示点击后的处理。
 *
 * 只把文案交给 composer 预填，**不直接发送**：空态下的建议是"起手式"，
 * 用户通常还要补上具体节点名或服务名。直接发送会让用户来不及改。
 */
function handleSuggestion(text: string) {
  prefilledContent.value = text
  prefillNonce.value += 1
}

defineEmits<{
  create: []
  refresh: []
  send: [payload: { content: string; attachments: AttachmentItem[]; thinkingMode: AgentThinkingMode }]
  stop: []
  'mode-change': [mode: AgentSessionMode]
  'queued-send': [id: string]
  'queued-remove': [id: string]
  'queued-move': [payload: { id: string; targetIndex: number }]
  approve: [payload: { event: ApprovalRequestEvent; otpCode: string; trustSeconds?: number }]
  reject: [event: ApprovalRequestEvent]
  'allow-session': [payload: { event: ApprovalRequestEvent; otpCode: string; trustSeconds?: number; remember?: boolean; grantLifetime?: 'session' | 'until' | 'forever' }]
  'tool-action': [payload: ToolCardActionEvent]
  'message-action': [payload: MessageActionEvent]
  'toggle-sidebar': []
  'toggle-context': []
  'model-change': [providerKey: string]
  compact: []
}>()
</script>

<style scoped>
.chat-workspace {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  min-width: 0;
  min-height: 0;
  height: 100%;
  background: var(--agent-bg);
}
</style>
