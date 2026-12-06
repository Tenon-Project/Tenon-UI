<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-command-result" :class="{ 'is-running': model.running }">
      <template v-if="model.running">
        <div class="agent-command-result__request">
          <div v-for="row in model.requestRows" :key="row.label" class="agent-command-result__request-row">
            <v-icon :icon="row.icon" />
            <span>{{ row.label }}</span>
            <strong>{{ row.value }}</strong>
          </div>
        </div>
        <p class="agent-command-result__running-text">{{ model.runningText }}</p>
        <div class="agent-command-result__progress" aria-label="命令结果读取进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
      </template>

      <template v-else>
        <div class="agent-command-result__summary">
          <span class="agent-command-result__summary-item">
            <v-icon icon="mdi-clipboard-text-outline" />
            <span>任务</span>
            <strong :title="model.taskId">{{ model.taskPreview }}</strong>
          </span>
          <span class="agent-command-result__separator" />
          <span class="agent-command-result__summary-item">
            <v-icon icon="mdi-server-network" />
            <span>{{ model.target }}</span>
            <em>·</em>
            <strong>{{ model.successLabel }}</strong>
          </span>
        </div>

        <pre class="agent-command-result__terminal"><code><span
          v-for="(line, index) in model.terminalLines"
          :key="index"
          :class="{ 'is-command': line.command }"
        >{{ line.text || ' ' }}</span></code></pre>

        <span v-if="model.tooBigLabel" class="agent-command-result__truncated">
          <v-icon icon="mdi-content-cut" />
          {{ model.tooBigLabel }}
        </span>
      </template>
    </div>

    <template v-if="!model.running" #footer>
      <div class="agent-command-result__footer">
        <button type="button" @click="emitAction('copy', model.copyLabel, { text: model.output })">
          <v-icon icon="mdi-content-copy" />
          {{ model.copyLabel }}
        </button>
        <span class="agent-command-result__footer-separator" />
        <button type="button" @click="emitAction('open-command-log', model.logLabel, { taskId: model.taskId })">
          <v-icon icon="mdi-file-document-outline" />
          {{ model.logLabel }}
        </button>
      </div>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildCommandResultCardModel } from './commandResultCard.ts'
import { toolCardAction } from './toolCardActions.ts'

type ToolCardData = Record<string, any>
const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildCommandResultCardModel(props.tool))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-command-result {
  display: grid;
  gap: 12px;
  padding: 0 14px 14px;
}

.agent-command-result.is-running {
  gap: 12px;
  padding-bottom: 14px;
}

.agent-command-result__request {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-command-result__request-row {
  display: grid;
  grid-template-columns: 24px minmax(110px, 0.34fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding: 8px 12px;
}

.agent-command-result__request-row :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-command-result__request-row span {
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-command-result__request-row strong {
  min-width: 0;
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-command-result__running-text {
  margin: 10px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-command-result__progress {
  height: 3px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-command-result__progress i {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-command-result__summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1.4fr);
  align-items: center;
  gap: 10px;
  min-height: 34px;
  padding: 6px 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-command-result__summary-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
}

.agent-command-result__summary-item :deep(.v-icon) {
  flex: 0 0 auto;
  color: #3b82f6;
  font-size: 16px;
}

.agent-command-result__summary-item span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-command-result__summary-item strong {
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-command-result__summary-item em {
  flex: 0 0 auto;
  color: rgba(var(--v-theme-on-surface), 0.4);
  font-style: normal;
}

.agent-command-result__summary-item:last-child strong {
  color: var(--agent-success, #22c55e);
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  letter-spacing: 0;
}

.agent-command-result__separator,
.agent-command-result__footer-separator {
  display: block;
  width: 1px;
  height: 20px;
  background: rgba(var(--v-border-color), 0.18);
}

.agent-command-result__terminal {
  overflow: auto;
  max-height: 280px;
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  color: #e5e7eb;
  background: rgba(2, 6, 23, 0.82);
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.agent-command-result__terminal code,
.agent-command-result__terminal span {
  display: block;
}

.agent-command-result__terminal .is-command {
  color: var(--agent-success, #4ade80);
}

.agent-command-result__truncated {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: fit-content;
  max-width: 100%;
  color: var(--agent-warning, #f59e0b);
  font-size: 11px;
  font-weight: 500;
}

.agent-command-result__footer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  width: 100%;
  gap: 10px;
}

button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 0;
  padding: 0;
  border: 0;
  color: var(--agent-accent);
  background: transparent;
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
}

@container (max-width: 560px) {
  .agent-command-result {
    padding: 0 14px 14px;
  }

  .agent-command-result.is-running {
    gap: 14px;
  }

  .agent-command-result__request-row {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 8px;
    min-height: 34px;
    padding: 8px 10px;
  }

  .agent-command-result__request-row :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-command-result__request-row span,
  .agent-command-result__request-row strong {
    font-size: 12px;
  }

  .agent-command-result__request-row strong {
    grid-column: 2;
  }

  .agent-command-result__running-text {
    margin: 8px 0 0;
    font-size: 11px;
  }

  .agent-command-result__summary {
    grid-template-columns: 1fr;
    gap: 6px;
    padding-block: 8px;
  }

  .agent-command-result__summary-item {
    font-size: 12px;
  }

  .agent-command-result__separator {
    display: none;
  }

  .agent-command-result__terminal {
    padding: 10px;
    font-size: 12px;
  }

  .agent-command-result__footer {
    grid-template-columns: 1fr;
    gap: 6px;
  }

  .agent-command-result__footer-separator {
    display: none;
  }

  button {
    font-size: 12px;
  }
}
</style>
