<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import NodePanelState from '@/components/nodeControl/NodePanelState.vue'
import type { DockerNetwork } from './types'

const props = withDefaults(defineProps<{
  networks: DockerNetwork[]
  pruning?: boolean
  loadFailure?: string
}>(), {
  pruning: false,
  loadFailure: '',
})

const emit = defineEmits<{
  create: []
  prune: []
  remove: [network: DockerNetwork]
  refresh: []
}>()

const { t } = useI18n()
const search = ref('')

const networkHeaders = computed(() => [
  { title: t('node.control.docker.fields.name'), key: 'name', minWidth: 160 },
  { title: t('node.control.docker.fields.driver'), key: 'driver', width: 96 },
  { title: t('node.control.docker.fields.scope'), key: 'scope', width: 88 },
  { title: t('node.control.docker.fields.containerCount'), key: 'container_count', width: 88, align: 'end' as const },
  { title: t('node.control.docker.fields.actions'), key: 'actions', width: 64, align: 'end' as const, sortable: false },
])
</script>

<template>
  <div>
    <div class="table-toolbar">
      <v-text-field
        v-model="search"
        :placeholder="t('node.control.docker.search.networksPlaceholder')"
        prepend-inner-icon="mdi-magnify"
        density="compact"
        variant="outlined"
        hide-details
        clearable
        class="table-toolbar__search"
        data-test="docker-networks-search"
      />
      <v-spacer />
      <v-btn
        color="warning"
        variant="tonal"
        prepend-icon="mdi-broom"
        :loading="pruning"
        data-test="docker-networks-prune"
        @click="emit('prune')"
      >
        {{ t('node.control.docker.actions.pruneNetworks') }}
      </v-btn>
      <v-btn color="primary" variant="tonal" prepend-icon="mdi-plus-network" @click="emit('create')">
        {{ t('node.control.docker.actions.createNetwork') }}
      </v-btn>
    </div>

    <v-data-table
      :headers="networkHeaders"
      :items="networks"
      :search="search"
      :items-per-page="25"
      item-value="id"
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
          illustration="no-clusters"
          compact
          :title="t('node.control.docker.messages.noNetworks')"
          :description="t('node.control.docker.messages.noNetworksHint')"
        />
      </template>
      <template #item.name="{ item }">
        <div class="docker-name-cell">
          <span class="docker-name-cell__primary">{{ item.name }}</span>
          <span class="docker-name-cell__secondary">{{ item.id?.slice(0, 12) }}</span>
        </div>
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

.docker-name-cell {
  display: grid;
  min-width: 0;
  gap: 1px;
  padding: 2px 0;
}

.docker-name-cell__primary {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.docker-name-cell__secondary {
  overflow: hidden;
  color: var(--sm-muted);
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
