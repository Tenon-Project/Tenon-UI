<script setup lang="ts">
import { computed, ref, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { getNodeEventDetailApi } from "@/shared/api/node_manager"
import node_manager from "@/shared/api/node_manager"
import { getApiMessage } from "@/scripts/utils/apiMessage"
import ToolsSelectBar from "@/components/public/toolsSelectBar/ToolsSelectBar.vue"
import { displayBrowserDateTime } from "@/shared/time/datetime"
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'

const { t } = useI18n()

const props = defineProps<{
  node_uuid: string | null
}>()

const pageItems = ref<any[]>([])
const loading = ref(false)
const loadError = ref('')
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
const displayDateTime = (value: string | number | null | undefined) => displayBrowserDateTime(value, value ? String(value) : '--')

const options = computed(() => [
  {
    prop: 'level', label: t('node.control.event.filters.level'),
    optional: [
      { label: t('node.control.event.levels.info'), value: 'Info' },
      { label: t('node.control.event.levels.warning'), value: 'Warning' },
      { label: t('node.control.event.levels.error'), value: 'Error' },
      { label: t('node.control.event.levels.critical'), value: 'Critical' },
    ],
    type: 'checkbox' as const
  },
  { prop: 'dateRange', label: t('node.control.event.filters.time'), type: 'date-range' as const },
  {
    prop: 'status', label: t('node.control.event.filters.status'),
    optional: [
      { label: t('node.control.event.filters.running'), value: true },
      { label: t('node.control.event.filters.closed'), value: false },
    ],
    type: 'radio' as const
  }
])

function levelChipMeta(level: string): { color: string; icon: string; label: string } {
  switch (level) {
    case 'Info':
      return { color: 'info', icon: 'mdi-information-outline', label: t('node.control.event.levels.info') }
    case 'Warning':
      return { color: 'warning', icon: 'mdi-alert-outline', label: t('node.control.event.levels.warning') }
    case 'Error':
      return { color: 'error', icon: 'mdi-alert-circle-outline', label: t('node.control.event.levels.error') }
    case 'Critical':
      return { color: 'error', icon: 'mdi-alert-octagon-outline', label: t('node.control.event.levels.critical') }
    default:
      return { color: 'default', icon: 'mdi-information-outline', label: level || t('common.fields.unknown') }
  }
}

function getEventList(pageIndex = 1, pageSize = 20) {
  if (!props.node_uuid) return
  loading.value = true
  loadError.value = ''
  node_manager.getNodeEventListApi({ node_uuid: props.node_uuid, page: pageIndex, pageSize, ...params.value })
    .then((response: any) => {
      const data = response?.data || {}
      currentPage.value = Number(data.currentPage ?? pageIndex)
      maxPage.value = Number(data.maxPage ?? 1)
      pageItems.value = Array.isArray(data.list) ? data.list : []
    })
    .catch((err: unknown) => {
      const errData = (err as { response?: { data?: Record<string, unknown> } })?.response?.data
      loadError.value = getApiMessage(
        errData || { message: err instanceof Error ? err.message : '' },
        'node.control.event.loadFailed',
      )
    })
    .finally(() => { loading.value = false })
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
  <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-2" rounded />
  <v-alert v-if="loadError" type="error" variant="tonal" density="compact" class="mb-2" data-test="node-event-error">
    <div class="d-flex align-center justify-space-between ga-2">
      <span>{{ loadError }}</span>
      <v-btn size="x-small" variant="text" @click="getEventList(currentPage)">
        {{ $t('common.actions.retry') }}
      </v-btn>
    </div>
  </v-alert>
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
        {{ $t('node.control.event.filters.status') }}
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
      :class="page_row.closed ? '' : 'event-row--active'"
    >
      <td>{{ page_row.event_id }}</td>
      <td>{{ page_row.type }}</td>
      <td>{{ page_row.desc ? page_row.desc : $t('common.fields.none') }}</td>
      <td class="event-tag">
        <v-chip
          size="small"
          variant="tonal"
          :color="levelChipMeta(page_row.level).color"
          :prepend-icon="levelChipMeta(page_row.level).icon"
        >
          {{ levelChipMeta(page_row.level).label }}
        </v-chip>
      </td>
      <td class="event-tag">
        <v-chip
          size="small"
          variant="tonal"
          :color="page_row.closed ? 'default' : 'warning'"
          :prepend-icon="page_row.closed ? 'mdi-check-circle-outline' : 'mdi-progress-clock'"
        >
          {{ page_row.closed ? $t('node.control.event.filters.closed') : $t('node.control.event.filters.running') }}
        </v-chip>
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
    <tbody v-else-if="!loading && !loadError">
      <tr>
        <td colspan="7" class="text-center text-medium-emphasis py-6">
          {{ $t('node.control.states.empty.title') }}
        </td>
      </tr>
    </tbody>
  </v-table>
  <div>
    <v-dialog
      v-model="info_dialog.flag"
      max-width="600px"
      @update:model-value="(open) => { if (!open) info_dialog.event_id = null }"
    >
      <v-card>
        <v-card-title>{{ $t('node.control.event.detailTitle') }}</v-card-title>
        <v-card-text>
          <dl class="event-detail-meta">
            <div><dt>{{ $t('node.control.event.fields.eventId') }}</dt><dd><code>{{ info_dialog.event_id }}</code></dd></div>
            <div><dt>{{ $t('node.control.event.fields.startTime') }}</dt><dd>{{ displayDateTime(info_dialog.data.start_time) }}</dd></div>
            <div><dt>{{ $t('node.control.event.fields.endTime') }}</dt><dd>{{ info_dialog.data.end_time ? displayDateTime(info_dialog.data.end_time) : $t('node.control.event.notEnded') }}</dd></div>
            <div><dt>{{ $t('node.control.event.fields.lastUpdateTime') }}</dt><dd>{{ displayDateTime(info_dialog.data.update_time) }}</dd></div>
          </dl>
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
    prev-icon="mdi-chevron-left"
    next-icon="mdi-chevron-right"
    rounded="circle"
  ></v-pagination>
</template>

<style scoped>
.event-tag .v-chip {
  display: inline-flex;
  width: fit-content;
  border-radius: 999px;
}

.event-row--active td:first-child {
  box-shadow: inset 3px 0 0 rgb(var(--v-theme-warning));
}

.event-detail-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
  margin: 0 0 12px;
}

.event-detail-meta dt {
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.event-detail-meta dd {
  margin: 2px 0 0;
  font-size: 13px;
}
</style>
