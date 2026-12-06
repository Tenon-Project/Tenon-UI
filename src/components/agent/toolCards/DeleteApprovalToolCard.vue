<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-delete-card" :class="`is-${model.mode}`">
      <div class="agent-delete-card__rows">
        <div>
          <v-icon icon="mdi-crosshairs-gps" />
          <span>目标节点</span>
          <strong>{{ model.node }}</strong>
        </div>
        <div>
          <v-icon icon="mdi-folder-outline" />
          <span>文件路径</span>
          <strong>{{ model.path }}</strong>
        </div>
        <div>
          <v-icon icon="mdi-shield-alert-outline" />
          <span>影响</span>
          <strong>{{ model.impact }}</strong>
        </div>
      </div>

      <div v-if="model.mode === 'deleted'" class="agent-delete-card__result">
        <v-icon icon="mdi-trash-can-outline" />
        <span>{{ model.resultText }}</span>
      </div>

      <div v-else-if="model.mode === 'failed'" class="agent-delete-card__error">
        <v-icon icon="mdi-alert-outline" />
        <span>{{ model.errorText }}</span>
      </div>

      <div v-else class="agent-delete-card__danger">
        <v-icon icon="mdi-alert-outline" />
        <span>{{ model.warningText }}</span>
      </div>
    </div>

    <template v-if="model.mode !== 'failed'" #footer>
      <div v-if="model.mode === 'deleted'" class="agent-delete-card__result-footer">
        <button v-if="model.actionLabel" type="button" @click="emitAction('query-node-result', model.actionLabel, { requestId: model.requestId })">
          {{ model.actionLabel }}
          <v-icon icon="mdi-chevron-right" />
        </button>
      </div>
      <div v-else class="agent-delete-card__footer">
        <span class="agent-delete-card__deadline">
          <v-icon icon="mdi-clock-outline" />
          <strong>{{ model.deadlineLabel.split(' ')[0] }}</strong>
          {{ model.deadlineLabel.split(' ').slice(1).join(' ') }}
        </span>
        <span class="agent-delete-card__actions">
          <button class="agent-delete-card__cancel" type="button" @click="emitAction('reject', model.cancelLabel)">
            {{ model.cancelLabel }}
          </button>
          <button class="agent-delete-card__confirm" type="button" @click="emitAction('approve', model.confirmLabel)">
            <v-icon icon="mdi-delete-outline" />
            {{ model.confirmLabel }}
          </button>
        </span>
      </div>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildDeleteApprovalCardModel } from './deleteApprovalCard.ts'
import { toolCardAction } from './toolCardActions.ts'
type ToolCardData = Record<string, any>

const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildDeleteApprovalCardModel(props.tool))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-delete-card {
  display: grid;
  gap: 10px;
  padding: 0 14px 12px;
}

.agent-delete-card__rows {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-delete-card__rows div {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.28fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 40px;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-delete-card__rows div:last-child {
  border-bottom: 0;
}

.agent-delete-card__rows span {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
}

.agent-delete-card__rows strong {
  overflow-wrap: anywhere;
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 13px;
  font-weight: 500;
}

.agent-delete-card__rows :deep(.v-icon) {
  color: #f97316;
  font-size: 17px;
}

.agent-delete-card__danger {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 8px 12px;
  border: 1px solid rgba(239, 68, 68, 0.4);
  border-radius: 8px;
  color: var(--agent-error, #ef4444);
  background: rgba(239, 68, 68, 0.08);
  font-size: 12px;
  font-weight: 500;
}

.agent-delete-card__result,
.agent-delete-card__error {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
}

.agent-delete-card__result {
  border: 1px solid rgba(34, 197, 94, 0.3);
  color: #16a34a;
  background: rgba(34, 197, 94, 0.08);
}

.agent-delete-card__error {
  border: 1px solid rgba(239, 68, 68, 0.32);
  color: var(--agent-error, #ef4444);
  background: rgba(239, 68, 68, 0.08);
}

.agent-delete-card__danger :deep(.v-icon),
.agent-delete-card__result :deep(.v-icon),
.agent-delete-card__error :deep(.v-icon) {
  font-size: 17px;
}

.agent-delete-card__footer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  width: 100%;
  min-width: 0;
}

.agent-delete-card__deadline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-delete-card__deadline strong {
  color: var(--agent-error, #ef4444);
  font-size: 13px;
}

.agent-delete-card__actions {
  display: inline-flex;
  gap: 8px;
}

.agent-delete-card__actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 32px;
  min-width: 88px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 500;
  cursor: default;
}

.agent-delete-card__actions :deep(.v-icon) {
  font-size: 15px;
}

.agent-delete-card__cancel {
  border: 1px solid rgba(var(--v-border-color), 0.24);
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-delete-card__confirm {
  border: 1px solid transparent;
  color: #fff;
  background: rgb(var(--v-theme-error));
}

.agent-delete-card__result-footer {
  display: flex;
  justify-content: flex-end;
  width: 100%;
}

.agent-delete-card__result-footer button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  border: 0;
  color: var(--agent-accent);
  background: transparent;
  font-size: 12px;
  font-weight: 500;
  cursor: default;
}

@container (max-width: 520px) {
  .agent-delete-card {
    padding: 0 12px 12px;
  }

  .agent-delete-card__rows div {
    grid-template-columns: 20px minmax(0, 1fr);
    padding-block: 8px;
    padding-inline: 10px;
  }

  .agent-delete-card__rows strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-delete-card__rows span,
  .agent-delete-card__danger,
  .agent-delete-card__deadline,
  .agent-delete-card__actions button {
    font-size: 11px;
  }

  .agent-delete-card__danger {
    align-items: flex-start;
    padding: 10px;
  }

  .agent-delete-card__result,
  .agent-delete-card__error {
    align-items: flex-start;
    padding: 10px;
  }

  .agent-delete-card__footer {
    grid-template-columns: 1fr;
    gap: 8px;
  }

  .agent-delete-card__actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .agent-delete-card__actions button {
    min-width: 0;
    min-height: 30px;
  }

  .agent-delete-card__result-footer {
    justify-content: flex-start;
  }
}
</style>
