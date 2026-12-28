<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import NotData from "@/components/emptyState/notData.vue";
import operation_log from "@/shared/api/audit/operation_log";
import node_manager from "@/shared/api/node_manager";
import ToolsSelectBar from "@/components/public/toolsSelectBar/ToolsSelectBar.vue";
import AuditDetailDialog from "@/components/tables/auditPage/AuditDetailDialog.vue";
import { unwrapApiResponse } from "@/shared/api/response";
import outUtil from "@/scripts/utils/outUtil";
import message from "@/scripts/utils/message";
import type { AuditListColumn, AuditPayloadSchema, AuditRegistry, AuditRegistryAction, AuditRegistryCategory, AuditRegistryModule } from "@/types/audit";
import { displayBrowserDateTime } from "@/shared/time/datetime";
import { debounce } from '@/scripts/utils/debounce'

export default defineComponent({
  name: "operationLog_table",
  components: {AuditDetailDialog, ToolsSelectBar, NotData},
  data: () => {
    return {
      currentPage: 1,
      maxPage: null,
      table: [],
      params: {},
      nodes: [],
      nodeId: null,
      loadingNodes: false,
      exporting: false,
      detailVisible: false,
      detailItem: null,
      requestSeq: 0,
      responsePageSyncTarget: null,
      unmounted: false,
      debouncedSearch: null,
      registry: {
        categories: [],
        modules: [],
        actions: [],
        schemas: [],
      } as AuditRegistry,
    }
  },
  computed: {
    localeLabel() {
      return (item: { labelKey?: string; label?: string; id?: string }, fallback = '') => {
        if (item.label) return item.label
        if (item.labelKey) return this.translateOrFallback(item.labelKey, fallback || item.id || '')
        return fallback || item.id || ''
      }
    },
    displayRows() {
      const labels = (items) => new Map(items.map(item => [item.id, this.localeLabel(item, item.id)]))
      const modules = labels(this.registry.modules)
      const actions = labels(this.registry.actions)
      return this.table.map(row => ({
        ...row,
        user: row.user || (row.userId ? '#' + row.userId : this.$t('audit.actorKind.system')),
        module: row.module || modules.get(row.moduleId) || row.moduleId || '—',
        action: row.action || actions.get(row.actionId) || row.actionId || '—',
      }))
    },
    categoryOptions() {
      const categories = this.registry.categories as AuditRegistryCategory[]
      return categories.map((item) => ({
        label: this.localeLabel(item, item.id),
        value: item.id,
      }))
    },
    severityOptions() {
      return [
        { label: this.translateOrFallback('audit.severity.info', '信息'), value: 'info' },
        { label: this.translateOrFallback('audit.severity.warn', '警告'), value: 'warn' },
        { label: this.translateOrFallback('audit.severity.critical', '严重'), value: 'critical' },
      ]
    },
    moduleOptions() {
      const modules = this.registry.modules as AuditRegistryModule[]
      return modules.map((item) => ({
        label: this.localeLabel(item, item.id),
        value: item.id,
      }))
    },
    actionOptions() {
      const actions = this.registry.actions as AuditRegistryAction[]
      const selectedModule = this.params.moduleId
      return actions
        .filter((item) => !selectedModule || item.auditModuleId === selectedModule)
        .map((item) => ({
          label: this.localeLabel(item, item.id),
          value: item.id,
        }))
    },
    extensionColumns() {
      const schemas = (this.registry.schemas || []) as AuditPayloadSchema[]
      const byKey = new Map<string, AuditListColumn>()
      for (const row of this.table) {
        const schemaId = row.payloadSchemaId
        if (!schemaId) continue
        const schema = schemas.find((item) => item.schemaId === schemaId)
        if (!schema) continue
        for (const column of schema.listColumns || []) {
          if (!byKey.has(column.key)) {
            byKey.set(column.key, column)
          }
        }
      }
      return Array.from(byKey.values())
    },
    nodeOptions() {
      return [
        {
          title: this.$t('audit.filters.allNodes'),
          value: null,
        },
        ...this.nodes.map((n) => ({
          title: n.name || n.node_name || '-',
          value: n.uuid || n.node_uuid || '',
        })),
      ]
    },
    options() {
      return [
        {
          prop: 'date_range',
          label: this.$t('audit.filters.dateRange'),
          type: 'date-range',
        },
        {
          prop: 'user',
          label: this.$t('audit.filters.user'),
          type: 'text',
        },
        {
          prop: 'moduleId',
          label: this.$t('audit.filters.module'),
          type: this.moduleOptions.length ? 'select' : 'text',
          optional: this.moduleOptions,
        },
        {
          prop: 'actionId',
          label: this.$t('audit.filters.action'),
          type: this.actionOptions.length ? 'select' : 'text',
          optional: this.actionOptions,
        },
        {
          prop: 'severity',
          label: this.$t('audit.filters.severity'),
          type: 'select',
          optional: this.severityOptions,
        },
        {
          prop: 'category',
          label: this.$t('audit.filters.category'),
          type: this.categoryOptions.length ? 'select' : 'text',
          optional: this.categoryOptions,
        },
      ]
    },
    drillFilterLabel() {
      if (!Number.isInteger(this.params.weekday) || !Number.isInteger(this.params.hour)) return ''
      const days = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
      const hour = String(this.params.hour).padStart(2, '0')
      const nextHour = String((this.params.hour + 1) % 24).padStart(2, '0')
      return `${days[this.params.weekday]} ${hour}:00 - ${nextHour}:00`
    },
  },
  methods: {
    formatDateTime(value: string | null | undefined) {
      return displayBrowserDateTime(value, value || '--')
    },
    translateOrFallback(key, fallback = '') {
      const translated = this.$t(key)
      if (!translated || translated === key) return fallback || key
      return translated
    },
    loadRegistry() {
      operation_log.loadAuditRegistry()
        .then((res) => {
          const data = unwrapApiResponse(res)
          this.registry = {
            categories: Array.isArray(data?.categories) ? data.categories : [],
            modules: Array.isArray(data?.modules) ? data.modules : [],
            actions: Array.isArray(data?.actions) ? data.actions : [],
            schemas: Array.isArray(data?.schemas) ? data.schemas : [],
          }
        })
        .catch((error) => {
          console.error('加载审计注册表失败:', error)
          this.registry = { categories: [], modules: [], actions: [], schemas: [] }
        })
    },
    loadNodes() {
      this.loadingNodes = true
      node_manager.get_base_node_list('', 1, 1000)
        .then((res) => {
          const data = unwrapApiResponse(res)
          this.nodes = Array.isArray(data) ? data : (Array.isArray(data?.list) ? data.list : [])
        })
        .catch((error) => {
          console.error('加载节点列表失败:', error)
          this.nodes = []
        })
        .finally(() => {
          this.loadingNodes = false
        })
    },
    exportCsv() {
      if (this.exporting) return
      this.exporting = true
      operation_log.exportAuditCsv(this.buildParams())
        .then((res) => {
          const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' })
          const url = window.URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.href = url
          link.download = `audit_${new Date().toISOString().slice(0, 10)}.csv`
          document.body.appendChild(link)
          link.click()
          document.body.removeChild(link)
          window.URL.revokeObjectURL(url)
        })
        .catch(() => {
          message.showError(null, this.$t('audit.messages.exportFailed'))
        })
        .finally(() => {
          this.exporting = false
        })
    },
    buildParams() {
      return {
        ...this.params,
        node_id: this.nodeId || undefined,
      }
    },
    normalizeActionFilterForModule(moduleId = this.params.moduleId) {
      const actionId = this.params.actionId
      if (!actionId) return
      const action = (this.registry.actions as AuditRegistryAction[]).find((item) => item.id === actionId)
      if (!action || (moduleId && action.auditModuleId !== moduleId)) {
        delete this.params.actionId
      }
    },
    handleFilterChange(data) {
      if (data?.prop === 'moduleId') {
        this.normalizeActionFilterForModule(data.value)
      }
      this.reloadFromFirstPage()
    },
    reloadFromFirstPage() {
      if (this.currentPage === 1) {
        this.getTable()
        return
      }
      this.currentPage = 1
    },
    scheduleSearch() {
      // 输入变化后立即让在途结果失效，实际网络请求在用户停顿后再发起。
      this.requestSeq += 1
      this.debouncedSearch()
    },
    applyRouteFilters() {
      const query = this.$route?.query || {}
      const start = typeof query.audit_start === 'string' ? query.audit_start : ''
      const end = typeof query.audit_end === 'string' ? query.audit_end : ''
      const weekday = Number(query.audit_weekday)
      const hour = Number(query.audit_hour)
      const params = {}
      if (start || end) params.date_range = { start, end }
      if (Number.isInteger(weekday) && weekday >= 0 && weekday <= 6) params.weekday = weekday
      if (Number.isInteger(hour) && hour >= 0 && hour <= 23) params.hour = hour
      this.params = params
    },
    clearDrillFilter() {
      this.params = {}
      const query = { ...(this.$route?.query || {}) }
      delete query.audit_start
      delete query.audit_end
      delete query.audit_weekday
      delete query.audit_hour
      this.$router.replace({ query })
      this.reloadFromFirstPage()
    },
    getTable(page = 1, pageSize = 20) {
      const requestSeq = ++this.requestSeq
      operation_log.load_operation_log(
        page,
        pageSize,
        this.buildParams()
      ).then(res => {
        if (this.unmounted || requestSeq !== this.requestSeq) return
        const data = unwrapApiResponse(res)
        this.table = []
        this.maxPage = Number(data.maxPage ?? 0)
        const responsePage = Number(data.currentPage ?? page)
        // 列表响应本身已经是该页的数据。避免把服务端回传页码写回 v-model
        // 后又被分页 watch 触发一遍相同请求；服务端纠正越界页码时也无需二次加载。
        if (this.currentPage !== responsePage) {
          this.responsePageSyncTarget = responsePage
          this.currentPage = responsePage
        }
        this.table = Array.isArray(data.list) ? data.list : []
      }).catch((error) => {
        if (this.unmounted || requestSeq !== this.requestSeq) return
        console.error('Operation failed:', error)
        this.table = []
        this.maxPage = 0
        if (this.currentPage !== page) {
          this.responsePageSyncTarget = page
          this.currentPage = page
        }
      })
    },
    getTableData() {
      return [...this.displayRows].sort((a, b) => {
        return new Date(b.time) - new Date(a.time);
      });
    },
    copyRow(item) {
      outUtil.copyText([
        `user: ${item.user || ''}`,
        `time: ${item.time || ''}`,
        `action: ${item.action || ''}`,
        `module: ${item.module || ''}`,
        `content: ${item.content || ''}`,
      ].join('\n'))
    },
    openDetail(item) {
      this.detailItem = item
      this.detailVisible = true
    },
    extensionValue(item, column) {
      const payload = item.payload && typeof item.payload === 'object' ? item.payload : {}
      const value = payload[column.key]
      if (value === null || value === undefined || value === '') return '-'
      if (typeof value === 'object') return JSON.stringify(value)
      return String(value)
    }
  },
  created() {
    this.debouncedSearch = debounce(() => this.reloadFromFirstPage(), 300)
    this.applyRouteFilters()
    this.loadRegistry()
    this.loadNodes()
    this.getTable()
  },
  beforeUnmount() {
    this.unmounted = true
    this.requestSeq += 1
    this.debouncedSearch?.cancel()
  },
  watch: {
    currentPage(val) {
      if (this.responsePageSyncTarget === val) {
        this.responsePageSyncTarget = null
        return
      }
      this.getTable(val)
    },
    nodeId(val, oldVal) {
      if (val === oldVal) return
      if (this.currentPage === 1) {
        this.getTable()
        return
      }
      this.currentPage = 1
    },
    'params.moduleId'(val, oldVal) {
      if (val === oldVal) return
      this.normalizeActionFilterForModule(val)
    },
  },
})
</script>

<template>
  <section class="audit-filter-surface" data-testid="operation-log-filter-surface">
    <div class="audit-filter-surface__top">
      <label class="audit-filter-field audit-filter-field--node">

        <v-select
          data-testid="operation-log-node-filter"
          v-model="nodeId"
          :items="nodeOptions"
          item-title="title"
          item-value="value"
          :label="$t('audit.filters.node')"
          :aria-label="$t('audit.filters.node')"
          density="compact"
          variant="outlined"
          hide-details
          clearable
          :loading="loadingNodes"
          class="audit-node-filter"
        />
      </label>
      <v-btn
        data-testid="operation-log-export"
        variant="outlined"
        prepend-icon="mdi-file-download-outline"
        :loading="exporting"
        :disabled="exporting"
        class="audit-filter-surface__export"
        @click="exportCsv"
      >
        {{ $t('audit.actions.exportCsv') }}
      </v-btn>
    </div>
    <div v-if="drillFilterLabel" class="audit-drill-filter">
      <v-icon icon="mdi-filter-variant" size="18" />
      <span>热力图筛选：{{ drillFilterLabel }}</span>
      <v-btn
        icon="mdi-close"
        size="x-small"
        variant="text"
        title="清除热力图筛选"
        @click="clearDrillFilter"
      />
    </div>
    <ToolsSelectBar
      v-model="params"
      surface="flat"
      hide-add-button
      search-variant="outlined"
      search-label-mode="placeholder"
      filter-placement="append"
      filter-label="条件"
      bar-class="audit-search-toolbar"
      panel-class="audit-filter-panel"
      :options="options"
      @search:input="scheduleSearch"
      @option:click="handleFilterChange"
    />
  </section>
  <div class="sm-list-table--page-frame">
    <div class="sm-page-table__body">
  <v-table class="audit-log-table" density="compact" v-if="table.length > 0">
    <thead>
    <tr>
      <th class="text-left">
        {{ $t('audit.fields.user') }}
      </th>
      <th class="text-left">
        {{ $t('audit.fields.time') }}
      </th>
      <th class="text-left">
        {{ $t('audit.fields.action') }}
      </th>
      <th class="text-left">
        {{ $t('audit.fields.module') }}
      </th>
      <th class="text-left">
        {{ $t('audit.fields.data') }}
      </th>
      <th
        v-for="column in extensionColumns"
        :key="column.key"
        class="text-left audit-extension-col"
      >
        {{ column.label || (column.labelKey ? translateOrFallback(column.labelKey, column.key) : column.key) }}
      </th>
      <th class="text-left audit-copy-col">
        {{ $t('common.fields.actions') }}
      </th>
    </tr>
    </thead>
    <tbody>
    <tr
      v-for="item in getTableData()"
      :key="item.id"
    >
      <td :title="item.user">{{ item.user }}</td>
      <td :title="item.time">{{ formatDateTime(item.time) }}</td>
      <td :title="item.action">{{ item.action }}</td>
      <td :title="item.module">{{ item.module }}</td>
      <td class="data" :title="item.content">{{ item.content }}</td>
      <td
        v-for="column in extensionColumns"
        :key="column.key"
        class="audit-extension-col"
        :title="extensionValue(item, column)"
      >
        {{ extensionValue(item, column) }}
      </td>
      <td class="audit-copy-col">
        <v-btn
          data-testid="operation-log-detail"
          icon="mdi-eye-outline"
          size="x-small"
          variant="text"
          :title="$t('common.actions.detail')"
          @click="openDetail(item)"
        />
        <v-btn
          data-testid="operation-log-copy"
          icon="mdi-content-copy"
          size="x-small"
          variant="text"
          :title="$t('common.actions.copy')"
          @click="copyRow(item)"
        />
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
  <AuditDetailDialog
    v-model="detailVisible"
    :item="detailItem"
    :schemas="registry.schemas || []"
  />
</template>

<style scoped>
.audit-filter-surface {
  display: grid;
  grid-template-columns: minmax(180px, 24%) minmax(0, 1fr) auto;
  align-items: center;
  gap: 0 12px;
  margin-bottom: 12px;
}
.audit-filter-surface__top { display: contents; }
.audit-filter-field { min-width: 0; grid-area: 1 / 1; }
.audit-filter-surface__export { grid-area: 1 / 3; min-height: 40px; border-radius: 8px; }
.audit-filter-surface :deep(.toolsBar.audit-search-toolbar) {
  grid-area: 1 / 2;
  display: flex;
  margin: 0;
  padding: 0;
  gap: 12px;
  min-width: 0;
}
.audit-filter-surface :deep(.audit-search-toolbar .search) { min-width: 0; flex: 1; margin: 0; }
.audit-filter-surface :deep(.many.audit-filter-panel) { grid-column: 1 / -1; margin: 0; }
.audit-filter-surface :deep(.audit-filter-panel .many-card) { margin-top: 12px; }
.audit-filter-surface :deep(.tools-bar__filter--append) { border-radius: 8px !important; }
.audit-drill-filter { grid-column: 1 / -1; margin-top: 8px; }

.data {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 200px;
}

.audit-copy-col {
  width: 88px;
  white-space: nowrap;
}

.audit-extension-col {
  width: 180px;
  max-width: 220px;
}

.audit-log-table :deep(.v-table__wrapper) {
  overflow-x: auto;
  overscroll-behavior-inline: contain;
  -webkit-overflow-scrolling: touch;
}

.audit-log-table :deep(table) {
  min-width: 960px;
  table-layout: fixed;
}

.audit-log-table :deep(th),
.audit-log-table :deep(td) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.audit-log-table :deep(th:nth-child(1)),
.audit-log-table :deep(td:nth-child(1)) {
  width: 96px;
}

.audit-log-table :deep(th:nth-child(2)),
.audit-log-table :deep(td:nth-child(2)) {
  width: 158px;
}

.audit-log-table :deep(th:nth-child(3)),
.audit-log-table :deep(td:nth-child(3)) {
  width: 154px;
}

.audit-log-table :deep(th:nth-child(4)),
.audit-log-table :deep(td:nth-child(4)) {
  width: 140px;
}

.audit-log-table :deep(th:nth-child(5)),
.audit-log-table :deep(td:nth-child(5)) {
  width: 188px;
}

.audit-drill-filter {
  display: flex;
  align-items: center;
  width: fit-content;
  max-width: 100%;
  min-height: 34px;
  margin-bottom: 0;
  padding: 4px 6px 4px 10px;
  border: 1px solid rgba(var(--v-theme-primary), 0.28);
  border-radius: 6px;
  background: rgba(var(--v-theme-primary), 0.08);
  color: rgb(var(--v-theme-primary));
  gap: 6px;
  font-size: 13px;
}

@media screen and (max-width: 760px) {
  .audit-filter-surface { grid-template-columns: minmax(0, 1fr) auto; }
  .audit-filter-surface__export { grid-area: 1 / 2; }
  .audit-filter-surface :deep(.toolsBar.audit-search-toolbar) { grid-area: 2 / 1 / 3 / -1; margin-top: 12px; }
}
</style>
