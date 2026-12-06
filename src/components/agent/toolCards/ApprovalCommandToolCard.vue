<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-approval-card" :class="`is-${model.mode}`">
      <template v-if="model.mode === 'submitted'">
        <div class="agent-approval-card__rows">
          <div>
            <v-icon icon="mdi-crosshairs-gps" />
            <span>目标</span>
            <strong>{{ model.target }}</strong>
          </div>
          <div>
            <v-icon icon="mdi-card-account-details-outline" />
            <span>任务 UUID</span>
            <strong>{{ model.taskUuid }}</strong>
          </div>
          <div>
            <v-icon icon="mdi-sync" />
            <span>状态</span>
            <strong class="agent-approval-card__task-status">{{ model.taskStatusLabel }}<i /></strong>
          </div>
          <div>
            <v-icon icon="mdi-console-line" />
            <span>命令</span>
            <strong class="agent-approval-card__command-inline">{{ model.commandPreview }}</strong>
          </div>
        </div>
        <div class="agent-approval-card__progress" aria-label="命令任务执行进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
      </template>

      <template v-else>
        <div class="agent-approval-card__rows">
          <div>
            <v-icon icon="mdi-crosshairs-gps" />
            <span>目标</span>
            <strong>{{ model.target }}</strong>
          </div>
          <div>
            <v-icon icon="mdi-folder-outline" />
            <span>目录</span>
            <strong>{{ model.basePath }}</strong>
          </div>
        </div>

        <div class="agent-approval-card__command">
          <span>
            <v-icon icon="mdi-console-line" />
            命令预览
          </span>
          <pre><code>{{ model.command }}</code></pre>
        </div>

        <div class="agent-approval-card__warning">
          <v-icon icon="mdi-alert-outline" />
          <span>{{ model.warningText }}</span>
        </div>
      </template>
    </div>

    <template #footer>
      <div v-if="model.mode === 'submitted'" class="agent-approval-card__result-footer">
        <button type="button" @click="emitAction('open-command-task', model.resultActionLabel, { taskId: model.rawTaskUuid })">
          {{ model.resultActionLabel }}
          <v-icon icon="mdi-chevron-right" />
        </button>
      </div>
      <div v-else class="agent-approval-card__footer">
        <span class="agent-approval-card__deadline">
          <v-icon icon="mdi-clock-outline" />
          {{ model.deadlineLabel }}
        </span>
        <span v-if="model.protocolLabel" class="agent-approval-card__protocol">{{ model.protocolLabel }}</span>
        <span class="agent-approval-card__actions">
          <button class="agent-approval-card__reject" type="button" @click="emitAction('reject', model.rejectLabel)">
            <v-icon icon="mdi-close" />
            {{ model.rejectLabel }}
          </button>
          <button class="agent-approval-card__approve" type="button" @click="emitAction('approve', model.approveLabel)">
            <v-icon icon="mdi-check" />
            {{ model.approveLabel }}
          </button>
        </span>
      </div>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildApprovalCommandCardModel } from './approvalCommandCard.ts'
import { toolCardAction } from './toolCardActions.ts'

type ToolCardData = Record<string, any>
const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildApprovalCommandCardModel(props.tool))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-approval-card {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.agent-approval-card.is-submitted {
  gap: 12px;
}

.agent-approval-card.is-submitted .agent-approval-card__rows {
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
}

.agent-approval-card.is-submitted .agent-approval-card__rows div:first-child {
  border-top: 0;
}

.agent-approval-card__rows {
  display: grid;
  overflow: hidden;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-approval-card__rows div {
  display: grid;
  grid-template-columns: 24px 92px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 40px;
  padding: 8px 12px;
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-approval-card__rows span,
.agent-approval-card__command span {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
}

.agent-approval-card__rows strong {
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-approval-card__command-inline {
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
}

.agent-approval-card__rows :deep(.v-icon),
.agent-approval-card__command :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-approval-card.is-approval .agent-approval-card__rows :deep(.v-icon),
.agent-approval-card.is-approval .agent-approval-card__command :deep(.v-icon) {
  color: #f59e0b;
}

.agent-approval-card__task-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--agent-accent) !important;
}

.agent-approval-card__task-status i {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--agent-accent);
}

.agent-approval-card__progress {
  height: 3px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-approval-card__progress i {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-approval-card__command {
  display: grid;
  gap: 6px;
}

.agent-approval-card__command span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}

.agent-approval-card__command pre {
  overflow: auto;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.agent-approval-card__warning {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 8px 12px;
  border: 1px solid rgba(245, 158, 11, 0.36);
  border-radius: 8px;
  color: #f59e0b;
  background: rgba(245, 158, 11, 0.08);
  font-size: 12px;
  font-weight: 500;
}

.agent-approval-card__warning :deep(.v-icon) {
  font-size: 17px;
}

.agent-approval-card__footer {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  width: 100%;
  min-width: 0;
}

.agent-approval-card__result-footer {
  display: flex;
  justify-content: flex-end;
  width: 100%;
}

.agent-approval-card__result-footer button {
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

.agent-approval-card__result-footer :deep(.v-icon) {
  font-size: 17px;
}

.agent-approval-card__deadline,
.agent-approval-card__protocol {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-approval-card__actions {
  display: inline-flex;
  gap: 8px;
}

.agent-approval-card__actions button {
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

.agent-approval-card__actions :deep(.v-icon) {
  font-size: 15px;
}

.agent-approval-card__reject {
  border: 1px solid rgba(239, 68, 68, 0.44);
  color: var(--agent-error, #ef4444);
  background: rgba(239, 68, 68, 0.08);
}

.agent-approval-card__approve {
  border: 1px solid transparent;
  color: #fff;
  background: rgb(var(--v-theme-primary));
}

@container (max-width: 520px) {
  .agent-approval-card {
    padding: 0 12px 12px;
  }

  .agent-approval-card__rows div {
    grid-template-columns: 20px minmax(0, 1fr);
    padding-block: 8px;
  }

  .agent-approval-card__rows strong {
    grid-column: 2;
  }

  .agent-approval-card__rows span,
  .agent-approval-card__command span {
    font-size: 11px;
  }

  .agent-approval-card__rows strong,
  .agent-approval-card__command pre {
    font-size: 12px;
  }

  .agent-approval-card__result-footer button {
    min-height: 28px;
    font-size: 12px;
  }

  .agent-approval-card__footer {
    grid-template-columns: 1fr;
    gap: 8px;
  }

  .agent-approval-card__actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .agent-approval-card__actions button {
    min-width: 0;
    min-height: 30px;
    font-size: 12px;
  }
}
</style>
