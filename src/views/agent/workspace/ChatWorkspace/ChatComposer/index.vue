<template>
  <footer class="chat-composer">
    <TodoDiffOverlay :events="events" />
    <MessageQueueBar
      v-if="queuedMessages.length"
      :items="queuedMessages"
      :busy="busy"
      @send-now="$emit('queued-send', $event)"
      @remove="$emit('queued-remove', $event)"
      @move="$emit('queued-move', $event)"
    />
    <div
      class="chat-composer__drop"
      data-test="agent-chat-composer"
      :class="{ 'is-disabled': !artifactApiAvailable, 'is-busy': busy }"
      @dragover.prevent
      @drop.prevent="handleDrop"
    >
      <!-- 补全面板相对输入区定位：锚在 `__drop` 上，随输入框宽度自适应。 -->
      <CompletionPanel
        :open="completionOpen"
        :items="completionItems"
        :trigger="completionContext?.trigger || 'mention'"
        :query="completionContext?.query || ''"
        :active-index="completionIndex"
        @select="applyCompletionItem"
      />
      <ComposerTextarea
        ref="textareaRef"
        v-model="content"
        :disabled="disabled"
        :placeholder="placeholder"
        :intercept-keys="completionOpen"
        @submit="submit"
        @paste-files="handlePastedFiles"
        @navigate="handleCompletionNavigate"
        @caret-change="refreshCompletion"
      />
      <AttachmentPreview
        :items="attachmentItems"
        :unavailable="attachmentUnavailable"
        @remove="artifactUpload.remove"
        @retry="retryAttachment"
      />
      <div class="chat-composer__toolbar">
        <div class="chat-composer__left">
          <ContextSelectors
            :mode="mode"
            :disabled="disabled"
            :attachment-disabled="disabled || artifactUpload.isUploading.value"
            :artifact-api-available="artifactApiAvailable"
            @pick-attachment="pickAttachment"
            @mode-change="$emit('mode-change', $event)"
          />
          <div class="chat-composer__secondary">
            <ContextCapacityIndicator
              :status="contextStatus"
              :can-compact="canCompact"
              :compacting="compacting"
              @compact="$emit('compact')"
            />
          </div>
          <input ref="pickerRef" type="file" class="chat-composer__picker" multiple @change="handlePicked">
        </div>
        <div class="chat-composer__right">
          <!-- 模型与思考强度合并为一处：两者都属于"当前这一轮用什么模型、
               想多深"，拆成两个按钮会让输入区右下角挤满触发器。 -->
          <ModelThinkingSelector
            :model-value="providerKey"
            :options="modelOptions"
            :thinking-mode="thinkingMode"
            :disabled="modelsDisabled"
            @update:model-value="$emit('model-change', $event)"
            @update:thinking-mode="updateThinkingMode"
          />
          <SendOrStopButton
            :busy="busy"
            :disabled="sendDisabled"
            :stop-disabled="stopDisabled"
            @send="submit"
            @stop="stop"
          />
        </div>
      </div>
    </div>
  </footer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AgentEvent } from '../../../types/events.ts'
import type { AgentModelOption } from '../../../types/api.ts'
import type { AgentContextStatus, AgentQueuedMessage, AgentSessionMode, AgentThinkingMode, AttachmentItem } from '../../../types/session.ts'
import { useAttachmentUpload } from '../../../composables/useAttachmentUpload.ts'
import {
  applyCompletion,
  filterCompletionItems,
  resolveCompletionContext,
} from '../../../composables/useCompletion.ts'
import type { CompletionContext, CompletionItem } from '../../../composables/useCompletion.ts'
import { createAgentApiClient } from '../../../services/apiClient.ts'
import { listAgentSkills } from '../../../services/agentConfigApi.ts'
import ComposerTextarea from './ComposerTextarea.vue'
import CompletionPanel from './CompletionPanel.vue'
import AttachmentPreview from './AttachmentPreview.vue'
import ContextSelectors from './ContextSelectors.vue'
import SendOrStopButton from './SendOrStopButton.vue'
import ContextCapacityIndicator from './ContextCapacityIndicator.vue'
import ModelThinkingSelector from './ModelThinkingSelector.vue'
import TodoDiffOverlay from './TodoDiffOverlay.vue'
import MessageQueueBar from './MessageQueueBar.vue'

const props = withDefaults(defineProps<{
  apiBase: string
  /** 当前会话标识；附件归属该会话的工作区。 */
  sessionId?: string
  events?: AgentEvent[]
  busy?: boolean
  disabled?: boolean
  mode?: AgentSessionMode
  contextStatus?: AgentContextStatus | null
  queuedMessages?: AgentQueuedMessage[]
  initialContent?: string
  initialAttachments?: AttachmentItem[]
  /** 是否展示上下文整理入口。 */
  canCompact?: boolean
  /** 上下文整理进行中。 */
  compacting?: boolean
  /** 当前模型选择键（`provider::model`）。 */
  providerKey?: string
  /** 可用模型列表。 */
  modelOptions?: AgentModelOption[]
  /** 模型选择是否暂不可用。 */
  modelsDisabled?: boolean
}>(), {
  sessionId: '',
  busy: false,
  events: () => [],
  disabled: false,
  mode: 'build',
  contextStatus: null,
  queuedMessages: () => [],
  initialContent: '',
  initialAttachments: () => [],
  canCompact: false,
  compacting: false,
  providerKey: '',
  modelOptions: () => [],
  modelsDisabled: false,
})

const emit = defineEmits<{
  send: [payload: { content: string; attachments: AttachmentItem[]; thinkingMode: AgentThinkingMode }]
  stop: []
  'mode-change': [mode: AgentSessionMode]
  'queued-send': [id: string]
  'queued-remove': [id: string]
  'queued-move': [payload: { id: string; targetIndex: number }]
  compact: []
  'model-change': [providerKey: string]
}>()

const content = ref(props.initialContent)
const { t } = useI18n()
const pickerRef = ref<HTMLInputElement | null>(null)
const stopUntil = ref(0)
const thinkingMode = ref<AgentThinkingMode>(readThinkingMode())
const artifactUpload = useAttachmentUpload(props.apiBase, () => props.sessionId)
const attachmentItems = artifactUpload.items
const artifactApiAvailable = artifactUpload.artifactApiAvailable
if (props.initialAttachments.length) {
  attachmentItems.value = props.initialAttachments.map((item) => ({
    ...item,
    progress: 100,
    status: 'ready',
  }))
}

const placeholder = computed(() => props.mode === 'plan'
  ? t('agent.workspace.composer.placeholderPlan')
  : t('agent.workspace.composer.placeholderBuild'))
const attachmentUnavailable = computed(() => !artifactUpload.artifactApiAvailable.value)
const sendDisabled = computed(() => {
  return props.disabled || artifactUpload.isUploading.value || artifactUpload.hasFailed.value || (!content.value.trim() && !artifactUpload.items.value.length)
})
const stopDisabled = computed(() => Date.now() < stopUntil.value)

const textareaRef = ref<InstanceType<typeof ComposerTextarea> | null>(null)
const apiClient = createAgentApiClient(props.apiBase)

/**
 * 候选项缓存。
 *
 * 工具目录与技能清单都是低频变化的数据，进页面拉一次即可；展开补全时
 * 不再发请求，避免每敲一个字符都打后端。
 */
const toolItems = ref<CompletionItem[]>([])
const commandItems = ref<CompletionItem[]>([])
let catalogLoaded = false

/** 当前补全上下文；null 表示面板关闭。 */
const completionContext = ref<CompletionContext | null>(null)
/** 高亮项下标。 */
const completionIndex = ref(0)

/** 面板是否打开：有上下文且存在候选。 */
const completionOpen = computed(() => completionContext.value !== null)

/** 当前应展示的候选列表（已按查询过滤）。 */
const completionItems = computed<CompletionItem[]>(() => {
  const context = completionContext.value
  if (!context) return []
  const pool = context.trigger === 'command' ? commandItems.value : toolItems.value
  return filterCompletionItems(pool, context.query)
})

/**
 * 拉取补全候选源。
 *
 * 失败是**静默降级**的：补全只是输入辅助，工具目录拉不到时用户手打同样
 * 的文字也能正常工作，不该为此弹错误提示打断输入。
 */
async function loadCompletionCatalog() {
  if (catalogLoaded) return
  catalogLoaded = true
  try {
    const catalog = await apiClient.listToolCards()
    const seen = new Set<string>()
    const items: CompletionItem[] = []
    for (const card of catalog.list || []) {
      for (const name of card.tool_names || []) {
        // 同一工具可能出现在多张卡里，按名字去重，保留优先级更高的那条。
        if (seen.has(name)) continue
        seen.add(name)
        items.push({
          value: name,
          label: name,
          description: card.label_key ? t(card.label_key) : '',
          group: 'agent.workspace.completion.tools',
        })
      }
    }
    toolItems.value = items
  } catch {
    toolItems.value = []
  }

  try {
    // 技能清单走配置面接口（`/skills/manage`），与配置页同一数据源：
    // 这样"能在配置页看到的技能"与"能在 / 里补全的技能"永远一致。
    const skills = await listAgentSkills(props.apiBase, 'global', '')
    commandItems.value = (skills || [])
      .filter((skill) => skill.enabled !== false)
      .map((skill) => ({
        value: skill.skill_key,
        label: skill.display_name || skill.skill_key,
        description: skill.description || '',
        group: 'agent.workspace.completion.commands',
      }))
  } catch {
    commandItems.value = []
  }
}

/**
 * 根据当前文本与光标重算补全上下文。
 *
 * 文本区传来的只是"变了"信号，光标位置从 DOM 读取——`keyup` 与 `click`
 * 都走这条路径，保证用鼠标点进词中间也能正确补全。
 */
function refreshCompletion() {
  const el = textareaRef.value
  const position = readCaret()
  const context = resolveCompletionContext(content.value, position)
  if (!context) {
    completionContext.value = null
    return
  }
  void loadCompletionCatalog()
  completionContext.value = context
  // 查询变化时把高亮重置到第一项，避免下标越界。
  if (completionIndex.value >= filterCompletionItems(
    context.trigger === 'command' ? commandItems.value : toolItems.value,
    context.query,
  ).length) {
    completionIndex.value = 0
  }
}

/** 读取原生 textarea 的光标位置（组件内部 DOM 不对外暴露）。 */
function readCaret(): number {
  const root = textareaRef.value
  const el = root?.$el
  if (el instanceof HTMLTextAreaElement) return el.selectionStart ?? content.value.length
  return content.value.length
}

/** 键盘导航：上下移动、Enter/Tab 确认、Esc 关闭。 */
function handleCompletionNavigate(action: 'up' | 'down' | 'enter' | 'escape' | 'tab') {
  if (action === 'escape') {
    completionContext.value = null
    return
  }
  const total = completionItems.value.length
  if (!total) {
    completionContext.value = null
    return
  }
  if (action === 'down') {
    completionIndex.value = (completionIndex.value + 1) % total
    return
  }
  if (action === 'up') {
    completionIndex.value = (completionIndex.value - 1 + total) % total
    return
  }
  applyCompletionItem(completionIndex.value)
}

/**
 * 应用某个候选项。
 *
 * 只替换「触发符 + 查询串」这一段，并把光标停到插入词之后；随后立即重算
 * 上下文（此时触发符已被吃掉，面板会自然关闭）。
 */
function applyCompletionItem(index: number) {
  const context = completionContext.value
  const item = completionItems.value[index]
  if (!context || !item) return
  const result = applyCompletion(content.value, context, item.value)
  content.value = result.text
  completionContext.value = null
  completionIndex.value = 0
  // 等 v-model 写回 DOM 后再设光标，否则会被 Vue 的重渲染覆盖。
  requestAnimationFrame(() => textareaRef.value?.setCaret(result.cursor))
}

// 内容被外部清空（发送后）时关掉面板，避免它悬在空输入框上。
watch(content, (value) => {
  if (!value) completionContext.value = null
})

function pickAttachment() {
  pickerRef.value?.click()
}

async function uploadFile(file: File) {
  try {
    await artifactUpload.upload(file)
  } catch (error) {
    // 上传失败的可见反馈由 AttachmentPreview 的 error 状态承担，这里只留诊断日志。
    console.warn('[agent-core] attachment upload failed', error)
  }
}

function handlePicked(event: Event) {
  const target = event.target as HTMLInputElement
  const files = Array.from(target.files || [])
  target.value = ''
  for (const file of files) void uploadFile(file)
}

function handleDrop(event: DragEvent) {
  const files = Array.from(event.dataTransfer?.files || [])
  for (const file of files) void uploadFile(file)
}

function handlePastedFiles(files: File[]) {
  for (const file of files) void uploadFile(file)
}

function retryAttachment(artifactId: string) {
  void artifactUpload.retry(artifactId)
}

function submit() {
  if (sendDisabled.value) return
  persistThinkingMode(thinkingMode.value)
  emit('send', {
    content: content.value.trim(),
    thinkingMode: thinkingMode.value,
    attachments: artifactUpload.items.value.map((item) => ({
      artifact_id: item.artifact_id,
      name: item.name,
      mime_type: item.mime_type,
      size: item.size,
    })),
  })
  content.value = ''
  artifactUpload.clear()
}

function stop() {
  if (stopDisabled.value) return
  stopUntil.value = Date.now() + 1000
  emit('stop')
}

function readThinkingMode(): AgentThinkingMode {
  if (typeof window === 'undefined') return 'auto'
  const raw = window.localStorage.getItem('agent-core.thinking-mode') || ''
  return isThinkingMode(raw) ? raw : 'auto'
}

function persistThinkingMode(mode: AgentThinkingMode) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem('agent-core.thinking-mode', mode)
}

function isThinkingMode(value: string): value is AgentThinkingMode {
  return ['auto', 'off', 'low', 'medium', 'high', 'max', 'xhigh'].includes(value)
}

/**
 * 切换思考强度。
 *
 * 立即落盘而不是等提交：档位是用户偏好，改完刷新页面应当保留。
 */
function updateThinkingMode(mode: AgentThinkingMode) {
  thinkingMode.value = mode
  persistThinkingMode(mode)
}
</script>

<style scoped>
.chat-composer {
  display: grid;
  justify-items: center;
  padding: 10px 20px max(14px, env(safe-area-inset-bottom));
  background: var(--agent-bg);
}

.chat-composer__drop {
  position: relative;
  width: min(900px, 100%);
  container-type: inline-size;
  /* 不用 overflow: hidden 裁剪圆角：补全面板要向上溢出输入框，裁剪会把
     面板整个切掉（表现为"面板存在但看不见"）。圆角由 textarea 自身
     的圆角与内层元素共同保证。 */
  border: 1px solid var(--agent-border);
  border-radius: var(--agent-radius-lg);
  background: var(--agent-bg-raised);
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.chat-composer__drop:focus-within {
  border-color: var(--agent-border-strong);
}

.chat-composer__drop.is-disabled {
  opacity: 0.74;
}

.chat-composer__toolbar {
  display: flex;
  gap: 8px;
  align-items: flex-end;
  justify-content: space-between;
  min-height: 34px;
  padding: 0 8px 6px 10px;
}

.chat-composer__left {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
  min-width: 0;
}

.chat-composer__secondary {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  min-width: 0;
  margin-left: auto;
}

.chat-composer__picker {
  display: none;
}

.chat-composer__right {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  flex-shrink: 0;
}

@media (max-width: 560px) {
  .chat-composer {
    padding: 8px 8px max(10px, env(safe-area-inset-bottom));
  }
}

/* 窄容器下保持单行：隐藏次要信息，而不是让工具条换行重叠。
 * 用容器查询而非视口断点，浮窗与移动端共用同一套降级。 */
@container (max-width: 520px) {
  .chat-composer__drop {
    border-radius: var(--agent-radius);
  }

  .chat-composer__toolbar {
    gap: 4px;
    align-items: center;
    padding: 0 6px 6px 8px;
  }

  .chat-composer__secondary {
    margin-left: 0;
  }

  .chat-composer__left {
    flex-wrap: nowrap;
    overflow: hidden;
  }

  .chat-composer__right {
    margin-left: auto;
  }
}
</style>
