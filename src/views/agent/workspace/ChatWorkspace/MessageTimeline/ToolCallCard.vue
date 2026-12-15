<template>
  <section
    class="timeline-tool-card"
    :class="[`is-${tool.status}`, { 'is-expanded': expanded, 'is-task': isTaskTool }]"
  >
    <button
      type="button"
      class="timeline-tool-card__summary"
      :aria-expanded="expanded"
      :aria-controls="detailsId"
      :disabled="!hasDetails"
      @click="expanded = !expanded"
    >
      <v-icon :icon="summaryIcon" size="16" />
      <span class="timeline-tool-card__text">
        <strong>{{ actionLabel }}</strong>
        <span>{{ summaryText }}</span>
      </span>
      <span v-if="metaText" class="timeline-tool-card__meta">{{ metaText }}</span>
      <v-icon
        v-if="hasDetails"
        :icon="expanded ? 'mdi-chevron-up' : 'mdi-chevron-down'"
        size="16"
      />
    </button>

    <div class="agent-collapse" :class="{ 'is-open': expanded && hasDetails }">
      <div>
        <div v-if="mounted" :id="detailsId" class="timeline-tool-card__details">
          <section v-if="promptText" class="timeline-tool-card__prompt">
            <strong>{{ t('agent.workspace.timeline.prompt') }}</strong>
            <pre>{{ promptText }}</pre>
          </section>
          <ul v-if="detailItems.length" class="timeline-tool-card__items">
            <li v-for="item in detailItems" :key="item">{{ item }}</li>
          </ul>
          <ToolCallRenderer
            v-if="showRenderer"
            :call="rendererCall"
            :index="index"
            @action="handleToolAction"
          />
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ToolCallEvent, ToolCardAction, ToolCardActionEvent } from '../../../types/events.ts'
import ToolCallRenderer from '../../../components/tools/ToolCallRenderer.vue'
import { isRecord, normalizeToolCall } from '../../../components/tools/toolCardUtils.ts'

const props = withDefaults(defineProps<{
  event: ToolCallEvent
  index?: number
}>(), {
  index: 0,
})
const emit = defineEmits<{
  'tool-action': [payload: ToolCardActionEvent]
}>()

const { t } = useI18n()
const expanded = ref(props.event.status === 'running' || props.event.status === 'waiting_approval')
// 详情首次展开后再保持挂载：既让折叠动画有内容可过渡，
// 又避免历史消息默认就加载重型工具卡片组件。
const mounted = ref(expanded.value)
const rendererCall = computed(() => ({
  id: props.event.eventId,
  call_id: props.event.toolCallId,
  tool_call_id: props.event.toolCallId,
  tool_name: props.event.toolName,
  source_plugin_id: props.event.sourcePluginId || 'agent-ops-module',
  args: props.event.args,
  status: props.event.status,
  metadata: {
    args: props.event.args,
    result: props.event.result,
    error: props.event.error,
    risk_level: props.event.riskLevel,
    source_plugin_id: props.event.sourcePluginId || 'agent-ops-module',
    display: props.event.display,
  },
}))
const tool = computed(() => normalizeToolCall(rendererCall.value, props.index))
const detailsId = computed(() => `agent-tool-${tool.value.callId.replace(/[^a-zA-Z0-9_-]/g, '-')}`)
const isTaskTool = computed(() => tool.value.key === 'task')
const display = computed(() => isRecord(tool.value.metadata.display) ? tool.value.metadata.display : {})
const taskArgs = computed(() => {
  const args = tool.value.args
  return isRecord(args.args) ? args.args : args
})
const result = computed(() => tool.value.resultRecord)
const promptText = computed(() => firstText(
  taskArgs.value.prompt,
  taskArgs.value.instructions,
  display.value.prompt,
  result.value.prompt,
))
const descriptionText = computed(() => firstText(
  result.value.description,
  result.value.title,
  taskArgs.value.description,
  display.value.description,
  tool.value.summary,
  tool.value.title,
))
const subagentType = computed(() => firstText(result.value.subagent_type, taskArgs.value.subagent_type, display.value.agent_type))
const actionLabel = computed(() => {
  if (isTaskTool.value) return subagentLabel(subagentType.value)
  if (tool.value.status === 'completed' && commandText.value) return t('agent.workspace.timeline.ran')
  return String(display.value.timeline_label || display.value.actionLabel || tool.value.title || tool.value.name)
})
const commandText = computed(() => firstText(
  taskArgs.value.command,
  taskArgs.value.shell,
  taskArgs.value.cmd,
  result.value.command,
  result.value.shell,
))
const summaryText = computed(() => {
  if (isTaskTool.value) return descriptionText.value || t('agent.workspace.timeline.subagent')
  if (commandText.value) return commandText.value
  if (tool.value.summary) return tool.value.summary
  return descriptionText.value || tool.value.name
})
const metaText = computed(() => {
  if (tool.value.status === 'failed') return t('agent.workspace.timeline.failedLabel')
  if (tool.value.status === 'waiting_approval') return t('agent.workspace.timeline.waitingApproval')
  if (tool.value.status === 'running') return ''
  return tool.value.duration ? t('agent.workspace.timeline.durationElapsed', { duration: tool.value.duration }) : ''
})
const detailItems = computed(() => normalizeDetailItems(
  display.value.items ?? display.value.operations ?? result.value.operations,
))
const hasDetails = computed(() => Boolean(promptText.value || detailItems.value.length || showRenderer.value))
const showRenderer = computed(() => {
  if (isTaskTool.value && !tool.value.error) return false
  return !detailItems.value.length || tool.value.error || !promptText.value
})
const summaryIcon = computed(() => {
  if (props.event.status === 'running') return 'mdi-loading'
  if (props.event.status === 'failed') return 'mdi-alert-circle-outline'
  if (props.event.status === 'waiting_approval') return 'mdi-shield-alert-outline'
  if (isTaskTool.value) return 'mdi-magnify'
  if (commandText.value) return 'mdi-console-line'
  return tool.value.icon || 'mdi-wrench-outline'
})

watch(() => props.event.status, (status) => {
  if (status === 'running' || status === 'waiting_approval') expanded.value = true
})

watch(expanded, (isExpanded) => {
  if (isExpanded) mounted.value = true
})

function firstText(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

function subagentLabel(value: string) {
  const normalized = value.trim().toLowerCase()
  if (normalized === 'diagnose') return 'Explore'
  if (normalized === 'monitor') return 'Explore'
  if (normalized === 'scout') return 'Explore'
  return value || t('agent.workspace.timeline.subagent')
}

function normalizeDetailItems(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (typeof item === 'string' && item.trim()) return [item.trim()]
    if (!isRecord(item)) return []
    const verb = firstText(item.verb, item.action, item.type)
    const target = firstText(item.target, item.path, item.file, item.query, item.label, item.name)
    const text = firstText(item.text, item.summary, item.description)
    return [text || [verb, target].filter(Boolean).join(' ')].filter(Boolean)
  })
}

function handleToolAction(action: Record<string, any>) {
  // 卡片动作必须带 `type` 才能被路由层识别；缺失时显式兜底而不是透传半成品。
  emit('tool-action', {
    event: props.event,
    action: { type: 'unknown', ...(action || {}) } as ToolCardAction,
  })
}
</script>

<style scoped>
.timeline-tool-card {
  min-width: 0;
  color: var(--agent-muted);
}

.timeline-tool-card__summary {
  display: grid;
  grid-template-columns: 18px minmax(0, auto) minmax(0, 1fr) 16px;
  gap: 8px;
  align-items: center;
  width: 100%;
  max-width: 100%;
  min-height: 30px;
  padding: 4px 8px;
  margin-left: -8px;
  border: 0;
  border-radius: var(--agent-radius);
  background: transparent;
  color: inherit;
  text-align: left;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.timeline-tool-card__summary:not(:disabled):hover,
.timeline-tool-card__summary:focus-visible {
  background: var(--agent-bg-subtle);
}

.timeline-tool-card__summary:disabled {
  cursor: default;
}

.timeline-tool-card__text {
  display: inline-flex;
  gap: 8px;
  align-items: baseline;
  min-width: 0;
}

.timeline-tool-card__text strong,
.timeline-tool-card__text span,
.timeline-tool-card__meta {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.timeline-tool-card__text strong {
  color: var(--agent-text);
  font-size: 13px;
  font-weight: 500;
}

.timeline-tool-card__text span,
.timeline-tool-card__meta {
  color: var(--agent-muted);
  font-size: 13px;
  font-weight: 400;
}

.timeline-tool-card__details {
  display: grid;
  gap: 8px;
  max-width: min(720px, 100%);
  margin: 2px 0 4px 18px;
  padding-left: 14px;
  border-left: 1px solid var(--agent-border);
}

.timeline-tool-card__prompt {
  display: grid;
  gap: 6px;
  max-height: min(32vh, 260px);
  overflow: auto;
  padding: 10px 12px;
  border-radius: var(--agent-radius);
  background: var(--agent-bg-subtle);
}

.timeline-tool-card__prompt strong {
  color: var(--agent-muted);
  font-size: 11px;
  font-weight: 500;
}

.timeline-tool-card__prompt pre {
  margin: 0;
  color: var(--agent-text);
  font-family: inherit;
  font-size: 13px;
  font-weight: 400;
  line-height: 1.7;
  white-space: pre-wrap;
}

.timeline-tool-card__items {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  color: var(--agent-muted);
  font-size: 13px;
  list-style: none;
}

.timeline-tool-card.is-running .timeline-tool-card__summary > :deep(.v-icon:first-child) {
  color: var(--agent-accent);
  animation: tool-spin 0.9s linear infinite;
}

.timeline-tool-card.is-failed .timeline-tool-card__summary > :deep(.v-icon:first-child) {
  color: var(--agent-error);
}

.timeline-tool-card.is-failed .timeline-tool-card__meta {
  color: var(--agent-error);
}

@keyframes tool-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .timeline-tool-card.is-running .timeline-tool-card__summary > :deep(.v-icon:first-child) {
    animation: none;
  }
}

@media (max-width: 560px) {
  .timeline-tool-card__summary {
    grid-template-columns: 18px minmax(0, 1fr) 16px;
  }

  .timeline-tool-card__meta {
    display: none;
  }

  .timeline-tool-card__text {
    display: grid;
    gap: 1px;
  }

  .timeline-tool-card__details {
    margin-left: 12px;
  }
}
</style>
