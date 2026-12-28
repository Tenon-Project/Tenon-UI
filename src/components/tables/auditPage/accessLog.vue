<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import NotData from "@/components/emptyState/notData.vue";
import access_log from "@/shared/api/audit/access_log";
import ToolsSelectBar from "@/components/public/toolsSelectBar/ToolsSelectBar.vue";
import { unwrapApiResponse } from "@/shared/api/response";
import outUtil from "@/scripts/utils/outUtil";
import { emptyAuditRegistry, legacyModuleOptions, loadAuditRegistryOptions } from "./auditRegistryFilters";
import { displayBrowserDateTime } from "@/shared/time/datetime";

export default defineComponent({
  name: "accessLog_table",
  components: {ToolsSelectBar, NotData},
  data: () => {
    return {
      currentPage: 1,
      maxPage: null,
      table: [],
      params: {},
      registry: emptyAuditRegistry(),
    }
  },
  computed: {
    moduleOptions() {
      return legacyModuleOptions(this.registry, this.$t.bind(this), 'operation')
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
          prop: 'module',
          label: this.$t('audit.filters.module'),
          type: this.moduleOptions.length ? 'select' : 'text',
          optional: this.moduleOptions,
        }
      ]
    },
  },
  methods: {
    formatDateTime(value) {
      return displayBrowserDateTime(value, value || '--')
    },
    loadRegistry() {
      loadAuditRegistryOptions()
        .then((registry) => {
          this.registry = registry
        })
        .catch((error) => {
          console.error('加载审计注册表失败:', error)
          this.registry = emptyAuditRegistry()
        })
    },
    getTable(page = 1, pageSize = 20) {
      access_log.load_access_log(
        page,
        pageSize,
        this.params
      ).then(res => {
        const data = unwrapApiResponse(res)
        this.table = []
        this.maxPage = Number(data.maxPage ?? 0)
        this.currentPage = Number(data.currentPage ?? page)
        this.table = Array.isArray(data.list) ? data.list : []
      }).catch((error) => {
        console.error('Operation failed:', error)
        this.table = []
        this.maxPage = 0
        this.currentPage = page
      })
    },
    handleFilterChange() {
      if (this.currentPage === 1) {
        this.getTable()
        return
      }
      this.currentPage = 1
    },
    getTableData() {
      return this.table.sort((a, b) => {
        return new Date(b.time) - new Date(a.time);
      });
    },
    copyRow(item) {
      outUtil.copyText([
        `user: ${item.user || ''}`,
        `time: ${item.time || ''}`,
        `ip: ${item.ip || ''}`,
        `module: ${item.module || ''}`,
        `content: ${item.content || ''}`,
      ].join('\n'))
    }
  },

  created() {
    this.loadRegistry()
    this.getTable()
  },
  watch: {
    currentPage(val) {
      this.getTable(val)
    },
  },
})
</script>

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
  <v-table class="sm-list-table" density="compact" v-if="table.length > 0">
    <thead>
    <tr>
      <th class="text-left">
        {{ $t('audit.fields.user') }}
      </th>
      <th class="text-left">
        {{ $t('audit.fields.time') }}
      </th>
      <th class="text-left">
        {{ $t('audit.fields.ip') }}
      </th>
      <th class="text-left">
        {{ $t('audit.fields.module') }}
      </th>
      <th class="text-left">
        {{ $t('audit.fields.content') }}
      </th>
      <th class="text-left audit-copy-col">
        {{ $t('common.fields.actions') }}
      </th>
    </tr>
    </thead>
    <tbody>
    <tr
      v-for="item in this.getTableData()"
      :key="item.id"
    >
      <td>{{ item.user }}</td>
      <td>{{ formatDateTime(item.time) }}</td>
      <td>{{ item.ip }}</td>
      <td>{{ item.module }}</td>
      <td>{{ item.content ? item.content : $t('common.fields.none') }}</td>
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

<style scoped>
.audit-copy-col {
  width: 64px;
  white-space: nowrap;
}
</style>
