<template>
  <section class="conversation-content-results">
    <p class="conversation-content-results__heading">{{ t('agent.workspace.sidebar.contentMatches') }}</p>
    <p v-if="loading" class="conversation-content-results__hint">{{ t('agent.workspace.sidebar.searching') }}</p>
    <p v-else-if="!hits?.length" class="conversation-content-results__hint">{{ t('agent.workspace.sidebar.noContentMatches') }}</p>
    <ul v-else class="conversation-content-results__list">
      <li v-for="hit in hits" :key="`${hit.session_id}:${hit.message_id}`">
        <button
          type="button"
          class="conversation-content-results__item"
          :data-test="`content-hit-${hit.session_id}`"
          @click="$emit('select', hit.session_id)"
        >
          <span class="conversation-content-results__session">{{ hit.session_title || t('agent.auditCard.unlinkedSession') }}</span>
          <span class="conversation-content-results__snippet">{{ hit.snippet }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { AgentSearchHit } from '../../types/api.ts'

defineProps<{
  hits?: AgentSearchHit[]
  /** 内容搜索请求进行中。 */
  loading?: boolean
}>()

defineEmits<{ select: [sessionId: string] }>()

const { t } = useI18n()
</script>

<style scoped>
.conversation-content-results {
  display: grid;
  gap: 6px;
  padding: 4px 0 8px;
}

.conversation-content-results__heading {
  margin: 0;
  color: var(--agent-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.conversation-content-results__hint {
  margin: 0;
  color: var(--agent-muted);
  font-size: 12px;
}

.conversation-content-results__list {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.conversation-content-results__item {
  display: grid;
  gap: 2px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--agent-radius);
  background: transparent;
  color: var(--agent-text);
  cursor: pointer;
  text-align: left;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.conversation-content-results__item:hover,
.conversation-content-results__item:focus-visible {
  background: var(--agent-bg-subtle);
}

.conversation-content-results__session {
  overflow: hidden;
  color: var(--agent-text);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conversation-content-results__snippet {
  display: -webkit-box;
  overflow: hidden;
  color: var(--agent-muted);
  font-size: 12px;
  line-height: 1.5;
  word-break: break-word;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
</style>
