<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-list-files-card" :class="`is-${model.mode}`">
      <div class="agent-list-files-card__request">
        <div v-for="row in model.requestRows" :key="row.key" class="agent-list-files-card__request-row">
          <v-icon :icon="row.icon" />
          <span>{{ row.label }}</span>
          <strong :class="{ 'is-monospace': row.monospace }">{{ row.value }}</strong>
        </div>
      </div>

      <template v-if="model.running">
        <div class="agent-list-files-card__progress" aria-label="文件列表请求进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
        <p class="agent-list-files-card__running-text">{{ model.runningText }}</p>
      </template>

      <template v-else-if="model.failed">
        <div class="agent-list-files-card__error">
          <v-icon icon="mdi-alert-outline" />
          <div>
            <strong>{{ model.errorTitle }}</strong>
            <span>{{ model.reason }}</span>
          </div>
        </div>
      </template>

      <template v-else-if="model.dispatched">
        <div class="agent-list-files-card__dispatched">
          <v-icon icon="mdi-send-check-outline" />
          <div>
            <strong>请求已下发</strong>
            <span>{{ model.dispatchedText }}</span>
            <code>{{ model.requestId }}</code>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="agent-list-files-card__table">
          <div class="agent-list-files-card__head">
            <span>名称</span>
            <span>类型</span>
            <span>大小</span>
            <span>权限</span>
          </div>
          <div v-for="entry in model.entries" :key="entry.id" class="agent-list-files-card__row">
            <strong>
              <v-icon :icon="entry.icon" :class="`is-${entry.tone}`" />
              {{ entry.name }}
            </strong>
            <span>{{ entry.typeLabel }}</span>
            <span>{{ entry.size }}</span>
            <span class="is-monospace">{{ entry.mode }}</span>
          </div>
          <div v-if="model.entries.length === 0" class="agent-tool-empty">没有文件列表数据</div>
        </div>
      </template>
    </div>

    <template v-if="model.footerText || model.actionLabel" #footer>
      <span>{{ model.footerText }}</span>
      <button type="button" class="agent-list-files-card__action" @click="emitAction(model.dispatched ? 'query-node-result' : 'open-node-files', model.actionLabel, { requestId: model.requestId, nodeUuid: model.nodeUuid, path: model.path })">
        {{ model.actionLabel }}
        <v-icon icon="mdi-chevron-right" />
      </button>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildListFilesCardModel } from './listFilesCard.ts'
import { toolCardAction } from './toolCardActions.ts'

type ToolCardData = Record<string, any>
const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildListFilesCardModel(props.tool))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-list-files-card {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.agent-list-files-card.is-running {
  gap: 0;
}

.agent-list-files-card__request {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
}

.agent-list-files-card__request-row {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.3fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding: 8px 12px;
}

.agent-list-files-card__request-row + .agent-list-files-card__request-row {
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-list-files-card__request-row :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-list-files-card__request-row span,
.agent-list-files-card__head {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-weight: 500;
}

.agent-list-files-card__request-row span {
  overflow: hidden;
  font-size: 12px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-list-files-card__request-row strong {
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: 0;
  overflow-wrap: anywhere;
}

.is-monospace {
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
}

.agent-list-files-card__progress {
  height: 3px;
  margin-top: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-list-files-card__progress i {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-list-files-card__running-text {
  margin: 10px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-list-files-card__table {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
}

.agent-list-files-card__head,
.agent-list-files-card__row {
  display: grid;
  grid-template-columns: minmax(170px, 1.3fr) minmax(90px, 0.7fr) minmax(110px, 0.8fr) minmax(88px, 0.6fr);
  gap: 10px;
  align-items: center;
  min-height: 36px;
  padding: 0 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-list-files-card__head {
  background: rgba(var(--v-theme-on-surface), 0.035);
  font-size: 12px;
}

.agent-list-files-card__row:last-child {
  border-bottom: 0;
}

.agent-list-files-card__row strong {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.agent-list-files-card__row span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-list-files-card__row span {
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 12px;
  font-weight: 400;
}

.agent-list-files-card__row :deep(.v-icon) {
  flex: 0 0 auto;
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-list-files-card__row :deep(.v-icon.is-directory) {
  color: #3b82f6;
}

.agent-list-files-card__row :deep(.v-icon.is-file) {
  color: #3b82f6;
}

.agent-list-files-card__error,
.agent-list-files-card__dispatched {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 44px;
  padding: 10px 12px;
  border-radius: 8px;
}

.agent-list-files-card__error {
  border: 1px solid rgba(239, 68, 68, 0.3);
  background: rgba(239, 68, 68, 0.08);
}

.agent-list-files-card__dispatched {
  border: 1px solid rgba(59, 130, 246, 0.28);
  background: rgba(59, 130, 246, 0.08);
}

.agent-list-files-card__error :deep(.v-icon),
.agent-list-files-card__dispatched :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-list-files-card__error div,
.agent-list-files-card__dispatched div {
  min-width: 0;
}

.agent-list-files-card__error strong,
.agent-list-files-card__dispatched strong {
  display: block;
  margin-bottom: 2px;
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  font-weight: 600;
}

.agent-list-files-card__error span,
.agent-list-files-card__dispatched span,
.agent-list-files-card__dispatched code {
  display: block;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 400;
  overflow-wrap: anywhere;
}

.agent-list-files-card__dispatched code {
  margin-top: 4px;
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
}

.agent-list-files-card__action {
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

@container (max-width: 560px) {
  .agent-list-files-card {
    gap: 10px;
    padding: 0 12px 12px;
  }

  .agent-list-files-card.is-running {
    gap: 0;
  }

  .agent-list-files-card__request-row {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 8px;
    min-height: 34px;
    padding: 8px 10px;
  }

  .agent-list-files-card__request-row strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-list-files-card__request-row span,
  .agent-list-files-card__running-text {
    font-size: 11px;
  }

  .agent-list-files-card__request-row :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-list-files-card__progress {
    margin-top: 10px;
  }

  .agent-list-files-card__running-text {
    margin-top: 8px;
  }

  .agent-list-files-card__head,
  .agent-list-files-card__row {
    grid-template-columns: minmax(130px, 1.4fr) minmax(62px, 0.6fr) minmax(78px, 0.8fr);
    gap: 8px;
    min-height: 34px;
    padding: 0 10px;
  }

  .agent-list-files-card__head span:nth-child(4),
  .agent-list-files-card__row span:nth-child(4) {
    display: none;
  }

  .agent-list-files-card__head {
    font-size: 11px;
  }

  .agent-list-files-card__row strong,
  .agent-list-files-card__row span {
    font-size: 11px;
  }

  .agent-list-files-card__row :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-list-files-card__error,
  .agent-list-files-card__dispatched {
    grid-template-columns: 1fr;
    justify-items: start;
    padding: 10px;
  }
}
</style>
