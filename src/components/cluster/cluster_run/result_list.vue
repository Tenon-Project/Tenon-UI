<template>
  <v-card
    class="command-history-card"
    elevation="0"
  >
    <div class="command-history-card__header">
      <div>
        <span>{{ t('cluster.execution.fields.execTime') }}</span>
        <h2>{{ t('cluster.execution.result.listTitle') }}</h2>
      </div>
      <v-chip size="small" variant="tonal" color="primary">
        {{ data.length }}
      </v-chip>
    </div>

    <div v-if="data.length === 0" class="command-history-empty">
      <AppEmptyState
        compact illustration="no-audit-events"
        :title="t('common.feedback.noData')"
        :description="t('common.feedback.noRelatedData')"
      />
    </div>

    <div v-else class="command-history-table-wrap">
      <v-table class="command-history-table">
        <thead>
        <tr>
          <th class="text-left command-history-table__command">
            {{ t('cluster.execution.fields.commandSummary') }}
          </th>
          <th class="text-left command-history-table__meta">
            {{ t('cluster.execution.fields.creator') }}
          </th>
          <th class="text-left command-history-table__meta">
            {{ t('cluster.group.title') }}
          </th>
          <th class="text-left command-history-table__time">
            {{ t('cluster.execution.fields.execTime') }}
          </th>
          <th class="text-right command-history-table__actions">
            {{ t('common.fields.actions') }}
          </th>
        </tr>
        </thead>
        <tbody>
        <tr
          v-for="item in data"
          :key="item.uuid"
        >
          <td :title="item.shell" class="command-history-table__command-cell">
            <div class="command-summary">
              <v-icon size="16">mdi-console</v-icon>
              <code>{{ getShell(item.shell) }}</code>
            </div>
          </td>
          <td>
            <span class="command-meta-text">{{ item.user || t('common.fields.unknown') }}</span>
          </td>
          <td>
            <v-chip size="small" variant="tonal" color="secondary" class="command-group-chip">
              {{ item.group || t('common.fields.none') }}
            </v-chip>
          </td>
          <td>
            <span class="command-meta-text">{{ displayDateTime(item.timestamp) }}</span>
          </td>
          <td class="command-row-actions">
            <v-btn
              variant="tonal"
              size="small"
              color="primary"
              :title="t('cluster.execution.result.browse')"
              icon="mdi-eye-outline"
              @click="$emit('selectResult', item.uuid)"
            />
            <v-btn
              variant="text"
              color="error"
              size="small"
              :title="t('cluster.execution.result.deleteRecord')"
              icon="mdi-delete-outline"
              @click="$emit('delete', item.uuid)"
            />
          </td>
        </tr>
        </tbody>
      </v-table>
    </div>

    <v-pagination
      v-model="currentPage"
      v-if="maxPage > 1"
      :length="maxPage"
      :total-visible="6"
      prev-icon="mdi:mdi-menu-left"
      next-icon="mdi:mdi-menu-right"
      rounded="circle"
    ></v-pagination>
  </v-card>
</template>

<script setup lang="ts">
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import {useI18n} from "vue-i18n";
import { displayBrowserDateTime } from "@/shared/time/datetime";

const {t} = useI18n()
const displayDateTime = (value: string | null | undefined) => displayBrowserDateTime(value, value || t('common.fields.unknown'))
interface ClusterCommandResultItem {
  uuid: string
  shell: string
  user?: string
  group?: string
  timestamp?: string
}

const emit = defineEmits<{
  selectResult: [uuid: string]
  delete: [uuid: string]
}>()
const currentPage = defineModel<number>('currentPage', {default: 1})
withDefaults(defineProps<{
  data?: ClusterCommandResultItem[]
  maxPage?: number
}>(), {
  data: () => [],
  maxPage: 1,
})

/**
 * 最多显示两行以内的命令摘要
 * @param shell
 */
const getShell = (shell: string) => {
  const text = String(shell || '').trim()
  if (text.length > 96) {
    return text.substring(0, 96) + '...'
  } else {
    return text
  }
}

</script>

<style scoped>
.command-history-card {
  overflow: hidden;
  min-height: 480px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: var(--sm-radius);
  box-shadow: var(--sm-shadow);
}

@media (max-width: 1120px) {
  .command-history-card {
    min-height: 0;
  }
}

.command-history-card__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 18px 14px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
}

.command-history-card__header span {
  display: block;
  color: var(--sm-muted);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.2;
}

.command-history-card__header h2 {
  margin: 4px 0 0;
  color: rgb(var(--v-theme-on-surface));
  font-size: 18px;
  font-weight: 800;
  letter-spacing: 0;
  line-height: 1.25;
}

.command-history-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 440px;
  padding: 24px;
}

.command-history-table-wrap {
  overflow-x: auto;
}

.command-history-table {
  background: transparent;
}

.command-history-table :deep(table) {
  min-width: 820px;
  table-layout: fixed;
}

.command-history-table :deep(th) {
  height: 44px;
  color: var(--sm-muted);
  font-size: 12px;
  font-weight: 800;
}

.command-history-table :deep(td) {
  height: 72px;
  font-size: 13px;
  vertical-align: middle;
}

.command-history-table__command {
  width: 34%;
}

.command-history-table__meta {
  width: 16%;
}

.command-history-table__time {
  width: 22%;
}

.command-history-table__actions {
  width: 112px;
}

.command-summary {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}

.command-summary .v-icon {
  margin-top: 3px;
  color: rgb(var(--v-theme-primary));
  flex: 0 0 auto;
}

.command-summary code {
  display: -webkit-box;
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  line-height: 1.45;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.command-meta-text {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.74);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.command-group-chip {
  max-width: 100%;
}

.command-group-chip :deep(.v-chip__content) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.command-row-actions {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
}

.command-history-card :deep(.v-pagination) {
  padding: 14px 12px 16px;
}

</style>
