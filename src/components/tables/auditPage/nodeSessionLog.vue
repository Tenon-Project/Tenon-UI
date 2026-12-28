<template>
  <ToolsSelectBar
    v-model="params"
    hide-add-button
    :options="options"
    @search:input="handleFilterChange"
    @option:click="handleFilterChange"
  />
  <div class="sm-list-table--page-frame">
    <div class="sm-page-table__body">
  <v-table class="sm-list-table" density="compact" v-if="tableData.length > 0">
    <thead>
    <tr>

      <th class="text-left">
        {{ t('audit.fields.node') }}
      </th>
      <th class="text-left">
        {{ t('audit.fields.time') }}
      </th>
      <th class="text-left">
        {{ t('audit.fields.action') }}
      </th>
      <th class="text-left">
        IP
      </th>
      <th class="text-left audit-copy-col">
        {{ t('common.fields.actions') }}
      </th>

    </tr>
    </thead>
    <tbody>
    <tr
      v-for="item in tableData"
      :key="item.id"
    >
      <td class="node_name">{{ item.name }}</td>
      <td>{{ displayDateTime(item.time) }}</td>
      <td>
        <v-chip color="primary" v-if="item.action === 0">
          {{ t('audit.actions.nodeOnline') }}
        </v-chip>
        <v-chip color="error" v-else>
          {{ t('audit.actions.nodeOffline') }}
        </v-chip>
      </td>
      <td>{{ item.ip }}</td>
      <td class="audit-copy-col">
        <v-btn icon="mdi-content-copy" size="x-small" variant="text" @click="copyRow(item)" />
      </td>
    </tr>
    </tbody>
  </v-table>
  <not-data v-else :illustration="params.search?.trim() ? 'no-search-results' : 'no-audit-events'" />
    </div>
  <v-pagination
    v-model="currentPage"
    v-if="maxPage > 1"
    :length="maxPage"
    :total-visible="6"
    prev-icon="mdi:mdi-menu-left"
    next-icon="mdi:mdi-menu-right"
    rounded="circle"
  ></v-pagination>
  </div>
</template>

<script setup lang="ts">

import {computed, onBeforeMount, ref, watch} from "vue";
import NotData from "@/components/emptyState/notData.vue";
import ToolsSelectBar from "@/components/public/toolsSelectBar/ToolsSelectBar.vue";
import type { FilterOption } from "@/components/public/toolsSelectBar/ToolsSelectBar.vue";
import {getListApi} from "@/shared/api/audit/node_session_log";
import {useI18n} from "vue-i18n";
import { unwrapApiResponse } from "@/shared/api/response";
import outUtil from "@/scripts/utils/outUtil";
import { displayBrowserDateTime } from "@/shared/time/datetime";

const {t} = useI18n()
const displayDateTime = (value: string | null | undefined) => displayBrowserDateTime(value, value || '--')
interface NodeSessionLogItem {
  id: string | number
  name: string
  time: string
  action: number
  ip: string
}
const options = computed<FilterOption[]>(() => [
  {
    prop: 'date_range',
    label: t('audit.filters.dateRange'),
    type: 'date-range',
  },
  {
    prop: 'node',
    label: t('audit.filters.node'),
    type: 'text',
  },
  {
    prop: 'action',
    label: t('audit.filters.action'),
    type: 'radio',
    optional: [
      {
        label: t('audit.actions.nodeOnline'),
        value: 0
      },
      {
        label: t('audit.actions.nodeOffline'),
        value: 1
      }
    ]
  }
])
const params = ref<{ page: number; pageSize: number; search?: string }>({
  page: 1,
  pageSize: 20
})
const tableData = ref<NodeSessionLogItem[]>([])
const maxPage = ref(0)
const currentPage = ref(1)
const getList = () => {
  getListApi(params.value)
    .then(res => {
      const data = unwrapApiResponse<{ list?: NodeSessionLogItem[]; maxPage?: number; currentPage?: number }>(res)
      const items = Array.isArray(data.list) ? data.list : []
      tableData.value = items.sort((a: NodeSessionLogItem, b: NodeSessionLogItem) => {
        return new Date(b.time).getTime() - new Date(a.time).getTime();
      })
      maxPage.value = Number(data.maxPage ?? 0)
      currentPage.value = Number(data.currentPage ?? params.value.page)
    }).catch((err) => { console.warn('加载节点会话日志失败:', err) })
}
const handleFilterChange = () => {
  params.value.page = 1
  if (currentPage.value === 1) {
    getList()
    return
  }
  currentPage.value = 1
}
const actionText = (action: number) => action === 0 ? t('audit.actions.nodeOnline') : t('audit.actions.nodeOffline')
const copyRow = (item: NodeSessionLogItem) => {
  outUtil.copyText([
    `node: ${item.name || ''}`,
    `time: ${item.time || ''}`,
    `action: ${actionText(item.action)}`,
    `ip: ${item.ip || ''}`,
  ].join('\n'))
}
watch(() => currentPage.value, (n) => {
  params.value.page = n
  getList()
})
onBeforeMount(() => {
  getList()
})
</script>


<style scoped>
.node_name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 200px;
}

.audit-copy-col {
  width: 64px;
  white-space: nowrap;
}
</style>
