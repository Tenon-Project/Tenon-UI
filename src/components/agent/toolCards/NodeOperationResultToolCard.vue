<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-node-result" :class="`is-${model.mode}`">
      <div class="agent-node-result__rows">
        <div v-for="row in model.rows" :key="row.key">
          <v-icon :icon="row.icon" />
          <span>{{ row.label }}</span>
          <strong :class="{ 'is-mono': row.monospace }">{{ row.value }}</strong>
        </div>
      </div>

      <div class="agent-node-result__state" :class="`is-${model.mode}`">
        <v-icon :icon="model.pending ? 'mdi-timer-sand' : model.failed ? 'mdi-alert-circle-outline' : 'mdi-check-circle-outline'" />
        <div>
          <strong>{{ model.resultTitle }}</strong>
          <span>{{ model.resultText }}</span>
        </div>
      </div>

      <pre v-if="model.resultPreview" class="agent-node-result__preview"><code>{{ model.resultPreview }}</code></pre>
    </div>

    <template #footer>
      <div class="agent-node-result__actions">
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
import { buildNodeOperationResultCardModel } from './nodeOperationResultCard.ts'
import { toolCardAction } from './toolCardActions.ts'

type ToolCardData = Record<string, any>

const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildNodeOperationResultCardModel(props.tool))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-node-result {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.agent-node-result__rows {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-node-result__rows div {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.3fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 40px;
  padding: 0 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-node-result__rows div:last-child {
  border-bottom: 0;
}

.agent-node-result__rows :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-node-result__rows span {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
}

.agent-node-result__rows strong {
  min-width: 0;
  overflow-wrap: anywhere;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 500;
}

.agent-node-result__rows strong.is-mono,
.agent-node-result__preview {
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
}

.agent-node-result__state {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 44px;
  padding: 10px 12px;
  border-radius: 8px;
}

.agent-node-result__state.is-pending {
  border: 1px solid rgba(59, 130, 246, 0.3);
  color: #3b82f6;
  background: rgba(59, 130, 246, 0.08);
}

.agent-node-result__state.is-result {
  border: 1px solid rgba(34, 197, 94, 0.3);
  color: #16a34a;
  background: rgba(34, 197, 94, 0.08);
}

.agent-node-result__state.is-failed {
  border: 1px solid rgba(239, 68, 68, 0.34);
  color: var(--agent-error, #ef4444);
  background: rgba(239, 68, 68, 0.08);
}

.agent-node-result__state :deep(.v-icon) {
  font-size: 20px;
}

.agent-node-result__state div {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.agent-node-result__state strong {
  color: currentColor;
  font-size: 13px;
  font-weight: 600;
}

.agent-node-result__state span {
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-size: 12px;
  font-weight: 400;
  overflow-wrap: anywhere;
}

.agent-node-result__preview {
  overflow: auto;
  max-height: 220px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  color: rgba(var(--v-theme-on-surface), 0.82);
  font-size: 12px;
  line-height: 1.55;
}

.agent-node-result__actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  width: 100%;
}

.agent-node-result__actions button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 8px;
  color: rgba(var(--v-theme-on-surface), 0.74);
  background: rgba(var(--v-theme-on-surface), 0.03);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.agent-node-result__actions button.is-primary {
  border-color: rgba(59, 130, 246, 0.42);
  color: #3b82f6;
  background: rgba(59, 130, 246, 0.08);
}

@container (max-width: 560px) {
  .agent-node-result {
    padding: 0 12px 12px;
  }

  .agent-node-result__rows div,
  .agent-node-result__state {
    grid-template-columns: 1fr;
    padding: 10px;
  }

  .agent-node-result__actions {
    justify-content: stretch;
  }

  .agent-node-result__actions button {
    flex: 1 1 auto;
    justify-content: center;
  }
}
</style>
