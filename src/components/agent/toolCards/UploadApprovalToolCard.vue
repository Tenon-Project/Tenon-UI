<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-upload-approval" :class="`is-${model.mode}`">
      <div class="agent-upload-approval__rows">
        <div>
          <v-icon icon="mdi-crosshairs-gps" />
          <span>目标</span>
          <strong>{{ model.target }}</strong>
        </div>
        <div>
          <v-icon icon="mdi-file-outline" />
          <span>源文件</span>
          <strong>{{ model.source }}</strong>
        </div>
        <div>
          <v-icon icon="mdi-folder-outline" />
          <span>远程路径</span>
          <strong>{{ model.remote }}</strong>
        </div>
        <div>
          <v-icon icon="mdi-chart-pie" />
          <span>大小</span>
          <strong>{{ model.size }}</strong>
        </div>
        <template v-if="model.mode === 'created'">
          <div>
            <v-icon icon="mdi-card-account-details-outline" />
            <span>请求 ID</span>
            <strong>{{ model.taskUuid }}</strong>
          </div>
          <div>
            <v-icon icon="mdi-sync" />
            <span>分发状态</span>
            <strong class="agent-upload-approval__task-status">{{ model.taskStatusLabel }}<i /></strong>
          </div>
          <div>
            <v-icon icon="mdi-folder-download-outline" />
            <span>目标目录</span>
            <strong>{{ model.receiveDirectory }}</strong>
          </div>
        </template>
      </div>

      <div v-if="model.mode === 'created'" class="agent-upload-approval__result">
        <v-icon icon="mdi-send-check-outline" />
        <span>{{ model.resultText }}</span>
      </div>

      <div v-else-if="model.mode === 'failed'" class="agent-upload-approval__error">
        <v-icon icon="mdi-alert-outline" />
        <span>{{ model.errorText }}</span>
      </div>

      <div v-else class="agent-upload-approval__warning">
        <v-icon icon="mdi-alert-outline" />
        <span>{{ model.warningText }}</span>
      </div>
    </div>

    <template v-if="model.mode !== 'failed'" #footer>
      <div v-if="model.mode === 'created'" class="agent-upload-approval__result-footer">
        <button type="button" @click="emitAction('copy', model.actionLabel, { text: model.rawTaskUuid })">
          {{ model.actionLabel }}
          <v-icon icon="mdi-content-copy" />
        </button>
      </div>
      <div v-else-if="model.mode === 'approval'" class="agent-upload-approval__footer">
        <span class="agent-upload-approval__deadline">
          <v-icon icon="mdi-clock-outline" />
          <strong>{{ model.deadlineLabel.split(' ')[0] }}</strong>
          {{ model.deadlineLabel.split(' ').slice(1).join(' ') }}
        </span>
        <span class="agent-upload-approval__actions">
          <button class="agent-upload-approval__reject" type="button" @click="emitAction('reject', model.rejectLabel)">
            <v-icon icon="mdi-close" />
            {{ model.rejectLabel }}
          </button>
          <button class="agent-upload-approval__approve" type="button" @click="emitAction('approve', model.approveLabel)">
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
import { buildUploadApprovalCardModel } from './uploadApprovalCard.ts'
import { toolCardAction } from './toolCardActions.ts'
type ToolCardData = Record<string, any>

const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildUploadApprovalCardModel(props.tool))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-upload-approval {
  display: grid;
  gap: 10px;
  padding: 0 14px 12px;
}

.agent-upload-approval__rows {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-upload-approval__rows div {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.3fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 40px;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-upload-approval__rows div:last-child {
  border-bottom: 0;
}

.agent-upload-approval__rows span {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
}

.agent-upload-approval__rows strong {
  overflow-wrap: anywhere;
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 13px;
  font-weight: 500;
}

.agent-upload-approval__rows :deep(.v-icon) {
  color: #3b82f6;
  font-size: 17px;
}

.agent-upload-approval__warning {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 8px 12px;
  border: 1px solid rgba(245, 158, 11, 0.36);
  border-radius: 8px;
  color: #f59e0b;
  background: rgba(245, 158, 11, 0.08);
  font-size: 12px;
  font-weight: 500;
}

.agent-upload-approval__result,
.agent-upload-approval__error {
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

.agent-upload-approval__result {
  border: 1px solid rgba(34, 197, 94, 0.3);
  color: #16a34a;
  background: rgba(34, 197, 94, 0.08);
}

.agent-upload-approval__error {
  border: 1px solid rgba(239, 68, 68, 0.32);
  color: var(--agent-error, #ef4444);
  background: rgba(239, 68, 68, 0.08);
}

.agent-upload-approval__warning :deep(.v-icon),
.agent-upload-approval__result :deep(.v-icon),
.agent-upload-approval__error :deep(.v-icon) {
  font-size: 17px;
}

.agent-upload-approval__task-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--agent-accent) !important;
}

.agent-upload-approval__task-status i {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--agent-accent);
}

.agent-upload-approval__footer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  width: 100%;
  min-width: 0;
}

.agent-upload-approval__deadline {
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

.agent-upload-approval__deadline strong {
  color: #f59e0b;
  font-size: 13px;
}

.agent-upload-approval__actions {
  display: inline-flex;
  gap: 8px;
}

.agent-upload-approval__actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 32px;
  min-width: 92px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 500;
  cursor: default;
}

.agent-upload-approval__actions :deep(.v-icon) {
  font-size: 15px;
}

.agent-upload-approval__reject {
  border: 1px solid rgba(239, 68, 68, 0.44);
  color: var(--agent-error, #ef4444);
  background: rgba(239, 68, 68, 0.08);
}

.agent-upload-approval__approve {
  border: 1px solid transparent;
  color: #fff;
  background: rgb(var(--v-theme-primary));
}

.agent-upload-approval__result-footer {
  display: flex;
  justify-content: flex-end;
  width: 100%;
}

.agent-upload-approval__result-footer button {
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
  .agent-upload-approval {
    padding: 0 12px 12px;
  }

  .agent-upload-approval__rows div {
    grid-template-columns: 20px minmax(0, 1fr);
    padding-block: 8px;
    padding-inline: 10px;
  }

  .agent-upload-approval__rows strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-upload-approval__rows span,
  .agent-upload-approval__warning,
  .agent-upload-approval__deadline,
  .agent-upload-approval__actions button {
    font-size: 11px;
  }

  .agent-upload-approval__warning,
  .agent-upload-approval__result,
  .agent-upload-approval__error {
    align-items: flex-start;
    padding: 10px;
  }

  .agent-upload-approval__footer {
    grid-template-columns: 1fr;
    gap: 8px;
  }

  .agent-upload-approval__actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .agent-upload-approval__actions button {
    min-width: 0;
    min-height: 30px;
  }

  .agent-upload-approval__result-footer {
    justify-content: flex-start;
  }
}
</style>
