<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-alarms-card" :class="{ 'is-running': model.running }">
      <template v-if="model.running">
        <div class="agent-alarms-card__request">
          <div v-for="row in model.requestRows" :key="row.label" class="agent-alarms-card__request-row">
            <v-icon :icon="row.icon" />
            <span>{{ row.label }}</span>
            <strong>{{ row.value }}</strong>
          </div>
        </div>
        <div class="agent-alarms-card__progress" aria-label="节点告警查询进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
        <p class="agent-alarms-card__running-text">{{ model.runningText }}</p>
      </template>

      <template v-else>
        <div v-for="alarm in model.alarms" :key="alarm.id" class="agent-alarms-card__row">
          <span class="agent-alarms-card__severity" :class="`is-${alarm.tone}`">
            <i />
            {{ alarm.severity }}
          </span>
          <strong>{{ alarm.title }}</strong>
          <span>{{ alarm.time }}</span>
          <v-icon icon="mdi-chevron-right" />
        </div>
        <div v-if="model.alarms.length === 0" class="agent-tool-empty">
          {{ model.summary || model.emptyLabel }}
        </div>
      </template>
    </div>

    <template v-if="!model.running" #footer>
      <div class="agent-alarms-card__footer">
        <span v-if="model.summary" class="agent-alarms-card__summary" :class="`is-${model.summaryTone}`">
          <v-icon icon="mdi-alert-circle-outline" />
          {{ model.summary }}
        </span>
        <button type="button" class="agent-alarms-card__action" @click="emitAction('open-node-alarms', model.actionLabel, { nodeUuid: model.nodeUuid })">
          {{ model.actionLabel }}
          <v-icon icon="mdi-chevron-right" />
        </button>
      </div>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildNodeAlarmsCardModel } from './nodeAlarmsCard.ts'
import { toolCardAction } from './toolCardActions.ts'

type ToolCardData = Record<string, any>
const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildNodeAlarmsCardModel(props.tool))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-alarms-card {
  display: grid;
  margin: 0 14px 12px;
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-alarms-card.is-running {
  gap: 0;
  border: 0;
  background: transparent;
}

.agent-alarms-card__request {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-alarms-card__request-row {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.34fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding: 8px 12px;
}

.agent-alarms-card__request-row + .agent-alarms-card__request-row {
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-alarms-card__request-row :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-alarms-card__request-row span {
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-alarms-card__request-row strong {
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

.agent-alarms-card__progress {
  height: 3px;
  margin-top: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-alarms-card__progress i {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-alarms-card__running-text {
  margin: 10px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-alarms-card__row {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) 88px 20px;
  gap: 10px;
  align-items: center;
  min-height: 40px;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-alarms-card__row:last-child {
  border-bottom: 0;
}

.agent-alarms-card__severity {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 24px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 500;
}

.agent-alarms-card__severity i {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: currentColor;
}

.agent-alarms-card__severity.is-danger {
  color: var(--agent-error, #ef4444);
  background: rgba(239, 68, 68, 0.1);
}

.agent-alarms-card__severity.is-warning {
  color: var(--agent-warning, #f59e0b);
  background: rgba(245, 158, 11, 0.1);
}

.agent-alarms-card__severity.is-info {
  color: #3b82f6;
  background: rgba(59, 130, 246, 0.1);
}

.agent-alarms-card__row strong,
.agent-alarms-card__row span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-alarms-card__row strong {
  font-size: 12px;
  font-weight: 500;
}

.agent-alarms-card__row > span:nth-child(3) {
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 11px;
  font-weight: 400;
  text-align: right;
}

.agent-alarms-card__row > .v-icon {
  color: rgba(var(--v-theme-on-surface), 0.45);
  font-size: 15px;
}

.agent-tool-empty {
  padding: 16px;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 12px;
  text-align: center;
}

.agent-alarms-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-width: 0;
}

.agent-alarms-card__summary,
.agent-alarms-card__action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 12px;
  font-weight: 500;
}

.agent-alarms-card__summary {
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.6);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-alarms-card__summary.is-failed {
  color: var(--agent-error, #ef4444);
}

.agent-alarms-card__action {
  margin-left: auto;
  border: 0;
  color: #3b82f6;
  background: transparent;
  cursor: pointer;
}

.agent-alarms-card__action :deep(.v-icon) {
  font-size: 15px;
}

@container (max-width: 540px) {
  .agent-alarms-card {
    margin: 0 14px 14px;
  }

  .agent-alarms-card.is-running {
    gap: 14px;
  }

  .agent-alarms-card__request-row {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 8px;
    min-height: 34px;
    padding: 8px 10px;
  }

  .agent-alarms-card__request-row :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-alarms-card__request-row span {
    font-size: 11px;
  }

  .agent-alarms-card__request-row strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-alarms-card__running-text {
    margin-top: 8px;
    font-size: 11px;
  }

  .agent-alarms-card__row {
    grid-template-columns: 72px minmax(0, 1fr);
    min-height: auto;
    padding: 8px 10px;
    gap: 8px;
  }

  .agent-alarms-card__severity {
    min-height: 22px;
    font-size: 11px;
  }

  .agent-alarms-card__row strong {
    font-size: 12px;
  }

  .agent-alarms-card__row > span:nth-child(3),
  .agent-alarms-card__row > .v-icon {
    display: none;
  }

  .agent-alarms-card__footer {
    flex-wrap: wrap;
  }

  .agent-alarms-card__action {
    font-size: 12px;
  }
}
</style>
