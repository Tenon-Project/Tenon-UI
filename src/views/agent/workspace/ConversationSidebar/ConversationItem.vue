<template>
  <li>
    <button
      type="button"
      class="conversation-item"
      :class="{ 'is-active': active, 'is-generating-title': generatingTitle }"
      @click="$emit('select', session.id)"
      @keydown.delete.prevent="handleDeleteKey"
      @keydown.backspace.prevent="handleDeleteKey"
    >
      <v-icon icon="mdi-message-text-outline" size="15" />
      <span class="conversation-item__copy">
        <strong>{{ session.title || t('agent.workspace.sidebar.untitled') }}</strong>
      </span>
      <span class="conversation-item__meta">
        <span v-if="runState?.running" class="conversation-item__run-status" :aria-label="t('agent.workspace.sidebar.running')">
          <v-progress-circular indeterminate size="12" width="2" />
        </span>
        <time v-else-if="displayLabel" class="conversation-item__run-status">{{ displayLabel }}</time>
        <v-btn
          class="conversation-item__delete"
          icon="mdi-delete-outline"
          color="error"
          :title="t('agent.workspace.sidebar.delete')"
          variant="text"
          size="x-small"
          :aria-label="t('agent.workspace.sidebar.delete')"
          @click.stop="$emit('delete', session.id)"
        />
      </span>
    </button>
  </li>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AgentSession, AgentSessionRunState } from '../../types/session.ts'
import { formatAgentRunDuration } from '../../services/runState.ts'

const props = withDefaults(defineProps<{
  session: AgentSession
  runState?: AgentSessionRunState | null
  active?: boolean
  generatingTitle?: boolean
}>(), {
  runState: null,
  active: false,
  generatingTitle: false,
})

const emit = defineEmits<{
  select: [sessionId: string]
  delete: [sessionId: string]
  'update-title': [payload: { sessionId: string; title: string }]
}>()

const { t } = useI18n()

const timeLabel = computed(() => {
  const raw = props.session.updated_at || props.session.created_at
  if (!raw) return ''
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString()
})

const statusLabel = computed(() => {
  if (!props.runState || props.runState.running) return ''
  return formatDurationLabel(props.runState.durationMs)
})

const displayLabel = computed(() => statusLabel.value || timeLabel.value)

function formatDurationLabel(durationMs?: number) {
  return formatAgentRunDuration(durationMs)
}

function handleDeleteKey(event: KeyboardEvent) {
  if (event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) {
    emit('delete', props.session.id)
  }
}
</script>

<style scoped>
.conversation-item {
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr) minmax(54px, auto);
  gap: 8px;
  align-items: center;
  width: 100%;
  min-height: 50px;
  padding: 8px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--agent-muted);
  text-align: left;
  cursor: pointer;
}

.conversation-item:hover,
.conversation-item:focus-visible,
.conversation-item.is-active {
  border-color: var(--agent-border);
  background: var(--agent-bg-raised);
  color: var(--agent-text);
}

.conversation-item__copy {
  display: grid;
  min-width: 0;
}

.conversation-item__copy strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conversation-item__copy strong {
  font-size: 13px;
  font-weight: 650;
}

.conversation-item__meta {
  display: grid;
  grid-template-columns: minmax(0, auto) 26px;
  align-items: center;
  justify-content: end;
  min-width: 0;
  gap: 2px;
}

.conversation-item__run-status {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  min-width: 24px;
  color: var(--agent-muted);
  font-size: 11px;
  line-height: 1;
  white-space: nowrap;
}

.conversation-item__delete {
  opacity: 0;
  transition: opacity 0.15s ease;
}

.conversation-item:hover .conversation-item__delete,
.conversation-item:focus-visible .conversation-item__delete,
.conversation-item__delete:focus-visible {
  opacity: 1;
}
</style>
