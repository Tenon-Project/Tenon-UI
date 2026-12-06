<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-wsfile-card">
      <div class="agent-wsfile-card__action">
        <v-icon :icon="model.shell.icon" />
        <span>{{ t(model.actionLabelKey) }}</span>
      </div>

      <div v-if="model.running" class="agent-wsfile-card__running">
        <span class="agent-wsfile-card__spinner" aria-hidden="true" />
        <span>{{ t('agent.toolCard.workspace.runningHint') }}</span>
      </div>

      <div v-else-if="model.failed" class="agent-wsfile-card__error">
        <v-icon icon="mdi-alert-outline" />
        <span>{{ model.error || t('agent.toolCard.workspace.failedHint') }}</span>
      </div>

      <template v-else>
        <div v-if="model.fields.length" class="agent-wsfile-card__fields">
          <div v-for="row in model.fields" :key="row.key" class="agent-wsfile-card__field">
            <span>{{ t(row.labelKey) }}</span>
            <strong :class="{ 'is-monospace': row.monospace }" :title="row.value">{{ row.value }}</strong>
          </div>
        </div>
        <p v-else class="agent-wsfile-card__empty">{{ t('agent.toolCard.workspace.emptyResult') }}</p>
      </template>
    </div>

    <template v-if="!model.running && !model.failed" #footer>
      <span v-if="model.expiresSeconds > 0" class="agent-wsfile-card__expires">
        {{ t('agent.toolCard.workspace.expiresNote', { seconds: model.expiresSeconds }) }}
      </span>
      <button
        v-if="model.downloadUrl || model.artifactId"
        type="button"
        class="agent-wsfile-card__action-btn"
        @click="download"
      >
        {{ t('agent.toolCard.workspace.download') }}
        <v-icon icon="mdi-download-outline" />
      </button>
      <button
        v-if="model.downloadUrl"
        type="button"
        class="agent-wsfile-card__action-btn"
        @click="copyLink"
      >
        {{ t('agent.toolCard.workspace.copyLink') }}
        <v-icon icon="mdi-content-copy" />
      </button>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ToolCardShell from './ToolCardShell.vue'
import { buildWorkspaceFileCardModel } from './workspaceFileCard.ts'
import { toolCardAction } from './toolCardActions.ts'

type ToolCardData = Record<string, any>
const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const { t } = useI18n()
const model = computed(() => buildWorkspaceFileCardModel(props.tool))

/** 交给动作层下载：优先结果里的预签名链接，动作层可用 artifactId 换新链接。 */
function download() {
  emit('action', toolCardAction(props.tool, 'workspace-download', t('agent.toolCard.workspace.download'), {
    url: model.value.downloadUrl,
    artifact_id: model.value.artifactId,
    name: model.value.fileName,
  }))
}

function copyLink() {
  emit('action', toolCardAction(props.tool, 'copy', t('agent.toolCard.workspace.copyLink'), {
    text: model.value.downloadUrl,
  }))
}
</script>

<style scoped>
.agent-wsfile-card {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.agent-wsfile-card__action {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--agent-accent);
  font-size: 12px;
  font-weight: 600;
}

.agent-wsfile-card__action :deep(.v-icon) {
  font-size: 16px;
}

.agent-wsfile-card__fields {
  display: grid;
  gap: 6px;
}

.agent-wsfile-card__field {
  display: grid;
  grid-template-columns: minmax(64px, 0.3fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 32px;
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-wsfile-card__field span {
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 11px;
  font-weight: 500;
}

.agent-wsfile-card__field strong {
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow-wrap: anywhere;
}

.is-monospace {
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
}

.agent-wsfile-card__empty {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 12px;
}

.agent-wsfile-card__running,
.agent-wsfile-card__error {
  display: flex;
  align-items: center;
  gap: 8px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
}

.agent-wsfile-card__error {
  color: var(--aui-destructive, #dc2626);
  overflow-wrap: anywhere;
}

.agent-wsfile-card__spinner {
  width: 12px;
  height: 12px;
  border: 1.5px solid rgba(var(--v-theme-on-surface), 0.2);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: aui-wsfile-spin 1s linear infinite;
}

.agent-wsfile-card__expires {
  margin-right: auto;
  color: rgba(var(--v-theme-on-surface), 0.5);
  font-size: 11px;
}

.agent-wsfile-card__action-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  border: 0;
  color: var(--agent-accent);
  background: transparent;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.agent-wsfile-card__action-btn :deep(.v-icon) {
  font-size: 14px;
}

@keyframes aui-wsfile-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .agent-wsfile-card__spinner {
    animation: none;
  }
}

@container (max-width: 440px) {
  .agent-wsfile-card {
    gap: 8px;
    padding: 0 12px 12px;
  }

  .agent-wsfile-card__field {
    grid-template-columns: 1fr;
    gap: 2px;
  }

  .agent-wsfile-card__expires {
    width: 100%;
    margin-right: 0;
  }
}
</style>
