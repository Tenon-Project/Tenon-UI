<script setup lang="ts">
import NotData from '@/components/emptyState/notData.vue'
import { displayBrowserDateTime, type DateTimeValue } from '@/shared/time/datetime'

defineOptions({ name: 'node_group_send_file_task_list' })

interface FileSendGroup {
  id?: number | string | null
  name?: string | null
}

interface FileSendCreator {
  id?: number | string | null
  user_name?: string | null
}

interface FileSendProgressSummary {
  total?: number | string | null
  success?: number | string | null
  failure?: number | string | null
  offline?: number | string | null
  running?: number | string | null
  activity?: number | string | null
  pending?: number | string | null
}

interface FileSendTask {
  uuid: string
  group?: FileSendGroup | null
  receive_directory?: string | null
  creator?: FileSendCreator | null
  ctime?: DateTimeValue
  created_at?: DateTimeValue
  progress_summary?: FileSendProgressSummary | null
  progress?: FileSendProgressSummary | null
}

interface ProgressSummary {
  total: number
  success: number
  failure: number
  running: number
  pending: number
}

const props = withDefaults(defineProps<{
  value?: readonly FileSendTask[]
  loading?: boolean
  error?: string
}>(), {
  value: () => [],
  loading: false,
  error: '',
})

defineEmits<{
  'action:del': [uuid: string]
  'action:pause': [uuid: string]
  'action:show_info': [uuid: string]
}>()

function count(value: unknown): number {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? Math.max(0, numeric) : 0
}

function progressSummary(item: FileSendTask): ProgressSummary {
  const summary = item.progress_summary ?? item.progress ?? {}
  const success = count(summary.success)
  const failure = count(summary.failure) + count(summary.offline)
  const running = count(summary.running ?? summary.activity)
  const pending = count(summary.pending)
  const declaredTotal = count(summary.total)
  const total = declaredTotal || success + failure + running + pending
  return { total, success, failure, running, pending }
}

function progressPercent(item: FileSendTask): number {
  const summary = progressSummary(item)
  if (!summary.total) return 0
  const completed = summary.success + summary.failure
  return Math.min(100, Math.max(0, Math.round((completed / summary.total) * 100)))
}

function createdAt(item: FileSendTask): string {
  return displayBrowserDateTime(item.ctime ?? item.created_at, '')
}

function groupName(item: FileSendTask): string {
  return item.group?.name?.trim() || '-'
}

function creatorName(item: FileSendTask): string {
  return item.creator?.user_name?.trim() || '-'
}

defineExpose({ progressSummary, progressPercent, createdAt })
</script>

<template>
  <v-card class="task-list-card" :title="$t('cluster.fileSend.taskList')">
    <v-card-text class="task-list__body">
      <v-alert
        v-if="props.error"
        class="task-list__error"
        type="error"
        variant="tonal"
        density="comfortable"
        role="alert"
      >
        {{ props.error }}
      </v-alert>

      <div
        v-else-if="props.loading"
        class="task-list__loading"
        :aria-label="$t('common.feedback.loading')"
        aria-busy="true"
      >
        <v-skeleton-loader type="table-heading, table-row@6" />
      </div>

      <div v-else-if="props.value.length === 0" class="task-list__empty">
        <NotData illustration="no-data-imports" />
      </div>

      <v-table
        v-else
        class="task-table"
        density="comfortable"
        fixed-header
        hover
      >
        <thead>
          <tr>
            <th class="text-left">{{ $t('cluster.group.title') }}</th>
            <th class="text-left">{{ $t('cluster.fileSend.fields.receiveDirectory') }}</th>
            <th class="text-left">{{ $t('cluster.fileSend.status.progress') }}</th>
            <th class="text-left">{{ $t('cluster.fileSend.fields.creator') }}</th>
            <th class="text-left">{{ $t('cluster.fileSend.fields.createdAt') }}</th>
            <th class="text-left">{{ $t('common.fields.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in props.value" :key="item.uuid" class="task-row">
            <td
              class="task-row__cluster"
              :data-label="$t('cluster.group.title')"
              :title="`${groupName(item)} (gid: ${item.group?.id ?? '-'})`"
            >
              {{ groupName(item) }}
            </td>
            <td
              class="task-row__directory"
              :data-label="$t('cluster.fileSend.fields.receiveDirectory')"
              :title="item.receive_directory || undefined"
            >
              <code>{{ item.receive_directory || $t('cluster.fileSend.status.defaultDirectory') }}</code>
            </td>
            <td class="progress-cell" :data-label="$t('cluster.fileSend.status.progress')">
              <div class="progress-cell__line">
                <span
                  class="text-success"
                  :title="$t('cluster.fileSend.nodeStatus.success')"
                >
                  <v-icon icon="mdi-check-circle-outline" size="14" />
                  {{ progressSummary(item).success }}
                </span>
                <span
                  class="text-error"
                  :title="$t('cluster.fileSend.nodeStatus.failure')"
                >
                  <v-icon icon="mdi-alert-circle-outline" size="14" />
                  {{ progressSummary(item).failure }}
                </span>
                <span
                  class="text-medium-emphasis"
                  :title="$t('cluster.fileSend.nodeStatus.pending')"
                >
                  <v-icon icon="mdi-progress-clock" size="14" />
                  {{ progressSummary(item).running + progressSummary(item).pending }}
                </span>
                <span class="text-medium-emphasis">/ {{ progressSummary(item).total }}</span>
              </div>
              <v-progress-linear
                :model-value="progressPercent(item)"
                height="5"
                rounded
                color="primary"
              />
            </td>
            <td :data-label="$t('cluster.fileSend.fields.creator')">
              {{ creatorName(item) }}
            </td>
            <td class="task-row__time" :data-label="$t('cluster.fileSend.fields.createdAt')">
              {{ createdAt(item) || '-' }}
            </td>
            <td class="action" :data-label="$t('common.fields.actions')">
              <v-btn
                variant="text"
                color="primary"
                size="small"
                prepend-icon="mdi-information-outline"
                @click="$emit('action:show_info', item.uuid)"
              >
                {{ $t('common.actions.detail') }}
              </v-btn>
            </td>
          </tr>
        </tbody>
      </v-table>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.task-list-card {
  min-height: clamp(20rem, 56vh, 37.5rem);
}

.task-list__body {
  padding-top: 0.5rem;
}

.task-list__error {
  max-height: 12rem;
  overflow-y: auto;
  overflow-wrap: anywhere;
}

.task-list__loading {
  min-height: 18rem;
}

.task-table {
  max-height: min(62vh, 37.5rem);
}

.task-table :deep(.v-table__wrapper) {
  max-height: min(62vh, 37.5rem);
}

.task-row__cluster,
.task-row__directory {
  max-width: 15rem;
  overflow-wrap: anywhere;
}

.task-row__directory code {
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-family: var(--v-font-family, inherit);
  font-size: 0.75rem;
  white-space: normal;
}

.task-row__time {
  min-width: 9rem;
  font-variant-numeric: tabular-nums;
}

.progress-cell {
  min-width: 10rem;
}

.progress-cell__line {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.375rem;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}

.progress-cell__line > span {
  display: inline-flex;
  align-items: center;
  gap: 0.125rem;
}

.action :deep(.v-btn) {
  min-height: 2.5rem;
}

@media (max-width: 600px) {
  .task-list-card {
    min-height: 0;
  }

  .task-list__body {
    padding: 0.5rem;
  }

  .task-table,
  .task-table :deep(.v-table__wrapper) {
    max-height: min(68dvh, 38rem);
    overflow-y: auto;
  }

  .task-table :deep(table),
  .task-table :deep(tbody) {
    display: block;
    width: 100%;
  }

  .task-table :deep(thead) {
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

  .task-table :deep(tbody) {
    display: grid;
    gap: 0.75rem;
    padding: 0.25rem;
  }

  .task-table :deep(.task-row) {
    display: grid;
    gap: 0;
    padding: 0.5rem 0.75rem;
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: 0.5rem;
  }

  .task-table :deep(.task-row > td) {
    display: grid;
    grid-template-columns: minmax(6.25rem, 36%) minmax(0, 1fr);
    align-items: start;
    min-width: 0;
    max-width: none;
    padding: 0.5rem 0;
    border: 0;
    overflow-wrap: anywhere;
  }

  .task-table :deep(.task-row > td::before) {
    padding-right: 0.5rem;
    color: rgba(var(--v-theme-on-surface), 0.62);
    content: attr(data-label);
    font-size: 0.75rem;
    font-weight: 600;
  }

  .task-table :deep(.progress-cell__line) {
    flex-wrap: wrap;
  }

  .task-table :deep(.action .v-btn) {
    width: 100%;
    min-height: 2.75rem;
  }
}
</style>
