<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-command-history" :class="{ 'is-running': model.running, 'is-failed': model.failed }">
      <template v-if="model.running">
        <div class="agent-command-history__request">
          <div v-for="row in model.requestRows" :key="row.label" class="agent-command-history__request-row">
            <v-icon :icon="row.icon" />
            <span>{{ row.label }}</span>
            <strong>{{ row.value }}</strong>
          </div>
        </div>
        <div class="agent-command-history__progress" aria-label="命令历史查询进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
        <p class="agent-command-history__running-text">{{ model.runningText }}</p>
      </template>

      <template v-else-if="model.failed">
        <div class="agent-command-history__error">
          <v-icon icon="mdi-alert-outline" />
          <strong>{{ model.errorTitle }}</strong>
        </div>
      </template>

      <template v-else>
        <div class="agent-command-history__table">
          <div class="agent-command-history__head">
            <span>时间</span>
            <span>节点组</span>
            <span>命令</span>
            <span>状态</span>
            <span>操作</span>
          </div>
          <div v-for="task in model.tasks" :key="task.id" class="agent-command-history__row">
            <time>{{ task.time }}</time>
            <strong>{{ task.groupName }}</strong>
            <strong>{{ task.command }}</strong>
            <span :class="`is-${task.tone}`">
              <v-icon v-if="task.tone === 'completed'" icon="mdi-check-circle-outline" />
              {{ task.status }}
            </span>
            <button type="button" @click="emitAction('open-command-task', '查看任务', { taskId: task.rawTaskUuid })">
              查看
              <v-icon icon="mdi-chevron-right" />
            </button>
          </div>
          <div v-if="model.tasks.length === 0" class="agent-tool-empty">{{ model.emptyLabel }}</div>
        </div>
      </template>
    </div>

    <template v-if="model.footerText" #footer>
      <div class="agent-command-history__footer">
        <span>
          <v-icon icon="mdi-file-document-outline" />
          {{ model.footerText }}
        </span>
      </div>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildCommandHistoryCardModel } from './commandHistoryCard.ts'
import { toolCardAction } from './toolCardActions.ts'

type ToolCardData = Record<string, any>
const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildCommandHistoryCardModel(props.tool))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-command-history {
  display: grid;
  gap: 16px;
  padding: 0 22px 20px;
}

.agent-command-history.is-running {
  gap: 0;
  padding-bottom: 24px;
}

.agent-command-history__request {
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 8px;
  background: rgba(var(--v-theme-surface), 0.34);
}

.agent-command-history__request-row {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.34fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding: 8px 12px;
}

.agent-command-history__request-row + .agent-command-history__request-row {
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-command-history__request-row :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-command-history__request-row span {
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-command-history__request-row strong {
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

.agent-command-history__progress {
  height: 3px;
  margin-top: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-command-history__progress i {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-command-history__running-text {
  margin: 10px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-command-history__table {
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 8px;
  background: rgba(var(--v-theme-surface), 0.32);
}

.agent-command-history__head,
.agent-command-history__row {
  display: grid;
  grid-template-columns: minmax(86px, 0.48fr) minmax(120px, 0.65fr) minmax(0, 1.35fr) minmax(100px, 0.56fr) minmax(84px, 0.4fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 34px;
  padding: 6px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-command-history__head {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 11px;
  font-weight: 500;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-command-history__row:last-child {
  border-bottom: 0;
}

.agent-command-history__row > * {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-command-history__row strong,
.agent-command-history__row span,
.agent-command-history__row time {
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  font-weight: 500;
}

.agent-command-history__row span.is-running {
  color: var(--agent-accent);
}

.agent-command-history__row span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.agent-command-history__row button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  gap: 4px;
  height: 26px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 6px;
  background: transparent;
  color: var(--agent-accent);
  font-size: 12px;
  font-weight: 500;
}

.agent-command-history__row span :deep(.v-icon) {
  font-size: 15px;
}

.agent-command-history__row span.is-completed {
  color: var(--agent-success, #22c55e);
}

.agent-command-history__row span.is-failed {
  color: var(--agent-error, #ef4444);
}

.agent-command-history__error {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  color: var(--agent-error, #ef4444);
  background: rgba(239, 68, 68, 0.08);
}

.agent-command-history__error :deep(.v-icon) {
  font-size: 18px;
}

.agent-command-history__error strong {
  overflow-wrap: anywhere;
  font-size: 13px;
  font-weight: 600;
}

.agent-tool-empty {
  padding: 16px;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 12px;
  text-align: center;
}

.agent-command-history__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-width: 0;
}

.agent-command-history__footer span,
.agent-command-history__footer button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  border: 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  background: transparent;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
}

.agent-command-history__footer button {
  color: var(--agent-accent);
  cursor: default;
}

.agent-command-history__footer :deep(.v-icon) {
  flex: 0 0 auto;
  font-size: 15px;
}

@container (max-width: 560px) {
  .agent-command-history {
    overflow-x: hidden;
    padding: 0 14px 14px;
  }

  .agent-command-history.is-running {
    gap: 14px;
  }

  .agent-command-history__request-row {
    grid-template-columns: 30px minmax(74px, 0.4fr) minmax(0, 1fr);
    gap: 10px;
    min-height: 54px;
    padding: 0 14px;
  }

  .agent-command-history__request-row :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-command-history__request-row span,
  .agent-command-history__request-row strong {
    font-size: 15px;
  }

  .agent-command-history__progress {
    height: 7px;
    margin-top: 0;
  }

  .agent-command-history__running-text {
    margin-top: 0;
    font-size: 14px;
  }

  .agent-command-history__head {
    display: none;
  }

  .agent-command-history__row {
    grid-template-columns: minmax(0, 1fr) minmax(72px, auto);
    gap: 8px;
    min-height: auto;
    padding: 12px;
  }

  .agent-command-history__row strong:nth-child(2),
  .agent-command-history__row strong:nth-child(3),
  .agent-command-history__row time {
    grid-column: 1 / -1;
  }

  .agent-command-history__row strong,
  .agent-command-history__row span,
  .agent-command-history__row time,
  .agent-command-history__error strong {
    font-size: 14px;
  }

  .agent-command-history__footer {
    flex-wrap: wrap;
  }

  .agent-command-history__footer span,
  .agent-command-history__footer button {
    font-size: 14px;
  }
}
</style>
