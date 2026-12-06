<template>
  <article class="agent-task-card" :class="[`is-${model.shell.status}`]">
    <header class="agent-task-card__header">
      <span class="agent-task-card__icon">
        <v-icon :icon="model.shell.icon" />
      </span>

      <span class="agent-task-card__title">
        <strong>{{ model.shell.title }}</strong>
        <code>{{ model.shell.name }}</code>
      </span>

      <span class="agent-task-card__badges">
        <span class="agent-task-card__status">
          <v-icon :icon="model.shell.status === 'running' ? 'mdi-loading' : model.shell.status === 'failed' ? 'mdi-close-circle-outline' : 'mdi-check-circle-outline'" size="17" />
          {{ t(model.shell.statusLabel) }}
        </span>
        <span class="agent-task-card__agent">{{ model.agentType }}</span>
      </span>
    </header>

    <section class="agent-task-card__body">
      <div class="agent-task-card__description">
        <v-icon icon="mdi-text-box-search-outline" />
        <strong>{{ model.description }}</strong>
      </div>

      <ol class="agent-task-card__steps">
        <li
          v-for="step in model.steps"
          :key="step.title"
          class="agent-task-card__step"
          :class="`is-${step.status}`"
        >
          <span>
            <v-icon :icon="step.icon" />
          </span>
          <div>
            <strong>{{ step.title }}</strong>
            <small>{{ t(step.label) }}</small>
          </div>
        </li>
      </ol>

      <div class="agent-task-card__progress" role="progressbar" :aria-valuenow="model.progress" aria-valuemin="0" aria-valuemax="100">
        <div>
          <span>{{ t('agent.workspace.timeline.todoProgress', { current: model.progress, total: 100 }) }}</span>
          <strong>{{ model.progressText }}</strong>
        </div>
        <i><b :style="{ width: model.progressText }" /></i>
      </div>

      <div v-if="model.error" class="agent-task-card__error">
        <v-icon icon="mdi-alert-circle-outline" />
        <span>{{ model.error }}</span>
      </div>

      <dl class="agent-task-card__meta">
        <div>
          <dt>{{ t('agent.workspace.contextPanel.task') }}</dt>
          <dd>{{ model.taskId }}</dd>
        </div>
        <div>
          <dt>{{ t('agent.workspace.timeline.ran') }}</dt>
          <dd>{{ model.runtime }}</dd>
        </div>
      </dl>
    </section>

    <footer class="agent-task-card__actions">
      <button class="agent-task-card__details" type="button" @click="emitAction('open-agent-task', model.primaryAction, { taskId: model.rawTaskId })">
        {{ model.primaryAction }}
        <v-icon icon="mdi-arrow-right" size="17" />
      </button>
      <button class="agent-task-card__stop" type="button" @click="emitAction(model.dangerActionType, model.dangerAction, { taskId: model.rawTaskId })">
        <v-icon :icon="model.dangerActionType === 'stop-task' ? 'mdi-stop-circle-outline' : 'mdi-delete-outline'" size="17" />
        {{ model.dangerAction }}
      </button>
    </footer>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { buildTaskToolCardModel } from './taskToolCard.ts'

type ToolCardData = Record<string, any>

const { t } = useI18n()
const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildTaskToolCardModel(props.tool))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', {
    type,
    label,
    tool: props.tool,
    data,
  })
}
</script>

<style scoped>
.agent-task-card {
  --task-accent: #2563eb;
  --task-accent-soft: rgba(37, 99, 235, 0.1);
  --task-accent-border: rgba(37, 99, 235, 0.36);
  --task-agent: #7c3aed;

  container-type: inline-size;
  width: 100%;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--task-accent-border);
  border-radius: 18px;
  background:
    radial-gradient(circle at 12% 0%, var(--task-accent-soft), transparent 34%),
    linear-gradient(180deg, rgba(var(--v-theme-surface), 0.98), rgba(var(--v-theme-surface), 0.92));
  color: rgb(var(--v-theme-on-surface));
  box-shadow: 0 16px 44px rgba(15, 23, 42, 0.12);
}

.agent-task-card.is-failed {
  --task-accent: #ef4444;
  --task-accent-soft: rgba(239, 68, 68, 0.1);
  --task-accent-border: rgba(239, 68, 68, 0.48);
}

.agent-task-card__header {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) auto;
  gap: 18px;
  align-items: center;
  padding: 22px 22px 18px;
}

.agent-task-card__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.13);
  border-radius: 16px;
  background: var(--task-accent-soft);
  color: var(--task-accent);
}

.agent-task-card__icon :deep(.v-icon) {
  font-size: 34px;
}

.agent-task-card__title {
  display: grid;
  min-width: 0;
  gap: 5px;
}

.agent-task-card__title strong,
.agent-task-card__title code,
.agent-task-card__description strong,
.agent-task-card__meta dd {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-task-card__title strong {
  color: rgb(var(--v-theme-on-surface));
  font-size: 22px;
  font-weight: 900;
  line-height: 1.25;
  letter-spacing: 0;
}

.agent-task-card__title code {
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 15px;
}

.agent-task-card__badges {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  white-space: nowrap;
}

.agent-task-card__status,
.agent-task-card__agent {
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 900;
}

.agent-task-card__status {
  gap: 6px;
  padding: 0 13px;
  border: 1px solid var(--task-accent-border);
  color: var(--task-accent);
  background: var(--task-accent-soft);
}

.agent-task-card.is-running .agent-task-card__status :deep(.v-icon),
.agent-task-card__step.is-running :deep(.v-icon) {
  animation: agent-task-spin 0.9s linear infinite;
}

.agent-task-card__agent {
  padding: 0 12px;
  border: 1px solid rgba(124, 58, 237, 0.32);
  color: var(--task-agent);
  background: rgba(124, 58, 237, 0.1);
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
}

.agent-task-card__body {
  display: grid;
  gap: 16px;
  padding: 0 22px 18px;
}

.agent-task-card__description {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
  min-height: 56px;
  padding: 0 16px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.035);
}

.agent-task-card__description :deep(.v-icon) {
  color: var(--task-accent);
  font-size: 23px;
}

.agent-task-card__description strong {
  color: rgb(var(--v-theme-on-surface));
  font-size: 18px;
  font-weight: 900;
}

.agent-task-card__steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.agent-task-card__step {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 70px;
  padding: 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 8px;
  background: rgba(var(--v-theme-surface), 0.42);
}

.agent-task-card__step > span {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  color: rgba(var(--v-theme-on-surface), 0.44);
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.agent-task-card__step.is-completed > span {
  color: #16a34a;
  background: rgba(22, 163, 74, 0.1);
}

.agent-task-card__step.is-running > span {
  color: var(--task-accent);
  background: var(--task-accent-soft);
}

.agent-task-card__step.is-failed > span {
  color: #ef4444;
  background: rgba(239, 68, 68, 0.1);
}

.agent-task-card__step div {
  display: grid;
  min-width: 0;
  gap: 4px;
}

.agent-task-card__step strong,
.agent-task-card__step small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-task-card__step strong {
  color: rgb(var(--v-theme-on-surface));
  font-size: 15px;
  font-weight: 900;
}

.agent-task-card__step small {
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 12px;
  font-weight: 800;
}

.agent-task-card__progress {
  display: grid;
  gap: 9px;
}

.agent-task-card__progress div,
.agent-task-card__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.agent-task-card__progress span,
.agent-task-card__meta dt {
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 13px;
  font-weight: 900;
}

.agent-task-card__progress strong {
  color: var(--task-accent);
  font-size: 14px;
  font-weight: 900;
}

.agent-task-card__progress i {
  overflow: hidden;
  height: 10px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-task-card__progress b {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--task-accent), #38bdf8);
}

.agent-task-card.is-failed .agent-task-card__progress b {
  background: #ef4444;
}

.agent-task-card__error {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  min-height: 40px;
  padding: 8px 10px;
  border: 1px solid rgba(239, 68, 68, 0.24);
  border-radius: 8px;
  color: #ef4444;
  background: rgba(239, 68, 68, 0.08);
}

.agent-task-card__error span {
  overflow-wrap: anywhere;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 700;
}

.agent-task-card__meta {
  margin: 0;
  padding: 0;
}

.agent-task-card__meta div {
  display: grid;
  min-width: 0;
  gap: 4px;
}

.agent-task-card__meta div:last-child {
  text-align: right;
}

.agent-task-card__meta dd {
  margin: 0;
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 14px;
  font-weight: 900;
}

.agent-task-card__actions {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  padding: 0 22px 22px;
}

.agent-task-card__actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 44px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 900;
  cursor: default;
}

.agent-task-card__details {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  color: var(--task-accent);
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.agent-task-card__stop {
  min-width: 126px;
  border: 1px solid rgba(239, 68, 68, 0.36);
  color: #ef4444;
  background: rgba(239, 68, 68, 0.08);
}

@keyframes agent-task-spin {
  to { transform: rotate(360deg); }
}

@container (max-width: 560px) {
  .agent-task-card__header {
    grid-template-columns: 48px minmax(0, 1fr);
    gap: 12px;
    padding: 14px;
  }

  .agent-task-card__icon {
    width: 48px;
    height: 48px;
    border-radius: 14px;
  }

  .agent-task-card__icon :deep(.v-icon) {
    font-size: 27px;
  }

  .agent-task-card__title strong {
    font-size: 17px;
  }

  .agent-task-card__title code,
  .agent-task-card__description strong {
    font-size: 13px;
  }

  .agent-task-card__badges {
    grid-column: 1 / -1;
    flex-wrap: wrap;
  }

  .agent-task-card__body {
    gap: 12px;
    padding: 0 14px 14px;
  }

  .agent-task-card__description {
    min-height: 48px;
    padding: 0 12px;
  }

  .agent-task-card__steps {
    grid-template-columns: 1fr;
  }

  .agent-task-card__step {
    min-height: 58px;
  }

  .agent-task-card__meta {
    display: grid;
    grid-template-columns: 1fr;
  }

  .agent-task-card__meta div:last-child {
    text-align: left;
  }

  .agent-task-card__actions {
    grid-template-columns: 1fr;
    padding: 0 14px 14px;
  }

  .agent-task-card__stop {
    width: 100%;
  }
}
</style>
