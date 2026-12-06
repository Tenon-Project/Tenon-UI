<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-process-card" :class="{ 'is-running': model.running }">
      <template v-if="model.running">
        <div class="agent-process-card__request">
          <div v-for="row in model.requestRows" :key="row.label" class="agent-process-card__request-row">
            <v-icon :icon="row.icon" />
            <span>{{ row.label }}</span>
            <strong>{{ row.value }}</strong>
          </div>
        </div>
        <div class="agent-process-card__progress" aria-label="进程列表读取进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
        <p class="agent-process-card__running-text">{{ model.runningText }}</p>
      </template>

      <div v-else class="agent-process-card__table">
          <div class="agent-process-card__head">
            <span>PID</span>
            <span>进程</span>
            <span>CPU</span>
            <span>内存</span>
          </div>
          <div v-for="process in model.processes" :key="process.id" class="agent-process-card__row">
            <code>{{ process.pid }}</code>
            <strong>{{ process.name }}</strong>
            <span>{{ process.cpu }}</span>
            <span>{{ process.memory }}</span>
          </div>
          <div v-if="model.processes.length === 0" class="agent-tool-empty">
            {{ model.summaryTone === 'failed' ? model.summary : model.emptyLabel }}
          </div>
        </div>
    </div>

    <template v-if="model.summary" #footer>
      <div class="agent-process-card__footer">
        <span class="agent-process-card__sort">
          <v-icon icon="mdi-sort-ascending" />
          {{ model.sortLabel }}
        </span>
        <span class="agent-process-card__summary" :class="`is-${model.summaryTone}`">
          {{ model.summary }}
        </span>
      </div>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildProcessListCardModel } from './processListCard.ts'

type ToolCardData = Record<string, any>
const props = defineProps<{ tool: ToolCardData }>()
const model = computed(() => buildProcessListCardModel(props.tool))
</script>

<style scoped>
.agent-process-card {
  padding: 0 14px 14px;
}

.agent-process-card.is-running {
  display: grid;
  gap: 0;
  padding-bottom: 14px;
}

.agent-process-card__request {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
}

.agent-process-card__request-row {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.3fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding: 8px 12px;
}

.agent-process-card__request-row + .agent-process-card__request-row {
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-process-card__request-row :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-process-card__request-row span {
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-process-card__request-row strong {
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

.agent-process-card__progress {
  height: 3px;
  margin-top: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-process-card__progress i {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-process-card__running-text {
  margin: 10px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-process-card__table {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
}

.agent-process-card__head,
.agent-process-card__row {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr) 84px 84px;
  gap: 12px;
  align-items: center;
  min-width: 0;
  min-height: 36px;
  padding: 0 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-process-card__head {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.agent-process-card__row:last-child {
  border-bottom: 0;
}

.agent-process-card__row > * {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-process-card__row code {
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 12px;
}

.agent-process-card__row strong,
.agent-process-card__row span {
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  font-weight: 400;
}

.agent-tool-empty {
  padding: 14px;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 12px;
  text-align: center;
}

.agent-process-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-width: 0;
}

.agent-process-card__sort {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 0 8px;
  border: 1px solid rgba(59, 130, 246, 0.3);
  border-radius: 8px;
  color: #3b82f6;
  font-size: 12px;
  font-weight: 500;
  background: rgba(59, 130, 246, 0.08);
}

.agent-process-card__sort :deep(.v-icon) {
  font-size: 15px;
}

.agent-process-card__summary {
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-process-card__summary.is-failed {
  color: var(--agent-error, #ef4444);
}

@container (max-width: 560px) {
  .agent-process-card {
    padding: 0 12px 12px;
  }

  .agent-process-card.is-running {
    gap: 10px;
  }

  .agent-process-card__request-row {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 8px;
    min-height: 34px;
    padding: 8px 10px;
  }

  .agent-process-card__request-row :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-process-card__request-row span {
    font-size: 11px;
  }

  .agent-process-card__request-row strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-process-card__progress {
    margin-top: 10px;
  }

  .agent-process-card__running-text {
    margin-top: 8px;
    font-size: 11px;
  }

  .agent-process-card__head,
  .agent-process-card__row {
    grid-template-columns: 48px minmax(0, 1fr) 44px 44px;
    gap: 6px;
    min-height: 32px;
    padding: 0 8px;
  }

  .agent-process-card__head,
  .agent-process-card__row code,
  .agent-process-card__row strong,
  .agent-process-card__row span {
    font-size: 11px;
  }

  .agent-process-card__footer {
    flex-wrap: wrap;
  }

  .agent-process-card__sort {
    min-height: 26px;
    font-size: 11px;
  }

  .agent-process-card__summary {
    width: 100%;
    font-size: 11px;
    text-align: left;
  }
}
</style>
