<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RuntimePool } from '@/shared/api/workspace_runtime'

const props = defineProps<{ pools: readonly RuntimePool[]; loading: boolean }>()
const emit = defineEmits<{ edit: [pool: RuntimePool]; drain: [pool: RuntimePool] }>()
const { t, te } = useI18n()
const headers = computed(() => [
  { title: t('workspaceRuntime.fields.name'), key: 'name', minWidth: 150 },
  { title: t('workspaceRuntime.fields.target'), key: 'target_kind', minWidth: 120 },
  { title: t('workspaceRuntime.fields.security'), key: 'security_mode', minWidth: 160 },
  { title: t('workspaceRuntime.fields.storage'), key: 'storage_mode', minWidth: 100 },
  { title: t('workspaceRuntime.fields.health'), key: 'health', minWidth: 100 },
  { title: t('workspaceRuntime.fields.running'), key: 'max_running', minWidth: 100 },
  { title: t('common.fields.actions'), key: 'actions', sortable: false, minWidth: 100 },
])
const rows = computed(() => props.pools)
const optionLabel = (group: string, value: string) => {
  const key = `workspaceRuntime.options.${group}.${value}`
  return te(key) ? t(key) : value
}
</script>

<template>
  <v-data-table :headers="headers" :items="rows" :loading="loading" item-value="id" density="comfortable" class="runtime-table sm-list-table--page">
    <template #item.target_kind="{ item }"><v-chip size="small" variant="tonal">{{ optionLabel('target', item.target_kind) }}</v-chip></template>
    <template #item.security_mode="{ item }"><v-chip size="small" :color="item.security_mode === 'hostile_multi_tenant' ? 'warning' : 'info'" variant="tonal">{{ optionLabel('security', item.security_mode) }}</v-chip></template>
    <template #item.storage_mode="{ item }"><v-chip size="small" variant="tonal">{{ optionLabel('storage', item.storage_mode) }}</v-chip></template>
    <template #item.health="{ item }"><v-chip size="small" :color="item.health === 'healthy' && !item.draining ? 'success' : 'warning'" variant="tonal">{{ optionLabel('health', item.draining ? 'draining' : item.health) }}</v-chip></template>
    <template #item.actions="{ item }"><div class="runtime-table__actions"><v-btn icon="mdi-pencil" size="small" variant="text" :aria-label="t('common.actions.edit')" @click="emit('edit', item)" /><v-btn :icon="item.draining ? 'mdi-play' : 'mdi-pause'" size="small" variant="text" :aria-label="item.draining ? t('workspaceRuntime.actions.resume') : t('workspaceRuntime.actions.drain')" @click="emit('drain', item)" /></div></template>
  </v-data-table>
</template>

<style scoped>
.runtime-table { border: 1px solid rgba(var(--v-theme-on-surface), 0.1); border-radius: 6px; }
.runtime-table__actions { display: flex; gap: 2px; }
</style>
