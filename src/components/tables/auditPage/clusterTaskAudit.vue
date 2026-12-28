<template>
  <div class="audit-split-panel" data-testid="cluster-task-audit-panel">
    <aside class="audit-split-panel__sidebar">
      <v-treeview
        v-if="treeLists.length > 0"
        :items="treeLists"
        :load-children="getChildren"
        density="compact"
        @click:select="handleTreeSelect"
      />
      <div v-else class="audit-split-panel__sidebar-empty">
        <not-data illustration="no-audit-events" />
      </div>
    </aside>
    <section class="audit-split-panel__main">
      <div class="audit-split-panel__toolbar">
        <span class="audit-split-panel__heading">{{ t('audit.tabs.clusterTask') }}</span>
        <v-select
          v-model="showCount"
          class="audit-split-panel__count-select"
          variant="outlined"
          density="compact"
          hide-details
          :label="t('audit.fields.resultCount')"
          :items="[10, 20, 50, 100, 200, 500, 1000]"
        />
      </div>
      <div class="audit-split-panel__body">
        <cluster-task-audit-terminal
          v-if="current_activity"
          :activity="currentActivityObject"
          :too-big="tooBig"
          :command="resultList"
        />
        <div v-else class="no-activity text-medium-emphasis">{{ t('audit.empty.selectResult') }}</div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">

import {computed, onMounted, ref, watch} from "vue";
import ClusterTaskAuditTerminal from "@/components/tables/auditPage/terminal/clusterTaskAuditTerminal.vue";
import NotData from "@/components/emptyState/notData.vue";
import {getTaskChildrenApi, getTaskNameListApi, getTaskResultDetailApi} from "@/shared/api/cluster_task_audit";
import {useI18n} from "vue-i18n";
import { unwrapApiResponse } from "@/shared/api/response";

const {t} = useI18n()
const showCount = ref(10)
interface ClusterTaskTreeItem {
  id: string
  sign?: 'task' | 'node' | string
  task_uuid?: string
  children?: ClusterTaskTreeItem[]
  [key: string]: unknown
}
type ClusterTaskResultKey = ClusterTaskTreeItem | string | number | null

const current_activity = ref<ClusterTaskResultKey>(null)
const currentActivityObject = computed(() => isObject(current_activity.value) ? current_activity.value : undefined)
const treeLists = ref<ClusterTaskTreeItem[]>([])
const resultList = ref<unknown[]>([])
const tooBig = ref(false)

function handleTreeSelect(payload: unknown) {
  if (!isObject(payload) || !('id' in payload)) return
  handleSelect((payload as { id: unknown }).id as ClusterTaskResultKey)
}

const handleSelect = (value: ClusterTaskResultKey) => {
  if (isObject(value)) {
    current_activity.value = value
    getTaskResultDetailApi(value)
      .then(r => {
        const data = unwrapApiResponse<unknown[]>(r)
        resultList.value = Array.isArray(data) ? data : []
        tooBig.value = false
      })
      .catch((error) => {
        console.error('Operation failed:', error)
        resultList.value = []
        tooBig.value = true
      })
  }
}

const showCountChange = () => {
  for (let i = 0; i < treeLists.value.length; i++) {
    treeLists.value[i].children = []
  }
}

function isObject(value: unknown): value is ClusterTaskTreeItem {
  return Object.prototype.toString.call(value) === "[object Object]";
}

const getTaskNameList = () => {
  getTaskNameListApi()
    .then(r => {
      const data = unwrapApiResponse<ClusterTaskTreeItem[]>(r)
      treeLists.value = Array.isArray(data) ? data : []
    })
}

const getChildren = async (item: unknown) => {
  if (!isObject(item)) return
  const params: { uuid?: string; task_uuid?: string; show_count?: number } = {}
  let childType: 'nodes' | 'results' | null = null
  if (item.sign === 'task') {
    childType = 'nodes'
    params.uuid = item.id
  }
  if (item.sign === 'node') {
    childType = 'results'
    params.uuid = item.id
    params.task_uuid = item.task_uuid
    params.show_count = showCount.value
  }
  if (!childType) return
  return getTaskChildrenApi(childType, params)
    .then(r => {
      const data = unwrapApiResponse<ClusterTaskTreeItem[]>(r)
      item.children = Array.isArray(data) ? data : []
    })
}

onMounted(() => {
  getTaskNameList()
})

watch(() => showCount.value, showCountChange)
</script>


<style scoped>
.audit-split-panel {
  display: grid;
  grid-template-columns: minmax(250px, 320px) minmax(0, 1fr);
  min-height: 420px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: var(--sm-radius, 8px);
  overflow: hidden;
  background: rgb(var(--v-theme-surface));
}

.audit-split-panel__sidebar {
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-height: 620px;
  padding: 12px;
  border-inline-end: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  overflow: auto;
}

.audit-split-panel__sidebar-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 280px;
}

.audit-split-panel__main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.audit-split-panel__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
}

.audit-split-panel__heading {
  font-size: 0.875rem;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.audit-split-panel__count-select {
  flex: 0 0 auto;
  width: 176px;
}

.audit-split-panel__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 320px;
  padding: 14px;
}

.no-activity {
  flex: 1;
  padding: 30px;
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  font-size: 0.9375rem;
}

@media (max-width: 960px) {
  .audit-split-panel {
    grid-template-columns: 1fr;
  }

  .audit-split-panel__sidebar {
    max-height: 280px;
    border-inline-end: none;
    border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  }
}
</style>
