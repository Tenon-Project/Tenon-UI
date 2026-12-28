<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import format from '@/scripts/utils/format'
import NodePanelState from '@/components/nodeControl/NodePanelState.vue'
import {
  canStartDockerContainer,
  dockerComposeProjectOf,
  formatDockerPort,
  isDockerRunning,
  normalizeDockerPorts,
  type DockerResourceUsage,
} from '@/modules/nodes/node-control/dockerFormat'
import type { DockerContainer } from './types'

const selected = defineModel<string[]>('selected', { default: () => [] })
const search = defineModel<string>('search', { default: '' })
const statusFilter = defineModel<'all' | 'running' | 'stopped'>('statusFilter', { default: 'all' })

const props = withDefaults(defineProps<{
  containers: DockerContainer[]
  statsByContainer: Map<string, DockerResourceUsage>
  loading: boolean
  initialLoaded: boolean
  loadFailure?: string
}>(), {
  loadFailure: '',
})

const emit = defineEmits<{
  create: []
  'batch-op': [operation: 'start' | 'stop']
  'container-op': [container: DockerContainer, operation: string]
  'open-detail': [container: DockerContainer]
  'open-logs': [container: DockerContainer]
  'open-exec': [container: DockerContainer]
  refresh: []
}>()

const { t } = useI18n()

const containerHeaders = computed(() => [
  { title: t('node.control.docker.fields.name'), key: 'name', minWidth: 120, maxWidth: 160 },
  { title: t('node.control.docker.fields.status'), key: 'status', width: 84 },
  { title: t('node.control.docker.fields.image'), key: 'image', minWidth: 110, maxWidth: 160 },
  { title: t('node.control.docker.fields.ports'), key: 'ports', minWidth: 88, maxWidth: 120, sortable: false },
  { title: 'CPU', key: 'cpu', width: 60, align: 'end' as const, sortable: false },
  { title: t('node.control.docker.fields.memory'), key: 'memory', width: 78, align: 'end' as const, sortable: false },
  { title: t('node.control.docker.fields.actions'), key: 'actions', width: 72, align: 'end' as const, sortable: false },
])

const statusFilterOptions = computed(() => [
  { title: t('node.control.docker.filters.all'), value: 'all' },
  { title: t('node.control.docker.filters.running'), value: 'running' },
  { title: t('node.control.docker.filters.stopped'), value: 'stopped' },
])

const filteredContainers = computed(() => {
  if (statusFilter.value === 'all') return props.containers
  const wantRunning = statusFilter.value === 'running'
  return props.containers.filter((item) => isDockerRunning(item.status) === wantRunning)
})

const selectedRunningCount = computed(() => props.containers
  .filter((item) => item.id && selected.value.includes(item.id))
  .filter((item) => isDockerRunning(item.status)).length)

const selectedStoppedCount = computed(() => props.containers
  .filter((item) => item.id && selected.value.includes(item.id))
  .filter((item) => canStartDockerContainer(item.status)).length)

function statusColor(status?: string): string {
  if (status === 'running') return 'success'
  if (status === 'paused') return 'warning'
  if (status === 'exited') return 'grey'
  if (status === 'restarting') return 'info'
  return 'primary'
}

function containerPorts(container: DockerContainer): string[] {
  return normalizeDockerPorts(container.ports).map(formatDockerPort)
}

function composeProjectOf(container: DockerContainer): string | null {
  return dockerComposeProjectOf(container.labels)
}

function usageOf(container: DockerContainer): DockerResourceUsage | undefined {
  return container.id ? props.statsByContainer.get(container.id) : undefined
}

function cpuText(container: DockerContainer): string {
  const usage = usageOf(container)
  if (!usage || usage.cpuPercent === null) return isDockerRunning(container.status) ? '…' : '—'
  return `${usage.cpuPercent.toFixed(2)}%`
}

function memoryText(container: DockerContainer): string {
  const usage = usageOf(container)
  if (!usage || usage.memoryUsage === null) return isDockerRunning(container.status) ? '…' : '—'
  return format.formatBytes(usage.memoryUsage)
}

function onRowClick(_event: unknown, context: { item: unknown }): void {
  const raw = context.item
  const container = typeof raw === 'string'
    ? props.containers.find((item) => item.id === raw)
    : raw as DockerContainer | undefined
  if (container) emit('open-detail', container)
}
</script>

<template>
  <div>
    <div class="table-toolbar">
      <v-text-field
        v-model="search"
        :placeholder="t('node.control.docker.search.placeholder')"
        prepend-inner-icon="mdi-magnify"
        density="compact"
        variant="outlined"
        hide-details
        clearable
        class="table-toolbar__search"
      />
      <v-select
        v-model="statusFilter"
        :items="statusFilterOptions"
        item-title="title"
        item-value="value"
        density="compact"
        variant="outlined"
        hide-details
        class="table-toolbar__filter"
      />
      <v-spacer />
      <template v-if="selected.length">
        <span class="table-toolbar__selection">
          {{ t('node.control.docker.batch.selected', { count: selected.length }) }}
        </span>
        <v-btn
          variant="tonal"
          size="small"
          prepend-icon="mdi-play"
          :disabled="!selectedStoppedCount"
          @click="emit('batch-op', 'start')"
        >
          {{ t('node.control.docker.actions.start') }}
        </v-btn>
        <v-btn
          variant="tonal"
          size="small"
          prepend-icon="mdi-stop"
          :disabled="!selectedRunningCount"
          @click="emit('batch-op', 'stop')"
        >
          {{ t('node.control.docker.actions.stop') }}
        </v-btn>
      </template>
      <v-btn
        color="primary"
        variant="tonal"
        prepend-icon="mdi-plus"
        @click="emit('create')"
      >
        {{ t('node.control.docker.actions.createContainer') }}
      </v-btn>
    </div>

    <node-panel-state
      v-if="!initialLoaded && loading"
      kind="loading"
      compact
      :title="t('node.control.docker.messages.loadingContainers')"
    />
    <v-data-table
      v-else
      v-model="selected"
      :headers="containerHeaders"
      :items="filteredContainers"
      :search="search"
      :loading="loading"
      :items-per-page="25"
      item-value="id"
      show-select
      density="compact"
      hover
      :return-object="false"
      @click:row="onRowClick"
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
          :illustration="search || statusFilter !== 'all' ? 'no-search-results' : 'no-containers'"
          compact
          :title="search || statusFilter !== 'all'
            ? t('node.control.docker.messages.noMatchingContainers')
            : t('node.control.docker.messages.noContainers')"
          :description="search || statusFilter !== 'all'
            ? t('node.control.docker.messages.noMatchingContainersHint')
            : t('node.control.docker.messages.noContainersHint')"
        />
      </template>
      <template #item.name="{ item }">
        <div class="docker-name-cell">
          <span class="docker-name-cell__primary" :title="item.name">{{ item.name }}</span>
          <span class="docker-name-cell__secondary" :title="item.short_id">{{ item.short_id }}</span>
          <v-chip
            v-if="composeProjectOf(item)"
            size="x-small"
            variant="text"
            prepend-icon="mdi-file-tree-outline"
            class="docker-name-cell__project"
          >
            {{ composeProjectOf(item) }}
          </v-chip>
        </div>
      </template>
      <template #item.status="{ item }">
        <v-chip :color="statusColor(item.status)" size="small" variant="tonal">{{ item.status }}</v-chip>
      </template>
      <template #item.image="{ item }">
        <span class="docker-image-cell" :title="item.image">{{ item.image }}</span>
      </template>
      <template #item.ports="{ item }">
        <div v-if="containerPorts(item).length" class="docker-ports-cell">
          <code
            v-for="port in containerPorts(item).slice(0, 2)"
            :key="port"
            class="docker-ports-cell__item"
          >{{ port }}</code>
          <span
            v-if="containerPorts(item).length > 2"
            class="docker-ports-cell__more"
            :title="containerPorts(item).join(', ')"
          >
            +{{ containerPorts(item).length - 2 }}
          </span>
        </div>
        <span v-else class="docker-muted">—</span>
      </template>
      <template #item.cpu="{ item }">
        <span class="docker-numeric">{{ cpuText(item) }}</span>
      </template>
      <template #item.memory="{ item }">
        <span class="docker-numeric">{{ memoryText(item) }}</span>
      </template>
      <template #item.actions="{ item }">
        <div class="row-actions" @click.stop>
          <v-btn
            v-if="isDockerRunning(item.status)"
            icon="mdi-stop"
            size="small"
            variant="text"
            :title="t('node.control.docker.actions.stop')"
            :aria-label="t('node.control.docker.actions.stop')"
            @click="emit('container-op', item, 'stop')"
          />
          <v-btn
            v-else-if="canStartDockerContainer(item.status)"
            icon="mdi-play"
            size="small"
            variant="text"
            color="primary"
            :title="t('node.control.docker.actions.start')"
            :aria-label="t('node.control.docker.actions.start')"
            @click="emit('container-op', item, 'start')"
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
              <v-list-item prepend-icon="mdi-information-outline" @click="emit('open-detail', item)">
                <v-list-item-title>{{ t('node.control.docker.actions.viewDetails') }}</v-list-item-title>
              </v-list-item>
              <v-list-item prepend-icon="mdi-text-box-outline" @click="emit('open-logs', item)">
                <v-list-item-title>{{ t('node.control.docker.actions.viewLogs') }}</v-list-item-title>
              </v-list-item>
              <v-list-item
                prepend-icon="mdi-console"
                :disabled="!isDockerRunning(item.status)"
                @click="emit('open-exec', item)"
              >
                <v-list-item-title>{{ t('node.control.docker.actions.exec') }}</v-list-item-title>
              </v-list-item>
              <v-list-item prepend-icon="mdi-restart" @click="emit('container-op', item, 'restart')">
                <v-list-item-title>{{ t('node.control.docker.actions.restart') }}</v-list-item-title>
              </v-list-item>
              <v-divider />
              <v-list-item prepend-icon="mdi-delete" base-color="error" @click="emit('container-op', item, 'remove')">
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

.table-toolbar__filter {
  flex: 0 0 150px;
}

.table-toolbar__selection {
  color: var(--sm-muted);
  font-size: 12px;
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

.docker-name-cell__project {
  justify-self: start;
  margin-top: 2px;
}

.docker-image-cell {
  display: block;
  overflow: hidden;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.docker-ports-cell {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.docker-ports-cell__item {
  font-size: 11px;
  white-space: nowrap;
}

.docker-ports-cell__more {
  color: var(--sm-muted);
  font-size: 11px;
}

.docker-numeric {
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  white-space: nowrap;
}

.docker-muted {
  color: var(--sm-muted);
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

  .table-toolbar__search,
  .table-toolbar__filter {
    flex: 1 1 auto;
    max-width: none;
  }
}
</style>
