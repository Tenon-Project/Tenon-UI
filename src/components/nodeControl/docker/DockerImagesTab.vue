<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import format from '@/scripts/utils/format'
import NodePanelState from '@/components/nodeControl/NodePanelState.vue'
import type { DockerImage } from './types'

const props = withDefaults(defineProps<{
  images: DockerImage[]
  pulling?: boolean
  pruning?: boolean
  loadFailure?: string
}>(), {
  pulling: false,
  pruning: false,
  loadFailure: '',
})

const emit = defineEmits<{
  pull: []
  prune: []
  remove: [image: DockerImage]
  refresh: []
}>()

const { t } = useI18n()
const search = ref('')

const imageHeaders = computed(() => [
  { title: t('node.control.docker.fields.image'), key: 'tags', minWidth: 170 },
  { title: 'ID', key: 'short_id', width: 128 },
  { title: t('node.control.docker.fields.size'), key: 'size', width: 90, align: 'end' as const },
  { title: t('node.control.docker.fields.architecture'), key: 'architecture', width: 84 },
  { title: t('node.control.docker.fields.createdAt'), key: 'created', width: 148 },
  { title: t('node.control.docker.fields.actions'), key: 'actions', width: 64, align: 'end' as const, sortable: false },
])

function extraImageTags(image: DockerImage): string {
  return Array.isArray(image.tags) && image.tags.length > 1 ? image.tags.slice(1).join(', ') : ''
}

function imageCreatedAt(image: DockerImage): string {
  if (!image.created) return '-'
  const parsed = Date.parse(image.created)
  return Number.isNaN(parsed) ? image.created : format.formatTimestampToStr(parsed)
}
</script>

<template>
  <div>
    <div class="table-toolbar">
      <v-text-field
        v-model="search"
        :placeholder="t('node.control.docker.search.imagesPlaceholder')"
        prepend-inner-icon="mdi-magnify"
        density="compact"
        variant="outlined"
        hide-details
        clearable
        class="table-toolbar__search"
        data-test="docker-images-search"
      />
      <v-spacer />
      <v-btn
        color="warning"
        variant="tonal"
        prepend-icon="mdi-broom"
        :loading="pruning"
        data-test="docker-images-prune"
        @click="emit('prune')"
      >
        {{ t('node.control.docker.actions.pruneImages') }}
      </v-btn>
      <v-btn
        color="primary"
        variant="tonal"
        prepend-icon="mdi-download"
        :loading="pulling"
        @click="emit('pull')"
      >
        {{ t('node.control.docker.actions.pullImage') }}
      </v-btn>
    </div>

    <v-data-table
      :headers="imageHeaders"
      :items="images"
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
          illustration="no-containers"
          compact
          :title="t('node.control.docker.messages.noImages')"
          :description="t('node.control.docker.messages.noImagesHint')"
        />
      </template>
      <template #item.tags="{ item }">
        <div class="docker-name-cell">
          <span class="docker-name-cell__primary" :title="item.tags?.[0]">{{ item.tags?.[0] || '<none>' }}</span>
          <span v-if="extraImageTags(item)" class="docker-name-cell__secondary" :title="extraImageTags(item)">
            {{ extraImageTags(item) }}
          </span>
        </div>
      </template>
      <template #item.size="{ item }">{{ format.formatBytes(item.size || 0) }}</template>
      <template #item.created="{ item }">{{ imageCreatedAt(item) }}</template>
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
