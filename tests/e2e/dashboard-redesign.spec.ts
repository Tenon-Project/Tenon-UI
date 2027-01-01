import { expect, test, type Page } from '@playwright/test'
import { apiData, loginThroughUi } from './support/auth'

const ADMIN_PERMISSIONS = [
  'node.view',
  'node.view_all',
  'node.telemetry.read',
  'node.process.read',
  'cluster.group.read',
  'cluster.command.read',
  'cluster.task.*',
  'cluster.file_send.*',
  'cluster.maintenance.read',
  'drift.read',
  'playbook.read',
  'audit.read',
]

const DATA_SOURCES = [
  {
    sourceKey: 'dashboard.overview',
    title: '节点概览',
    icon: 'mdi-dns-outline',
    color: 'primary',
    fields: [
      { key: 'total', label: '总节点', valueType: 'number' },
      { key: 'online', label: '在线', valueType: 'number' },
      { key: 'offline', label: '离线', valueType: 'number' },
      { key: 'warning', label: '告警', valueType: 'number' },
    ],
    defaultFields: ['total', 'online', 'offline', 'warning'],
  },
  {
    sourceKey: 'dashboard.quick_stats',
    title: '快捷运行态',
    icon: 'mdi-flash-outline',
    color: 'primary',
    fields: [
      { key: 'active_alarms', label: '活动告警', valueType: 'number' },
      { key: 'web_down_count', label: '网站故障', valueType: 'number' },
      { key: 'unread_messages', label: '未读消息', valueType: 'number' },
      { key: 'enabled_group_tasks', label: '启用任务', valueType: 'number' },
    ],
    defaultFields: ['active_alarms', 'web_down_count', 'unread_messages', 'enabled_group_tasks'],
  },
  {
    sourceKey: 'dashboard.statistics',
    title: '平台趋势',
    icon: 'mdi-chart-line',
    color: 'info',
    fields: [
      { key: 'API_Speed', label: '接口请求量', icon: 'mdi-speedometer', color: 'primary', valueType: 'series' },
      { key: 'alarm_trend', label: '告警趋势', icon: 'mdi-chart-timeline-variant', color: 'warning', valueType: 'series' },
    ],
    defaultFields: ['API_Speed', 'alarm_trend'],
  },
  {
    sourceKey: 'dashboard.arch_distribution',
    title: '架构分布',
    icon: 'mdi-chip',
    color: 'primary',
    fields: [
      { key: 'name', label: '架构', valueType: 'text' },
      { key: 'count', label: '节点数', valueType: 'number' },
    ],
    defaultFields: ['name', 'count'],
  },
  {
    sourceKey: 'node.summary',
    title: '节点健康列表',
    icon: 'mdi-server-network',
    color: 'primary',
    fields: [
      { key: 'name', label: '节点', valueType: 'text' },
      { key: 'group', label: '集群', valueType: 'text' },
      { key: 'online', label: '状态', valueType: 'status' },
      { key: 'cpu', label: 'CPU', valueType: 'percent' },
      { key: 'memory', label: '内存', valueType: 'percent' },
    ],
    defaultFields: ['name', 'group', 'online', 'cpu', 'memory'],
  },
  {
    sourceKey: 'dashboard.tasks',
    title: '最近任务',
    icon: 'mdi-clipboard-list-outline',
    color: 'primary',
    fields: [
      { key: 'source_label', label: '来源', valueType: 'text', width: 'narrow' },
      { key: 'name', label: '任务', valueType: 'text', width: 'wide' },
      { key: 'status_label', label: '状态', valueType: 'status', width: 'narrow' },
      { key: 'created_at', label: '创建时间', valueType: 'datetime', width: 'normal' },
    ],
    defaultFields: ['source_label', 'name', 'status_label', 'created_at'],
  },
  {
    sourceKey: 'dashboard.recent_events',
    title: '最近操作审计',
    icon: 'mdi-shield-check-outline',
    color: 'primary',
    fields: [
      { key: 'level', label: '级别', valueType: 'status' },
      { key: 'user', label: '用户', valueType: 'text' },
      { key: 'action', label: '操作', valueType: 'text' },
      { key: 'module', label: '模块', valueType: 'text' },
      { key: 'time', label: '时间', valueType: 'text' },
    ],
    defaultFields: ['level', 'user', 'action', 'module', 'time'],
  },
  {
    sourceKey: 'message.recent',
    title: '系统消息通知',
    icon: 'mdi-bell-outline',
    color: 'primary',
    fields: [
      { key: 'title', label: '标题', valueType: 'text' },
      { key: 'content', label: '内容', valueType: 'text' },
      { key: 'time', label: '时间', valueType: 'text' },
      { key: 'read', label: '状态', valueType: 'status' },
    ],
    defaultFields: ['title', 'content', 'time', 'read'],
  },
]

const MODULES_DEFINITION = [
  {
    moduleType: 'builtin.node_overview',
    source: 'node_manager',
    component: 'custom',
    entryFile: 'node_manager/NodeOverview',
    dataSourceKey: 'dashboard.overview',
    presentation: {
      title: '节点总览',
      description: '节点总数、在线状态和健康环形图。',
      icon: 'mdi-dns-outline',
      color: 'primary',
      category: 'node',
      defaultDisplayMode: 'custom',
      density: 'comfortable',
    },
    displayModes: [{ mode: 'custom', label: '自定义', icon: 'mdi-view-dashboard-outline' }],
    layoutConstraints: { minW: 4, maxW: 8, minH: 3, maxH: 5, defaultW: 6, defaultH: 4 },
  },
  {
    moduleType: 'builtin.quick_stats',
    source: 'node_manager',
    component: 'custom',
    entryFile: 'node_manager/QuickStats',
    dataSourceKey: 'dashboard.quick_stats',
    presentation: {
      title: '关注项',
      description: '未读消息、终端会话、启用集群任务与网站监控异常概览。',
      icon: 'mdi-flash-outline',
      color: 'primary',
      category: 'operations',
      defaultDisplayMode: 'custom',
      density: 'comfortable',
    },
    displayModes: [{ mode: 'custom', label: '自定义', icon: 'mdi-view-dashboard-outline' }],
    layoutConstraints: { minW: 4, maxW: 8, minH: 3, maxH: 6, defaultW: 6, defaultH: 4 },
  },
  {
    moduleType: 'builtin.statistics',
    source: 'builtin',
    component: 'metadata',
    dataSourceKey: 'dashboard.statistics',
    presentation: {
      title: '平台趋势',
      description: '最近 API 调用与告警趋势曲线。',
      icon: 'mdi-chart-line',
      color: 'info',
      category: 'system',
      defaultDisplayMode: 'chart',
      density: 'comfortable',
    },
    displayModes: [{ mode: 'chart', label: '折线图', icon: 'mdi-chart-line' }],
    layoutConstraints: { minW: 6, maxW: 12, minH: 4, maxH: 8, defaultW: 8, defaultH: 5 },
  },
  {
    moduleType: 'builtin.arch_distribution',
    source: 'node_manager',
    component: 'custom',
    entryFile: 'system/DistributionChart',
    dataSourceKey: 'dashboard.arch_distribution',
    presentation: {
      title: '架构分布',
      description: '纳管节点的 CPU 架构分布占比。',
      icon: 'mdi-chip',
      color: 'primary',
      category: 'system',
      defaultDisplayMode: 'custom',
      density: 'comfortable',
    },
    displayModes: [{ mode: 'custom', label: '分布图', icon: 'mdi-chart-donut' }],
    layoutConstraints: { minW: 4, maxW: 8, minH: 3, maxH: 6, defaultW: 4, defaultH: 5 },
  },
  {
    moduleType: 'builtin.node_list',
    source: 'node_manager',
    component: 'custom',
    entryFile: 'node_manager/NodeList',
    dataSourceKey: 'node.summary',
    presentation: {
      title: '节点健康列表',
      description: '节点在线状态、资源占用、分组与快捷终端入口。',
      icon: 'mdi-server-network',
      color: 'primary',
      category: 'node',
      defaultDisplayMode: 'custom',
      density: 'comfortable',
    },
    displayModes: [{ mode: 'custom', label: '列表', icon: 'mdi-format-list-bulleted' }],
    layoutConstraints: { minW: 5, maxW: 12, minH: 4, maxH: 8, defaultW: 7, defaultH: 5 },
  },
  {
    moduleType: 'builtin.recent_tasks',
    source: 'builtin',
    component: 'metadata',
    dataSourceKey: 'dashboard.tasks',
    presentation: {
      title: '最近任务状态',
      description: '展示定时集群任务与集群命令的最近执行进度、结果与耗时。',
      icon: 'mdi-clipboard-list-outline',
      color: 'primary',
      category: 'system',
      defaultDisplayMode: 'list',
      density: 'comfortable',
    },
    displayModes: [{ mode: 'list', label: '列表', icon: 'mdi-format-list-bulleted' }],
    layoutConstraints: { minW: 4, maxW: 12, minH: 3, maxH: 8, defaultW: 5, defaultH: 5 },
  },
  {
    moduleType: 'builtin.recent_events',
    source: 'audit',
    component: 'metadata',
    dataSourceKey: 'dashboard.recent_events',
    presentation: {
      title: '最近操作审计',
      description: '最近的关键后台操作与访问审计流水。',
      icon: 'mdi-shield-check-outline',
      color: 'primary',
      category: 'audit',
      defaultDisplayMode: 'list',
      density: 'comfortable',
    },
    displayModes: [{ mode: 'list', label: '列表', icon: 'mdi-format-list-bulleted' }],
    layoutConstraints: { minW: 4, maxW: 12, minH: 3, maxH: 7, defaultW: 6, defaultH: 4 },
  },
  {
    moduleType: 'builtin.quick_shortcuts',
    source: 'builtin',
    component: 'custom',
    entryFile: 'system/QuickShortcuts',
    dataSourceKey: 'dashboard.quick_shortcuts',
    presentation: {
      title: '快捷入口',
      description: '终端工作台、集群执行、文件分发与运维捷径。',
      icon: 'mdi-apps',
      color: 'primary',
      category: 'system',
      defaultDisplayMode: 'custom',
      density: 'comfortable',
    },
    displayModes: [{ mode: 'custom', label: '网格', icon: 'mdi-view-grid-outline' }],
    layoutConstraints: { minW: 4, maxW: 12, minH: 3, maxH: 6, defaultW: 6, defaultH: 3 },
  },
  {
    moduleType: 'builtin.messages',
    source: 'message',
    component: 'custom',
    entryFile: 'message/MessageNotifications',
    dataSourceKey: 'message.recent',
    presentation: {
      title: '系统消息通知',
      description: '最新系统通知、告警推送与未读状态。',
      icon: 'mdi-bell-outline',
      color: 'primary',
      category: 'operations',
      defaultDisplayMode: 'custom',
      density: 'comfortable',
    },
    displayModes: [{ mode: 'custom', label: '列表', icon: 'mdi-format-list-bulleted' }],
    layoutConstraints: { minW: 4, maxW: 8, minH: 3, maxH: 6, defaultW: 6, defaultH: 4 },
  },
]

const DEFAULT_LAYOUT = {
  version: 1,
  grid: { columns: 12, rowHeight: 72, gap: 10 },
  modules: [
    { id: 'm-1', moduleType: 'builtin.node_overview', x: 0, y: 0, w: 6, h: 4, displayMode: 'custom', displayConfig: { title: '节点总览', icon: 'mdi-dns-outline', color: 'primary' }, dataConfig: {}, hidden: false },
    { id: 'm-2', moduleType: 'builtin.quick_stats', x: 6, y: 0, w: 6, h: 4, displayMode: 'custom', displayConfig: { title: '关注项', icon: 'mdi-flash-outline', color: 'primary' }, dataConfig: {}, hidden: false },
    { id: 'm-3', moduleType: 'builtin.statistics', x: 0, y: 4, w: 8, h: 5, displayMode: 'chart', displayConfig: { title: '平台趋势', icon: 'mdi-chart-line', color: 'info' }, dataConfig: {}, hidden: false },
    { id: 'm-4', moduleType: 'builtin.arch_distribution', x: 8, y: 4, w: 4, h: 5, displayMode: 'custom', displayConfig: { title: '架构分布', icon: 'mdi-chip', color: 'primary' }, dataConfig: {}, hidden: false },
    { id: 'm-5', moduleType: 'builtin.node_list', x: 0, y: 9, w: 7, h: 5, displayMode: 'custom', displayConfig: { title: '节点健康列表', icon: 'mdi-server-network', color: 'primary' }, dataConfig: {}, hidden: false },
    { id: 'm-6', moduleType: 'builtin.recent_tasks', x: 7, y: 9, w: 5, h: 5, displayMode: 'list', displayConfig: { title: '最近任务状态', icon: 'mdi-clipboard-list-outline', color: 'primary' }, dataConfig: {}, hidden: false },
    { id: 'm-7', moduleType: 'builtin.recent_events', x: 0, y: 14, w: 6, h: 4, displayMode: 'list', displayConfig: { title: '最近操作审计', icon: 'mdi-shield-check-outline', color: 'primary' }, dataConfig: {}, hidden: false },
    { id: 'm-8', moduleType: 'builtin.messages', x: 6, y: 14, w: 6, h: 4, displayMode: 'custom', displayConfig: { title: '系统消息通知', icon: 'mdi-bell-outline', color: 'primary' }, dataConfig: {}, hidden: false },
  ],
}

const MODULE_DATA = {
  'm-1': {
    summary: { total: 16, online: 16, offline: 0, warning: 0, healthRate: 100 },
    items: [],
  },
  'm-2': {
    summary: {
      active_alarms: 1,
      web_down_count: 0,
      unread_messages: 3,
      enabled_group_tasks: 12,
      terminal_sessions_today: 18,
      group_task_runs_today: 46,
    },
    items: [
      { id: 101, node_name: 'core-db-02', message: '磁盘空间使用率超过 85% 阈值', level: 2, update_time: '2026-11-08T00:45:00Z' },
    ],
  },
  'm-3': {
    summary: {
      API_Speed: {
        '00:10': 142,
        '00:20': 186,
        '00:30': 164,
        '00:40': 238,
        '00:50': 210,
        '01:00': 276,
        '01:10': 254,
      },
      alarm_trend: {
        '00:10': 0,
        '00:20': 1,
        '00:30': 0,
        '00:40': 2,
        '00:50': 1,
        '01:00': 0,
        '01:10': 1,
      },
    },
    items: [],
  },
  'm-4': {
    summary: { total: 16, categories: 2 },
    items: [
      { name: 'x86_64', count: 11 },
      { name: 'LoongArch64', count: 5 },
    ],
  },
  'm-5': {
    summary: { total: 4, online: 3, offline: 1, warning: 1 },
    items: [
      { uuid: 'n-1', name: 'prod-k8s-master-01', auth_ip: '10.0.10.11', online: true, warning: null },
      { uuid: 'n-2', name: 'loongarch-compute-01', auth_ip: '10.0.20.15', online: true, warning: null },
      { uuid: 'n-3', name: 'core-db-02', auth_ip: '10.0.10.22', online: true, warning: 'Warning' },
      { uuid: 'n-4', name: 'edge-gateway-04', auth_ip: '172.16.4.18', online: false, warning: null },
    ],
  },
  'm-6': {
    summary: { total: 3, running: 1, failed: 0 },
    items: [
      { id: 't-1', name: '全集群安全基线巡检', source: 'group_task', source_label: '定时任务', target: { group_id: 1, group_name: '核心生产集群' }, status: 'completed', status_label: '已完成', progress_text: '12/12', duration_ms: 3420, actor: 'system', created_at: '2026-11-08T00:50:00Z' },
      { id: 't-2', name: '同步 Nginx 证书配置', source: 'cluster_command', source_label: '集群命令', target: { group_id: 2, group_name: '边缘接入集群' }, status: 'running', status_label: '运行中', progress_text: '3/4', duration_ms: 1200, actor: 'admin', created_at: '2026-11-08T00:58:00Z' },
      { id: 't-3', name: '清理节点历史容器日志', source: 'group_task', source_label: '定时任务', target: { group_id: 3, group_name: '龙芯算力集群' }, status: 'completed', status_label: '已完成', progress_text: '5/5', duration_ms: 2150, actor: 'system', created_at: '2026-11-08T00:30:00Z' },
    ],
  },
  'm-7': {
    summary: { total: 4 },
    items: [
      { id: 'e-1', node_name: 'core-db-02', type: '磁盘使用率超过 85% 阈值', level: 'Warning', time: '00:58' },
      { id: 'e-2', node_name: 'prod-k8s-master-01', type: '节点 Agent 心跳同步完成', level: 'Info', time: '00:42' },
      { id: 'e-3', node_name: 'loongarch-compute-01', type: 'CPU 负载峰值告警已恢复', level: 'Info', time: '00:15' },
      { id: 'e-4', node_name: 'edge-gateway-04', type: '节点 WebSocket 通道断开重连', level: 'Warning', time: '昨天' },
    ],
  },
  'm-8': {
    summary: { total: 3, unread: 2 },
    items: [
      { id: 1, title: '节点磁盘使用率告警', content: '节点 core-db-02 挂载点 /data 使用率已达 86.5%，请及时扩容或清理。', time: '10 分钟前', read: false, level: 'warning' },
      { id: 2, title: '定时任务执行完成', content: '「全集群安全基线巡检」已在 12 个节点上全部执行成功。', time: '25 分钟前', read: false, level: 'success' },
      { id: 3, title: '系统备份归档通知', content: '每日配置快照已上传至对象存储 S3存储 归档桶。', time: '2 小时前', read: true, level: 'info' },
    ],
  },
}

async function setupDashboardApi(page: Page, moduleData: Record<string, unknown> = MODULE_DATA): Promise<void> {
  let activeConfig = {
    id: 1,
    name: '默认仪表盘',
    isActive: true,
    layout: JSON.parse(JSON.stringify(DEFAULT_LAYOUT)),
  }

  await page.route('**/api/dashboard/configs**', async route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/data')) {
      return route.fulfill(apiData({
        configId: activeConfig.id,
        refreshedAt: '2026-11-08T01:00:00Z',
        modules: moduleData,
      }))
    }
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON() as Record<string, unknown>
      if (body.layout) {
        activeConfig = { ...activeConfig, layout: body.layout as typeof DEFAULT_LAYOUT }
      }
      if (typeof body.name === 'string') {
        activeConfig = { ...activeConfig, name: body.name }
      }
      return route.fulfill(apiData(activeConfig))
    }
    return route.fulfill(apiData({
      configs: [activeConfig],
      activeConfig,
      modules: MODULES_DEFINITION,
      dataSources: DATA_SOURCES,
      defaultLayout: DEFAULT_LAYOUT,
      maxConfigs: 3,
    }))
  })
}

test('平台趋势按真实分钟显示峰值，切换范围不失真', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await loginThroughUi(page, {
    user: { id: 1, userName: 'admin', realName: '系统管理员', email: 'admin@example.test', permissions: ADMIN_PERMISSIONS },
    redirectTo: '/',
  })
  const values = (at: number, fallback: number, peak: number) => Object.fromEntries(
    Array.from({ length: 60 }, (_, i) => [String(i + 1), i === at ? peak : fallback]),
  )
  await setupDashboardApi(page, {
    ...MODULE_DATA,
    'm-3': { summary: {
      API_Speed: { ...values(43, 6, 12) },
      alarm_trend: { ...values(43, 0, 9), '58': 3 },
      latest_bucket_start_ms: Date.parse('2027-01-01T05:00:00Z'),
    }, items: [] },
  })
  await page.goto('/')
  const summary = page.locator('.metadata-statistics__summary')
  await expect(summary).toContainText('本分钟请求: 6')
  await expect(summary).toContainText('告警节点峰值: 9')
  const range = page.getByLabel('平台趋势时间范围')
  await range.selectOption('30')
  await expect(summary).toContainText('告警节点峰值: 9')
  await range.selectOption('15')
  await expect(summary).toContainText('告警节点峰值: 3')
  await range.selectOption('60')
  await expect(summary).toContainText('告警节点峰值: 9')
  await page.locator('.metadata-statistics').screenshot({ path: test.info().outputPath('platform-trend.png') })
})

test('拖动卡片跟随指针，邻卡平滑让位，松手后可一次撤销', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await loginThroughUi(page, {
    user: { id: 1, userName: 'admin', realName: '系统管理员', email: 'admin@example.test', permissions: ADMIN_PERMISSIONS },
    redirectTo: '/',
  })
  await setupDashboardApi(page)
  await page.goto('/')
  await page.getByRole('button', { name: '编辑布局' }).click()
  const first = page.locator('[data-flip-id="m-1"]')
  const second = page.locator('[data-flip-id="m-2"]')
  const handle = first.getByRole('button', { name: '移动模块' })
  await handle.hover()
  const start = (await first.boundingBox())!
  const target = (await second.boundingBox())!
  const grip = (await handle.boundingBox())!
  const x = grip.x + grip.width / 2
  const y = grip.y + grip.height / 2
  await page.mouse.down()
  await page.mouse.move(x + 24, y)
  expect(Math.abs((await first.boundingBox())!.x - start.x - 24)).toBeLessThan(8)
  await page.mouse.move(x + target.x - start.x, y)
  await expect(second).toHaveCSS('grid-column-start', '1')
  const moving = (await second.boundingBox())!
  expect(moving.x).toBeGreaterThan(start.x + 1)
  await page.mouse.up()
  await expect.poll(async () => (await second.boundingBox())!.x).toBeCloseTo(start.x, 0)
  await expect.poll(async () => (await first.boundingBox())!.x).toBeCloseTo(target.x, 0)
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await first.boundingBox())!.x).toBeCloseTo(start.x, 0)
  await expect.poll(async () => (await second.boundingBox())!.x).toBeCloseTo(target.x, 0)
  await expect(page.locator('.dashboard-toolbar__save-btn')).toBeDisabled()

  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 24, y + 15)
  await page.mouse.wheel(0, 180)
  await expect.poll(async () => (await second.boundingBox())!.y).toBeLessThan(target.y - 100)
  expect(Math.abs((await first.boundingBox())!.y - start.y - 15)).toBeLessThan(8)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(first).toHaveCSS('grid-row-start', '1')
  await expect(first).toHaveCSS('grid-column-start', '1')
  await expect(page.locator('.dashboard-canvas__drop-ghost')).toHaveCount(0)

  const corner = first.locator('.dashboard-module-frame__resize--se')
  await corner.hover()
  const resize = (await corner.boundingBox())!
  await page.mouse.down()
  await page.mouse.move(resize.x - 90, resize.y + 82)
  await page.mouse.up()
  await expect(first).toHaveCSS('grid-row-end', 'span 5')
  await expect.poll(async () => (await first.boundingBox())!.height).toBeCloseTo(start.height + 82, 0)
})

test('触碰画布底部时滚动有界，取消后停止，模块库按推荐尺寸拖入', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 920 })
  await loginThroughUi(page, {
    user: { id: 1, userName: 'admin', realName: '系统管理员', email: 'admin@example.test', permissions: ADMIN_PERMISSIONS },
    redirectTo: '/',
  })
  await setupDashboardApi(page)
  await page.goto('/')
  await page.getByRole('button', { name: '编辑布局' }).click()
  const canvas = page.locator('.dashboard-canvas')
  const cells = canvas.locator('.dashboard-canvas__cell')
  const grip = cells.first().locator('.dashboard-module-frame__drag')
  await grip.hover()
  const start = (await canvas.boundingBox())!
  const handle = (await grip.boundingBox())!
  await page.mouse.down()
  await page.mouse.move(handle.x + 10, 910, { steps: 6 })
  await expect.poll(async () => (await canvas.boundingBox())!.y).toBeLessThan(start.y - 100)
  await page.waitForTimeout(450)
  expect((await canvas.boundingBox())!.y).toBeGreaterThan(-start.height + 700)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  const stop = (await canvas.boundingBox())!.y
  await page.waitForTimeout(300)
  expect((await canvas.boundingBox())!.y).toBeCloseTo(stop, 0)

  await page.getByRole('button', { name: '模块库' }).click()
  const source = page.locator('.dashboard-library__item').first()
  const size = await source.locator('.dashboard-library__size-badge').innerText()
  const [w, h] = size.split('×').map(Number)
  await source.hover()
  await page.mouse.down()
  await page.mouse.move(530, 430)
  await expect(page.locator('.custom-dashboard__panel-scrim')).toHaveCount(0)
  const floating = page.locator('.library-drag-preview')
  await expect(floating).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(floating).toHaveCount(0)
  await expect(cells).toHaveCount(8)
  await source.hover()
  await page.mouse.down()
  await page.mouse.move(490, 410, { steps: 5 })
  await expect(floating).toBeVisible()
  await expect(canvas.locator('.dashboard-canvas__ghost-badge')).toHaveText(`${w} × ${h}`)
  await page.mouse.up()
  await expect(floating).toHaveCount(0)
  await expect(cells).toHaveCount(9)
  await expect(cells.last()).toHaveCSS('grid-column-end', `span ${w}`)
  await expect(cells.last()).toHaveCSS('grid-row-end', `span ${h}`)
  const discard = page.getByRole('button', { name: '放弃更改' })
  await discard.click()
  await page.locator('.server-confirm-dialog__cancel').click()
  await expect(cells).toHaveCount(9)
  await discard.click()
  await page.locator('.server-confirm-dialog__confirm').click()
  await expect(cells).toHaveCount(8)
})

test('手机单列排序可保存，桌面卡片坐标保持不变', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await loginThroughUi(page, {
    user: { id: 1, userName: 'admin', realName: '系统管理员', email: 'admin@example.test', permissions: ADMIN_PERMISSIONS },
    redirectTo: '/',
  })
  await setupDashboardApi(page)
  await page.goto('/')
  const edit = page.getByRole('button', { name: '编辑布局' })
  await edit.click()
  const cells = page.locator('.dashboard-canvas__cell')
  const handle = cells.first().locator('.dashboard-module-frame__drag')
  await handle.hover()
  const start = (await handle.boundingBox())!
  await page.mouse.down()
  await page.mouse.move(start.x + 10, start.y + 350, { steps: 10 })
  await page.mouse.up()
  await expect(cells.first()).toHaveAttribute('data-flip-id', 'm-2')
  await page.locator('.dashboard-toolbar__save-btn').click()
  await expect(edit).toBeVisible()
  await page.reload()
  await expect(cells.first()).toHaveAttribute('data-flip-id', 'm-2')
  await page.setViewportSize({ width: 1440, height: 920 })
  await expect(cells.first()).toHaveCSS('grid-column-start', '7')
  await expect(cells.nth(1)).toHaveCSS('grid-column-start', '1')
})

test('新版 1Panel/TrueNAS/iKuai 风格仪表盘在浅色、深色及移动端下正常渲染与交互', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))

  await page.setViewportSize({ width: 1440, height: 1180 })
  await loginThroughUi(page, {
    user: {
      id: 1,
      userName: 'admin',
      realName: '系统管理员',
      email: 'admin@example.test',
      permissions: ADMIN_PERMISSIONS,
    },
    redirectTo: '/',
  })
  await setupDashboardApi(page)
  await page.goto('/')

  await expect(page.locator('.dashboard-toolbar__title')).toBeVisible()
  await expect(page.locator('.dashboard-module-frame')).toHaveCount(8)
  await expect(page.getByText('集群运行正常')).toBeVisible()
  await expect(page.getByText('prod-k8s-master-01').first()).toBeVisible()
  await expect(page.getByText('全集群安全基线巡检', { exact: true })).toBeVisible()
  await expect(page.getByText('LoongArch64')).toBeVisible()

  await page.waitForTimeout(500)
  await page.screenshot({
    path: test.info().outputPath('dashboard-light-desktop.png'),
    fullPage: true,
  })

  // 切换到深色模式检查视觉与布局
  const themeToggle = page.locator('header button').filter({ has: page.locator('.mdi-weather-sunny, .mdi-weather-night, .mdi-white-balance-sunny, .mdi-theme-light-dark') }).first()
  if (await themeToggle.count() > 0) {
    await themeToggle.click()
  }
  await page.mouse.move(16, 16)
  await page.waitForTimeout(500)
  await page.screenshot({
    path: test.info().outputPath('dashboard-dark-desktop.png'),
    fullPage: true,
  })

  // 进入编辑布局并打开模块库抽屉验证「已添加」与推荐尺寸徽标
  await page.getByRole('button', { name: '编辑布局' }).click()
  await page.getByRole('button', { name: '模块库' }).click()
  await page.mouse.move(16, 16)
  await expect(page.locator('.dashboard-library')).toBeVisible()
  await expect(page.locator('.dashboard-library__used-badge').first()).toBeVisible()
  await page.waitForTimeout(450)
  await page.screenshot({
    path: test.info().outputPath('dashboard-library-drawer.png'),
  })

  // 关闭抽屉、退出编辑并在移动端视口检查自适应
  await page.getByRole('button', { name: '关闭模块库' }).click()
  await page.getByRole('button', { name: '查看模式' }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(400)
  await expect(page.locator('.dashboard-module-frame').first()).toBeVisible()
  await page.screenshot({
    path: test.info().outputPath('dashboard-mobile.png'),
    fullPage: true,
  })

  expect(pageErrors).toEqual([])
})

test('受限权限普通用户访问仪表盘时仅展示授权模块且布局自动紧凑排列', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))

  await page.setViewportSize({ width: 1440, height: 960 })
  await loginThroughUi(page, {
    user: {
      id: 2,
      userName: 'viewer',
      realName: '只读普通用户',
      email: 'viewer@example.test',
      permissions: ['node.view', 'node.view_all', 'node.telemetry.read', 'node.process.read'],
    },
    redirectTo: '/',
  })

  const limitedModules = MODULES_DEFINITION.filter(m =>
    ['builtin.node_overview', 'builtin.node_list', 'builtin.messages'].includes(m.moduleType),
  )
  const limitedLayout = {
    version: 1,
    grid: { columns: 12, rowHeight: 72, gap: 10 },
    modules: [
      { id: 'm-1', moduleType: 'builtin.node_overview', x: 0, y: 0, w: 6, h: 4, displayMode: 'custom', displayConfig: {}, dataConfig: {}, hidden: false },
      { id: 'm-8', moduleType: 'builtin.messages', x: 6, y: 0, w: 6, h: 4, displayMode: 'custom', displayConfig: {}, dataConfig: {}, hidden: false },
      { id: 'm-5', moduleType: 'builtin.node_list', x: 0, y: 4, w: 12, h: 5, displayMode: 'custom', displayConfig: {}, dataConfig: {}, hidden: false },
    ],
  }

  await page.route('**/api/dashboard/configs**', async route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/data')) {
      return route.fulfill(apiData({
        configId: 2,
        refreshedAt: '2026-11-08T01:00:00Z',
        modules: {
          'm-1': MODULE_DATA['m-1'],
          'm-5': MODULE_DATA['m-5'],
          'm-8': MODULE_DATA['m-8'],
        },
      }))
    }
    return route.fulfill(apiData({
      configs: [{ id: 2, name: '默认仪表盘', isActive: true, layout: limitedLayout }],
      activeConfig: { id: 2, name: '默认仪表盘', isActive: true, layout: limitedLayout },
      modules: limitedModules,
      dataSources: DATA_SOURCES,
      defaultLayout: limitedLayout,
      maxConfigs: 3,
    }))
  })

  await page.goto('/')
  await expect(page.locator('.dashboard-module-frame')).toHaveCount(3)
  await expect(page.getByText('集群运行正常')).toBeVisible()
  await expect(page.getByText('prod-k8s-master-01').first()).toBeVisible()
  expect(pageErrors).toEqual([])
})

test('仪表盘快捷入口与各卡片快捷交互直达正确', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))

  await page.setViewportSize({ width: 1440, height: 1100 })
  await loginThroughUi(page, {
    user: {
      id: 1,
      userName: 'admin',
      realName: '系统管理员',
      email: 'admin@example.test',
      permissions: ADMIN_PERMISSIONS,
    },
    redirectTo: '/',
  })

  const layoutWithShortcuts = {
    version: 1,
    grid: { columns: 12, rowHeight: 72, gap: 10 },
    modules: [
      { id: 'm-1', moduleType: 'builtin.node_overview', x: 0, y: 0, w: 6, h: 4, displayMode: 'custom', displayConfig: { title: '节点总览', icon: 'mdi-dns-outline', color: 'primary' }, dataConfig: {}, hidden: false },
      { id: 'm-2', moduleType: 'builtin.quick_stats', x: 6, y: 0, w: 6, h: 4, displayMode: 'custom', displayConfig: { title: '关注项', icon: 'mdi-flash-outline', color: 'primary' }, dataConfig: {}, hidden: false },
      { id: 'm-quick', moduleType: 'builtin.quick_shortcuts', x: 0, y: 4, w: 6, h: 3, displayMode: 'custom', displayConfig: { title: '快捷入口', icon: 'mdi-apps', color: 'primary' }, dataConfig: {}, hidden: false },
      { id: 'm-5', moduleType: 'builtin.node_list', x: 6, y: 4, w: 6, h: 5, displayMode: 'custom', displayConfig: { title: '节点健康列表', icon: 'mdi-server-network', color: 'primary' }, dataConfig: {}, hidden: false },
    ],
  }

  await page.route('**/api/dashboard/configs**', async route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/data')) {
      return route.fulfill(apiData({
        configId: 3,
        refreshedAt: '2026-11-08T01:00:00Z',
        modules: {
          'm-1': MODULE_DATA['m-1'],
          'm-2': MODULE_DATA['m-2'],
          'm-quick': { summary: {}, items: [] },
          'm-5': MODULE_DATA['m-5'],
        },
      }))
    }
    return route.fulfill(apiData({
      configs: [{ id: 3, name: '快捷运维视图', isActive: true, layout: layoutWithShortcuts }],
      activeConfig: { id: 3, name: '快捷运维视图', isActive: true, layout: layoutWithShortcuts },
      modules: MODULES_DEFINITION,
      dataSources: DATA_SOURCES,
      defaultLayout: layoutWithShortcuts,
      maxConfigs: 3,
    }))
  })

  await page.goto('/')
  await expect(page.locator('.quick-shortcuts__tile')).toHaveCount(9)
  await expect(page.getByText('节点工作台')).toBeVisible()
  await expect(page.getByText('集群执行')).toBeVisible()
  await expect(page.getByText('文件分发')).toBeVisible()

  // 截图包含快捷入口的页面
  await page.waitForTimeout(300)
  await page.screenshot({
    path: test.info().outputPath('dashboard-with-shortcuts.png'),
    fullPage: true,
  })

  // 1. 点击“节点工作台”快捷磁贴直达节点列表
  await page.getByRole('button', { name: /节点工作台/ }).click()
  await expect(page).toHaveURL(/.*\/node_manager\/nodeList/)

  // 2. 返回仪表盘
  await page.goto('/')
  await expect(page.getByText('节点健康列表')).toBeVisible()

  // 3. 点击在线磁贴直达 status:online 过滤
  await page.locator('.overview-kpi--online').click()
  await expect(page).toHaveURL(/.*status:online/)

  expect(pageErrors).toEqual([])
})
