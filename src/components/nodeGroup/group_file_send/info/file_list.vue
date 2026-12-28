<script setup lang="ts">
import AppEmptyState from '@/components/common/AppEmptyState.vue'
defineOptions({ name: 'node_group_send_file_task_info__file_list' })

interface FileSendFile {
  file_name?: string | null
  hash?: string | null
}

const props = withDefaults(defineProps<{
  fileList?: readonly FileSendFile[]
  loading?: boolean
  error?: string
}>(), {
  fileList: () => [],
  loading: false,
  error: '',
})

function fileName(item: FileSendFile): string {
  return item.file_name?.trim() || '-'
}

function fileHash(item: FileSendFile): string {
  return item.hash?.trim() || '-'
}
</script>

<template>
  <v-alert
    v-if="props.error"
    class="file-list__error"
    type="error"
    variant="tonal"
    density="comfortable"
    role="alert"
  >
    {{ props.error }}
  </v-alert>

  <div
    v-else-if="props.loading"
    class="file-list__loading"
    :aria-label="$t('common.feedback.loading')"
    aria-busy="true"
  >
    <v-skeleton-loader type="table-heading, table-row@5" />
  </div>

  <div v-else-if="props.fileList.length === 0" class="file-list__empty">
    <AppEmptyState
      compact illustration="no-files"
      :title="$t('common.feedback.noData')"
      :description="$t('common.feedback.noRelatedData')"
    />
  </div>

  <v-table v-else class="file-list-table" density="compact" fixed-header hover>
    <thead>
      <tr>
        <th class="text-left">{{ $t('cluster.fileSend.fields.fileName') }}</th>
        <th class="text-left">{{ $t('cluster.fileSend.fields.fileHash') }}</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="(item, index) in props.fileList" :key="`${fileHash(item)}:${index}`" class="file-list-row">
        <td
          class="file-list__name"
          :data-label="$t('cluster.fileSend.fields.fileName')"
          :title="fileName(item)"
        >
          {{ fileName(item) }}
        </td>
        <td
          class="file-list__hash"
          :data-label="$t('cluster.fileSend.fields.fileHash')"
          :title="fileHash(item)"
        >
          <code>{{ fileHash(item) }}</code>
        </td>
      </tr>
    </tbody>
  </v-table>
</template>

<style scoped>
.file-list__error,
.file-list__name,
.file-list__hash {
  overflow-wrap: anywhere;
}

.file-list__error {
  max-height: 12rem;
  overflow-y: auto;
}

.file-list__loading {
  min-height: 12rem;
}

.file-list-table,
.file-list-table :deep(.v-table__wrapper) {
  max-height: min(54dvh, 30rem);
}

.file-list__name {
  min-width: 12rem;
  max-width: 28rem;
}

.file-list__hash {
  min-width: 14rem;
  max-width: 32rem;
}

.file-list__hash code {
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 0.75rem;
  white-space: normal;
}

@media (max-width: 600px) {
  .file-list-table,
  .file-list-table :deep(.v-table__wrapper) {
    max-height: min(58dvh, 32rem);
    overflow-y: auto;
  }

  .file-list-table :deep(table),
  .file-list-table :deep(tbody) {
    display: block;
    width: 100%;
  }

  .file-list-table :deep(thead) {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    border: 0;
    white-space: nowrap;
  }

  .file-list-table :deep(tbody) {
    display: grid;
    gap: 0.75rem;
    padding: 0.25rem;
  }

  .file-list-table :deep(.file-list-row) {
    display: grid;
    gap: 0.5rem;
    padding: 0.75rem;
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: 0.5rem;
  }

  .file-list-table :deep(.file-list-row > td) {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
    max-width: none;
    padding: 0;
    border: 0;
  }

  .file-list-table :deep(.file-list-row > td::before) {
    color: rgba(var(--v-theme-on-surface), 0.62);
    content: attr(data-label);
    font-size: 0.75rem;
    font-weight: 600;
  }
}
</style>
