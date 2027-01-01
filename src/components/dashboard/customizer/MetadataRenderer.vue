<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import GeneralChart from '@/components/dashboard/general_chart.vue'
import { useChartDarkTheme } from '@/shared/charts/theme'
import {
  definitionColor,
  fieldDisplayConfig,
  formatValue,
  sourceFields,
} from '@/modules/dashboard/metadata'
import AuditHeatmapView from './AuditHeatmapView.vue'
import {
  buildHeatmapRows,
  resolveHeatmapSummary,
  type AuditHeatmapSelectPayload,
} from './metadataHeatmap'

export default defineComponent({
  name: 'MetadataRenderer',
  components: {
    AuditHeatmapView,
    GeneralChart,
  },
  setup() {
    const isDarkTheme = useChartDarkTheme()
    return { isDarkTheme }
  },
  props: {
    item: {
      type: Object,
      required: true,
    },
    definition: {
      type: Object,
      default: () => ({}),
    },
    dataSource: {
      type: Object,
      default: () => ({}),
    },
    moduleData: {
      type: Object,
      default: () => ({}),
    },
    paused: {
      type: Boolean,
      default: false,
    },
    density: {
      type: String,
      default: 'comfortable',
    },
    timeRange: {
      type: [String, Number],
      default: '',
    },
  },
  computed: {
    mode() {
      return this.item.displayMode || this.definition?.presentation?.defaultDisplayMode || 'card'
    },
    fields() {
      return sourceFields(this.dataSource, this.item.dataConfig)
        .filter(field => {
          const config = fieldDisplayConfig(this.item, field.key)
          return field.selected && config.visible !== false
        })
    },
    summary() {
      return this.moduleData?.summary || {}
    },
    items() {
      return Array.isArray(this.moduleData?.items) ? this.moduleData.items : []
    },
    color() {
      return definitionColor(this.definition, this.item.displayConfig)
    },
    isCompact() {
      return this.mode === 'compact'
    },
    densityClass() {
      return ['compact', 'comfortable', 'spacious'].includes(this.density) ? this.density : 'comfortable'
    },
    moduleType() {
      return this.definition?.moduleType || this.item?.moduleType || ''
    },
    isStatistics() {
      return this.moduleType === 'builtin.statistics' && this.mode === 'chart'
    },
    isRecentEvents() {
      return this.moduleType === 'builtin.recent_events'
    },
    isRecentTasks() {
      return this.moduleType === 'builtin.recent_tasks' && (this.mode === 'list' || this.mode === 'compact')
    },
    isAuditHeatmap() {
      return this.moduleType === 'builtin.audit_heatmap' && this.mode === 'chart'
    },
    isWebIncidents() {
      return this.moduleType === 'builtin.web_incidents'
    },
    isWebUptimeRank() {
      return this.moduleType === 'builtin.web_uptime_rank'
    },
    isWebEndpointStatus() {
      return this.moduleType === 'builtin.web_endpoint_status'
    },
    statisticsSeries() {
      const requestedMinutes = Math.max(1, Number(this.timeRange || 60))
      const latestBucketStart = this.summary.latest_bucket_start_ms
      const hasBucketTime = Number.isSafeInteger(latestBucketStart) && latestBucketStart > 0
      const timeFormatter = new Intl.DateTimeFormat('en-GB', {
        month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      })
      return this.fields
        .map(field => {
          const raw = this.summary[field.key]
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
          const rawEntries = Object.entries(raw)
            .map(([label, value]) => ({ label, value: Number(value || 0) }))
            .filter(item => Number.isFinite(item.value))
          // 仅缩减时间轴刻度，不丢弃分钟采样点，否则真实峰值会消失。
          const entries = rawEntries.slice(-Math.min(requestedMinutes, rawEntries.length)).map(entry => {
            const index = Number(entry.label)
            if (!hasBucketTime || !Number.isInteger(index) || index < 1 || index > 60) return entry
            return { ...entry, label: timeFormatter.format(latestBucketStart - (60 - index) * 60_000) }
          })
          if (!entries.length) return null
          return {
            field,
            entries,
            latest: entries.at(-1)?.value || 0,
            peak: Math.max(...entries.map(entry => entry.value), 0),
          }
        })
        .filter(Boolean)
    },
    statisticsChartLabels() {
      return (this.statisticsSeries[0]?.entries || []).map(entry => entry.label)
    },
    statisticsChartDatasets() {
      return this.statisticsSeries.map(series => ({
        label: this.labelFor(series.field),
        data: series.entries.map(entry => entry.value),
        area: true,
        smooth: false,
        pointRadius: series.entries.length <= 15 ? 4 : 0,
        lineWidth: 2,
        color: this.chartSeriesColor(this.colorFor(series.field)),
      }))
    },
    statisticsMaxValue() {
      const values = this.statisticsChartDatasets.flatMap(dataset => dataset.data || []).map(value => Number(value || 0))
      const max = Math.max(...values, 0)
      return Math.max(5, Math.ceil(max * 1.25))
    },
    statisticsChartOptions() {
      return {
        legend: { show: false },
        grid: { bottom: 8 },
        xAxis: {
          axisLabel: {
            show: true,
            interval: 'auto',
            hideOverlap: true,
            rotate: 0,
            formatter: (value: string) => String(value || '').match(/\d{2}:\d{2}$/)?.[0] || value,
          },
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
        },
        yAxis: {
          min: 0,
          minInterval: 1,
          max: this.statisticsMaxValue,
        },
      }
    },
    activeHeatmapSummary() {
      return resolveHeatmapSummary(this.summary, this.timeRange || 7)
    },
    seriesItems() {
      return this.fields.map(field => {
        const value = this.summary[field.key]
        const series = value && typeof value === 'object' && !Array.isArray(value) ? Object.values(value) : []
        const total = series.reduce((sum, item) => sum + Number(item || 0), 0)
        const peak = series.reduce((max, item) => Math.max(max, Number(item || 0)), 0)
        const displayValue = series.length > 0 ? `总量 ${total} / 峰值 ${peak}` : this.valueFor(this.summary, field)
        return { field, total, peak, displayValue }
      })
    },
    seriesChartItems() {
      return this.fields
        .map(field => {
          const raw = this.summary[field.key]
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
          const entries = Object.entries(raw)
            .map(([label, value]) => ({ label, value: Number(value || 0) }))
            .filter(item => Number.isFinite(item.value))
          if (entries.length === 0) return null
          return {
            field,
            entries,
            max: Math.max(...entries.map(item => item.value), 0),
            total: entries.reduce((sum, item) => sum + item.value, 0),
            chart: {
              labels: entries.map(item => item.label),
              datasets: [{
                label: this.labelFor(field),
                data: entries.map(item => item.value),
                area: true,
                smooth: true,
                pointRadius: 0,
                lineWidth: 2,
                color: this.chartSeriesColor(this.colorFor(field)),
              }],
            },
          }
        })
        .filter(Boolean)
    },
    distributionChart() {
      const items = this.distributionItems
      if (items.length === 0) return null
      return {
        labels: items.map(item => item.label),
        datasets: [{
          label: '数量',
          data: items.map(item => item.value),
          color: `rgb(var(--v-theme-${this.color}))`,
          lineWidth: 1,
        }],
      }
    },
    distributionItems() {
      return this.items
        .map((row, index) => {
          const labelField = this.fields.find(field => field.valueType === 'text') || this.fields[0]
          const valueField = this.fields.find(field => field.valueType === 'number') || this.fields[1]
          const value = Number(row?.[valueField?.key] || 0)
          return {
            id: row?.id || row?.uuid || `${index}`,
            label: this.valueFor(row, labelField),
            value,
            percent: 0,
          }
        })
        .filter(item => Number.isFinite(item.value))
        .map((item, _, all) => {
          const max = Math.max(...all.map(entry => entry.value), 1)
          return { ...item, percent: Math.max(4, Math.round((item.value / max) * 100)) }
        })
    },
    hasHeatmap() {
      return Array.isArray(this.activeHeatmapSummary?.matrix)
    },
    heatmapRows() {
      return buildHeatmapRows(this.activeHeatmapSummary)
    },
  },
  methods: {
    fieldConfig(field) {
      return fieldDisplayConfig(this.item, field.key)
    },
    labelFor(field) {
      return this.fieldConfig(field).label || field.label || field.key
    },
    valueFor(record, field) {
      return formatValue(record?.[field.key], field, this.fieldConfig(field))
    },
    colorFor(field) {
      return this.fieldConfig(field).color || field.color || this.color
    },
    chartSeriesColor(token: string) {
      const dark = Boolean(this.isDarkTheme)
      if (token === 'primary') return dark ? '#4B98F5' : '#2F78ED'
      if (token === 'info') return dark ? '#38BDF8' : '#0EA5E9'
      if (token === 'success') return dark ? '#34D399' : '#10B981'
      if (token === 'warning') return dark ? '#FBBF24' : '#F59E0B'
      if (token === 'error') return dark ? '#F87171' : '#EF4444'
      if (token === 'secondary') return dark ? '#94BFC7' : '#3B82A6'
      return `rgb(var(--v-theme-${token || 'primary'}))`
    },
    alignFor(field) {
      return this.fieldConfig(field).align || field.align || 'start'
    },
    widthClass(field) {
      return `metadata-table__cell--${this.fieldConfig(field).width || field.width || 'auto'}`
    },
    statusTone(value) {
      const normalized = String(value || '').trim().toLowerCase()
      if (['up', 'ok', 'success', 'normal', 'online', 'resolved', 'completed', '正常', '在线', '成功', '已恢复', '已完成'].includes(normalized)) return 'success'
      if (['down', 'error', 'failed', 'failure', 'critical', 'offline', '故障', '错误', '失败', '严重', '离线'].includes(normalized)) return 'error'
      if (['warning', 'pending', 'timeout', 'partial', '警告', '等待', '超时', '部分完成'].includes(normalized)) return 'warning'
      return 'primary'
    },
    formatTaskTarget(row) {
      if (!row || typeof row !== 'object') return ''
      const target = row.target
      if (typeof target === 'string') return target.trim()
      if (target && typeof target === 'object' && !Array.isArray(target)) {
        if (target.group_name) return String(target.group_name)
        if (target.node_name) return String(target.node_name)
        if (target.repository) return `${target.repository}:${target.tag || 'latest'}`
      }
      if (row.group_name) return String(row.group_name)
      if (row.node_name) return String(row.node_name)
      return ''
    },
    eventLevelLabel(value) {
      const normalized = String(value || '').trim().toLowerCase()
      if (normalized === 'critical') return '严重'
      if (normalized === 'error') return '错误'
      if (normalized === 'warning') return '警告'
      if (normalized === 'resolved') return '已恢复'
      if (normalized === 'info') return '信息'
      return value || '未知'
    },
    formatCompactTime(value) {
      if (!value) return '—'
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return String(value)
      const now = new Date()
      if (date.toDateString() === now.toDateString()) {
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
      const yesterday = new Date(now)
      yesterday.setDate(now.getDate() - 1)
      if (date.toDateString() === yesterday.toDateString()) return '昨天'
      return date.toLocaleDateString([], { month: '2-digit', day: '2-digit' })
    },
    uptimeTone(value) {
      const number = Number(value || 0)
      if (number < 90) return 'error'
      if (number < 99) return 'warning'
      return 'success'
    },
    delayText(value) {
      if (value === null || value === undefined || value === '') return '—'
      const number = Number(value)
      if (!Number.isFinite(number)) return String(value)
      return number >= 1000 ? `${(number / 1000).toFixed(1)} s` : `${Math.round(number)} ms`
    },
    incidentDuration(item) {
      const seconds = Number(item?.duration_seconds || 0)
      if (seconds < 60) return `${seconds} 秒`
      if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟`
      return `${Math.floor(seconds / 3600)} 小时`
    },
    openAuditHeatmapLogs(payload: AuditHeatmapSelectPayload) {
      this.$router.push({
        name: 'audit',
        query: {
          tab: 'operation_log',
          audit_start: payload.rangeStart,
          audit_end: payload.rangeEnd,
          audit_weekday: String(payload.cell.dayIndex),
          audit_hour: String(Number(payload.cell.hour)),
        },
      })
    },
  },
})
</script>

<template>
  <div
    class="metadata-renderer"
    :class="{
      'metadata-renderer--compact': isCompact,
      [`metadata-renderer--density-${densityClass}`]: true,
      [`metadata-renderer--${color}`]: true,
    }"
  >
    <div v-if="moduleData?.error" class="metadata-error">
      <v-icon icon="mdi-alert-circle-outline" size="18" />
      <span>{{ moduleData.error }}</span>
    </div>

    <div v-else-if="isStatistics" class="metadata-special metadata-statistics">
      <div class="metadata-statistics__toolbar">
        <div class="metadata-statistics__summary">
          <div v-for="series in statisticsSeries" :key="series.field.key">
            <span :title="series.field.key === 'alarm_trend' ? '所选时段内正在告警的节点数峰值' : '本分钟累计 API 请求数'">
              {{ series.field.key === 'alarm_trend' ? '告警节点峰值' : '本分钟请求' }}:
            </span>
            <strong :class="`text-${colorFor(series.field)}`">
              {{ Number(series.field.key === 'alarm_trend' ? series.peak : series.latest).toLocaleString() }}
            </strong>
          </div>
        </div>
        <div class="metadata-statistics__legend">
          <span v-for="series in statisticsSeries" :key="series.field.key" :class="`metadata-statistics__legend--${colorFor(series.field)}`">
            <i />
            {{ labelFor(series.field) }}
          </span>
        </div>
      </div>
      <div v-if="statisticsSeries.length" class="metadata-statistics__chart-shell">
        <general-chart
          class="metadata-statistics__chart"
          :datasets="statisticsChartDatasets"
          :labels="statisticsChartLabels"
          :options="statisticsChartOptions"
          fill
          :paused="paused"
        />
      </div>
      <div v-else class="dashboard-module-empty">暂无趋势数据</div>
    </div>

    <div v-else-if="isRecentTasks" class="metadata-special metadata-recent-tasks">
      <div v-if="items.length" class="metadata-special__list">
        <div v-for="(row, index) in items" :key="row.id || index" class="metadata-recent-tasks__row">
          <div class="metadata-recent-tasks__main">
            <div class="metadata-recent-tasks__line1">
              <strong :title="row.name || '未命名任务'">{{ row.name || '未命名任务' }}</strong>
              <span
                class="dashboard-module-status"
                :class="`dashboard-module-status--${statusTone(row.status_label || row.status)}`"
              >
                <i class="dashboard-module-status__dot" />
                {{ row.status_label || row.status || '未知' }}
              </span>
            </div>
            <div class="metadata-recent-tasks__line2">
              <span class="metadata-recent-tasks__tag">{{ row.source_label || '系统任务' }}</span>
              <span v-if="formatTaskTarget(row)">目标: {{ formatTaskTarget(row) }}</span>
              <span v-if="row.actor">发起人: {{ row.actor }}</span>
              <time>{{ formatCompactTime(row.created_at) }}</time>
            </div>
          </div>
        </div>
      </div>
      <div v-else class="dashboard-module-empty">
        <v-icon icon="mdi-clipboard-check-outline" size="22" />
        <span>近 24 小时暂无执行任务</span>
      </div>
    </div>

    <div v-else-if="isRecentEvents" class="metadata-special metadata-event-stream">
      <div class="metadata-special__head">
        <span>节点</span>
        <span>事件类型</span>
        <span>级别</span>
        <span>时间</span>
      </div>
      <div v-if="items.length" class="metadata-special__list">
        <div v-for="(row, index) in items" :key="row.id || index" class="metadata-event-stream__row">
          <strong :title="row.node_name || '未知节点'">{{ row.node_name || '未知节点' }}</strong>
          <span :title="row.type || '—'">{{ row.type || '—' }}</span>
          <span
            class="dashboard-module-status"
            :class="`dashboard-module-status--${statusTone(row.level)}`"
            :title="eventLevelLabel(row.level)"
          >
            <i class="dashboard-module-status__dot" />
            {{ eventLevelLabel(row.level) }}
          </span>
          <time>{{ formatCompactTime(row.time) }}</time>
        </div>
      </div>
      <div v-else class="dashboard-module-empty">暂无节点事件</div>
    </div>

    <audit-heatmap-view
      v-else-if="isAuditHeatmap"
      :summary="summary"
      :time-range="timeRange"
      @cell-select="openAuditHeatmapLogs"
    />

    <div v-else-if="isWebIncidents" class="metadata-special metadata-web-incidents">
      <div class="metadata-special__head metadata-web-incidents__head">
        <span>站点</span>
        <span>端点 / 监控</span>
        <span>故障类型</span>
        <span>持续时间</span>
        <span>开始时间</span>
      </div>
      <div v-if="items.length" class="metadata-special__list">
        <div v-for="(row, index) in items" :key="row.id || index" class="metadata-web-incidents__row">
          <i class="metadata-web-incidents__dot" />
          <strong :title="row.site_name">{{ row.site_name }}</strong>
          <span :title="row.endpoint_name">{{ row.endpoint_name }}</span>
          <span :title="row.error_type || row.error_info || '未知故障'">{{ row.error_type || row.error_info || '未知故障' }}</span>
          <em>持续 {{ incidentDuration(row) }}</em>
          <time>{{ formatCompactTime(row.start_time) }}</time>
        </div>
      </div>
      <div v-else class="dashboard-module-empty">当前没有进行中的网站故障</div>
    </div>

    <div v-else-if="isWebUptimeRank" class="metadata-special metadata-uptime-rank">
      <div class="metadata-special__head metadata-uptime-rank__head">
        <span>排名</span>
        <span>网站 / 端点数</span>
        <span>可用率</span>
        <span>状态</span>
      </div>
      <div v-if="items.length" class="metadata-special__list">
        <div v-for="(row, index) in items" :key="row.name || index" class="metadata-uptime-rank__row">
          <strong class="metadata-uptime-rank__rank">{{ index + 1 }}</strong>
          <div class="metadata-uptime-rank__identity">
            <strong :title="row.name">{{ row.name }}</strong>
            <span>{{ row.endpoint_count || 0 }} 个端点</span>
          </div>
          <div class="metadata-uptime-rank__bar">
            <span :class="`metadata-uptime-rank__bar--${uptimeTone(row.uptime_24h)}`" :style="{ width: `${Math.max(2, Number(row.uptime_24h || 0))}%` }" />
          </div>
          <em>{{ Number(row.uptime_24h || 0).toFixed(2) }}%</em>
          <i class="dashboard-module-status__dot" :class="`metadata-uptime-rank__dot--${uptimeTone(row.uptime_24h)}`" />
        </div>
      </div>
      <div v-else class="dashboard-module-empty">暂无站点排行</div>
      <div class="metadata-uptime-rank__average">平均可用率 <strong>{{ Number(summary.avg_uptime || 0).toFixed(2) }}%</strong></div>
    </div>

    <div v-else-if="isWebEndpointStatus" class="metadata-special metadata-endpoint-status">
      <div class="metadata-special__head">
        <span>端点</span>
        <span>类型</span>
        <span>状态码</span>
        <span>延迟</span>
        <span>状态</span>
      </div>
      <div v-if="items.length" class="metadata-special__list">
        <div v-for="(row, index) in items" :key="row.id || index" class="metadata-endpoint-status__row">
          <div>
            <strong :title="row.site_name">{{ row.site_name }}</strong>
            <span :title="row.endpoint_name || row.path">{{ row.endpoint_name || row.path }}</span>
          </div>
          <span>{{ row.monitor_type || '—' }}</span>
          <span :class="row.status_code !== null && row.status_code !== undefined ? `text-${statusTone(row.status)}` : ''">{{ row.status_code ?? '—' }}</span>
          <em :class="{ 'text-warning': Number(row.delay || 0) >= 1000 }">{{ delayText(row.delay) }}</em>
          <span class="dashboard-module-status" :class="`dashboard-module-status--${statusTone(row.status)}`"><i class="dashboard-module-status__dot" />{{ row.status === 'up' ? '正常' : row.status === 'down' ? '故障' : row.status || '未知' }}</span>
        </div>
      </div>
      <div v-else class="dashboard-module-empty">暂无端点状态</div>
    </div>

    <div v-else-if="mode === 'metric' || mode === 'card' || mode === 'compact'" class="metadata-metrics">
      <div
        v-for="field in fields"
        :key="field.key"
        class="metadata-metric"
        :class="`metadata-metric--${colorFor(field)}`"
      >
        <span class="metadata-metric__icon" :class="`metadata-metric__icon--${colorFor(field)}`">
          <v-icon :icon="field.icon || 'mdi-circle-small'" size="19" />
        </span>
        <span class="metadata-metric__copy">
          <span>{{ labelFor(field) }}</span>
          <strong>{{ valueFor(summary, field) }}</strong>
        </span>
      </div>
      <div v-if="fields.length === 0" class="metadata-empty">
        <v-icon icon="mdi-view-dashboard-outline" size="20" />
        <span>暂无可展示字段</span>
      </div>
    </div>

    <div v-else-if="mode === 'table'" class="metadata-table">
      <v-table density="compact" fixed-header>
        <thead>
          <tr>
            <th
              v-for="field in fields"
              :key="field.key"
              :class="widthClass(field)"
              :style="{ textAlign: alignFor(field) }"
            >
              <span :title="labelFor(field)">{{ labelFor(field) }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, rowIndex) in items" :key="row.id || row.uuid || rowIndex">
            <td
              v-for="field in fields"
              :key="field.key"
              :class="widthClass(field)"
              :style="{ textAlign: alignFor(field) }"
            >
              <span :title="String(valueFor(row, field))">{{ valueFor(row, field) }}</span>
            </td>
          </tr>
        </tbody>
      </v-table>
      <div v-if="items.length === 0" class="metadata-empty">
        <v-icon icon="mdi-database-off-outline" size="20" />
        <span>暂无数据</span>
      </div>
    </div>

    <div v-else-if="mode === 'chart'" class="metadata-chart">
      <template v-if="hasHeatmap">
        <div class="metadata-heatmap">
          <div
            v-for="row in heatmapRows"
            :key="row.label"
            class="metadata-heatmap__row"
          >
            <span>{{ row.label }}</span>
            <i
              v-for="(cell, cellIndex) in row.cells"
              :key="cellIndex"
              :style="{ opacity: cell.opacity }"
              :title="`${row.label} ${cell.value}`"
            />
          </div>
        </div>
      </template>

      <template v-else-if="seriesChartItems.length > 0">
        <div
          v-for="entry in seriesChartItems"
          :key="entry.field.key"
          class="metadata-chart__panel"
        >
          <div class="metadata-chart__label">
            <v-icon :icon="entry.field.icon || 'mdi-chart-line'" size="16" />
            <span>{{ labelFor(entry.field) }}</span>
            <strong>总量 {{ entry.total }} / 峰值 {{ entry.max }}</strong>
          </div>
          <general-chart
            class="metadata-chart-surface"
            :datasets="entry.chart.datasets"
            :labels="entry.chart.labels"
            fill
            :paused="paused"
          />
        </div>
      </template>

      <template v-else-if="distributionChart">
        <div class="metadata-chart__panel">
          <general-chart
            class="metadata-chart-surface"
            type="bar"
            :datasets="distributionChart.datasets"
            :labels="distributionChart.labels"
            fill
            :paused="paused"
          />
        </div>
      </template>

      <div v-else class="metadata-empty">
        <v-icon icon="mdi-chart-line-variant" size="20" />
        <span>暂无图表数据</span>
      </div>
    </div>

    <div v-else class="metadata-list">
      <div
        v-for="(row, rowIndex) in items"
        :key="row.id || row.uuid || rowIndex"
        class="metadata-list__item"
      >
        <div
          v-for="field in fields"
          :key="field.key"
          class="metadata-list__field"
        >
          <span :title="labelFor(field)">{{ labelFor(field) }}</span>
          <strong :title="String(valueFor(row, field))">{{ valueFor(row, field) }}</strong>
        </div>
      </div>
      <div v-if="items.length === 0" class="metadata-empty">
        <v-icon icon="mdi-format-list-bulleted" size="20" />
        <span>暂无数据</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.metadata-renderer {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  container-type: size;
  --metadata-color: var(--v-theme-primary);
  --metadata-gap: 10px;
  --metadata-panel-padding: 10px;
  --metadata-metric-min-height: 58px;
  --metadata-metric-icon: 32px;
  --metadata-metric-value-size: 22px;
}

.metadata-special {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  min-height: 0;
  height: 100%;
}

.metadata-statistics {
  --statistics-blue: #2f78ed;
  --statistics-amber: #f59e0b;
  --statistics-green: #10b981;
  --statistics-red: #ff4b32;
}

:global(.v-theme--dark .metadata-statistics) {
  --statistics-amber: #fbbf24;
  --statistics-green: #34d399;
}

.metadata-special__list {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}

.metadata-special__head {
  display: grid;
  grid-template-columns: var(--metadata-special-columns);
  gap: 10px;
  min-width: var(--metadata-special-min-width, 0);
  min-height: 28px;
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 11px;
  font-weight: 600;
}

.metadata-special__caption {
  display: flex;
  justify-content: flex-end;
}

.metadata-statistics__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 2px 0 4px;
}

.metadata-statistics__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

/* 1Panel-style inline metric pills above monitor chart */
.metadata-statistics__summary > div {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 4px;
  border: 1px solid rgba(var(--v-theme-primary), 0.22);
  background: rgba(var(--v-theme-primary), 0.06);
}

.metadata-statistics__summary span {
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.2;
}

.metadata-statistics__summary strong {
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  line-height: 1.2;
}

.metadata-recent-tasks {
  gap: 0;
}

.metadata-recent-tasks__row {
  padding: 8px 4px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.metadata-recent-tasks__row:hover {
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.metadata-recent-tasks__row:last-child {
  border-bottom: 0;
}

.metadata-recent-tasks__main {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.metadata-recent-tasks__line1 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}

.metadata-recent-tasks__line1 strong {
  overflow: hidden;
  font-size: 13.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.metadata-recent-tasks__line2 {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-size: 12px;
}

.metadata-recent-tasks__line2 > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.metadata-recent-tasks__tag {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 3px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 11px;
}

.metadata-recent-tasks__line2 time {
  margin-left: auto;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.metadata-statistics__chart-shell {
  display: block;
  flex: 1 1 auto;
  min-height: 150px;
  box-sizing: border-box;
  padding-top: 2px;
}

.metadata-statistics__chart {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 150px;
}

.metadata-statistics__legend {
  display: flex;
  align-items: center;
  gap: 16px;
  color: rgba(var(--v-theme-on-surface), 0.64);
  font-size: 12px;
}

.metadata-statistics__legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.metadata-statistics__legend i {
  position: relative;
  width: 24px;
  height: 2px;
  background: var(--statistics-blue);
}

.metadata-statistics__legend i::after {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: inherit;
  content: "";
  transform: translate(-50%, -50%);
}

.metadata-statistics__legend--warning i {
  background: var(--statistics-amber);
}

.metadata-statistics__legend--success i {
  background: var(--statistics-green);
}

.metadata-statistics__legend--error i {
  background: var(--statistics-red);
}

.metadata-statistics .text-primary,
.metadata-statistics .text-info {
  color: var(--statistics-blue) !important;
}

.metadata-statistics .text-error {
  color: var(--statistics-red) !important;
}

.metadata-event-stream {
  --metadata-special-columns: minmax(76px, 1.05fr) minmax(96px, 1.45fr) auto minmax(44px, auto);
  --metadata-special-min-width: 0;
  gap: 0;
}

.metadata-event-stream .metadata-special__head {
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 0 8px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 12px;
  font-weight: 600;
}

.metadata-event-stream__row {
  display: grid;
  grid-template-columns: var(--metadata-special-columns);
  align-items: center;
  gap: 8px;
  min-width: var(--metadata-special-min-width);
  min-height: 44px;
  box-sizing: border-box;
  padding: 4px 8px;
  border-radius: 8px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
  font-size: 13px;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.metadata-event-stream__row:hover {
  background: rgba(var(--v-theme-primary), 0.04);
}

.metadata-event-stream__row > strong,
.metadata-event-stream__row > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.metadata-event-stream__row > span:not(.dashboard-module-status),
.metadata-event-stream__row time {
  color: rgba(var(--v-theme-on-surface), 0.78);
}

.metadata-event-stream__row > strong {
  color: rgb(var(--v-theme-primary));
  font-weight: 600;
}

.metadata-event-stream__row time {
  text-align: right;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: rgba(var(--v-theme-on-surface), 0.56);
}

@container (max-width: 330px) {
  .metadata-event-stream {
    --metadata-special-columns: minmax(76px, 0.9fr) minmax(100px, 1.4fr) auto;
  }

  .metadata-event-stream .metadata-special__head > span:last-child,
  .metadata-event-stream__row time {
    display: none;
  }
}

.metadata-web-incidents__head {
  grid-template-columns: minmax(72px, 1fr) minmax(84px, 1.2fr) minmax(72px, 1fr) minmax(68px, auto) minmax(52px, auto);
  gap: 8px;
  min-width: 0;
  min-height: 32px;
  padding: 4px 8px 4px 24px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 12px;
  font-weight: 600;
}

.metadata-web-incidents__row {
  display: grid;
  grid-template-columns: 12px minmax(72px, 1fr) minmax(84px, 1.2fr) minmax(72px, 1fr) minmax(68px, auto) minmax(52px, auto);
  align-items: center;
  gap: 8px;
  min-width: 0;
  min-height: 48px;
  padding: 4px 8px;
  border-radius: 8px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
  font-size: 13px;
}

.metadata-web-incidents__row:last-child {
  border-bottom: 0;
}

.metadata-web-incidents__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgb(var(--v-theme-error));
}

.metadata-web-incidents__row strong,
.metadata-web-incidents__row span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.metadata-web-incidents__row span {
  color: rgba(var(--v-theme-on-surface), 0.84);
}

.metadata-web-incidents__row > span:nth-of-type(1) {
  color: rgb(var(--v-theme-primary));
}

.metadata-web-incidents__row em {
  color: rgb(var(--v-theme-warning));
  font-style: normal;
  font-weight: 600;
  white-space: nowrap;
}

.metadata-web-incidents__row time {
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.metadata-uptime-rank__row {
  display: grid;
  grid-template-columns: 32px minmax(88px, 1.2fr) minmax(64px, 1fr) 62px 24px;
  align-items: center;
  gap: 8px;
  min-width: 0;
  min-height: 48px;
  padding: 4px 8px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
}

.metadata-uptime-rank {
  gap: 0;
}

.metadata-uptime-rank__head {
  grid-template-columns: 32px minmax(88px, 1.2fr) minmax(64px, 1fr) 62px 24px;
  flex: 0 0 32px;
  gap: 8px;
  min-width: 0;
  min-height: 32px;
  padding: 4px 8px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 12px;
  font-weight: 600;
}

.metadata-uptime-rank__head > span:nth-child(3) {
  grid-column: 4;
  justify-self: end;
}

.metadata-uptime-rank__head > span:nth-child(4) {
  grid-column: 5;
  justify-self: center;
  white-space: nowrap;
}

.metadata-uptime-rank__rank {
  color: rgb(var(--v-theme-primary));
  font-size: 16px;
  font-weight: 700;
  text-align: left;
}

.metadata-uptime-rank__identity {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.metadata-uptime-rank__identity strong,
.metadata-uptime-rank__identity span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.metadata-uptime-rank__identity strong {
  font-size: 13px;
  font-weight: 600;
}

.metadata-uptime-rank__identity span {
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-size: 11px;
}

.metadata-uptime-rank__bar {
  height: 6px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.metadata-uptime-rank__bar span {
  display: block;
  max-width: 100%;
  height: 100%;
  border-radius: inherit;
  background: rgb(var(--v-theme-success)) !important;
}

.metadata-uptime-rank__row em {
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  text-align: right;
}

.metadata-uptime-rank__row .dashboard-module-status__dot {
  justify-self: end;
  width: 9px;
  height: 9px;
  margin-right: 1px;
}

.metadata-uptime-rank__dot--success {
  background: #10b981;
}

.metadata-uptime-rank__dot--warning {
  background: #f59e0b;
}

.metadata-uptime-rank__dot--error {
  background: #ef4444;
}

.metadata-uptime-rank__average {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  min-height: 38px;
  margin-top: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.16);
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 12px;
}

.metadata-uptime-rank__average strong {
  margin-left: 8px;
  color: rgb(var(--v-theme-primary));
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}

.metadata-endpoint-status {
  --metadata-special-columns: minmax(108px, 1.4fr) minmax(52px, 0.7fr) minmax(52px, 0.7fr) minmax(56px, 0.8fr) auto;
  --metadata-special-min-width: 0;
  gap: 0;
}

.metadata-endpoint-status .metadata-special__head {
  flex: 0 0 32px;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 0 8px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 12px;
  font-weight: 600;
}

.metadata-endpoint-status .metadata-special__list {
  overflow-y: auto;
}

.metadata-endpoint-status__row {
  display: grid;
  grid-template-columns: var(--metadata-special-columns);
  align-items: center;
  gap: 8px;
  min-width: var(--metadata-special-min-width);
  min-height: 48px;
  padding: 4px 8px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
  font-size: 13px;
}

.metadata-endpoint-status__row:last-child {
  border-bottom: 0;
}

.metadata-endpoint-status__row > div {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.metadata-endpoint-status__row > div strong,
.metadata-endpoint-status__row > div span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.metadata-endpoint-status__row > div strong {
  font-size: 13px;
  font-weight: 600;
}

.metadata-endpoint-status__row > div span {
  color: rgb(var(--v-theme-primary));
  font-size: 12px;
}

.metadata-endpoint-status__row > span:not(.dashboard-module-status),
.metadata-endpoint-status__row em {
  color: rgba(var(--v-theme-on-surface), 0.64);
  font-style: normal;
  font-variant-numeric: tabular-nums;
}

.metadata-endpoint-status__row > span:nth-child(3) {
  font-size: 13px;
  font-weight: 600;
}

.metadata-renderer--density-compact {
  --metadata-gap: 7px;
  --metadata-panel-padding: 8px;
  --metadata-metric-min-height: 48px;
  --metadata-metric-icon: 28px;
  --metadata-metric-value-size: 19px;
}

.metadata-renderer--density-spacious {
  --metadata-gap: 14px;
  --metadata-panel-padding: 14px;
  --metadata-metric-min-height: 70px;
  --metadata-metric-icon: 38px;
  --metadata-metric-value-size: 26px;
}

.metadata-renderer--secondary {
  --metadata-color: var(--v-theme-secondary);
}

.metadata-renderer--success {
  --metadata-color: var(--v-theme-success);
}

.metadata-renderer--warning {
  --metadata-color: var(--v-theme-warning);
}

.metadata-renderer--error {
  --metadata-color: var(--v-theme-error);
}

.metadata-renderer--info {
  --metadata-color: var(--v-theme-info);
}

.metadata-renderer--surface {
  --metadata-color: var(--v-theme-surface);
}

.metadata-renderer--surface-variant {
  --metadata-color: var(--v-theme-surface-variant);
}

.metadata-error {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 72px;
  padding: 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-error), 0.06);
  color: rgb(var(--v-theme-error));
  font-size: 13px;
}

.metadata-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 120px), 1fr));
  gap: var(--metadata-gap);
  min-height: 0;
  overflow: hidden;
}

.metadata-renderer--compact .metadata-metrics {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 85px), 1fr));
  gap: 8px;
}

.metadata-metric {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: var(--metadata-metric-min-height);
  padding: var(--metadata-panel-padding);
  overflow: hidden;
  border-right: 1px solid rgba(var(--v-border-color), 0.11);
  border-bottom: 1px solid rgba(var(--v-border-color), 0.11);
  background: transparent;
}

.metadata-metric:hover {
  background: rgba(var(--v-theme-surface-variant), 0.18);
}

.metadata-metric--secondary {
  --metadata-field-color: var(--v-theme-secondary);
}

.metadata-metric--success {
  --metadata-field-color: var(--v-theme-success);
}

.metadata-metric--warning {
  --metadata-field-color: var(--v-theme-warning);
}

.metadata-metric--error {
  --metadata-field-color: var(--v-theme-error);
}

.metadata-metric--info {
  --metadata-field-color: var(--v-theme-info);
}

.metadata-metric--surface {
  --metadata-field-color: var(--v-theme-surface);
}

.metadata-metric--surface-variant {
  --metadata-field-color: var(--v-theme-surface-variant);
}

.metadata-metric__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--metadata-metric-icon);
  height: var(--metadata-metric-icon);
  background: transparent;
  color: rgb(var(--metadata-field-color, var(--metadata-color)));
}

.metadata-metric__icon--secondary {
  --metadata-field-color: var(--v-theme-secondary);
}

.metadata-metric__icon--success {
  --metadata-field-color: var(--v-theme-success);
}

.metadata-metric__icon--warning {
  --metadata-field-color: var(--v-theme-warning);
}

.metadata-metric__icon--error {
  --metadata-field-color: var(--v-theme-error);
}

.metadata-metric__icon--info {
  --metadata-field-color: var(--v-theme-info);
}

.metadata-metric__icon--surface {
  --metadata-field-color: var(--v-theme-surface);
}

.metadata-metric__icon--surface-variant {
  --metadata-field-color: var(--v-theme-surface-variant);
}

.metadata-metric__copy {
  min-width: 0;
}

.metadata-metric__copy span,
.metadata-list__field span,
.metadata-chart__label span {
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 12px;
  line-height: 1.3;
}

.metadata-metric__copy strong {
  display: block;
  margin-top: 3px;
  overflow: hidden;
  font-size: var(--metadata-metric-value-size);
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  letter-spacing: 0;
  line-height: 1.15;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.metadata-table {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.metadata-table :deep(.v-table) {
  background: transparent;
  border-radius: 0;
}

.metadata-table :deep(thead) {
  background: rgba(var(--v-theme-surface-variant), 0.2);
}

.metadata-table :deep(th) {
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 12px;
  font-weight: 700;
}

.metadata-table :deep(td) {
  border-bottom-color: rgba(var(--v-border-color), 0.06);
  font-size: 13px;
}

.metadata-table :deep(tr:hover td) {
  background: rgba(var(--v-theme-surface-variant), 0.12);
}

.metadata-table__cell--narrow {
  width: 88px;
}

.metadata-table__cell--normal {
  width: 132px;
}

.metadata-table__cell--wide {
  min-width: 180px;
}

.metadata-list {
  display: flex;
  flex-direction: column;
  gap: 0;
  min-height: 0;
  overflow: auto;
}

.metadata-list__item {
  position: relative;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
  gap: var(--metadata-gap);
  padding: var(--metadata-panel-padding) 0;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.1);
  background: transparent;
}

.metadata-list__item:hover {
  background: rgba(var(--v-theme-surface-variant), 0.18);
}

.metadata-list__field {
  min-width: 0;
}

.metadata-list__field strong {
  display: block;
  overflow: hidden;
  font-size: 13px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.metadata-chart {
  flex: 1 1 auto;
  display: grid;
  grid-auto-rows: minmax(0, 1fr);
  gap: var(--metadata-gap);
  min-height: 0;
  height: 100%;
}

.metadata-chart__panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 0;
  background: transparent;
}

.metadata-chart__panel:hover {
  background: transparent;
}

.metadata-chart__label {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.metadata-chart__label strong {
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.metadata-chart-surface {
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
  height: 100%;
  margin-top: 8px;
}

.metadata-heatmap {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.metadata-heatmap__row {
  display: grid;
  grid-template-columns: 40px repeat(24, minmax(4px, 1fr));
  align-items: center;
  gap: 4px;
}

.metadata-heatmap__row span {
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.metadata-heatmap__row i {
  display: block;
  aspect-ratio: 1;
  min-width: 4px;
  border-radius: 3px;
  background: rgb(var(--metadata-color));
}

.metadata-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 88px;
  width: 100%;
  border: 0;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.42);
  font-size: 13px;
}

@container (max-width: 250px) {
  .metadata-renderer {
    --metadata-gap: 8px !important;
    --metadata-panel-padding: 8px !important;
    --metadata-metric-icon: 28px !important;
    --metadata-metric-value-size: 16px !important;
    --metadata-metric-min-height: 52px !important;
  }

  .metadata-statistics {
    gap: 8px;
  }

  .metadata-statistics__summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    padding: 0 4px 6px;
  }

  .metadata-statistics__summary > div {
    align-items: center;
    gap: 4px;
    text-align: center;
  }

  .metadata-statistics__summary span {
    overflow: hidden;
    width: 100%;
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .metadata-statistics__summary strong {
    font-size: 22px;
  }

  .metadata-statistics__chart-shell {
    grid-template-columns: 21px minmax(0, 1fr);
    gap: 4px;
    padding-top: 4px;
  }

  .metadata-statistics__legend {
    gap: 10px;
    font-size: 10px;
    white-space: nowrap;
  }

  .metadata-statistics__legend i {
    width: 16px;
  }

  .metadata-event-stream {
    --metadata-special-columns: minmax(64px, 0.85fr) minmax(0, 1.15fr);
  }

  .metadata-event-stream .metadata-special__head > span:nth-child(n + 3),
  .metadata-event-stream__row > span.dashboard-module-status,
  .metadata-event-stream__row > time {
    display: none;
  }

  .metadata-event-stream .metadata-special__head,
  .metadata-event-stream__row {
    gap: 6px;
    font-size: 12px;
  }
}
</style>
