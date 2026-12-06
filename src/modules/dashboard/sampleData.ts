/**
 * 仪表盘编辑器示例预览数据生成器。
 *
 * 用于：
 * 1. 编辑模式下用户主动切换「示例预览」查看各模块满载渲染效果；
 * 2. 编辑模式下新拖入/尚未保存的模块暂无后端真实数据时自动补齐预览数据，避免画布空白。
 */

interface DashboardFieldMeta {
  key: string
  label?: string
  type?: string
  unit?: string
}

interface DashboardDataSourceMeta {
  sourceKey?: string
  fields?: DashboardFieldMeta[]
}

export interface DashboardPreviewModuleData {
  summary?: Record<string, unknown>
  items?: Array<Record<string, unknown>>
  __isSamplePreview?: boolean
  [key: string]: unknown
}

function buildTrendSeries(base: number[], stepMinutes = 10): Record<string, number> {
  const result: Record<string, number> = {}
  const now = new Date()
  now.setSeconds(0, 0)
  base.forEach((value, idx) => {
    const point = new Date(now.getTime() - (base.length - 1 - idx) * stepMinutes * 60 * 1000)
    const mm = String(point.getMonth() + 1).padStart(2, '0')
    const dd = String(point.getDate()).padStart(2, '0')
    const hh = String(point.getHours()).padStart(2, '0')
    const min = String(point.getMinutes()).padStart(2, '0')
    result[`${mm}-${dd} ${hh}:${min}`] = value
  })
  return result
}

const BUILTIN_SAMPLE_FACTORIES: Record<string, () => DashboardPreviewModuleData> = {
  'builtin.statistics': () => ({
    summary: {
      api_calls: buildTrendSeries([142, 188, 165, 224, 210, 268, 245]),
      alarm_trend: buildTrendSeries([1, 2, 1, 3, 2, 4, 2]),
      active_sessions: buildTrendSeries([18, 22, 20, 27, 25, 31, 28]),
    },
    items: [],
  }),
  'builtin.node_overview': () => ({
    summary: {
      total: 16,
      online: 14,
      offline: 1,
      warning: 1,
      uninitialized: 0,
      availability: 87.5,
    },
    items: [],
  }),
  'builtin.cluster_availability': () => ({
    summary: {
      total: 16,
      online: 14,
      offline: 1,
      warning: 1,
      availability: 93.8,
      cpu_avg: 41.2,
      mem_avg: 63.5,
    },
    items: [],
  }),
  'builtin.node_list': () => ({
    summary: { total: 4, online: 3, warning: 1, offline: 0 },
    items: [
      { uuid: 'sample-1', name: 'prod-web-01', status: 'online', cpu: 36, memory: 58, ip: '10.0.1.11' },
      { uuid: 'sample-2', name: 'prod-db-01', status: 'online', cpu: 62, memory: 74, ip: '10.0.1.12' },
      { uuid: 'sample-3', name: 'edge-gw-02', status: 'warning', cpu: 84, memory: 79, ip: '10.0.2.21' },
      { uuid: 'sample-4', name: 'worker-gpu-01', status: 'online', cpu: 48, memory: 66, ip: '10.0.3.31' },
    ],
  }),
  'builtin.recent_events': () => ({
    summary: { total: 4, warning: 1, error: 1 },
    items: [
      { id: 'ev-1', level: 'Warning', node_name: 'edge-gw-02', description: 'CPU 使用率持续超过 80%', time: '2 分钟前' },
      { id: 'ev-2', level: 'Info', node_name: 'prod-web-01', description: '节点心跳恢复正常', time: '8 分钟前' },
      { id: 'ev-3', level: 'Error', node_name: 'backup-03', description: '定时快照同步超时', time: '21 分钟前' },
      { id: 'ev-4', level: 'Info', node_name: 'worker-gpu-01', description: '自动更新配置完成', time: '45 分钟前' },
    ],
  }),
  'builtin.recent_tasks': () => ({
    summary: { total: 4, running: 1, success: 2, failed: 1 },
    items: [
      { id: 't-1', name: '集群日志归档清理', status: 'running', target: 'prod-cluster', updated_at: '刚刚' },
      { id: 't-2', name: '同步 Nginx 证书配置', status: 'success', target: 'edge-nodes', updated_at: '12 分钟前' },
      { id: 't-3', name: '节点内核安全基线检查', status: 'success', target: 'all-nodes', updated_at: '1 小时前' },
      { id: 't-4', name: '离线镜像预拉取', status: 'failed', target: 'worker-gpu-01', updated_at: '2 小时前' },
    ],
  }),
  'builtin.messages': () => ({
    summary: { total: 5, unread: 2, read: 3 },
    items: [
      { id: 'm-1', title: '节点 edge-gw-02 触发 CPU 告警', read: false, time: '3 分钟前', level: 'warning' },
      { id: 'm-2', title: '证书将在 14 天后到期', read: false, time: '1 小时前', level: 'info' },
      { id: 'm-3', title: '系统每日健康巡检报告已生成', read: true, time: '今天 06:00', level: 'success' },
    ],
  }),
  'builtin.audit_log_stream': () => ({
    summary: { total: 4 },
    items: [
      { id: 'a-1', user: 'admin', module: '节点管理', action: '更新节点配置 prod-web-01', time: '10:32:18', result: 'success' },
      { id: 'a-2', user: 'ops', module: '集群任务', action: '下发批量脚本执行', time: '10:28:04', result: 'success' },
      { id: 'a-3', user: 'admin', module: '系统设置', action: '调整告警阈值规则', time: '10:15:42', result: 'success' },
    ],
  }),
  'builtin.audit_heatmap': () => ({
    summary: {
      total: 64,
      days: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
      hours: ['00', '04', '08', '12', '16', '20'],
      matrix: [
        [1, 0, 4, 7, 5, 2],
        [0, 1, 6, 8, 6, 3],
        [1, 0, 5, 9, 4, 2],
        [0, 2, 7, 6, 8, 4],
        [1, 1, 5, 7, 6, 3],
        [0, 0, 2, 3, 2, 1],
        [0, 0, 1, 2, 2, 1],
      ],
    },
    items: [],
  }),
  'builtin.web_incidents': () => ({
    summary: { open: 1, total: 3 },
    items: [
      { id: 'wi-1', site: 'api.example.com', status: 'down', message: 'HTTP 502 Bad Gateway', duration: '4m' },
      { id: 'wi-2', site: 'docs.example.com', status: 'resolved', message: '响应延迟恢复', duration: '2m' },
    ],
  }),
  'builtin.web_uptime_rank': () => ({
    summary: { avg_uptime: 99.82 },
    items: [
      { name: '主站门户', url: 'https://example.com', uptime: 99.98, latency: 42 },
      { name: '开放 API', url: 'https://api.example.com', uptime: 99.91, latency: 68 },
      { name: '文档中心', url: 'https://docs.example.com', uptime: 99.56, latency: 95 },
    ],
  }),
  'builtin.web_endpoint_status': () => ({
    summary: { total: 8, up: 7, down: 1, avg_latency: 58 },
    items: [
      { name: '主站门户', status: 'up', latency: 42 },
      { name: '开放 API', status: 'up', latency: 68 },
      { name: '支付网关', status: 'down', latency: 0 },
    ],
  }),
}

function generateGenericSampleData(dataSource?: DashboardDataSourceMeta | null): DashboardPreviewModuleData {
  const fields = Array.isArray(dataSource?.fields) ? dataSource.fields : []
  const summary: Record<string, unknown> = {}
  const sampleRow: Record<string, unknown> = {}

  fields.forEach((field, index) => {
    const key = field.key
    const lower = key.toLowerCase()
    if (lower.includes('trend') || lower.includes('series')) {
      summary[key] = buildTrendSeries([18, 26, 22, 34, 29, 41, 37])
    } else if (lower.includes('rate') || lower.includes('percent') || lower.includes('ratio') || field.unit === '%') {
      const val = Math.min(99, 72 + index * 6)
      summary[key] = val
      sampleRow[key] = val
    } else if (field.type === 'number' || lower.includes('count') || lower.includes('total')) {
      const val = 12 + index * 7
      summary[key] = val
      sampleRow[key] = val
    } else {
      const val = field.label ? `${field.label} 示例` : `示例 ${index + 1}`
      summary[key] = val
      sampleRow[key] = val
    }
  })

  if (Object.keys(summary).length === 0) {
    summary.total = 24
    summary.active = 21
    summary.rate = 87.5
  }

  const items = Object.keys(sampleRow).length > 0
    ? [
        { id: 'sample-1', ...sampleRow },
        { id: 'sample-2', ...sampleRow },
      ]
    : []

  return { summary, items }
}

export function isDashboardModuleDataEmpty(data: unknown): boolean {
  if (!data || typeof data !== 'object') return true
  const record = data as Record<string, unknown>
  if (record.unavailable) return false
  const keys = Object.keys(record).filter((key) => key !== '__isSamplePreview')
  if (keys.length === 0) return true
  const summary = record.summary
  const items = record.items
  const hasSummary = Boolean(summary && typeof summary === 'object' && Object.keys(summary as Record<string, unknown>).length > 0)
  const hasItems = Array.isArray(items) && items.length > 0
  if ('summary' in record || 'items' in record) {
    return !hasSummary && !hasItems
  }
  return false
}

export function buildDashboardSampleData(
  moduleType: string,
  dataSource?: DashboardDataSourceMeta | null,
): DashboardPreviewModuleData {
  const factory = BUILTIN_SAMPLE_FACTORIES[moduleType]
  const payload = factory ? factory() : generateGenericSampleData(dataSource)
  return {
    ...payload,
    __isSamplePreview: true,
  }
}
