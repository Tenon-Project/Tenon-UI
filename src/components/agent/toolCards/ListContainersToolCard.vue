<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-list-containers-card" :class="`is-${model.mode}`">
      <div class="agent-list-containers-card__request">
        <div v-for="row in model.requestRows" :key="row.key" class="agent-list-containers-card__request-row">
          <v-icon :icon="row.icon" />
          <span>{{ row.label }}</span>
          <strong>{{ row.value }}</strong>
        </div>
      </div>

      <template v-if="model.running">
        <div class="agent-list-containers-card__progress" aria-label="容器列表请求进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
        <p class="agent-list-containers-card__running-text">{{ model.runningText }}</p>
      </template>

      <template v-else-if="model.failed">
        <div class="agent-list-containers-card__error">
          <v-icon icon="mdi-alert-outline" />
          <div>
            <strong>{{ model.errorTitle }}</strong>
            <span>{{ model.reason }}</span>
          </div>
        </div>
      </template>

      <template v-else-if="model.dispatched">
        <div class="agent-list-containers-card__dispatched">
          <v-icon icon="mdi-send-check-outline" />
          <div>
            <strong>请求已下发</strong>
            <span>{{ model.dispatchedText }}</span>
            <code>{{ model.requestId }}</code>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="agent-list-containers-card__table">
          <div class="agent-list-containers-card__head">
            <span>容器</span>
            <span>镜像</span>
            <span>状态</span>
            <span>端口</span>
          </div>
          <div v-for="container in model.containers" :key="container.id" class="agent-list-containers-card__row">
            <strong>
              <v-icon icon="mdi-cube-outline" />
              {{ container.name }}
            </strong>
            <span>{{ container.image }}</span>
            <span class="agent-list-containers-card__state" :class="`is-${container.statusTone}`">
              <i />
              {{ container.status }}
            </span>
            <span>{{ container.ports }}</span>
          </div>
          <div v-if="model.containers.length === 0" class="agent-tool-empty">没有容器数据</div>
        </div>
      </template>
    </div>

    <template v-if="model.footerText || model.actionLabel" #footer>
      <span class="agent-list-containers-card__summary">
        <span>{{ model.footerText }}</span>
        <span>· <strong class="is-success">{{ model.runningCount }}</strong> 运行中</span>
        <span>· <strong class="is-muted">{{ model.stoppedCount }}</strong> 已停止</span>
      </span>
      <button type="button" class="agent-list-containers-card__action" @click="emitAction(model.dispatched ? 'query-node-result' : 'open-node-docker', model.actionLabel, { requestId: model.requestId, nodeUuid: model.nodeUuid })">
        {{ model.actionLabel }}
        <v-icon icon="mdi-chevron-right" />
      </button>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildListContainersCardModel } from './listContainersCard.ts'
import { toolCardAction } from './toolCardActions.ts'

type ToolCardData = Record<string, any>
const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildListContainersCardModel(props.tool))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-list-containers-card {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.agent-list-containers-card.is-running {
  gap: 0;
}

.agent-list-containers-card__request {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
}

.agent-list-containers-card__request-row {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.3fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding: 8px 12px;
}

.agent-list-containers-card__request-row + .agent-list-containers-card__request-row {
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-list-containers-card__request-row :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-list-containers-card__request-row span,
.agent-list-containers-card__head {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-weight: 500;
}

.agent-list-containers-card__request-row span {
  overflow: hidden;
  font-size: 12px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-list-containers-card__request-row strong {
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: 0;
  overflow-wrap: anywhere;
}

.agent-list-containers-card__progress {
  height: 3px;
  margin-top: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-list-containers-card__progress i {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-list-containers-card__running-text {
  margin: 10px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-list-containers-card__table {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
}

.agent-list-containers-card__head,
.agent-list-containers-card__row {
  display: grid;
  grid-template-columns: minmax(160px, 1.1fr) minmax(140px, 1fr) minmax(96px, 0.62fr) minmax(120px, 0.82fr);
  gap: 10px;
  align-items: center;
  min-height: 36px;
  padding: 0 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-list-containers-card__head {
  background: rgba(var(--v-theme-on-surface), 0.035);
  font-size: 12px;
}

.agent-list-containers-card__row:last-child {
  border-bottom: 0;
}

.agent-list-containers-card__row strong {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.agent-list-containers-card__row span {
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 12px;
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-list-containers-card__row :deep(.v-icon) {
  flex: 0 0 auto;
  color: var(--agent-accent);
  font-size: 15px;
}

.agent-list-containers-card__state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}

.agent-list-containers-card__state i {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: currentColor;
}

.agent-list-containers-card__state.is-running,
.is-success {
  color: rgb(var(--v-theme-success));
}

.agent-list-containers-card__state.is-stopped,
.is-muted {
  color: rgba(var(--v-theme-on-surface), 0.54);
}

.agent-list-containers-card__state.is-paused {
  color: #f59e0b;
}

.agent-list-containers-card__error,
.agent-list-containers-card__dispatched {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 44px;
  padding: 10px 12px;
  border-radius: 8px;
}

.agent-list-containers-card__error {
  border: 1px solid rgba(239, 68, 68, 0.3);
  background: rgba(239, 68, 68, 0.08);
}

.agent-list-containers-card__dispatched {
  border: 1px solid rgba(59, 130, 246, 0.28);
  background: rgba(59, 130, 246, 0.08);
}

.agent-list-containers-card__error :deep(.v-icon),
.agent-list-containers-card__dispatched :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-list-containers-card__error div,
.agent-list-containers-card__dispatched div {
  min-width: 0;
}

.agent-list-containers-card__error strong,
.agent-list-containers-card__dispatched strong {
  display: block;
  margin-bottom: 2px;
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  font-weight: 600;
}

.agent-list-containers-card__error span,
.agent-list-containers-card__dispatched span,
.agent-list-containers-card__dispatched code {
  display: block;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 400;
  overflow-wrap: anywhere;
}

.agent-list-containers-card__dispatched code {
  margin-top: 4px;
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
}

.agent-list-containers-card__summary,
.agent-list-containers-card__action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.agent-list-containers-card__summary {
  flex-wrap: wrap;
  row-gap: 4px;
}

.agent-list-containers-card__summary > span {
  white-space: nowrap;
}

.agent-list-containers-card__action {
  min-height: 28px;
  border: 0;
  color: var(--agent-accent);
  background: transparent;
  font-size: 12px;
  font-weight: 500;
  cursor: default;
}

.agent-tool-empty {
  padding: 14px 12px;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 12px;
  text-align: center;
}

@container (max-width: 560px) {
  .agent-list-containers-card {
    gap: 10px;
    padding: 0 12px 12px;
  }

  .agent-list-containers-card.is-running {
    gap: 0;
  }

  .agent-list-containers-card__request-row {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 8px;
    min-height: 34px;
    padding: 8px 10px;
  }

  .agent-list-containers-card__request-row span {
    font-size: 11px;
  }

  .agent-list-containers-card__request-row strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-list-containers-card__progress {
    margin-top: 10px;
  }

  .agent-list-containers-card__running-text {
    margin-top: 8px;
    font-size: 11px;
  }

  .agent-list-containers-card__head {
    display: none;
  }

  .agent-list-containers-card__row {
    grid-template-columns: 1fr;
    gap: 4px;
    min-height: auto;
    padding: 10px;
    font-size: 11px;
  }

  .agent-list-containers-card__row span {
    white-space: normal;
  }

  .agent-list-containers-card__error,
  .agent-list-containers-card__dispatched {
    grid-template-columns: 20px minmax(0, 1fr);
    min-height: auto;
    padding: 10px;
  }

  :deep(.agent-call-card__footer) {
    flex-wrap: wrap;
    align-items: flex-start;
    height: auto;
    padding-block: 8px 12px;
  }

  .agent-list-containers-card__summary {
    width: 100%;
  }

  .agent-list-containers-card__action {
    margin-left: auto;
  }
}
</style>
