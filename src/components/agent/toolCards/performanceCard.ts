import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { asArray, numericPercent, pickValue } from './toolCardUtils.ts'

type PerformanceToolData = Record<string, any>
type SummaryTone = 'normal' | 'failed'

interface PerformanceShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
}

interface PerformancePointModel {
  value: number
  label: string
}

interface PerformanceStatModel {
  key: string
  label: string
  value: string
}

interface PerformanceRequestRowModel {
  key: string
  icon: string
  label: string
  value: string
}

interface PerformanceCardModel {
  shell: PerformanceShellModel
  running: boolean
  requestRows: PerformanceRequestRowModel[]
  progress: number
  runningText: string
  metricLabel: string
  timeRangeLabel: string
  points: PerformancePointModel[]
  xLabels: string[]
  stats: PerformanceStatModel[]
  sourceLabel: string
  summary: string
  summaryTone: SummaryTone
}

const METRIC_LABELS: Record<string, string> = {
  cpu: 'CPU',
  memory: '内存',
  mem: '内存',
  disk: '磁盘',
  network: '网络',
  net: '网络',
}

const TIME_RANGE_LABELS: Record<string, string> = {
  '15m': '最近 15 分钟',
  '30m': '最近 30 分钟',
  '1h': '最近 1 小时',
  '6h': '最近 6 小时',
  '24h': '最近 24 小时',
  '7d': '最近 7 天',
}

const FALLBACK_VALUES = [18, 21, 30, 37, 40, 34, 49, 58, 78, 62, 43, 39]

function metricLabel(value: unknown) {
  const metric = String(value || 'cpu').toLowerCase()
  return METRIC_LABELS[metric] || metric.toUpperCase()
}

function timeRangeLabel(value: unknown) {
  const range = String(value || '1h')
  return TIME_RANGE_LABELS[range] || range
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
  const values = failed ? [0, 0, 0, 0, 0, 0] : FALLBACK_VALUES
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
function chartPoints(series: { value: number; label: string }[]): PerformancePointModel[] {
  return series.slice(-MAX_CARD_POINTS).map(point => ({
    value: point.value,
    label: point.label,
  }))
}

function percentText(value: number) {
  return `${numericPercent(value)}%`
}

function average(values: number[]) {
  if (!values.length) return 0
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
}

function progressValue(tool: PerformanceToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 56))
  if (!Number.isFinite(number)) return 56
  return Math.max(0, Math.min(100, Math.round(number)))
}

/** 将节点性能趋势工具结果规范化为趋势卡片展示模型。 */
export function buildPerformanceCardModel(tool: PerformanceToolData): PerformanceCardModel {
  const record = tool.resultRecord || {}
  const args = tool.args || {}
  const status = (tool.status || 'completed') as ToolStatus
  const running = status === 'running'
  const failed = status === 'failed'
  const metric = metricLabel(pickValue(args, ['metric'], pickValue(record, ['metric'], 'cpu')))
  const range = timeRangeLabel(pickValue(args, ['time_range', 'range'], pickValue(record, ['time_range', 'range'], '1h')))
  const points = chartPoints(rawSeries(record, failed))
  const values = points.map((point) => point.value)
  const current = numericPercent(pickValue(record, ['current', 'value'], values.at(-1) || 0))
  const avg = numericPercent(pickValue(record, ['average', 'avg'], average(values)))
  const peak = numericPercent(pickValue(record, ['peak', 'max'], values.length ? Math.max(...values) : 0))

  return {
    shell: {
      title: String(running
        ? (tool.title && tool.title !== '性能趋势' ? tool.title : '获取节点性能指标')
        : (tool.title && tool.title !== '性能趋势' ? tool.title : `${metric} 性能趋势`)),
      name: String(tool.name || 'get_node_performance'),
      icon: String(tool.icon || 'mdi-chart-line'),
      status,
      statusLabel: String(tool.statusLabel || (status === 'running' ? '调用中' : status === 'failed' ? '执行失败' : '已完成')),
      tone: (tool.tone || (failed ? 'failed' : 'read')) as ToolTone,
      riskLevel: tool.riskLevel,
      duration: String(tool.duration || ''),
    },
    running,
    requestRows: [
      {
        key: 'node',
        icon: 'mdi-server-network',
        label: '节点',
        value: String(pickValue(args, ['node_name', 'hostname', 'name'], pickValue(record, ['node_name', 'name', 'hostname'], pickValue(args, ['node_uuid', 'uuid'], '-')))),
      },
      {
        key: 'metric',
        icon: 'mdi-chart-bar',
        label: '指标',
        value: metric,
      },
      {
        key: 'range',
        icon: 'mdi-clock-outline',
        label: '范围',
        value: range,
      },
    ],
    progress: progressValue(tool),
    runningText: '正在查询历史性能指标...',
    metricLabel: metric,
    timeRangeLabel: range,
    points,
    xLabels: points.map((point) => point.label).filter(Boolean),
    stats: [
      { key: 'current', label: '当前', value: percentText(current) },
      { key: 'average', label: '平均', value: percentText(avg) },
      { key: 'peak', label: '峰值', value: percentText(peak) },
    ],
    sourceLabel: String(pickValue(record, ['source_label'], 'TDengine 历史指标')),
    summary: String(tool.error || tool.summary || record.message || ''),
    summaryTone: failed ? 'failed' : 'normal',
  }
}
