<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-read-file-card" :class="`is-${model.mode}`">
      <div class="agent-read-file-card__request">
        <div v-for="row in model.requestRows" :key="row.key" class="agent-read-file-card__request-row">
          <v-icon :icon="row.icon" />
          <span>{{ row.label }}</span>
          <strong :class="{ 'is-monospace': row.monospace }">{{ row.value }}</strong>
        </div>
      </div>

      <template v-if="model.running">
        <div class="agent-read-file-card__progress" aria-label="文件内容请求进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
        <p class="agent-read-file-card__running-text">{{ model.runningText }}</p>
      </template>

      <template v-else-if="model.failed">
        <div class="agent-read-file-card__error">
          <v-icon icon="mdi-alert-outline" />
          <div>
            <strong>{{ model.errorTitle }}</strong>
            <span>{{ model.reason }}</span>
          </div>
        </div>
      </template>

      <template v-else-if="model.dispatched">
        <div class="agent-read-file-card__dispatched">
          <v-icon icon="mdi-send-check-outline" />
          <div>
            <strong>请求已下发</strong>
            <span>{{ model.dispatchedText }}</span>
            <code>{{ model.requestId }}</code>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="agent-read-file-card__meta">
          <div>
            <span>文件</span>
            <strong>{{ model.fileName }}</strong>
          </div>
          <div>
            <span>大小</span>
            <strong>{{ model.fileSize }}</strong>
          </div>
          <div>
            <span>编码</span>
            <strong>{{ model.encoding }}</strong>
          </div>
        </div>
        <pre class="agent-read-file-card__content">{{ model.contentPreview }}</pre>
      </template>
    </div>

    <template v-if="model.footerText || model.actionLabel" #footer>
      <span>{{ model.footerText }}</span>
      <button type="button" class="agent-read-file-card__action" @click="emitAction(model.dispatched ? 'query-node-result' : 'copy', model.actionLabel, { requestId: model.requestId, text: model.contentPreview })">
        {{ model.actionLabel }}
        <v-icon icon="mdi-content-copy" />
      </button>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildReadFileCardModel } from './readFileCard.ts'
import { toolCardAction } from './toolCardActions.ts'

type ToolCardData = Record<string, any>
const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildReadFileCardModel(props.tool))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-read-file-card {
  display: grid;
  gap: 12px;
  padding: 0 14px 14px;
}

.agent-read-file-card.is-running {
  gap: 0;
}

.agent-read-file-card__request {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
}

.agent-read-file-card__request-row {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.34fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding: 8px 12px;
}

.agent-read-file-card__request-row + .agent-read-file-card__request-row {
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-read-file-card__request-row :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-read-file-card__request-row span {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
}

.agent-read-file-card__request-row strong {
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

.agent-read-file-card__progress {
  height: 3px;
  margin-top: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-read-file-card__progress i {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-read-file-card__running-text {
  margin: 10px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-read-file-card__meta {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(88px, 0.5fr) minmax(88px, 0.5fr);
  gap: 8px;
}

.agent-read-file-card__meta div {
  min-width: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-read-file-card__meta span {
  display: block;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 11px;
  font-weight: 500;
}

.agent-read-file-card__meta strong {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-read-file-card__content {
  max-height: 220px;
  overflow: auto;
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-on-surface), 0.04);
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.agent-read-file-card__error,
.agent-read-file-card__dispatched {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
  padding: 10px 12px;
  border-radius: 8px;
}

.agent-read-file-card__error {
  background: rgba(var(--v-theme-error), 0.08);
}

.agent-read-file-card__dispatched {
  background: rgba(var(--v-theme-primary), 0.08);
}

.agent-read-file-card__error :deep(.v-icon),
.agent-read-file-card__dispatched :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-read-file-card__error div,
.agent-read-file-card__dispatched div {
  min-width: 0;
}

.agent-read-file-card__error strong,
.agent-read-file-card__dispatched strong {
  display: block;
  margin-bottom: 2px;
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  font-weight: 600;
}

.agent-read-file-card__error span,
.agent-read-file-card__dispatched span,
.agent-read-file-card__dispatched code {
  display: block;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 400;
  overflow-wrap: anywhere;
}

.agent-read-file-card__dispatched code {
  margin-top: 4px;
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
}

.agent-read-file-card__action {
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
  .agent-read-file-card {
    gap: 10px;
    padding: 0 12px 12px;
  }

  .agent-read-file-card__request-row {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 8px;
    min-height: 34px;
    padding: 8px 10px;
  }

  .agent-read-file-card__request-row strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-read-file-card__request-row span,
  .agent-read-file-card__running-text {
    font-size: 11px;
  }

  .agent-read-file-card__request-row :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-read-file-card__progress {
    margin-top: 10px;
  }

  .agent-read-file-card__running-text {
    margin-top: 8px;
  }

  .agent-read-file-card__meta {
    grid-template-columns: 1fr;
  }

  .agent-read-file-card__content {
    max-height: 260px;
    padding: 10px;
    font-size: 11px;
  }
}
</style>
