<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-download-card" :class="`is-${model.mode}`">
      <div class="agent-download-card__rows">
        <div v-for="row in model.rows" :key="row.key" class="agent-download-card__row">
          <v-icon :icon="row.icon" />
          <span>{{ row.label }}</span>
          <strong :class="{ 'is-monospace': row.monospace }">{{ row.value }}</strong>
        </div>
      </div>

      <template v-if="model.running">
        <div class="agent-download-card__progress" aria-label="节点文件下载请求进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
        <p class="agent-download-card__running-text">{{ model.runningText }}</p>
      </template>

      <template v-else-if="model.result">
        <div class="agent-download-card__meta">
          <div v-for="row in model.metaRows" :key="row.key">
            <span>{{ row.label }}</span>
            <strong>{{ row.value }}</strong>
          </div>
        </div>
        <pre class="agent-download-card__content">{{ model.contentPreview }}</pre>
      </template>

      <template v-else-if="model.failed">
        <div class="agent-download-card__error">
          <v-icon icon="mdi-alert-outline" />
          <span>{{ model.errorText }}</span>
        </div>
      </template>

      <template v-else>
        <div class="agent-download-card__warning">
          <v-icon icon="mdi-alert-outline" />
          <span>{{ model.warningText }}</span>
        </div>
      </template>
    </div>

    <template v-if="model.footerText || model.actionLabel" #footer>
      <span>{{ model.footerText }}</span>
      <button v-if="model.actionLabel" type="button" class="agent-download-card__action" @click="emitAction('copy', model.actionLabel, { text: model.contentPreview })">
        {{ model.actionLabel }}
        <v-icon icon="mdi-content-copy" />
      </button>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildDownloadApprovalCardModel } from './downloadApprovalCard.ts'
import { toolCardAction } from './toolCardActions.ts'

type ToolCardData = Record<string, any>
const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildDownloadApprovalCardModel(props.tool))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-download-card {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.agent-download-card.is-running {
  gap: 0;
}

.agent-download-card__rows {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-download-card__row {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.3fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding: 0 12px;
}

.agent-download-card__row + .agent-download-card__row {
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-download-card__row :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-download-card__row span {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
}

.agent-download-card__row strong {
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

.agent-download-card__progress {
  height: 3px;
  margin-top: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-download-card__progress i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-download-card__running-text {
  margin: 10px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-download-card__meta {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(88px, 0.5fr) minmax(88px, 0.5fr);
  gap: 8px;
}

.agent-download-card__meta div {
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-download-card__meta span {
  display: block;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 11px;
  font-weight: 500;
}

.agent-download-card__meta strong {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-download-card__content {
  max-height: 190px;
  overflow: hidden;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-on-surface), 0.04);
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.agent-download-card__warning,
.agent-download-card__error {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 0 12px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 500;
}

.agent-download-card__warning {
  border: 1px solid rgba(239, 68, 68, 0.34);
  color: var(--agent-error, #ef4444);
  background: rgba(239, 68, 68, 0.08);
}

.agent-download-card__error {
  border: 1px solid rgba(239, 68, 68, 0.34);
  color: var(--agent-error, #ef4444);
  background: rgba(239, 68, 68, 0.08);
}

.agent-download-card__warning :deep(.v-icon),
.agent-download-card__error :deep(.v-icon) {
  font-size: 17px;
}

.agent-download-card__action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  color: var(--agent-accent);
  background: transparent;
  font-size: 12px;
  font-weight: 500;
  cursor: default;
}

@container (max-width: 520px) {
  .agent-download-card {
    padding: 0 12px 12px;
  }

  .agent-download-card__row {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 8px 10px;
    min-height: 34px;
    padding: 8px 10px;
  }

  .agent-download-card__row strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-download-card__row span,
  .agent-download-card__running-text {
    font-size: 11px;
  }

  .agent-download-card__meta {
    grid-template-columns: 1fr;
  }

  .agent-download-card__warning,
  .agent-download-card__error {
    align-items: flex-start;
    padding: 10px;
  }
}
</style>
