<template>
  <article class="timeline-change-summary" :class="{ 'is-expanded': expanded }">
    <button
      type="button"
      class="timeline-change-summary__summary"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <v-icon icon="mdi-pencil-outline" size="16" />
      <strong>{{ summaryLabel }}</strong>
      <v-icon :icon="expanded ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" />
    </button>

    <ul v-if="expanded" class="timeline-change-summary__list">
      <li v-for="item in event.changes" :key="`${item.changeType}:${item.path}`">
        <div class="timeline-change-summary__file">
          <span>{{ changeLabel(item.changeType) }}</span>
          <code>{{ fileName(item.path) }}</code>
          <strong class="is-added">+{{ item.additions || 0 }}</strong>
          <strong class="is-removed">-{{ item.deletions || 0 }}</strong>
        </div>
        <pre v-if="item.diff"><code>{{ item.diff }}</code></pre>
      </li>
    </ul>
  </article>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { FileChangeEvent } from '../../../types/events.ts'

const props = defineProps<{ event: FileChangeEvent }>()
const { t } = useI18n()
const expanded = ref(false)
const summaryLabel = computed(() => {
  const count = props.event.changes.length
  return count > 0
    ? t('agent.workspace.timeline.filesEdited', { count })
    : t('agent.workspace.timeline.editedDone')
})

function changeLabel(type: string) {
  if (type === 'added') return t('agent.workspace.timeline.changeAdded')
  if (type === 'removed') return t('agent.workspace.timeline.changeRemoved')
  return t('agent.workspace.timeline.changeEdited')
}

function fileName(path: string) {
  return String(path || '').split('/').filter(Boolean).pop()
    || path
    || t('agent.workspace.timeline.unnamedFile')
}
</script>

<style scoped>
.timeline-change-summary {
  display: grid;
  gap: 6px;
  width: fit-content;
  max-width: min(680px, 100%);
  color: var(--agent-muted);
}

.timeline-change-summary__summary {
  display: grid;
  grid-template-columns: 20px minmax(0, auto) 18px;
  gap: 7px;
  align-items: center;
  width: fit-content;
  max-width: 100%;
  min-height: 28px;
  padding: 2px 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
}

.timeline-change-summary__summary strong {
  overflow: hidden;
  color: var(--agent-text);
  font-size: 13px;
  font-weight: 800;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.timeline-change-summary__list {
  display: grid;
  gap: 8px;
  width: min(680px, calc(100vw - 48px));
  margin: 0;
  padding: 2px 0 0 28px;
  list-style: none;
}

.timeline-change-summary__list li {
  display: grid;
  gap: 6px;
}

.timeline-change-summary__file {
  display: inline-grid;
  grid-template-columns: auto minmax(0, auto) auto auto;
  gap: 4px;
  align-items: baseline;
  width: fit-content;
  max-width: 100%;
  color: var(--agent-muted);
  font-size: 13px;
}

.timeline-change-summary__file code {
  overflow: hidden;
  color: var(--aui-primary, var(--agent-accent));
  font-family: inherit;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.timeline-change-summary__file strong {
  font-size: 13px;
  font-weight: 800;
}

.timeline-change-summary__file .is-added {
  color: var(--agent-success);
}

.timeline-change-summary__file .is-removed {
  color: var(--agent-error);
}

.timeline-change-summary pre {
  overflow: auto;
  max-height: 280px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--agent-border);
  border-radius: 8px;
  background: var(--agent-pre-bg);
  color: var(--agent-text);
  font-size: 12px;
  line-height: 1.55;
}

@media (max-width: 560px) {
  .timeline-change-summary__file {
    grid-template-columns: auto minmax(0, 1fr) auto auto;
  }
}
</style>
