<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import NodePanelState from '@/components/nodeControl/NodePanelState.vue'
import type { DockerVolume } from './types'

const props = withDefaults(defineProps<{
  volumes: DockerVolume[]
  pruning?: boolean
  loadFailure?: string
}>(), {
  pruning: false,
  loadFailure: '',
})

const emit = defineEmits<{
  create: []
  prune: []
  remove: [volume: DockerVolume]
  refresh: []
}>()

const { t } = useI18n()
const search = ref('')

const volumeHeaders = computed(() => [
  { title: t('node.control.docker.fields.name'), key: 'name', minWidth: 140 },
  { title: t('node.control.docker.fields.driver'), key: 'driver', width: 96 },
  { title: t('node.control.docker.fields.mountpoint'), key: 'mountpoint', minWidth: 200 },
  { title: t('node.control.docker.fields.actions'), key: 'actions', width: 64, align: 'end' as const, sortable: false },
])
</script>

<template>
  <div>
    <div class="table-toolbar">
      <v-text-field
        v-model="search"
        :placeholder="t('node.control.docker.search.volumesPlaceholder')"
        prepend-inner-icon="mdi-magnify"
        density="compact"
        variant="outlined"
        hide-details
        clearable
        class="table-toolbar__search"
        data-test="docker-volumes-search"
      />
      <v-spacer />
      <v-btn
        color="warning"
        variant="tonal"
        prepend-icon="mdi-broom"
        :loading="pruning"
        data-test="docker-volumes-prune"
        @click="emit('prune')"
      >
        {{ t('node.control.docker.actions.pruneVolumes') }}
      </v-btn>
      <v-btn color="primary" variant="tonal" prepend-icon="mdi-database-plus-outline" @click="emit('create')">
        {{ t('node.control.docker.actions.createVolume') }}
      </v-btn>
    </div>

    <v-data-table
      :headers="volumeHeaders"
      :items="volumes"
      :search="search"
      :items-per-page="25"
      item-value="name"
      density="compact"
      hover
    >
      <template #no-data>
        <node-panel-state
          v-if="loadFailure"
          kind="unavailable"
          compact
          :title="t('node.control.docker.messages.loadFailed')"
          :description="loadFailure"
          :action-label="t('node.control.docker.actions.retry')"
          @action="emit('refresh')"
        />
        <node-panel-state
          v-else
          kind="empty"
          illustration="no-storage"
          compact
          :title="t('node.control.docker.messages.noVolumes')"
          :description="t('node.control.docker.messages.noVolumesHint')"
        />
      </template>
      <template #item.mountpoint="{ item }">
        <span class="docker-mono" :title="item.mountpoint">{{ item.mountpoint || '—' }}</span>
      </template>
      <template #item.actions="{ item }">
        <v-btn
          icon="mdi-delete"
          size="small"
          variant="text"
          color="error"
          :title="t('common.actions.delete')"
          :aria-label="t('common.actions.delete')"
          @click="emit('remove', item)"
        />
      </template>
    </v-data-table>
  </div>
</template>

<style scoped>
.table-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.table-toolbar__search {
  flex: 1 1 220px;
  min-width: 0;
  max-width: 340px;
}

.docker-mono {
  display: block;
  overflow: hidden;
  font-family: var(--v-font-monospace, ui-monospace, monospace);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media screen and (max-width: 900px) {
  .table-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .table-toolbar__search {
    flex: 1 1 auto;
    max-width: none;
  }
}
</style>
