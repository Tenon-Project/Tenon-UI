import { type Page, type WebSocketRoute } from '@playwright/test'

import { apiData } from './auth'

export const INSTALL_NODE_UUID = '0e7d1c2a-3b4f-4c5d-9e6f-708192a3b4c5'
export const INSTALL_NODE_NAME = 'GPU Server'
/** 节点客户端装好并开始上报后，状态页「节点信息」里出现的主机名。 */
export const INSTALL_REPORTED_HOSTNAME = 'gpu-server-installed'
export const INSTALL_STREAM_PATH = '/api/nodes/installs/streams/tasks/sse'
export const INSTALL_STREAM_PURPOSE = 'node_install_tasks'
export const FAILED_INSTALL_TASK_ID = 'install-task-failed'
export const RETRY_INSTALL_TASK_ID = 'install-task-retry'
export const WAITING_SUDO_INSTALL_TASK_ID = 'install-task-waiting-sudo'
export const INSTALL_FAILURE = 'Worker 缺少 paramiko'
export const SUDO_WAITING_HINT = 'SSH 用户 fsj 不是 root 且没有免密 sudo 权限，请输入该用户的 sudo 密码'

export const installOperatorPermissions = ['node.view', 'node.view_all', 'node.edit', 'node.storage.read']
export const installViewerPermissions = ['node.view']

const offlineBaseInfo = {
  node_description: null,
  node_hostname: 'gpu-server',
  node_memory_total: 0,
  node_name: INSTALL_NODE_NAME,
  node_swap_total: 0,
  node_system_boot_time: '',
  node_system_build_version: '',
  node_system_type: '',
  node_system_version: '',
  node_group: '',
  node_group_id: null,
  node_tags: [],
  node_uuid: INSTALL_NODE_UUID,
  node_online: false,
  node_system_info: null,
}

/** 节点客户端上报后概览里的系统信息与最新用量。 */
const reportedSystemInfo = {
  hostname: INSTALL_REPORTED_HOSTNAME,
  system_type: 'Linux',
  system_version: '6.8.0-45-generic',
  system_build_version: '#45-Ubuntu SMP',
  system_boot_time: '2026-12-18T13:40:00+00:00',
  cpu_architecture: 'x86_64',
  memory_total: 135291469824,
  swap_total: 0,
  core_count: 32,
  processor_count: 64,
}

const reportedUsage = {
  cpu_usage: 23,
  cpu_core: [12, 34],
  memory: 8589934592,
  memory_used: 6,
  swap: 0,
  loadavg: { one_minute: 0.5, five_minute: 0.4, fifteen_minute: 0.3 },
  disk_space: [{ device: '/dev/sda1', mount_point: '/', fs_type: 'ext4', total: 493921239187, used: 96213606401 }],
  timestamp: new Date().toISOString(),
}

export function failedInstallTask(): Record<string, unknown> {
  return {
    task_id: FAILED_INSTALL_TASK_ID,
    node_uuid: INSTALL_NODE_UUID,
    node_name: INSTALL_NODE_NAME,
    action: 1,
    status: 4,
    allow_unknown_host: false,
    use_saved_credential: false,
    enable_docker: false,
    auto_elevate_root: true,
    target_host: '192.168.100.10',
    target_arch: '',
    target_os: '',
    error_message: INSTALL_FAILURE,
    started_at: '2026-12-18T13:35:24+00:00',
    finished_at: '2026-12-18T13:35:25+00:00',
    created_at: '2026-12-18T13:35:24+00:00',
    progress: { current: 0, total: 0 },
    logs: [
      { sequence: 1, step: 'queued', level: 'info', message: '安装任务已创建，等待 Worker 执行' },
      { sequence: 2, step: 'failed', level: 'error', message: INSTALL_FAILURE },
    ],
  }
}

export function runningInstallTask(): Record<string, unknown> {
  const startedAt = new Date().toISOString()
  return {
    ...failedInstallTask(),
    task_id: RETRY_INSTALL_TASK_ID,
    status: 2,
    error_message: '',
    started_at: startedAt,
    finished_at: null,
    created_at: startedAt,
    progress: { current: 1, total: 6 },
    logs: [{ sequence: 1, step: 'prepare', level: 'info', message: '安装任务开始' }],
  }
}

/** 安装卡在「等待 sudo 密码」：非 root 用户无免密 sudo，worker 已释放连接等待用户接管。 */
export function waitingSudoInstallTask(): Record<string, unknown> {
  const startedAt = new Date().toISOString()
  return {
    ...failedInstallTask(),
    task_id: WAITING_SUDO_INSTALL_TASK_ID,
    status: 7,
    needs_sudo_password: true,
    error_message: '',
    finished_at: null,
    created_at: startedAt,
    progress: { current: 1, total: 6 },
    logs: [{ sequence: 1, step: 'waiting_sudo_password', level: 'warn', message: SUDO_WAITING_HINT }],
  }
}

export interface InstallApiState {
  latestTask: Record<string, unknown> | null
}

export interface InstallApiCalls {
  listQueries: string[]
  taskDetailIds: string[]
  credentialReads: number
  startPayloads: Array<Record<string, unknown>>
  sudoPayloads: Array<Record<string, unknown>>
}

export interface TicketCall {
  purpose: string
  path: string
}

export interface MockInstallNodeOptions {
  permissions: string[]
  state: InstallApiState
  /** 节点客户端已经上报过：概览带系统信息与最新用量。缺省为尚未上报（接口仍返回 base_info 对象）。 */
  reported?: boolean
  /** 自定义多核心 CPU 遥测，供状态页布局验收。 */
  reportedCpuCores?: number[] | Record<string, number>
  /** 模拟服务端拒绝安装任务流取票（用户没有 node.edit）。 */
  denyInstallStreamTicket?: boolean
}

export interface MockInstallNodeHandles {
  calls: InstallApiCalls
  ticketCalls: TicketCall[]
  /** 概览接口被读取的次数：节点上线后的补读靠它断言。 */
  overviewReads: number
  /** 沿节点控制通道把节点侧的实时帧推给页面。 */
  pushNodeEvent: (action: string, data: unknown) => void
  /** 切换「节点是否已上报」，模拟安装成功后节点客户端开始上报。 */
  setReported: (reported: boolean) => void
}

/**
 * 模拟一台离线节点：控制通道连得上，但节点客户端还没有上报过；
 * 概览按真实接口形状返回 base_info 对象（系统信息为空、没有最新用量）。
 * 安装任务接口保留最近一次任务的可变状态，供重试后的刷新断言。
 */
export async function mockOfflineNode(page: Page, options: MockInstallNodeOptions): Promise<MockInstallNodeHandles> {
  const calls: InstallApiCalls = { listQueries: [], taskDetailIds: [], credentialReads: 0, startPayloads: [], sudoPayloads: [] }
  const ticketCalls: TicketCall[] = []
  let reported = options.reported === true
  let nodeSocket: WebSocketRoute | null = null
  const handles: MockInstallNodeHandles = {
    calls,
    ticketCalls,
    overviewReads: 0,
    pushNodeEvent: (action, data) => {
      if (!nodeSocket) throw new Error('节点控制通道尚未建立')
      nodeSocket.send(JSON.stringify({ action, data }))
    },
    setReported: (value) => {
      reported = value
    },
  }
  const installBase = `/api/nodes/${INSTALL_NODE_UUID}/install`

  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}`, route => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname !== `/api/nodes/${INSTALL_NODE_UUID}`) return route.fallback()
    return route.fulfill(apiData({
      node_uuid: INSTALL_NODE_UUID,
      node_name: INSTALL_NODE_NAME,
      effectivePermissions: options.permissions,
    }))
  })
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/ws-ticket**`, route => route.fulfill(apiData({
    ticket: 'install-status-ticket',
    ws_url: `/ws/node/live/${INSTALL_NODE_UUID}/?ticket=install-status-ticket`,
    expires_in: 30,
  })))
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/overview**`, route => {
    handles.overviewReads += 1
    return route.fulfill(apiData({
      base_info: {
        ...offlineBaseInfo,
        node_online: reported,
        node_system_info: reported ? reportedSystemInfo : null,
      },
      usage: reported ? { ...reportedUsage, cpu_core: options.reportedCpuCores ?? reportedUsage.cpu_core } : null,
    }))
  })
  await page.routeWebSocket(`**/ws/node/live/${INSTALL_NODE_UUID}/**`, (socket) => {
    nodeSocket = socket
  })
  await page.route('**/api/auth/ws-ticket', async route => {
    const body = route.request().postDataJSON() as { purpose?: string; path?: string }
    const call = { purpose: String(body.purpose ?? ''), path: String(body.path ?? '') }
    ticketCalls.push(call)
    if (call.path === INSTALL_STREAM_PATH && options.denyInstallStreamTicket) {
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ status: 0, code: 'PERMISSION_DENIED', message: '权限不足' }),
      })
    }
    return route.fulfill(apiData({ ticket: 'realtime-ticket', expires: 30 }))
  })

  await page.route(`**${installBase}**`, async route => {
    const request = route.request()
    const url = new URL(request.url())
    const suffix = url.pathname.slice(installBase.length)
    if (request.method() === 'GET' && suffix === '/tasks') {
      calls.listQueries.push(url.search)
      const latest = options.state.latestTask
      return route.fulfill(apiData({
        list: latest ? [latest] : [],
        total: latest ? 1 : 0,
        currentPage: 1,
        maxPage: 1,
      }))
    }
    if (request.method() === 'GET' && suffix.startsWith('/tasks/')) {
      const taskId = decodeURIComponent(suffix.slice('/tasks/'.length))
      calls.taskDetailIds.push(taskId)
      if (taskId !== options.state.latestTask?.task_id) {
        return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ status: 0 }) })
      }
      return route.fulfill(apiData(options.state.latestTask))
    }
    if (request.method() === 'GET' && suffix === '/credential') {
      calls.credentialReads += 1
      return route.fulfill(apiData({ exists: false }))
    }
    if (request.method() === 'POST' && suffix === '') {
      calls.startPayloads.push(request.postDataJSON() as Record<string, unknown>)
      options.state.latestTask = runningInstallTask()
      return route.fulfill(apiData({ task_id: RETRY_INSTALL_TASK_ID, sse_path: '', sse_purpose: '' }))
    }
    if (request.method() === 'POST' && suffix.endsWith('/sudo-password')) {
      calls.sudoPayloads.push(request.postDataJSON() as Record<string, unknown>)
      // 提交后任务回到运行中，进度面板按真实契约读回新状态
      options.state.latestTask = runningInstallTask()
      return route.fulfill(apiData({ task_id: RETRY_INSTALL_TASK_ID, status: 2, needs_sudo_password: false }))
    }
    return route.fallback()
  })

  return handles
}
