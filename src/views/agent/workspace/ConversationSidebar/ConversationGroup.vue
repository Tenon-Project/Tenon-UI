<template>
  <section class="conversation-group">
    <h3>{{ title }}</h3>
    <ul>
      <ConversationItem
        v-for="session in sessions"
        :key="session.id"
        :session="session"
        :active="session.id === activeSessionId"
        :run-state="runStateBySession[session.id]"
        @select="$emit('select', $event)"
        @delete="$emit('delete', $event)"
        @update-title="$emit('update-title', $event)"
      />
    </ul>
  </section>
</template>

<script setup lang="ts">
import type { AgentSession, AgentSessionRunState } from '../../types/session.ts'
import ConversationItem from './ConversationItem.vue'

defineProps<{
  title: string
  sessions: AgentSession[]
  runStateBySession: Record<string, AgentSessionRunState>
  activeSessionId?: string | null
}>()

defineEmits<{
  select: [sessionId: string]
  delete: [sessionId: string]
  'update-title': [payload: { sessionId: string; title: string }]
}>()
</script>

<style scoped>
.conversation-group {
  display: grid;
  gap: 6px;
}

.conversation-group h3 {
  margin: 12px 8px 2px;
  color: var(--agent-muted);
  font-size: 11px;
  font-weight: 700;
}

.conversation-group ul {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
