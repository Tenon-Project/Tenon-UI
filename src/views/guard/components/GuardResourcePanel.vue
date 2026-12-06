<template>
  <v-card variant="tonal" class="guard-resource-panel mb-4">
    <v-card-title class="text-subtitle-2">{{ t('guard.resource.title') }}</v-card-title>
    <v-card-text class="d-flex flex-wrap ga-2">
      <v-chip
        v-for="entry in entries"
        :key="entry.key"
        size="small"
        variant="tonal"
      >
        {{ entry.label }}：{{ entry.value }}
      </v-chip>
      <div v-if="shell" class="guard-resource-panel__shell">
        <div class="text-caption text-medium-emphasis">{{ t('guard.resource.command') }}</div>
        <pre>{{ shell }}</pre>
      </div>
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  payload: Record<string, unknown>
}>()

const { t } = useI18n()

const labels: Record<string, string> = {
  group_id: 'guard.resource.group',
  target_group_id: 'guard.resource.group',
  node_uuids: 'guard.resource.nodes',
  bundle_id: 'guard.resource.bundle',
  receive_directory: 'guard.resource.directory',
  operation_id: 'guard.resource.operation',
  host_id: 'guard.resource.host',
  plugin_id: 'guard.resource.plugin',
}

const entries = computed(() => Object.entries(props.payload || {})
  .filter(([key, value]) => key in labels && value !== null && value !== undefined && value !== '')
  .map(([key, value]) => ({
    key,
    label: t(labels[key] as string),
    value: Array.isArray(value) ? value.join(', ') : String(value),
  })))

const shell = computed(() => {
  const value = props.payload?.shell
  return typeof value === 'string' ? value : ''
})
</script>

<style scoped>
.guard-resource-panel__shell {
  width: 100%;
}
.guard-resource-panel__shell pre {
  margin: 4px 0 0;
  padding: 8px 12px;
  border-radius: 6px;
  background: rgba(var(--v-theme-surface-variant), 0.5);
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
