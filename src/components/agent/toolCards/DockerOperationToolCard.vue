<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-docker-operation" :class="`is-${model.mode}`">
      <div class="agent-docker-operation__rows">
        <div v-for="row in model.requestRows" :key="row.key">
          <v-icon :icon="row.icon" />
          <span>{{ row.label }}</span>
          <strong :class="{ 'is-mono': row.monospace }">{{ row.value }}</strong>
        </div>
      </div>

      <template v-if="model.approval">
        <div class="agent-docker-operation__warning">
          <v-icon icon="mdi-alert-outline" />
          <span>该 Docker 操作会作用于目标节点，请确认目标和参数无误。</span>
        </div>
      </template>

      <template v-else-if="model.running">
        <div class="agent-docker-operation__progress" aria-label="Docker 操作进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
        <p class="agent-docker-operation__running-text">{{ model.runningText }}</p>
      </template>

      <template v-else-if="model.failed">
        <div class="agent-docker-operation__error">
          <v-icon icon="mdi-alert-circle-outline" />
          <div>
            <strong>{{ model.errorTitle }}</strong>
            <span>{{ model.errorText }}</span>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="agent-docker-operation__result">
          <v-icon :icon="model.dispatched ? 'mdi-send-check-outline' : 'mdi-check-circle-outline'" />
          <div>
            <strong>{{ model.resultTitle }}</strong>
            <span>{{ model.resultText }}</span>
            <code v-if="model.dispatched">{{ model.requestId }}</code>
          </div>
        </div>
        <pre v-if="model.resultPreview" class="agent-docker-operation__preview"><code>{{ model.resultPreview }}</code></pre>
      </template>
    </div>

    <template #footer>
      <div v-if="model.approval" class="agent-docker-operation__approval-footer">
        <span>
          <v-icon icon="mdi-clock-outline" />
          {{ model.deadlineLabel }}
        </span>
        <span class="agent-docker-operation__approval-actions">
          <button type="button" class="is-secondary" @click="emitAction('reject', model.rejectLabel)">
            <v-icon icon="mdi-close" />
            {{ model.rejectLabel }}
          </button>
          <button type="button" class="is-primary" @click="emitAction('approve', model.approveLabel)">
            <v-icon icon="mdi-check" />
            {{ model.approveLabel }}
          </button>
        </span>
      </div>
      <div v-else class="agent-docker-operation__actions">
        <button
          v-for="action in model.actions"
          :key="action.key"
          type="button"
          :class="[`is-${action.tone || 'plain'}`]"
          @click="emitAction(action.type, action.label, action.data)"
        >
          <v-icon :icon="action.icon" />
          {{ action.label }}
        </button>
      </div>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildDockerOperationCardModel } from './dockerOperationCard.ts'
import { toolCardAction } from './toolCardActions.ts'

type ToolCardData = Record<string, any>

const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildDockerOperationCardModel(props.tool))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-docker-operation {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.agent-docker-operation__rows {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-docker-operation__rows div {
  display: grid;
  grid-template-columns: 20px minmax(100px, 0.32fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 36px;
  padding: 6px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-docker-operation__rows div:last-child {
  border-bottom: 0;
}

.agent-docker-operation__rows :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 16px;
}

.agent-docker-operation__rows span {
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-docker-operation__rows strong {
  min-width: 0;
  overflow-wrap: anywhere;
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0;
}

.agent-docker-operation__rows strong.is-mono,
.agent-docker-operation__result code,
.agent-docker-operation__preview {
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
}

.agent-docker-operation__warning,
.agent-docker-operation__error,
.agent-docker-operation__result {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
  padding: 10px 12px;
  border-radius: 8px;
}

.agent-docker-operation__warning {
  color: var(--agent-warning, #b45309);
  background: rgba(245, 158, 11, 0.08);
}

.agent-docker-operation__error {
  color: rgb(var(--v-theme-error));
  background: rgba(239, 68, 68, 0.08);
}

.agent-docker-operation__result {
  color: var(--agent-success, #15803d);
  background: rgba(34, 197, 94, 0.08);
}

.agent-docker-operation__warning :deep(.v-icon),
.agent-docker-operation__error :deep(.v-icon),
.agent-docker-operation__result :deep(.v-icon) {
  font-size: 17px;
}

.agent-docker-operation__error div,
.agent-docker-operation__result div {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.agent-docker-operation__error strong,
.agent-docker-operation__result strong {
  color: currentColor;
  font-size: 12px;
  font-weight: 600;
}

.agent-docker-operation__error span,
.agent-docker-operation__result span {
  color: rgba(var(--v-theme-on-surface), 0.65);
  font-size: 12px;
  font-weight: 400;
  overflow-wrap: anywhere;
}

.agent-docker-operation__result code {
  color: rgba(var(--v-theme-on-surface), 0.65);
  font-size: 11px;
  overflow-wrap: anywhere;
}

.agent-docker-operation__progress {
  height: 3px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-docker-operation__progress i {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-docker-operation__running-text {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-docker-operation__preview {
  overflow: auto;
  max-height: 240px;
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  color: rgba(var(--v-theme-on-surface), 0.78);
  font-size: 12px;
  line-height: 1.6;
}

.agent-docker-operation__approval-footer,
.agent-docker-operation__actions,
.agent-docker-operation__approval-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.agent-docker-operation__approval-footer,
.agent-docker-operation__actions {
  width: 100%;
  justify-content: space-between;
}

.agent-docker-operation__approval-footer > span:first-child {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
}

.agent-docker-operation__actions {
  justify-content: flex-end;
  flex-wrap: wrap;
}

.agent-docker-operation__approval-actions button,
.agent-docker-operation__actions button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 0 10px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 6px;
  color: rgba(var(--v-theme-on-surface), 0.7);
  background: transparent;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.agent-docker-operation__approval-actions button.is-primary,
.agent-docker-operation__actions button.is-primary {
  border-color: rgba(59, 130, 246, 0.4);
  color: #2563eb;
  background: rgba(59, 130, 246, 0.08);
}

.agent-docker-operation__approval-actions button.is-secondary {
  border-color: rgba(var(--v-border-color), 0.16);
}

@container (max-width: 560px) {
  .agent-docker-operation {
    padding: 0 12px 12px;
  }

  .agent-docker-operation__rows div,
  .agent-docker-operation__warning,
  .agent-docker-operation__error,
  .agent-docker-operation__result {
    grid-template-columns: 1fr;
    padding: 10px;
  }

  .agent-docker-operation__approval-footer {
    align-items: stretch;
    flex-direction: column;
  }

  .agent-docker-operation__approval-actions,
  .agent-docker-operation__actions {
    justify-content: stretch;
  }

  .agent-docker-operation__approval-actions button,
  .agent-docker-operation__actions button {
    flex: 1 1 auto;
    justify-content: center;
  }
}
</style>
