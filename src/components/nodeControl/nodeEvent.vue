<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { getNodeEventDetailApi } from "@/shared/api/node_manager"
import node_manager from "@/shared/api/node_manager"
import ToolsSelectBar from "@/components/public/toolsSelectBar/ToolsSelectBar.vue"
import { displayBrowserDateTime } from "@/shared/time/datetime"
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'

const { t } = useI18n()

const props = defineProps<{
  node_uuid: string | null
}>()

const pageItems = ref<any[]>([])
const currentPage = ref<number>(1)
const maxPage = ref<number>(1)
const info_dialog = ref<{
  event_id: string | null
  flag: boolean
  data: { start_time: string | null; end_time: string | null; update_time: string | null; phase: any[] }
}>({
  event_id: null, flag: false,
  data: { start_time: null, end_time: null, update_time: null, phase: [] }
})
const params = ref<any>({})
const options = ref<any[]>([])
const displayDateTime = (value: string | number | null | undefined) => displayBrowserDateTime(value, value ? String(value) : '--')

options.value = [
  {
    prop: 'level', label: t('node.control.event.filters.level'),
    optional: [
      { label: t('node.control.event.levels.info'), value: 'Info' },
      { label: t('node.control.event.levels.warning'), value: 'Warning' },
      { label: t('node.control.event.levels.error'), value: 'Error' },
    ],
    type: 'checkbox'
  },
  { prop: 'dateRange', label: t('node.control.event.filters.time'), type: 'date-range' },
  {
    prop: 'status', label: t('node.control.event.filters.status'),
    optional: [
      { label: t('node.control.event.filters.running'), value: true },
      { label: t('node.control.event.filters.closed'), value: false },
    ],
    type: 'radio'
  }
]

function getEventList(pageIndex = 1, pageSize = 20) {
  if (!props.node_uuid) return
  node_manager.getNodeEventListApi({ node_uuid: props.node_uuid, page: pageIndex, pageSize, ...params.value })
    .then((response: any) => {
      const data = response?.data || {}
      currentPage.value = Number(data.currentPage ?? pageIndex)
      maxPage.value = Number(data.maxPage ?? 1)
      pageItems.value = Array.isArray(data.list) ? data.list : []
    })
}

onMounted(() => { if (props.node_uuid) getEventList() })

// 事件列表是 HTTP 分页快照：面板被缓存后重新启用时，超过陈旧阈值才重拉当前页，
// 既保证看到新事件，又不会每次切 Tab 都打一次请求。
usePanelRefresh(() => { if (props.node_uuid) getEventList() }, { staleMs: 60_000 })

watch(() => props.node_uuid, (newVal) => { if (newVal) getEventList() })

watch(() => info_dialog.value.event_id, (newVal) => {
  if (newVal) {
    getNodeEventDetailApi(newVal).then((response: any) => {
      info_dialog.value.data = response.data
    }).catch(() => {
      info_dialog.value.flag = false
      info_dialog.value.event_id = null
    })
  }
})

watch(currentPage, (newVal) => { getEventList(newVal) })
</script>

<template>
  <ToolsSelectBar
    v-model="params"
    surface="flat"
    filter-appearance="inline"
    :search-label="$t('node.control.event.searchByType')"
    :hide-add-button="true"
    @option:click="getEventList()"
    @search:input="getEventList()"
    :options="options"
  />
  <v-table>
    <thead>
    <tr>
      <th class="text-left">
        EventID
      </th>
      <th class="text-left">
        {{ $t('node.control.event.fields.type') }}
      </th>
      <th class="text-left">
        {{ $t('node.control.event.fields.desc') }}
      </th>
      <th class="text-left">
        {{ $t('node.control.event.fields.level') }}
      </th>
      <th class="text-left">
        {{ $t('node.control.event.fields.updatedAt') }}
      </th>
      <th class="text-left">
        {{ $t('node.control.event.fields.detail') }}
      </th>
    </tr>
    </thead>
    <tbody v-if="pageItems.length > 0">
    <tr
      v-for="page_row in pageItems"
      :key="page_row.event_id"
      :class="page_row.closed ? '': 'blinking-text'"
    >
      <td>{{ page_row.event_id }}</td>
      <td>{{ page_row.type }}</td>
      <td>{{ page_row.desc ? page_row.desc : $t('common.fields.none') }}</td>
      <td class="event_level">
        <span v-if="page_row.level === 'Info'" class="text-blue-darken-1"><v-icon
          icon="mdi-information-outline"/>{{ $t('node.control.event.levels.info') }}</span>
        <span v-if="page_row.level === 'Warning'" class="text-amber-darken-1"><v-icon
          icon="mdi-alert-outline"/>{{ $t('node.control.event.levels.warning') }}</span>
        <span v-if="page_row.level === 'Error'" class="text-red-darken-2"><v-icon icon="mdi-alert-circle-outline"/>{{ $t('node.control.event.levels.error') }}</span>
        <span v-if="page_row.level === 'Critical'" class="text-red-darken-4"><v-icon icon="mdi-alert-circle-outline"/>{{ $t('node.control.event.levels.critical') }}</span>
      </td>
      <td>{{ displayDateTime(page_row.update_time) }}</td>
      <td>
        <v-btn
          size="small"
          color="primary"
          variant="text"
          @click="info_dialog.event_id = page_row.event_id;info_dialog.flag=true">
          {{ $t('node.control.event.fields.detail') }}
        </v-btn>
      </td>
    </tr>
    </tbody>
  </v-table>
  <div>
    <v-dialog @close="info_dialog.event_id = null" v-model="info_dialog.flag" max-width="600px">
      <v-card>
        <v-card-title>{{ $t('node.control.event.detailTitle') }}</v-card-title>
        <v-card-text>
          {{ $t('node.control.event.fields.eventId') }}: {{ info_dialog.event_id }}<br>
          {{ $t('node.control.event.fields.startTime') }}: {{ displayDateTime(info_dialog.data.start_time) }}<br>
          {{ $t('node.control.event.fields.endTime') }}: {{ info_dialog.data.end_time ? displayDateTime(info_dialog.data.end_time) : $t('node.control.event.notEnded') }}<br>
          {{ $t('node.control.event.fields.lastUpdateTime') }}: {{ displayDateTime(info_dialog.data.update_time) }}<br>
          <div class="phase" v-if="info_dialog.data.phase.length > 0">
            <v-divider/>
            <v-table max-height="300px">
              <thead>
              <tr>
                <th>
                  #
                </th>
                <th>
                  {{ $t('node.control.event.fields.phaseName') }}
                </th>
                <th>
                  {{ $t('node.control.event.fields.phaseData') }}
                </th>
                <th>
                  {{ $t('node.control.event.fields.phaseTime') }}
                </th>
              </tr>
              </thead>
              <tbody>
              <tr
                v-for="(item, index) in info_dialog.data.phase"
                :key="index"
              >
                <td>{{ index }}</td>
                <td>{{ item.title }}</td>
                <td>{{ item.desc }}</td>
                <td>{{ displayDateTime(item.timestamp) }}</td>
              </tr>
              </tbody>
            </v-table>
          </div>
        </v-card-text>
        <v-card-actions>
          <v-btn @click="info_dialog.flag = false">
            {{ $t('common.actions.close') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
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
</template>

<style scoped>
.event_level span {
  display: flex;
  align-items: center;
}

@keyframes blink {
  0% {
    background-color: #42A5F5;
    color: white
  }
  50% {
    background-color: unset;
    color: rgb(var(--v-theme-on-surface))
  }
  100% {
    background-color: #42A5F5;
    color: white
  }
}

.blinking-text {
  animation: blink 3s infinite;
}
</style>
