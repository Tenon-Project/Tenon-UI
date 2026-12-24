<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import type { RuntimeHost } from '@/shared/api/workspace_runtime'

const props = defineProps<{ hosts: readonly RuntimeHost[]; loading: boolean }>()
const emit = defineEmits<{
  edit: [host: RuntimeHost]
  drain: [host: RuntimeHost]
  enroll: [host: RuntimeHost]
  revoke: [host: RuntimeHost]
}>()
const { t, te } = useI18n()
const headers = computed(() => [
  { title: t('workspaceRuntime.fields.name'), key: 'display_name', minWidth: 150 },
  { title: t('workspaceRuntime.fields.kind'), key: 'host_kind', minWidth: 130 },
  { title: t('workspaceRuntime.fields.status'), key: 'status', minWidth: 110 },
  { title: t('workspaceRuntime.fields.capacity'), key: 'capacity', minWidth: 170 },
  { title: t('workspaceRuntime.fields.lastSeen'), key: 'last_seen_at', minWidth: 140 },
  { title: '', key: 'actions', sortable: false, minWidth: 52, align: 'end' as const },
])
const rows = computed(() => props.hosts)
const gib = (value: number) => `${(value / 1024 ** 3).toFixed(1)} GiB`
const optionLabel = (group: string, value: string) => {
  const key = `workspaceRuntime.options.${group}.${value}`
  return te(key) ? t(key) : value
}
const cpuCores = (value: number) => t('workspaceRuntime.fields.cpuUnit', { value: (value / 1000).toFixed(value % 1000 ? 1 : 0) })
</script>

<template>
  <v-data-table :headers="headers" :items="rows" :loading="loading" item-value="id" density="comfortable" class="runtime-table sm-list-table--page">
    <template #item.host_kind="{ item }">
      <div class="runtime-table__kind">
        <v-chip size="small" variant="tonal">{{ optionLabel('hostKind', item.host_kind) }}</v-chip>
        <span v-if="item.architecture" class="runtime-table__arch text-medium-emphasis">{{ item.architecture }}</span>
      </div>
    </template>
    <template #item.status="{ item }"><v-chip size="small" :color="item.status === 'ready' ? 'success' : item.status === 'revoked' ? 'error' : 'warning'" variant="tonal">{{ optionLabel('status', item.status) }}</v-chip></template>
    <template #item.capacity="{ item }"><span class="runtime-table__capacity">{{ cpuCores(item.allocated_cpu_millicores) }}/{{ cpuCores(item.cpu_capacity_millicores) }} · {{ gib(item.allocated_memory_bytes) }}/{{ gib(item.memory_capacity_bytes) }}</span></template>
    <template #item.last_seen_at="{ item }">{{ displayBrowserDateTime(item.last_seen_at, '-') }}</template>
    <template #item.actions="{ item }">
      <!-- 常用操作（编辑）直出，低频/危险操作收进更多菜单 -->
      <div class="runtime-table__actions">
        <v-tooltip :text="t('common.actions.edit')"><template #activator="{ props: tip }"><v-btn v-bind="tip" icon="mdi-pencil" size="small" variant="text" @click="emit('edit', item)" /></template></v-tooltip>
        <v-menu location="bottom end">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" icon="mdi-dots-vertical" size="small" variant="text" :aria-label="t('common.actions.more')" />
          </template>
          <v-list density="compact" nav>
            <v-list-item
              :title="t('workspaceRuntime.actions.enroll')"
              :disabled="item.status === 'revoked'"
              @click="emit('enroll', item)"
            />
            <v-list-item
              :title="item.draining ? t('workspaceRuntime.actions.resume') : t('workspaceRuntime.actions.drain')"
              :disabled="item.status === 'revoked'"
              @click="emit('drain', item)"
            />
            <v-divider class="my-1" />
            <v-list-item
              :title="t('workspaceRuntime.actions.revoke')"
              base-color="error"
              :disabled="item.status === 'revoked'"
              @click="emit('revoke', item)"
            />
          </v-list>
        </v-menu>
      </div>
    </template>
  </v-data-table>
</template>

<style scoped>
.runtime-table { border: 1px solid rgba(var(--v-theme-on-surface), 0.1); border-radius: 6px; }
.runtime-table__kind { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.runtime-table__arch { font-size: 12px; font-variant-numeric: tabular-nums; }
.runtime-table__actions { display: flex; gap: 2px; align-items: center; justify-content: flex-end; }
.runtime-table__capacity { font-variant-numeric: tabular-nums; white-space: nowrap; }
</style>
