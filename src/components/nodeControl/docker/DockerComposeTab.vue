<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import format from '@/scripts/utils/format'
import NodePanelState from '@/components/nodeControl/NodePanelState.vue'
import type { ComposeProject } from './types'

const props = withDefaults(defineProps<{
  projects: ComposeProject[]
  pruning?: boolean
  loadFailure?: string
}>(), {
  pruning: false,
  loadFailure: '',
})

const emit = defineEmits<{
  create: []
  edit: [project: ComposeProject]
  prune: []
  'compose-op': [project: ComposeProject, operation: string]
  logs: [project: ComposeProject]
  delete: [project: ComposeProject]
  refresh: []
}>()

const { t } = useI18n()
const search = ref('')

const composeHeaders = computed(() => [
  { title: t('node.control.docker.fields.project'), key: 'project', minWidth: 150 },
  { title: t('node.control.docker.fields.container'), key: 'container_count', width: 84, align: 'end' as const },
  { title: t('node.control.docker.fields.runningCount'), key: 'running_count', width: 84, align: 'end' as const },
  { title: t('node.control.docker.fields.updatedAt'), key: 'updated_at', width: 150 },
  { title: t('node.control.docker.fields.actions'), key: 'actions', width: 80, align: 'end' as const, sortable: false },
])

function composeUpdatedAt(project: ComposeProject): string {
  return project.updated_at ? format.formatTimestampToStr(project.updated_at * 1000) : '-'
}
</script>

<template>
  <div>
    <div class="table-toolbar">
      <v-text-field
        v-model="search"
        :placeholder="t('node.control.docker.search.composePlaceholder')"
        prepend-inner-icon="mdi-magnify"
        density="compact"
        variant="outlined"
        hide-details
        clearable
        class="table-toolbar__search"
        data-test="docker-compose-search"
      />
      <v-spacer />
      <v-btn
        color="warning"
        variant="tonal"
        prepend-icon="mdi-broom"
        :loading="pruning"
        :disabled="!projects.length"
        data-test="docker-compose-prune"
        @click="emit('prune')"
      >
        {{ t('node.control.docker.actions.pruneCompose') }}
      </v-btn>
      <v-btn color="primary" variant="tonal" prepend-icon="mdi-file-plus-outline" @click="emit('create')">
        {{ t('node.control.docker.actions.createProject') }}
      </v-btn>
    </div>

    <v-data-table
      :headers="composeHeaders"
      :items="projects"
      :search="search"
      :items-per-page="25"
      item-value="project"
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
          compact
          :title="t('node.control.docker.messages.noComposeProjects')"
          :description="t('node.control.docker.messages.noComposeProjectsHint')"
        />
      </template>
      <template #item.project="{ item }">
        <div class="docker-name-cell">
          <span class="docker-name-cell__primary">{{ item.project }}</span>
          <span class="docker-name-cell__secondary" :title="item.path">{{ item.path }}</span>
        </div>
      </template>
      <template #item.updated_at="{ item }">{{ composeUpdatedAt(item) }}</template>
      <template #item.actions="{ item }">
        <div class="row-actions">
          <v-btn
            icon="mdi-play"
            size="small"
            variant="text"
            color="primary"
            :title="t('node.control.docker.actions.up')"
            :aria-label="t('node.control.docker.actions.up')"
            @click="emit('compose-op', item, 'up')"
          />
          <v-menu location="bottom end">
            <template #activator="{ props: menuProps }">
              <v-btn
                v-bind="menuProps"
                icon="mdi-dots-horizontal"
                size="small"
                variant="text"
                :title="t('common.actions.more')"
                :aria-label="t('common.actions.more')"
              />
            </template>
            <v-list density="compact">
              <v-list-item prepend-icon="mdi-stop" @click="emit('compose-op', item, 'down')">
                <v-list-item-title>{{ t('node.control.docker.actions.down') }}</v-list-item-title>
              </v-list-item>
              <v-list-item prepend-icon="mdi-restart" @click="emit('compose-op', item, 'restart')">
                <v-list-item-title>{{ t('node.control.docker.actions.restart') }}</v-list-item-title>
              </v-list-item>
              <v-list-item prepend-icon="mdi-broom" @click="emit('compose-op', item, 'rm')">
                <v-list-item-title>{{ t('node.control.docker.actions.removeStoppedContainers') }}</v-list-item-title>
              </v-list-item>
              <v-list-item prepend-icon="mdi-text-box-outline" @click="emit('logs', item)">
                <v-list-item-title>{{ t('node.control.docker.actions.viewLogs') }}</v-list-item-title>
              </v-list-item>
              <v-list-item prepend-icon="mdi-pencil" @click="emit('edit', item)">
                <v-list-item-title>{{ t('common.actions.edit') }}</v-list-item-title>
              </v-list-item>
              <v-divider />
              <v-list-item prepend-icon="mdi-delete" base-color="error" @click="emit('delete', item)">
                <v-list-item-title>{{ t('common.actions.delete') }}</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-menu>
        </div>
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

.row-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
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
