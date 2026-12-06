/**
 * Docker 工作台的数据整形纯函数。
 *
 * 面板只负责渲染，容器/镜像/网络/卷的派生字段（端口列表、CPU 百分比、
 * 内存占比、状态归类）全部在这里计算，便于直接对整形规则做单元测试。
 * 所有函数对未知输入返回空值或空集合，不抛异常：节点返回的 Docker 载荷
 * 随版本变化，缺失字段应呈现为"未知"而不是让面板崩掉。
 */

/** 容器运行态集合：paused/restarting 仍占用运行资源。 */
export const DOCKER_RUNNING_STATES: ReadonlySet<string> = new Set(['running', 'paused', 'restarting'])

/** 能安全发起 start 的状态。 */
export const DOCKER_STARTABLE_STATES: ReadonlySet<string> = new Set(['exited', 'created'])

/** 端口映射条目（已展平）。 */
export interface DockerPortBinding {
  readonly privatePort: number
  readonly publicPort: number | null
  readonly type: string
  readonly hostIp: string | null
}

/** 容器 CPU / 内存视图。 */
export interface DockerResourceUsage {
  readonly cpuPercent: number | null
  readonly memoryUsage: number | null
  readonly memoryLimit: number | null
  readonly networkRxBytes: number | null
  readonly networkTxBytes: number | null
  readonly pids: number | null
}

/** Docker 原始端口映射：`{"80/tcp": [{"HostIp": "0.0.0.0", "HostPort": "8080"}]}`。 */
export type DockerRawPorts = Record<string, ReadonlyArray<Record<string, unknown>> | null> | null | undefined

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const toFiniteInt = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value)
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? Math.trunc(parsed) : null
  }
  return null
}

/**
 * 展平 Docker 端口映射为标准条目。
 *
 * 未发布到宿主机的端口（`HostPort` 为空）保留 `publicPort: null`，
 * 让界面能区分"只在容器网络内暴露"和"没有声明端口"。
 *
 * 同一端口常被同时绑定到 IPv4 与 IPv6（`0.0.0.0` + `::`），这在
 * `docker ps` 里也只算一条；重复条目会让端口列出现 `8080→80/tcp` 两次，
 * 因此按「宿主端口 + 容器端口 + 协议」去重，保留首个绑定的 hostIp。
 */
export function normalizeDockerPorts(raw: DockerRawPorts): DockerPortBinding[] {
  if (!isRecord(raw)) return []
  const deduped = new Map<string, DockerPortBinding>()
  const push = (binding: DockerPortBinding): void => {
    const key = `${binding.publicPort ?? ''}:${binding.privatePort}/${binding.type}`
    if (!deduped.has(key)) deduped.set(key, binding)
  }
  for (const [key, bindings] of Object.entries(raw)) {
    const [portText, type = 'tcp'] = key.split('/')
    const privatePort = toFiniteInt(portText)
    if (privatePort === null) continue
    // Docker 用 null 表示"仅在容器网络内暴露"；其它非数组值属于畸形载荷，
    // 直接跳过，避免把解析失败当成一种端口状态展示出去。
    if (bindings === null || bindings === undefined) {
      push({ privatePort, publicPort: null, type, hostIp: null })
      continue
    }
    if (!Array.isArray(bindings)) continue
    if (bindings.length === 0) {
      push({ privatePort, publicPort: null, type, hostIp: null })
      continue
    }
    for (const binding of bindings) {
      if (!isRecord(binding)) continue
      const hostIp = typeof binding.HostIp === 'string' && binding.HostIp ? binding.HostIp : null
      push({ privatePort, publicPort: toFiniteInt(binding.HostPort), type, hostIp })
    }
  }
  return [...deduped.values()].sort((left, right) => {
    const leftPort = left.publicPort ?? left.privatePort
    const rightPort = right.publicPort ?? right.privatePort
    return leftPort - rightPort
  })
}

/** 端口条目的展示文案，例如 `8080→80/tcp` 或 `80/tcp`。 */
export function formatDockerPort(binding: DockerPortBinding): string {
  return binding.publicPort === null
    ? `${binding.privatePort}/${binding.type}`
    : `${binding.publicPort}→${binding.privatePort}/${binding.type}`
}

/** 容器是否属于运行态（含 paused/restarting）。 */
export function isDockerRunning(status: string | null | undefined): boolean {
  return DOCKER_RUNNING_STATES.has(String(status ?? ''))
}

/** 容器当前是否可以安全发起 start。 */
export function canStartDockerContainer(status: string | null | undefined): boolean {
  return DOCKER_STARTABLE_STATES.has(String(status ?? ''))
}

/**
 * 判断容器是否处于过渡态（restarting/removing 等）。
 *
 * 过渡态下 Docker 不接受新的启停请求，界面需要禁用按钮而不是发出去再报错。
 */
export function isDockerTransientStatus(status: string | null | undefined): boolean {
  return ['restarting', 'removing', 'paused'].includes(String(status ?? ''))
}

/** 内存使用率百分比；上限缺失或为 0 时返回 null。 */
export function dockerMemoryPercent(usage: number | null, limit: number | null): number | null {
  if (usage === null || limit === null || limit <= 0) return null
  return Math.min(100, Math.round((usage / limit) * 1000) / 10)
}

/** 把批量 stats 结果按容器 ID 索引。 */
export function indexContainerStats(items: unknown): Map<string, DockerResourceUsage> {
  const index = new Map<string, DockerResourceUsage>()
  if (!Array.isArray(items)) return index
  for (const item of items) {
    if (!isRecord(item)) continue
    const id = typeof item.id === 'string' ? item.id : ''
    if (!id) continue
    index.set(id, {
      cpuPercent: typeof item.cpu_percent === 'number' ? item.cpu_percent : null,
      memoryUsage: toFiniteInt(item.memory_usage),
      memoryLimit: toFiniteInt(item.memory_limit),
      networkRxBytes: toFiniteInt(item.network_rx_bytes),
      networkTxBytes: toFiniteInt(item.network_tx_bytes),
      pids: toFiniteInt(item.pids),
    })
  }
  return index
}

/** 资源用量汇总（Docker Desktop 顶部概览条）。 */
export interface DockerResourceSummary {
  readonly runningCount: number
  readonly totalCount: number
  readonly totalCpuPercent: number
  readonly totalMemoryUsage: number
  readonly totalMemoryLimit: number
  readonly sampledCount: number
}

/**
 * 汇总当前页面的容器资源用量。
 *
 * 只累加有采样的容器，`sampledCount` 与 `runningCount` 的差异用来提示
 * "部分容器未取到实时数据"，避免把缺失数据当成 0 展示成"很空闲"。
 */
export function summarizeDockerUsage(
  containers: ReadonlyArray<{ id?: string; status?: string }>,
  stats: ReadonlyMap<string, DockerResourceUsage>,
): DockerResourceSummary {
  let runningCount = 0
  let totalCpuPercent = 0
  let totalMemoryUsage = 0
  let totalMemoryLimit = 0
  let sampledCount = 0
  for (const container of containers) {
    if (!isDockerRunning(container.status)) continue
    runningCount += 1
    const usage = container.id ? stats.get(container.id) : undefined
    if (!usage) continue
    sampledCount += 1
    totalCpuPercent += usage.cpuPercent ?? 0
    totalMemoryUsage += usage.memoryUsage ?? 0
    // 容器通常共享同一个宿主机上限，取最大值避免重复累计。
    totalMemoryLimit = Math.max(totalMemoryLimit, usage.memoryLimit ?? 0)
  }
  return {
    runningCount,
    totalCount: containers.length,
    totalCpuPercent: Math.round(totalCpuPercent * 100) / 100,
    totalMemoryUsage,
    totalMemoryLimit,
    sampledCount,
  }
}

/** 容器名称前缀（Compose 项目的容器以 `<project>-<service>-<index>` 命名）。 */
export function dockerComposeProjectOf(labels: unknown): string | null {
  if (!isRecord(labels)) return null
  const project = labels['com.docker.compose.project']
  return typeof project === 'string' && project ? project : null
}
