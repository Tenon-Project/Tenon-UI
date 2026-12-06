export const SCREEN_GRID_COLUMNS = 24
export const SCREEN_GRID_ROWS = 18
export const SCREEN_GRID_GAP = 10

const DEFAULT_STAT_KEYS = [
  'total_count',
  'on_line_count',
  'warning_count',
  'monitor_site_count',
  'open_incident_count',
  'account_count',
]

const DEFAULT_PANEL_KEYS = [
  'host_status',
  'cpu',
  'alarm_trend',
  'memory',
  'network',
  'average_load',
  'disk',
  'cpu_trend',
  'memory_trend',
  'network_trend',
  'disk_io_trend',
  'load_trend',
  'events',
  'audit',
  'cluster',
  'heatmap',
  'arch',
]

export const DEFAULT_SCREEN_LAYOUT = {
  version: 2,
  columns: SCREEN_GRID_COLUMNS,
  rows: SCREEN_GRID_ROWS,
  stat_cards: DEFAULT_STAT_KEYS,
  panels: DEFAULT_PANEL_KEYS,
  modules: [
    { id: 'stat.total_count', type: 'stat', key: 'total_count', x: 0, y: 0, w: 4, h: 2 },
    { id: 'stat.on_line_count', type: 'stat', key: 'on_line_count', x: 4, y: 0, w: 4, h: 2 },
    { id: 'stat.warning_count', type: 'stat', key: 'warning_count', x: 8, y: 0, w: 4, h: 2 },
    { id: 'stat.monitor_site_count', type: 'stat', key: 'monitor_site_count', x: 12, y: 0, w: 4, h: 2 },
    { id: 'stat.open_incident_count', type: 'stat', key: 'open_incident_count', x: 16, y: 0, w: 4, h: 2 },
    { id: 'stat.account_count', type: 'stat', key: 'account_count', x: 20, y: 0, w: 4, h: 2 },
    { id: 'panel.host_status', type: 'panel', key: 'host_status', x: 0, y: 2, w: 6, h: 6 },
    { id: 'panel.cpu', type: 'panel', key: 'cpu', x: 6, y: 2, w: 6, h: 3 },
    { id: 'panel.alarm_trend', type: 'panel', key: 'alarm_trend', x: 6, y: 5, w: 6, h: 3 },
    { id: 'panel.memory', type: 'panel', key: 'memory', x: 12, y: 2, w: 6, h: 3 },
    { id: 'panel.network', type: 'panel', key: 'network', x: 12, y: 5, w: 6, h: 3 },
    { id: 'panel.average_load', type: 'panel', key: 'average_load', x: 18, y: 2, w: 6, h: 3 },
    { id: 'panel.disk', type: 'panel', key: 'disk', x: 18, y: 5, w: 6, h: 3 },
    { id: 'panel.cpu_trend', type: 'panel', key: 'cpu_trend', x: 0, y: 8, w: 6, h: 4 },
    { id: 'panel.memory_trend', type: 'panel', key: 'memory_trend', x: 6, y: 8, w: 6, h: 4 },
    { id: 'panel.network_trend', type: 'panel', key: 'network_trend', x: 12, y: 8, w: 6, h: 4 },
    { id: 'panel.disk_io_trend', type: 'panel', key: 'disk_io_trend', x: 18, y: 8, w: 6, h: 4 },
    { id: 'panel.load_trend', type: 'panel', key: 'load_trend', x: 0, y: 12, w: 6, h: 3 },
    { id: 'panel.cluster', type: 'panel', key: 'cluster', x: 0, y: 15, w: 6, h: 3 },
    { id: 'panel.events', type: 'panel', key: 'events', x: 12, y: 12, w: 6, h: 3 },
    { id: 'panel.audit', type: 'panel', key: 'audit', x: 12, y: 15, w: 6, h: 3 },
    { id: 'panel.heatmap', type: 'panel', key: 'heatmap', x: 18, y: 12, w: 6, h: 3 },
    { id: 'panel.arch', type: 'panel', key: 'arch', x: 18, y: 15, w: 6, h: 3 },
  ],
}

export const MODULE_META = {
  stat: {
    total_count: { label: '节点总数', icon: 'mdi-server-network', color: 'cyan', defaultSize: { w: 4, h: 2 } },
    on_line_count: { label: '在线节点', icon: 'mdi-server-network', color: 'success', defaultSize: { w: 4, h: 2 } },
    off_line_count: { label: '离线节点', icon: 'mdi-server-off', color: 'grey', defaultSize: { w: 4, h: 2 } },
    warning_count: { label: '告警中', icon: 'mdi-alert-circle-outline', color: 'warning', defaultSize: { w: 4, h: 2 } },
    task_count: { label: '执行任务中', icon: 'mdi-progress-clock', color: 'indigo', defaultSize: { w: 4, h: 2 } },
    account_count: { label: '平台用户', icon: 'mdi-account-group-outline', color: 'deep-purple', defaultSize: { w: 4, h: 2 } },
    monitor_site_count: { label: '监控站点', icon: 'mdi-web-check', color: 'teal', defaultSize: { w: 4, h: 2 } },
    open_incident_count: { label: '进行中故障', icon: 'mdi-alert-octagon-outline', color: 'red', defaultSize: { w: 4, h: 2 } },
    cluster_count: { label: '集群数量', icon: 'mdi-server-network', color: 'blue', defaultSize: { w: 4, h: 2 } },
  },
  panel: {
    host_status: { label: '主机状态', icon: 'mdi-view-dashboard-outline', defaultSize: { w: 6, h: 6 } },
    cpu: { label: 'CPU使用率', icon: 'mdi-cpu-64-bit', defaultSize: { w: 6, h: 3 } },
    alarm_trend: { label: '告警趋势', icon: 'mdi-chart-timeline-variant', defaultSize: { w: 6, h: 3 } },
    memory: { label: '内存使用率', icon: 'mdi-memory', defaultSize: { w: 6, h: 3 } },
    network: { label: '网络流量', icon: 'mdi-lan', defaultSize: { w: 6, h: 3 } },
    average_load: { label: '平均负载', icon: 'mdi-speedometer', defaultSize: { w: 6, h: 3 } },
    disk: { label: '磁盘状态', icon: 'mdi-harddisk', defaultSize: { w: 6, h: 3 } },
    cpu_trend: { label: 'CPU趋势(30min)', icon: 'mdi-chart-line', defaultSize: { w: 6, h: 4 } },
    memory_trend: { label: '内存趋势(30min)', icon: 'mdi-chart-line', defaultSize: { w: 6, h: 4 } },
    network_trend: { label: '网络流量趋势(30min)', icon: 'mdi-chart-line', defaultSize: { w: 6, h: 4 } },
    disk_io_trend: { label: '磁盘IO趋势(30min)', icon: 'mdi-chart-line', defaultSize: { w: 6, h: 4 } },
    load_trend: { label: '负载趋势', icon: 'mdi-chart-line', defaultSize: { w: 6, h: 3 } },
    events: { label: '节点事件', icon: 'mdi-bell-outline', defaultSize: { w: 6, h: 3 } },
    audit: { label: '审计日志', icon: 'mdi-text-box-search-outline', defaultSize: { w: 6, h: 3 } },
    cluster: { label: '集群分布', icon: 'mdi-server-network', defaultSize: { w: 6, h: 3 } },
    heatmap: { label: '操作热力图', icon: 'mdi-grid', defaultSize: { w: 6, h: 3 } },
    arch: { label: '架构分布', icon: 'mdi-chip', defaultSize: { w: 6, h: 3 } },
  },
}

export const createModuleId = (type, key) => `${type}.${key}`

export const cloneLayout = (layout) => JSON.parse(JSON.stringify(layout))

export const sortModules = (modules) => [...(modules || [])].sort((a, b) => {
  if (a.y !== b.y) return a.y - b.y
  if (a.x !== b.x) return a.x - b.x
  return a.id.localeCompare(b.id)
})

const clampNumber = (value, min, max) => Math.min(Math.max(Number(value) || min, min), max)

const sanitizeModule = (module) => {
  const type = module.type === 'stat' ? 'stat' : 'panel'
  const meta = MODULE_META[type][module.key] || {}
  const fallbackSize = meta.defaultSize || { w: type === 'stat' ? 4 : 6, h: type === 'stat' ? 2 : 4 }
  const w = clampNumber(module.w || fallbackSize.w, 2, SCREEN_GRID_COLUMNS)
  const h = clampNumber(module.h || fallbackSize.h, 2, SCREEN_GRID_ROWS)
  return {
    id: module.id || createModuleId(type, module.key),
    type,
    key: module.key,
    x: clampNumber(module.x, 0, SCREEN_GRID_COLUMNS - w),
    y: clampNumber(module.y, 0, SCREEN_GRID_ROWS - h),
    w,
    h,
  }
}

const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

const hasCollision = (module, modules) => modules.some(item => overlaps(module, item))

const findOpenSlot = (module, placedModules) => {
  const candidates = []
  const seen = new Set()
  const addCandidate = (candidate) => {
    const next = sanitizeModule({ ...module, x: candidate.x, y: candidate.y })
    const key = `${next.x}:${next.y}:${next.w}:${next.h}`
    if (seen.has(key)) return
    seen.add(key)
    candidates.push(next)
  }

  addCandidate(module)
  for (let radius = 1; radius < SCREEN_GRID_COLUMNS + SCREEN_GRID_ROWS; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue
        addCandidate({ x: module.x + dx, y: module.y + dy })
      }
    }
  }
  for (let y = 0; y <= SCREEN_GRID_ROWS - module.h; y++) {
    for (let x = 0; x <= SCREEN_GRID_COLUMNS - module.w; x++) {
      addCandidate({ x, y })
    }
  }

  return candidates.find(candidate => !hasCollision(candidate, placedModules)) || module
}

const avoidLayoutCollisions = (modules) => {
  const seen = new Set()
  const placed = []

  sortModules(modules).forEach(module => {
    if (seen.has(module.id)) return
    seen.add(module.id)
    const next = hasCollision(module, placed) ? findOpenSlot(module, placed) : module
    placed.push(next)
  })

  return placed
}

export const updateLegacyFields = (layout) => {
  const sorted = sortModules(layout.modules)
  layout.stat_cards = sorted.filter(item => item.type === 'stat').map(item => item.key)
  layout.panels = sorted.filter(item => item.type === 'panel').map(item => item.key)
  return layout
}

export const normalizeScreenLayout = (rawLayout = {}) => {
  const next = {
    version: 2,
    columns: SCREEN_GRID_COLUMNS,
    rows: SCREEN_GRID_ROWS,
    stat_cards: [],
    panels: [],
    modules: [],
  }

  if (Array.isArray(rawLayout.modules) && rawLayout.modules.length > 0) {
    next.modules = rawLayout.modules
      .filter(item => item && item.key && MODULE_META[item.type === 'stat' ? 'stat' : 'panel'][item.key])
      .map(sanitizeModule)
  } else {
    const defaultById = new Map(DEFAULT_SCREEN_LAYOUT.modules.map(item => [item.id, item]))
    const statKeys = Array.isArray(rawLayout.stat_cards) ? rawLayout.stat_cards : DEFAULT_STAT_KEYS
    const panelKeys = Array.isArray(rawLayout.panels) ? rawLayout.panels : DEFAULT_PANEL_KEYS
    next.modules = [
      ...statKeys.map(key => defaultById.get(createModuleId('stat', key)) || { type: 'stat', key }),
      ...panelKeys.map(key => defaultById.get(createModuleId('panel', key)) || { type: 'panel', key }),
    ]
      .filter(item => item && item.key && MODULE_META[item.type][item.key])
      .map(item => sanitizeModule({ ...item, id: createModuleId(item.type, item.key) }))
  }

  next.modules = avoidLayoutCollisions(next.modules)

  return updateLegacyFields(next)
}

export const getAllModuleDefinitions = (definitions = {}) => {
  const statCards = definitions.stat_cards || {}
  const panels = definitions.panels || {}
  const statDefs = Object.entries({ ...MODULE_META.stat, ...Object.fromEntries(Object.keys(statCards).map(key => [key, {}])) })
    .map(([key, meta]) => ({
      type: 'stat',
      key,
      id: createModuleId('stat', key),
      label: statCards[key] || meta.label || key,
      icon: meta.icon || 'mdi-card-text-outline',
      defaultSize: meta.defaultSize || { w: 4, h: 2 },
    }))
  const panelDefs = Object.entries({ ...MODULE_META.panel, ...Object.fromEntries(Object.keys(panels).map(key => [key, {}])) })
    .map(([key, meta]) => ({
      type: 'panel',
      key,
      id: createModuleId('panel', key),
      label: panels[key] || meta.label || key,
      icon: meta.icon || 'mdi-view-dashboard-outline',
      defaultSize: meta.defaultSize || { w: 6, h: 4 },
    }))
  return [...statDefs, ...panelDefs]
}

export const createSampleScreenData = () => ({
  topData: {
    total_count: 128,
    on_line_count: 112,
    off_line_count: 16,
    warning_count: 7,
    task_count: 12,
    account_count: 38,
    monitor_site_count: 24,
    open_incident_count: 3,
    cluster_count: 9,
  },
  bottomData: {
    host_status: [112, 7, 16],
    cpu: [
      { name: 'node-a', data: 78 },
      { name: 'node-b', data: 64 },
      { name: 'node-c', data: 52 },
    ],
    alarm_trend: { labels: ['10:00', '10:10', '10:20', '10:30'], datasets: [{ label: '告警', data: [2, 5, 3, 7], borderColor: '#ff9800', backgroundColor: 'rgba(255,152,0,.14)' }] },
    memory: [
      { name: 'node-a', data: 72 },
      { name: 'node-b', data: 61 },
      { name: 'node-c', data: 48 },
    ],
    network: [
      { name: 'node-a', data: { ip: '10.0.0.11', recv: 680 * 1024 * 1024, send: 420 * 1024 * 1024 } },
      { name: 'node-b', data: { ip: '10.0.0.12', recv: 360 * 1024 * 1024, send: 210 * 1024 * 1024 } },
    ],
    average_load: [
      { name: 'node-a', data: 3.8 },
      { name: 'node-b', data: 2.4 },
      { name: 'node-c', data: 1.7 },
    ],
    disk: [
      { name: 'node-a /', data: { total: 500 * 1024 * 1024 * 1024, used: 0.68, free: 0.32 } },
      { name: 'node-b /data', data: { total: 2000 * 1024 * 1024 * 1024, used: 0.54, free: 0.46 } },
      { name: 'node-c /backup', data: { total: 4000 * 1024 * 1024 * 1024, used: 0.32, free: 0.68 } },
    ],
  },
  extraData: {
    trends: {
      cpu_trend: { labels: ['10:00', '10:10', '10:20', '10:30'], datasets: [{ label: 'CPU', data: [42, 55, 49, 61], borderColor: '#00e5ff', backgroundColor: 'rgba(0,229,255,.12)' }] },
      memory_trend: { labels: ['10:00', '10:10', '10:20', '10:30'], datasets: [{ label: '内存', data: [2600, 3100, 3050, 3400], borderColor: '#7c4dff', backgroundColor: 'rgba(124,77,255,.12)' }] },
      network_trend: { labels: ['10:00', '10:10', '10:20', '10:30'], datasets: [{ label: '入站', data: [120, 180, 160, 220], borderColor: '#26a69a', backgroundColor: 'rgba(38,166,154,.12)' }] },
      disk_io_trend: { labels: ['10:00', '10:10', '10:20', '10:30'], datasets: [{ label: '读写', data: [80, 95, 76, 120], borderColor: '#ffca28', backgroundColor: 'rgba(255,202,40,.12)' }] },
      load_trend: { labels: ['10:00', '10:10', '10:20', '10:30'], datasets: [{ label: '负载', data: [1.1, 1.5, 1.2, 1.8], borderColor: '#ef5350', backgroundColor: 'rgba(239,83,80,.12)' }] },
    },
    recent_events: [
      { level: 'Info', description: '节点 node-a 上线', node_name: 'node-a', time: '10:32' },
      { level: 'Warning', description: 'node-b CPU 使用率偏高', node_name: 'node-b', time: '10:29' },
    ],
    recent_audit: [
      { user: 'admin', module: '设置', action: '更新大屏配置', time: '10:31' },
      { user: 'ops', module: '巡检', action: '执行巡检任务', time: '10:20' },
    ],
    audit_heatmap: {
      days: ['一', '二', '三', '四', '五'],
      hours: ['8', '10', '12', '14', '16', '18'],
      matrix: [
        [0, 2, 4, 6, 3, 1],
        [1, 3, 5, 8, 4, 2],
        [0, 1, 2, 4, 6, 3],
        [2, 5, 7, 9, 5, 1],
        [1, 2, 3, 5, 4, 2],
      ],
    },
    cluster_distribution: [{ name: '生产', count: 42 }, { name: '测试', count: 16 }],
    arch_distribution: [{ name: 'x86_64', count: 96 }, { name: 'loongarch64', count: 32 }],
  },
})
