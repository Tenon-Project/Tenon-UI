<template>
  <article class="timeline-thinking-process" :class="{ 'is-expanded': expanded }">
    <button
      type="button"
      class="timeline-thinking-process__summary"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <v-icon icon="mdi-brain" size="16" />
      <strong>{{ t('agent.workspace.timeline.thinkingProcess') }}</strong>
      <span>{{ durationLabel }}</span>
      <v-icon :icon="expanded ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="15" />
    </button>

    <div class="agent-collapse" :class="{ 'is-open': expanded }">
      <div>
        <div class="timeline-thinking-process__body">
          <pre>{{ event.content }}</pre>
        </div>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AssistantThinkingEvent } from '../../../types/events.ts'

const props = defineProps<{ event: AssistantThinkingEvent }>()
const { t } = useI18n()
const expanded = ref(props.event.isStreaming)

// 思考过程流式输出时展开，完成后自动折叠
watch(() => props.event.isStreaming, (streaming, wasStreaming) => {
  if (wasStreaming && !streaming) {
    expanded.value = false
  }
})

const durationLabel = computed(() => {
  const ms = props.event.durationMs || 0
  if (ms <= 0) return props.event.isStreaming ? t('agent.workspace.timeline.durationOngoing') : ''
  const seconds = Math.max(1, Math.round(ms / 1000))
  if (seconds < 60) return t('agent.workspace.timeline.durationSeconds', { count: seconds })
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return t('agent.workspace.timeline.durationMinutes', { minutes, seconds: rest })
})
</script>

<style scoped>
.timeline-thinking-process {
  display: grid;
  gap: 8px;
  max-width: min(760px, 100%);
  color: var(--agent-muted);
}

.timeline-thinking-process__summary {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  width: fit-content;
  max-width: 100%;
  min-height: 26px;
  padding: 0 6px 0 0;
  border: 0;
  border-radius: var(--agent-radius);
  background: transparent;
  color: inherit;
  font-size: 13px;
  text-align: left;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.timeline-thinking-process__summary:hover {
  color: var(--agent-text-muted);
}

.timeline-thinking-process__summary strong {
  color: var(--agent-muted);
  font-size: 13px;
  font-weight: 500;
}

.timeline-thinking-process__summary span {
  color: var(--agent-muted);
  font-size: 12px;
}

.timeline-thinking-process__body {
  max-width: min(760px, calc(100vw - 48px));
  padding-left: 14px;
  border-left: 1px solid var(--agent-border);
}

.timeline-thinking-process pre {
  max-height: 220px;
  margin: 0;
  overflow: auto;
  color: var(--agent-muted);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
}
</style>
