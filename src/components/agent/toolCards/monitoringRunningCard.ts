import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { asArray, numericPercent, pickValue } from './toolCardUtils.ts'

type MonitoringToolData = Record<string, any>

interface MonitoringShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
}

interface MonitoringRowModel {
  icon: string
  label: string
  value: string
}

interface MonitoringPointModel {
  value: number
  label: string
}

interface MonitoringStatModel {
  key: string
  label: string
  value: string
}

interface MonitoringRunningCardModel {
  shell: MonitoringShellModel
  running: boolean
  rows: MonitoringRowModel[]
  nodeLabel: string
  metricLabel: string
  rangeLabel: string
  aggregationLabel: string
  points: MonitoringPointModel[]
  xLabels: string[]
  stats: MonitoringStatModel[]
  sourceLabel: string
  summary: string
  summaryTone: 'normal' | 'failed'
  progressLabel: string
}

const TIME_RANGE_LABELS: Record<string, string> = {
  '15m': '最近 15 分钟',
  '30m': '最近 30 分钟',
  '1h': '最近 1 小时',
  '6h': '最近 6 小时',
  '12h': '最近 12 小时',
  '24h': '最近 24 小时',
  '7d': '最近 7 天',
}

const AGGREGATION_LABELS: Record<string, string> = {
  avg: '平均值',
  average: '平均值',
  mean: '平均值',
  max: '最大值',
  min: '最小值',
  p95: 'P95',
  latest: '最新值',
}

function displayRange(value: unknown) {
  const range = String(value || '1h')
  return TIME_RANGE_LABELS[range] || range
}

function displayAggregation(value: unknown) {
  const aggregation = String(value || 'avg')
  return AGGREGATION_LABELS[aggregation] || aggregation
}

function formatPointTime(value: unknown) {
  if (!value) return ''
  const date = new Date(String(value))
  if (!Number.isNaN(date.getTime())) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  }
  return String(value)
}

function rawSeries(record: Record<string, any>, failed: boolean) {
  const direct = pickValue(record, ['points', 'data', 'series', 'history'], undefined)
  const rows = asArray(direct)
  if (rows.length) {
    return rows.map((row) => ({
      value: numericPercent(pickValue(row, ['value', 'usage', 'percent'], 0)),
      label: String(pickValue(row, ['label', 'time'], formatPointTime(pickValue(row, ['timestamp', 'created_at'], '')))),
    }))
  }
  if (Array.isArray(direct) && direct.length) {
    return direct.map((value) => ({ value: numericPercent(value), label: '' }))
  }
  const values = failed ? [0, 0, 0, 0, 0, 0] : [15, 27, 35, 29, 49, 78, 56, 28, 42]
  return values.map((value) => ({ value, label: '' }))
}

/** 卡片内最多展示的采样点数。 */
const MAX_CARD_POINTS = 12

/**
 * 取最近若干个采样点，只保留数值与时间标签。
 *
 * 绘图坐标由图表层根据容器尺寸计算，模型不再预先算出像素位置。
 *
 * @param series 原始采样序列。
 * @returns 卡片展示用的趋势点。
 */
function chartPoints(series: { value: number; label: string }[]): MonitoringPointModel[] {
  return series.slice(-MAX_CARD_POINTS).map(point => ({
    value: point.value,
    label: point.label,
  }))
}

function average(values: number[]) {
  if (!values.length) return 0
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
}

function percentText(value: unknown) {
  return `${numericPercent(value)}%`
}

function displayProgressLabel(status: ToolStatus, tool: MonitoringToolData) {
  if (status === 'completed') return '监控数据读取完成'
  if (status === 'failed') return String(tool.error || tool.metadata?.error || '读取监控数据失败')
  return '正在读取实时指标...'
}

/** 将后端监控数据工具调用规范化为专用 Agent 卡片展示模型。 */
export function buildMonitoringRunningCardModel(tool: MonitoringToolData): MonitoringRunningCardModel {
  const args = tool.args || {}
  const record = tool.resultRecord || {}
  const status = (tool.status || 'running') as ToolStatus
  const failed = status === 'failed'
  const running = status === 'running'
  const node = String(pickValue(args, ['node_name', 'node_uuid', 'node'], pickValue(record, ['node_name', 'node'], '-')))
  const metric = String(pickValue(args, ['metric'], pickValue(record, ['metric'], '-'))).toUpperCase()
  const range = displayRange(pickValue(args, ['time_range', 'range'], '1h'))
  const aggregation = displayAggregation(pickValue(args, ['aggregation'], 'avg'))
  const points = chartPoints(rawSeries(record, failed))
  const values = points.map((point) => point.value)
  const current = numericPercent(pickValue(record, ['current', 'value'], values.at(-1) || 0))
  const avg = numericPercent(pickValue(record, ['average', 'avg'], average(values)))
  const peak = numericPercent(pickValue(record, ['peak', 'max'], values.length ? Math.max(...values) : 0))

  return {
    shell: {
      title: String(tool.title || (running ? '获取监控数据' : '监控数据')),
      name: String(tool.name || 'get_monitoring_data'),
      icon: String(tool.icon || 'mdi-pulse'),
      status,
      statusLabel: String(tool.statusLabel || (running ? '执行中' : failed ? '执行失败' : '已完成')),
      tone: (tool.tone || (failed ? 'failed' : 'read')) as ToolTone,
      riskLevel: tool.riskLevel,
      duration: String(tool.duration || ''),
    },
    running,
    rows: [
      { icon: 'mdi-server-network', label: '节点', value: node },
      { icon: 'mdi-chart-bar', label: '指标', value: metric },
      { icon: 'mdi-clock-outline', label: '范围', value: range },
      { icon: 'mdi-chart-pie', label: '聚合', value: aggregation },
    ],
    nodeLabel: node,
    metricLabel: metric,
    rangeLabel: range,
    aggregationLabel: aggregation,
    points,
    xLabels: points.map((point) => point.label).filter(Boolean),
    stats: [
      { key: 'current', label: '当前', value: percentText(current) },
      { key: 'average', label: '平均', value: percentText(avg) },
      { key: 'peak', label: '峰值', value: percentText(peak) },
    ],
    sourceLabel: String(pickValue(record, ['source_label', 'source'], 'Redis 实时缓存')),
    summary: String(tool.error || tool.summary || record.message || ''),
    summaryTone: failed ? 'failed' : 'normal',
    progressLabel: displayProgressLabel(status, tool),
  }
}
