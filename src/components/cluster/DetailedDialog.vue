<template>
  <v-row>
    <v-col sm="12" cols="4">
      <v-dialog
        :model-value="status"
        width="700"
        @update:modelValue="emit('close')">
        <v-card>
          <v-card-title>
            <v-icon size="20" color="primary">mdi-information</v-icon>
            <span>{{ t('cluster.task.dialogs.detailTitle') }}</span>
          </v-card-title>
          <v-card-text>
            <v-tabs v-model="activeTab" density="compact">
              <v-tab value="basic">{{ t('cluster.task.tabs.basicInfo') }}</v-tab>
              <v-tab value="trend">{{ t('cluster.task.tabs.trend') }}</v-tab>
              <v-tab value="deps">{{ t('cluster.task.tabs.dependencies') }}</v-tab>
              <v-tab value="diff">{{ t('cluster.task.tabs.outputDiff') }}</v-tab>
            </v-tabs>

            <v-window v-model="activeTab" class="mt-3">
              <v-window-item value="basic">
                <div class="container">
                  <div class="item">
                    <b>{{ t('cluster.task.fields.name') }}:</b><span>{{ task.name }}</span>
                  </div>
                  <div class="item">
                    <b>{{ t('cluster.task.fields.uuid') }}:</b><span>{{ task.uuid }}</span>
                  </div>
                  <div class="item">
                    <b>{{ t('cluster.task.form.commandType') }}:</b><span>{{ getTypeName(task.type) }}</span>
                  </div>
                  <div class="item">
                    <b>{{ t('cluster.task.fields.execPath') }}:</b><span>{{ task.exec_path }}</span>
                  </div>
                  <div class="item">
                    <b>{{ t('cluster.task.fields.runTime') }}:</b>
                    <span v-if="task.type === 'interval'">
                      {{ format.secondToStr(task.time || 0, t) }}
                    </span>
                    <span v-if="task.type === 'cycle'">
                      {{ task.time }}
                    </span>
                    <span v-if="task.type === 'date-time'">
                      {{ format.formatTimestampToStr((task.time || 0) * 1000) }}
                    </span>
                  </div>
                  <div class="item" v-if="task.type === 'cycle'">
                    <b>{{ t('cluster.task.fields.runCycle') }}:</b>
                    <span>
                      <v-chip
                        v-for="(wt, wtIdx) in getWeekText(task.week)"
                        :key="wtIdx"
                        class="week-chip"
                        color="green">
                        {{ wt }}
                      </v-chip>
                    </span>
                  </div>
                  <div class="item">
                    <b>{{ t('cluster.task.fields.runCountLimit') }}:</b><span>{{ task.exec_count ? task.exec_count : t('cluster.task.schedule.unlimited') }}</span>
                  </div>
                  <div class="item">
                    <ClusterCommand :disabled="true" :model-value="task.shell" :min-height="160"/>
                  </div>
                </div>
              </v-window-item>

              <v-window-item value="trend">
                <div v-if="trendLoading" class="text-center pa-4">
                  <v-progress-circular indeterminate color="primary" size="24" />
                </div>
                <div v-else-if="trendData.length === 0" class="text-center pa-4 text-medium-emphasis">
                  {{ t('cluster.task.trend.noData') }}
                </div>
                <v-table v-else density="compact">
                  <thead>
                    <tr>
                      <th class="text-left">{{ t('cluster.task.trend.time') }}</th>
                      <th class="text-left">{{ t('cluster.task.trend.totalNodes') }}</th>
                      <th class="text-left">{{ t('cluster.task.trend.success') }}</th>
                      <th class="text-left">{{ t('cluster.task.trend.failure') }}</th>
                      <th class="text-left">{{ t('cluster.task.trend.avgDuration') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in trendData" :key="row.batch_id">
                      <td>{{ displayDateTime(row.started_at) }}</td>
                      <td>{{ row.total_nodes }}</td>
                      <td>
                        <v-chip size="small" color="green" variant="tonal">{{ row.success_count }}</v-chip>
                      </td>
                      <td>
                        <v-chip size="small" :color="row.failure_count > 0 ? 'red' : 'grey'" variant="tonal">
                          {{ row.failure_count }}
                        </v-chip>
                      </td>
                      <td>{{ row.avg_duration ? row.avg_duration.toFixed(2) + 's' : '-' }}</td>
                    </tr>
                  </tbody>
                </v-table>
              </v-window-item>

              <v-window-item value="deps">
                <div v-if="depsLoading" class="text-center pa-4">
                  <v-progress-circular indeterminate color="primary" size="24" />
                </div>
                <template v-else>
                  <div class="mb-4">
                    <div class="d-flex align-center mb-2">
                      <h4>{{ t('cluster.task.deps.upstream') }}</h4>
                      <v-btn size="small" variant="text" color="primary" class="ml-2" @click="showAddDepDialog('upstream')">
                        <v-icon size="small">mdi-plus</v-icon>
                        {{ t('cluster.task.deps.add') }}
                      </v-btn>
                    </div>
                    <div v-if="dagData.upstream?.length === 0" class="text-medium-emphasis text-body-2">
                      {{ t('cluster.task.deps.none') }}
                    </div>
                    <v-list v-else density="compact" lines="one">
                      <v-list-item
                        v-for="dep in dagData.upstream"
                        :key="dep.uuid"
                        :title="dep.name"
                        :subtitle="getConditionLabel(dep.condition)"
                      >
                        <template #append>
                          <v-btn icon size="x-small" variant="text" color="error" :title="t('common.actions.delete')" :aria-label="t('common.actions.delete')" @click="removeDep('upstream', dep.uuid)">
                            <v-icon size="small">mdi-delete</v-icon>
                          </v-btn>
                        </template>
                      </v-list-item>
                    </v-list>
                  </div>

                  <v-divider class="my-3" />

                  <div>
                    <div class="d-flex align-center mb-2">
                      <h4>{{ t('cluster.task.deps.downstream') }}</h4>
                      <v-btn size="small" variant="text" color="primary" class="ml-2" @click="showAddDepDialog('downstream')">
                        <v-icon size="small">mdi-plus</v-icon>
                        {{ t('cluster.task.deps.add') }}
                      </v-btn>
                    </div>
                    <div v-if="dagData.downstream?.length === 0" class="text-medium-emphasis text-body-2">
                      {{ t('cluster.task.deps.none') }}
                    </div>
                    <v-list v-else density="compact" lines="one">
                      <v-list-item
                        v-for="dep in dagData.downstream"
                        :key="dep.uuid"
                        :title="dep.name"
                        :subtitle="getConditionLabel(dep.condition)"
                      >
                        <template #append>
                          <v-btn icon size="x-small" variant="text" color="error" :title="t('common.actions.delete')" :aria-label="t('common.actions.delete')" @click="removeDep('downstream', dep.uuid)">
                            <v-icon size="small">mdi-delete</v-icon>
                          </v-btn>
                        </template>
                      </v-list-item>
                    </v-list>
                  </div>
                </template>
              </v-window-item>

              <v-window-item value="diff">
                <div v-if="diffLoading" class="text-center pa-4">
                  <v-progress-circular indeterminate color="primary" size="24" />
                </div>
                <div v-else-if="!diffData" class="text-center pa-4 text-medium-emphasis">
                  {{ t('cluster.task.diff.noBatch') }}
                </div>
                <template v-else>
                  <div class="mb-2 text-body-2">
                    <b>{{ t('cluster.task.diff.batchId') }}:</b> {{ diffData.batch_id }}
                    <span class="ml-3">{{ displayDateTime(diffData.started_at) }}</span>
                  </div>
                  <v-expansion-panels variant="accordion">
                    <v-expansion-panel
                      v-for="(cluster, idx) in diffData.clusters"
                      :key="idx"
                    >
                      <v-expansion-panel-title>
                        <div class="d-flex align-center">
                          <v-chip
                            v-if="cluster.is_dominant"
                            size="x-small"
                            color="green"
                            class="mr-2"
                          >
                            {{ t('cluster.task.diff.dominant') }}
                          </v-chip>
                          <code class="mr-2">{{ cluster.hash?.substring(0, 12) }}...</code>
                          <span class="text-medium-emphasis">
                            {{ t('cluster.task.diff.nodeCount', { count: cluster.node_count }) }}
                          </span>
                        </div>
                      </v-expansion-panel-title>
                      <v-expansion-panel-text>
                        <v-table density="compact">
                          <thead>
                            <tr>
                              <th class="text-left">{{ t('cluster.task.diff.nodeName') }}</th>
                              <th class="text-left">{{ t('cluster.task.diff.returnCode') }}</th>
                              <th class="text-left">{{ t('cluster.task.diff.duration') }}</th>
                              <th class="text-left">{{ t('cluster.task.diff.stdout') }}</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr v-for="node in cluster.nodes" :key="node.node_uuid">
                              <td>{{ node.node_name }}</td>
                              <td>
                                <v-chip size="x-small" :color="node.returncode === 0 ? 'green' : 'red'" variant="tonal">
                                  {{ node.returncode }}
                                </v-chip>
                              </td>
                              <td>{{ node.duration ? node.duration.toFixed(2) + 's' : '-' }}</td>
                              <td class="stdout-cell">
                                <code>{{ node.stdout_excerpt }}</code>
                              </td>
                            </tr>
                          </tbody>
                        </v-table>
                      </v-expansion-panel-text>
                    </v-expansion-panel>
                  </v-expansion-panels>
                </template>
              </v-window-item>
            </v-window>
          </v-card-text>
          <v-card-actions>
            <v-spacer/>
            <v-btn variant="text" @click="emit('close')">{{ t('common.actions.complete') }}</v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

      <v-dialog v-model="addDepDialogVisible" width="400">
        <v-card>
          <v-card-title>{{ t('cluster.task.deps.addTitle') }}</v-card-title>
          <v-card-text>
            <v-autocomplete
              v-model="newDep.uuid"
              :items="taskOptions"
              item-title="name"
              item-value="uuid"
              :label="t('cluster.task.deps.selectTask')"
              :loading="taskOptionsLoading"
              @update:search="onSearchTasks"
              variant="underlined"
              clearable
            />
            <v-select
              v-model="newDep.condition"
              :items="conditionOptions"
              :label="t('cluster.task.deps.condition')"
              variant="outlined"
              class="mt-2"
             density="comfortable"/>
          </v-card-text>
          <v-card-actions>
            <v-spacer/>
            <v-btn variant="text" @click="addDepDialogVisible = false">{{ t('common.actions.cancel') }}</v-btn>
            <v-btn color="primary" variant="flat" rounded="lg" @click="confirmAddDep" :disabled="!newDep.uuid || !newDep.condition">
              {{ t('common.actions.confirm') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </v-col>
  </v-row>
</template>

<script setup lang="ts">
import {ref, watch, computed} from "vue";
import format from "../../scripts/utils/format";
import ClusterCommand from "@/components/cluster/form/ClusterCommand.vue";
import {groupTaskV2Api} from "@/shared/api/group_task_v2";
import {getListApi} from "@/shared/api/clusterTask";
import {useI18n} from "vue-i18n";
import {debounce} from "@/scripts/utils/debounce";
import { displayBrowserDateTime } from "@/shared/time/datetime";

const emit = defineEmits(['close', 'showDiff'])
const {t} = useI18n()

const props = defineProps({
  status: {
    type: Boolean,
    default: false
  }
})

interface ClusterTaskDetail {
  name?: string
  uuid?: string
  type?: string
  exec_path?: string
  time?: number
  week?: number[]
  exec_count?: number | string | null
  shell?: string
}

interface TrendRow {
  batch_id: string
  started_at: string
  total_nodes: number
  success_count: number
  failure_count: number
  avg_duration: number | null
}

interface DagNode {
  uuid: string
  name: string
  condition: string
}

interface DiffNode {
  node_uuid: string
  node_name: string
  returncode: number
  duration: number | null
  stdout_excerpt: string
}

interface DiffCluster {
  hash: string
  is_dominant: boolean
  node_count: number
  nodes: DiffNode[]
}

interface DiffData {
  batch_id: string
  started_at: string
  clusters: DiffCluster[]
}

const task = ref<ClusterTaskDetail>({})
const activeTab = ref('basic')

const trendLoading = ref(false)
const trendData = ref<TrendRow[]>([])

const depsLoading = ref(false)
const dagData = ref<{ upstream: DagNode[]; downstream: DagNode[] }>({ upstream: [], downstream: [] })

const diffLoading = ref(false)
const diffData = ref<DiffData | null>(null)

const addDepDialogVisible = ref(false)
const depDirection = ref<'upstream' | 'downstream'>('upstream')
const newDep = ref<{ uuid: string; condition: string }>({ uuid: '', condition: '' })
const taskOptions = ref<{ name: string; uuid: string }[]>([])
const taskOptionsLoading = ref(false)

const conditionOptions = computed(() => [
  { title: t('cluster.task.deps.conditions.onSuccess'), value: 'on_success' },
  { title: t('cluster.task.deps.conditions.onFailure'), value: 'on_failure' },
  { title: t('cluster.task.deps.conditions.always'), value: 'always' },
])

const getConditionLabel = (condition: string) => {
  const map: Record<string, string> = {
    on_success: t('cluster.task.deps.conditions.onSuccess'),
    on_failure: t('cluster.task.deps.conditions.onFailure'),
    always: t('cluster.task.deps.conditions.always'),
  }
  return map[condition] || condition
}

const getTypeName = (type?: string) => {
  switch (type) {
    case 'date-time':
      return t('cluster.task.schedule.timedTask')
    case 'cycle':
      return t('cluster.task.schedule.recurringTask')
    case 'interval':
      return t('cluster.task.schedule.intervalTask')
    default:
      return t('cluster.task.schedule.unknownTask')
  }
}

const displayDateTime = (value: string) => displayBrowserDateTime(value)

const getWeekText = (week: number[] = []) => {
  let text: string[] = []
  for (let w of week) {
    if (w === 1) text.push(t('cluster.task.schedule.weekdays.monday'))
    else if (w === 2) text.push(t('cluster.task.schedule.weekdays.tuesday'))
    else if (w === 3) text.push(t('cluster.task.schedule.weekdays.wednesday'))
    else if (w === 4) text.push(t('cluster.task.schedule.weekdays.thursday'))
    else if (w === 5) text.push(t('cluster.task.schedule.weekdays.friday'))
    else if (w === 6) text.push(t('cluster.task.schedule.weekdays.saturday'))
    else if (w === 7) text.push(t('cluster.task.schedule.weekdays.sunday'))
  }
  return text
}

const loadTrend = () => {
  if (!task.value.uuid) return
  trendLoading.value = true
  groupTaskV2Api.getTrend(task.value.uuid)
    .then(r => {
      trendData.value = (r.data || []).map((row: any) => ({
        batch_id: row.batch_id || row.date,
        started_at: row.started_at || row.date,
        total_nodes: Number(row.total_nodes ?? row.total ?? 0),
        success_count: Number(row.success_count ?? row.ok ?? 0),
        failure_count: Number(row.failure_count ?? row.fail ?? 0),
        avg_duration: row.avg_duration ?? (row.avg_duration_ms != null ? Number(row.avg_duration_ms) / 1000 : null),
      }))
    })
    .catch(() => { trendData.value = [] })
    .finally(() => { trendLoading.value = false })
}

const loadDeps = () => {
  if (!task.value.uuid) return
  depsLoading.value = true
  groupTaskV2Api.getDag(task.value.uuid)
    .then(r => {
      dagData.value = {
        upstream: r.data?.upstream || [],
        downstream: r.data?.downstream || [],
      }
    })
    .catch(() => { dagData.value = { upstream: [], downstream: [] } })
    .finally(() => { depsLoading.value = false })
}

const showAddDepDialog = (direction: 'upstream' | 'downstream') => {
  depDirection.value = direction
  newDep.value = { uuid: '', condition: '' }
  taskOptions.value = []
  addDepDialogVisible.value = true
}

const onSearchTasks = debounce((search: string) => {
  if (!search || search.length < 1) return
  taskOptionsLoading.value = true
  getListApi({ search, page: 1, pageSize: 10 })
    .then(r => {
      const list = Array.isArray(r.data?.list) ? r.data.list : []
      taskOptions.value = list
        .filter((item: any) => item.uuid !== task.value.uuid)
        .map((item: any) => ({ name: item.name, uuid: item.uuid }))
    })
    .catch(() => { taskOptions.value = [] })
    .finally(() => { taskOptionsLoading.value = false })
}, 300)

const confirmAddDep = () => {
  if (!task.value.uuid || !newDep.value.uuid || !newDep.value.condition) return
  const currentUpstream = (dagData.value.upstream || []).map(d => ({ uuid: d.uuid, condition: d.condition }))

  if (depDirection.value === 'upstream') {
    currentUpstream.push({ uuid: newDep.value.uuid, condition: newDep.value.condition })
  }

  groupTaskV2Api.setDependencies(task.value.uuid, {
    upstream_uuids: currentUpstream.map(dep => dep.uuid),
    condition: currentUpstream[0]?.condition || 'on_success',
  }).then(() => {
    addDepDialogVisible.value = false
    loadDeps()
  })
}

const removeDep = (direction: 'upstream' | 'downstream', depUuid: string) => {
  if (!task.value.uuid) return
  const currentUpstream = (dagData.value.upstream || [])
    .filter(d => d.uuid !== depUuid)
    .map(d => ({ uuid: d.uuid, condition: d.condition }))
  if (direction === 'downstream') return

  groupTaskV2Api.setDependencies(task.value.uuid, {
    upstream_uuids: currentUpstream.map(dep => dep.uuid),
    condition: currentUpstream[0]?.condition || 'on_success',
  }).then(() => { loadDeps() })
}

const normalizeDiffData = (payload: any): DiffData => {
  const batch = payload?.batch || {}
  const summary = payload?.diff_summary || {}
  const dominantHash = summary.dominant_hash || batch.dominant_hash || ''
  return {
    batch_id: payload?.batch_id || batch.uuid || '',
    started_at: payload?.started_at || batch.started_at || '',
    clusters: (payload?.clusters || []).map((cluster: any) => ({
      hash: cluster.hash || '',
      is_dominant: Boolean(cluster.is_dominant ?? (cluster.hash && cluster.hash === dominantHash)),
      node_count: Number(cluster.node_count ?? cluster.count ?? 0),
      nodes: (cluster.nodes || []).map((node: any) => ({
        node_uuid: node.node_uuid,
        node_name: node.node_name || '',
        returncode: node.returncode,
        duration: node.duration ?? (node.duration_ms != null ? Number(node.duration_ms) / 1000 : null),
        stdout_excerpt: node.stdout_excerpt || '',
      })),
    })),
  }
}

const loadDiff = (batchId?: string) => {
  if (!batchId) {
    diffData.value = null
    return
  }
  diffLoading.value = true
  groupTaskV2Api.getBatchDiff(batchId)
    .then(r => { diffData.value = normalizeDiffData(r.data) })
    .catch(() => { diffData.value = null })
    .finally(() => { diffLoading.value = false })
}

watch(() => task.value.uuid, (uuid) => {
  if (uuid) {
    trendData.value = []
    dagData.value = { upstream: [], downstream: [] }
    diffData.value = null
    activeTab.value = 'basic'
  }
})

watch(activeTab, (tab) => {
  if (tab === 'trend' && trendData.value.length === 0 && task.value.uuid) {
    loadTrend()
  } else if (tab === 'deps' && dagData.value.upstream.length === 0 && dagData.value.downstream.length === 0 && task.value.uuid) {
    loadDeps()
  }
})

defineExpose({
  task,
  loadDiff,
})

</script>

<style scoped>
.item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px;
}

.item b {
  flex-shrink: 0;
}

.stdout-cell {
  max-width: 300px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stdout-cell code {
  font-size: 0.75rem;
}
</style>
