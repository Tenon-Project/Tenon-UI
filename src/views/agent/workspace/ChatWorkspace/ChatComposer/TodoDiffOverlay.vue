<template>
  <div v-if="insight" class="todo-diff-overlay">
    <v-menu
      v-model="expanded"
      location="top center"
      content-class="todo-diff-overlay-menu"
      :close-on-content-click="false"
      z-index="3600"
    >
      <template #activator="{ props: menuProps }">
        <button
          v-bind="menuProps"
          type="button"
          class="todo-diff-overlay__pill"
          data-test="todo-diff-trigger"
          :aria-expanded="expanded"
        >
          <span v-if="insight.totalSteps" class="todo-diff-overlay__dot" />
          <strong v-if="insight.totalSteps">{{ t('agent.workspace.timeline.todoProgress', { current: insight.activeStep, total: insight.totalSteps }) }}</strong>
          <span v-if="insight.totalSteps && insight.fileCount">·</span>
          <span v-if="insight.fileCount">{{ t('agent.workspace.timeline.filesChanged', { count: insight.fileCount }) }}</span>
          <span v-if="insight.additions" class="is-added">+{{ insight.additions }}</span>
          <span v-if="insight.deletions" class="is-removed">-{{ insight.deletions }}</span>
        </button>
      </template>

      <div class="todo-diff-overlay__menu" data-test="todo-diff-menu">
        <ul v-if="insight.todos.length" class="todo-diff-overlay__todos">
          <li
            v-for="(todo, index) in insight.todos"
            :key="`${index}:${todo.text}`"
            class="todo-diff-overlay__todo"
            :class="{ 'is-done': todo.done }"
            :data-test="`todo-diff-item-${index}`"
          >
            <span class="todo-diff-overlay__todo-icon">
              <v-icon :icon="todo.done ? 'mdi-check' : 'mdi-circle-outline'" size="22" />
            </span>
            <span>{{ todo.text }}</span>
          </li>
        </ul>

        <button
          v-if="insight.combinedDiff"
          type="button"
          class="todo-diff-overlay__diff-toggle"
          data-test="todo-diff-toggle"
          @click="showDiff = !showDiff"
        >
          {{ t('agent.workspace.timeline.combinedDiff') }}
          <v-icon :icon="showDiff ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="15" />
        </button>
        <pre v-if="showDiff && insight.combinedDiff" class="todo-diff-overlay__diff">{{ insight.combinedDiff }}</pre>
      </div>
    </v-menu>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AgentEvent } from '../../../types/events.ts'
import { buildComposerInsight } from '../../../services/composerInsights.ts'

const props = withDefaults(defineProps<{
  events?: AgentEvent[]
}>(), {
  events: () => [],
})

const { t } = useI18n()
const expanded = ref(false)
const showDiff = ref(false)
const insight = computed(() => buildComposerInsight(props.events))

watch(insight, (value) => {
  if (!value) {
    expanded.value = false
    showDiff.value = false
  }
})
</script>

<style scoped>
.todo-diff-overlay {
  display: flex;
  justify-content: center;
  min-height: 28px;
  margin-bottom: 4px;
}

.todo-diff-overlay__pill {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  max-width: min(620px, 100%);
  min-height: 28px;
  padding: 4px 13px;
  border: 1px solid var(--agent-border);
  border-radius: 999px;
  background: var(--agent-bg-raised);
  color: var(--agent-muted);
  box-shadow: 0 6px 18px rgba(24, 24, 27, 0.08);
  font-size: 13px;
}

.todo-diff-overlay__pill strong {
  color: var(--agent-muted);
  font-weight: 700;
}

.todo-diff-overlay__dot {
  width: 9px;
  height: 9px;
  border: 2px solid rgba(74, 122, 199, 0.22);
  border-radius: 999px;
  background: #fff;
}

.todo-diff-overlay__menu {
  display: grid;
  gap: 0;
  width: min(520px, calc(100vw - 32px));
  max-height: min(460px, calc(100vh - 140px));
  overflow: auto;
  padding: 0;
  border: 1px solid var(--agent-border, rgba(var(--v-theme-on-surface), 0.12));
  border-radius: 16px;
  background: var(--agent-bg-raised, rgb(var(--v-theme-surface)));
  box-shadow: 0 16px 36px rgba(0, 0, 0, 0.16);
}

.todo-diff-overlay__todos {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.todo-diff-overlay__todo {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  gap: 18px;
  align-items: center;
  min-height: 86px;
  padding: 18px 30px;
  border-bottom: 1px solid var(--agent-border, rgba(var(--v-theme-on-surface), 0.12));
  color: var(--agent-text, rgb(var(--v-theme-on-surface)));
  font-size: 20px;
  font-weight: 650;
  line-height: 1.35;
}

.todo-diff-overlay__todo-icon {
  display: inline-grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border: 2px solid rgba(122, 134, 153, 0.72);
  border-radius: 999px;
  color: transparent;
}

.todo-diff-overlay__todo.is-done .todo-diff-overlay__todo-icon {
  border-color: #2f6de8;
  background: #2f6de8;
  color: #ffffff;
}

.todo-diff-overlay__diff-toggle {
  display: inline-flex;
  gap: 10px;
  align-items: center;
  justify-content: center;
  min-height: 66px;
  width: 100%;
  padding: 0 24px;
  border: 0;
  background: transparent;
  color: var(--agent-accent);
  font-size: 19px;
  font-weight: 750;
}

.todo-diff-overlay__diff {
  max-height: 240px;
  margin: 0;
  overflow: auto;
  padding: 9px 10px;
  border: 1px solid var(--agent-border, rgba(var(--v-theme-on-surface), 0.12));
  border-radius: 8px;
  background: var(--agent-pre-bg, rgba(var(--v-theme-on-surface), 0.04));
  color: var(--agent-text, rgb(var(--v-theme-on-surface)));
  font-size: 12px;
  line-height: 1.5;
  white-space: pre;
}

:global(.todo-diff-overlay-menu) {
  overflow: visible !important;
}

.is-added {
  color: var(--agent-success);
  font-weight: 700;
}

.is-removed {
  color: var(--agent-error);
  font-weight: 700;
}
</style>
