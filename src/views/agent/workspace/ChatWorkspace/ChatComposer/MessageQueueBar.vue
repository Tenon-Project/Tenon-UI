<template>
  <section class="message-queue-bar" :aria-label="t('agent.workspace.composer.queueTitle')">
    <div class="message-queue-bar__summary">
      <v-icon icon="mdi-format-list-bulleted" size="13" />
      <span>{{ t('agent.workspace.composer.queueTitle') }}</span>
      <strong>{{ items.length }}</strong>
    </div>
    <ol class="message-queue-bar__list">
      <li
        v-for="(item, index) in items"
        :key="item.id"
        class="message-queue-bar__item"
        draggable="true"
        @dragstart="startDrag(item.id)"
        @dragover.prevent
        @drop.prevent="dropOn(index)"
      >
        <button
          type="button"
          class="message-queue-bar__handle"
          :aria-label="t('agent.workspace.composer.dragToReorder')"
          :title="t('agent.workspace.composer.dragToReorder')"
        >
          <v-icon icon="mdi-drag-vertical" size="14" />
        </button>
        <button
          type="button"
          class="message-queue-bar__content"
          :title="busy ? t('agent.workspace.composer.sendNext') : t('agent.workspace.composer.sendNow')"
          @click="$emit('send-now', item.id)"
        >
          {{ item.content || t('agent.workspace.composer.queueAttachmentMessage') }}
        </button>
        <button
          type="button"
          class="message-queue-bar__icon"
          :aria-label="busy ? t('agent.workspace.composer.sendNext') : t('agent.workspace.composer.sendNow')"
          :title="busy ? t('agent.workspace.composer.sendNext') : t('agent.workspace.composer.sendNow')"
          @click="$emit('send-now', item.id)"
        >
          <v-icon icon="mdi-subdirectory-arrow-left" size="14" />
        </button>
        <button
          type="button"
          class="message-queue-bar__icon"
          :aria-label="t('agent.workspace.composer.removeFromQueue')"
          :title="t('agent.workspace.composer.removeFromQueue')"
          @click="$emit('remove', item.id)"
        >
          <v-icon icon="mdi-trash-can-outline" size="14" />
        </button>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AgentQueuedMessage } from '../../../types/session.ts'

withDefaults(defineProps<{
  items?: AgentQueuedMessage[]
  busy?: boolean
}>(), {
  items: () => [],
  busy: false,
})

const emit = defineEmits<{
  'send-now': [id: string]
  remove: [id: string]
  move: [payload: { id: string; targetIndex: number }]
}>()

const { t } = useI18n()
const draggingId = ref('')

function startDrag(id: string) {
  draggingId.value = id
}

function dropOn(targetIndex: number) {
  if (!draggingId.value) return
  emit('move', { id: draggingId.value, targetIndex })
  draggingId.value = ''
}
</script>

<style scoped>
.message-queue-bar {
  display: grid;
  gap: 6px;
  width: min(900px, 100%);
  margin-bottom: 6px;
  color: var(--agent-muted);
  font-size: 12px;
}

.message-queue-bar__summary {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  min-width: 0;
}

.message-queue-bar__summary strong {
  color: var(--agent-text);
  font-weight: 600;
}

.message-queue-bar__list {
  display: grid;
  gap: 3px;
  padding: 0;
  margin: 0;
  list-style: none;
}

.message-queue-bar__item {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr) 22px 22px;
  gap: 2px;
  align-items: center;
  min-height: 28px;
  padding: 2px 4px;
  border-radius: 6px;
  background: var(--agent-bg-subtle);
}

.message-queue-bar__handle,
.message-queue-bar__icon,
.message-queue-bar__content {
  border: 0;
  background: transparent;
  color: inherit;
}

.message-queue-bar__handle,
.message-queue-bar__icon {
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border-radius: 4px;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.message-queue-bar__handle:hover,
.message-queue-bar__icon:hover {
  background: var(--agent-panel);
  color: var(--agent-text);
}

.message-queue-bar__handle {
  cursor: grab;
}

.message-queue-bar__content {
  min-width: 0;
  overflow: hidden;
  padding: 0;
  color: var(--agent-text);
  font: inherit;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
