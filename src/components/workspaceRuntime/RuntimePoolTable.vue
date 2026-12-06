<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RuntimePool } from '@/shared/api/workspace_runtime'

const props = defineProps<{ pools: readonly RuntimePool[]; loading: boolean }>()
const emit = defineEmits<{ edit: [pool: RuntimePool]; drain: [pool: RuntimePool] }>()
const { t } = useI18n()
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
const targetLabel: Record<string, string> = { panel_local: '面板本机', dedicated_hosts: '专用主机', node_group: '节点组', fixed_node: '指定节点' }
const securityLabel: Record<string, string> = { hostile_multi_tenant: '隔离多租户', trusted_single_tenant: '受信单租户' }
const storageLabel: Record<string, string> = { node_local: '本机持久卷', shared: '共享存储' }
const healthLabel: Record<string, string> = { healthy: '健康', degraded: '降级', unavailable: '不可用', pending: '等待检查', draining: '排空中' }
</script>

<template>
  <v-data-table :headers="headers" :items="rows" :loading="loading" item-value="id" density="comfortable" class="runtime-table">
    <template #item.target_kind="{ item }"><v-chip size="small" variant="tonal">{{ targetLabel[item.target_kind] || item.target_kind }}</v-chip></template>
    <template #item.security_mode="{ item }"><v-chip size="small" :color="item.security_mode === 'hostile_multi_tenant' ? 'warning' : 'info'" variant="tonal">{{ securityLabel[item.security_mode] || item.security_mode }}</v-chip></template>
    <template #item.storage_mode="{ item }"><v-chip size="small" variant="tonal">{{ storageLabel[item.storage_mode] || item.storage_mode }}</v-chip></template>
    <template #item.health="{ item }"><v-chip size="small" :color="item.health === 'healthy' && !item.draining ? 'success' : 'warning'" variant="tonal">{{ healthLabel[item.draining ? 'draining' : item.health] || item.health }}</v-chip></template>
    <template #item.actions="{ item }"><div class="runtime-table__actions"><v-btn icon="mdi-pencil" size="small" variant="text" :aria-label="t('common.actions.edit')" @click="emit('edit', item)" /><v-btn :icon="item.draining ? 'mdi-play' : 'mdi-pause'" size="small" variant="text" :aria-label="item.draining ? t('workspaceRuntime.actions.resume') : t('workspaceRuntime.actions.drain')" @click="emit('drain', item)" /></div></template>
  </v-data-table>
</template>

<style scoped>
.runtime-table { border: 1px solid rgba(var(--v-theme-on-surface), 0.1); border-radius: 6px; }
.runtime-table__actions { display: flex; gap: 2px; }
</style>
