<template>
  <div v-if="items.length || unavailable" class="attachment-preview">
    <p v-if="unavailable" class="attachment-preview__hint">{{ t('agent.workspace.composer.attachmentUnavailable') }}</p>
    <v-chip
      v-for="item in items"
      :key="item.artifact_id"
      class="attachment-preview__chip"
      size="small"
      closable
      :color="item.status === 'failed' ? 'error' : undefined"
      :prepend-icon="item.status === 'uploading' ? 'mdi-loading' : 'mdi-file-outline'"
      :title="item.error || item.name"
      variant="tonal"
      @click:close="$emit('remove', item.artifact_id)"
    >
      {{ item.name }}<span v-if="item.status === 'uploading'"> · {{ item.progress }}%</span>
      <button
        v-if="item.status === 'failed'"
        type="button"
        class="attachment-preview__retry"
        :aria-label="t('agent.workspace.composer.retryUpload')"
        @click.stop="$emit('retry', item.artifact_id)"
      >
        <v-icon icon="mdi-refresh" size="13" />
      </button>
    </v-chip>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { UploadItem } from '../../../composables/useAttachmentUpload.ts'

withDefaults(defineProps<{
  items?: UploadItem[]
  unavailable?: boolean
}>(), {
  items: () => [],
  unavailable: false,
})

defineEmits<{
  remove: [artifactId: string]
  retry: [artifactId: string]
}>()

const { t } = useI18n()
</script>

<style scoped>
.attachment-preview {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 4px 14px 8px;
}

.attachment-preview__hint {
  margin: 0;
  color: var(--agent-muted);
  font-size: 11px;
}

.attachment-preview__chip {
  max-width: 240px;
  border: 1px solid var(--agent-border);
  color: var(--agent-text);
  font-size: 12px;
}

.attachment-preview__chip :deep(.v-chip__content) {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attachment-preview__retry {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  margin-left: 4px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: currentColor;
  cursor: pointer;
}

@media (max-width: 560px) {
  .attachment-preview {
    padding-inline: 10px;
  }

  .attachment-preview__chip {
    max-width: 100%;
  }
}
</style>
