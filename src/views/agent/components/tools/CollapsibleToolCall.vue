<template>
  <section class="tool-execution" :class="[`is-${tool.status}`, { 'is-expanded': expanded }]">
    <button
      type="button"
      class="tool-execution__summary"
      :aria-expanded="expanded"
      :aria-controls="detailsId"
      @click="expanded = !expanded"
    >
      <span class="tool-execution__icon">
        <v-icon :icon="statusIcon" size="16" />
      </span>

      <span class="tool-execution__copy">
        <strong>{{ displayTitle }}</strong>
        <code>{{ tool.name }}</code>
      </span>

      <span class="tool-execution__meta">
        <span>{{ statusLabel }}</span>
        <time v-if="tool.duration">{{ tool.duration }}</time>
      </span>

      <v-icon
        class="tool-execution__chevron"
        :icon="expanded ? 'mdi-chevron-up' : 'mdi-chevron-down'"
        size="18"
      />
    </button>

    <div v-if="expanded" :id="detailsId" class="tool-execution__details">
      <ToolCallRenderer :call="call" :index="index" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ToolCallRenderer from './ToolCallRenderer.vue'
import { normalizeToolCall } from './toolCardUtils.ts'

const props = withDefaults(defineProps<{
  call: Record<string, any>
  index?: number
}>(), {
  index: 0,
})

const { t, te } = useI18n()
const expanded = ref(false)
const tool = computed(() => normalizeToolCall(props.call, props.index))
const detailsId = computed(() => `tool-execution-${tool.value.callId.replace(/[^a-zA-Z0-9_-]/g, '-')}`)
const displayTitle = computed(() => {
  const key = `agent.tool.${tool.value.key}`
  return te(key) ? t(key) : tool.value.title
})

const statusLabel = computed(() => {
  const labels: Record<string, string> = {
    idle: t('agent.status.idle'),
    running: t('agent.status.running'),
    completed: t('agent.status.completed'),
    failed: t('agent.status.failed'),
    waiting_approval: t('agent.status.pending'),
  }
  return labels[tool.value.status] || t('agent.status.completed')
})

const statusIcon = computed(() => {
  if (tool.value.status === 'running') return 'mdi-loading'
  if (tool.value.status === 'failed') return 'mdi-alert-circle-outline'
  if (tool.value.status === 'waiting_approval') return 'mdi-clock-outline'
  return 'mdi-console-line'
})
</script>

<style scoped>
.tool-execution {
  min-width: 0;
  border: 1px solid var(--agent-border, rgba(var(--v-theme-on-surface), 0.08));
  border-radius: 8px;
  background: var(--agent-panel, rgba(var(--v-theme-surface-variant), 0.12));
  color: var(--agent-muted, rgba(var(--v-theme-on-surface), 0.66));
  overflow: hidden;
}

.tool-execution__summary {
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr) auto 18px;
  gap: 8px;
  align-items: center;
  width: 100%;
  min-height: 38px;
  padding: 6px 10px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.tool-execution__summary:hover,
.tool-execution__summary:focus-visible {
  color: rgb(var(--v-theme-on-surface));
}

.tool-execution__summary:focus-visible {
  outline: 2px solid rgba(var(--v-theme-primary), 0.38);
  outline-offset: -2px;
  border-radius: 8px;
}

.tool-execution__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: rgba(var(--v-theme-on-surface), 0.48);
}

.tool-execution.is-running .tool-execution__icon {
  color: rgb(var(--v-theme-primary));
}

.tool-execution.is-running .tool-execution__icon :deep(.v-icon) {
  animation: tool-execution-spin 0.9s linear infinite;
}

.tool-execution.is-failed .tool-execution__icon,
.tool-execution.is-failed .tool-execution__meta {
  color: rgb(var(--v-theme-error));
}

.tool-execution__copy {
  display: flex;
  gap: 6px;
  align-items: baseline;
  min-width: 0;
  overflow: hidden;
}

.tool-execution__copy strong,
.tool-execution__copy code {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tool-execution__copy strong {
  color: currentColor;
  font-size: 13px;
  font-weight: 500;
}

.tool-execution__copy code {
  color: rgba(var(--v-theme-on-surface), 0.42);
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 11px;
}

.tool-execution__meta {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  color: rgba(var(--v-theme-on-surface), 0.46);
  font-size: 11px;
  white-space: nowrap;
}

.tool-execution__chevron {
  color: rgba(var(--v-theme-on-surface), 0.4);
}

.tool-execution__details {
  padding: 0;
  border-top: 1px solid var(--agent-border, rgba(var(--v-theme-on-surface), 0.08));
  background: var(--agent-bg-raised, rgb(var(--v-theme-surface)));
}

@keyframes tool-execution-spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 640px) {
  .tool-execution__summary {
    grid-template-columns: 20px minmax(0, 1fr) 18px;
  }

  .tool-execution__copy code,
  .tool-execution__meta {
    display: none;
  }

  .tool-execution__details {
    padding-left: 0;
  }
}
</style>
