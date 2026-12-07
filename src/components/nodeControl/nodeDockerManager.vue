<script setup lang="ts">
/**
 * nodeDockerManager — 节点 Docker 工作台。
 *
 * 交互按 Docker Desktop 的模型组织，核心是让高频操作（启停、看日志、看资源）
 * 一眼可达，而不是把所有操作平铺成图标按钮：
 *
 * - 顶部概览条常驻，显示 Docker 版本、运行中容器数与实时 CPU/内存占用；
 * - 容器表把 CPU/内存/端口/状态放进列里，行内只保留「启停 + 更多」两个入口；
 * - 点行打开详情侧栏，资源、端口、运行信息分组呈现，日志单独抽屉；
 * - 镜像/网络/卷/Compose 的行操作收敛为「主操作 + 更多菜单」。
 *
 * 数据来源分两条：列表与变更结果走 WebSocket 请求-回包（request_id 关联），
 * 资源占用走独立的批量采样请求；两者都在节点离线时停止。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import format from '@/scripts/utils/format'
import message from '@/scripts/utils/message'
import dialogs from '@/scripts/utils/dialogs'
import containerImagesApi from '@/shared/api/container_images'
import nodeDockerApi from '@/shared/api/node_docker'
import { getApiMessage } from '@/scripts/utils/apiMessage'
import CodeEditor from '@/components/editor/CodeEditor.vue'
import NodeOfflineOverlay from '@/components/nodeControl/nodeOfflineOverlay.vue'
import NodePanelState from '@/components/nodeControl/NodePanelState.vue'
import DockerContainerDrawer from '@/components/nodeControl/docker/DockerContainerDrawer.vue'
import DockerLogViewer from '@/components/nodeControl/docker/DockerLogViewer.vue'
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'
import { useDockerSession } from '@/modules/nodes/node-control/composables/useDockerSession'
import { useDockerStatsSampler } from '@/modules/nodes/node-control/composables/useDockerStatsSampler'
import type { NodeControlPort } from '@/modules/nodes/node-control/api/NodeControlClient'
import {
  canStartDockerContainer,
  dockerComposeProjectOf,
  formatDockerPort,
  indexContainerStats,
  isDockerRunning,
  normalizeDockerPorts,
  summarizeDockerUsage,
  type DockerResourceUsage,
} from '@/modules/nodes/node-control/dockerFormat'

const { t } = useI18n()

type DockerPayload = Record<string, unknown>

interface ApiListResponse<T> {
  data?: { list?: T[] }
}

interface DockerInfo extends DockerPayload {
  Name?: string
  Containers?: number
  ContainersRunning?: number
  ContainersStopped?: number
  Images?: number
  ServerVersion?: string
  NCPU?: number
  MemTotal?: number
  OperatingSystem?: string
  Driver?: string
}

interface DockerContainer extends DockerPayload {
  id?: string
  short_id?: string
  name?: string
  image?: string
  status?: string
  labels?: Record<string, unknown> | null
  ports?: Record<string, ReadonlyArray<Record<string, unknown>> | null> | null
  networks?: Record<string, unknown> | null
  created?: string
  started_at?: string
  restart_count?: number | null
  exit_code?: number | null
}

interface DockerImage extends DockerPayload {
  id?: string
  tags?: string[]
  short_id?: string
  size?: number
  architecture?: string
  created?: string
  labels?: Record<string, unknown> | null
}

interface DockerNetwork extends DockerPayload {
  id?: string
  name?: string
  driver?: string
  scope?: string
  containers?: Record<string, unknown>
  container_count?: number
}

interface DockerVolume extends DockerPayload {
  name?: string
  driver?: string
  mountpoint?: string
  scope?: string
  created_at?: string
}

interface ComposeProject extends DockerPayload {
  project?: string
  path?: string
  content?: string
  container_count?: number
  running_count?: number
  updated_at?: number
}

interface RegistryImage extends DockerPayload {
  id?: string | number
  push_reference?: string
  repository?: string
  tag?: string
  architecture?: string
}

interface ImageChoice extends DockerPayload {
  title: string
  value: string
  source: string
  registryImageId?: string | number
  registryRepository?: string
  registryTag?: string
}

interface RegistryAccountOption {
  id: number
  name: string
  registry_url: string
  auth_enabled: boolean
  is_default: boolean
}

interface DockerRestPayload extends DockerPayload {
  request_id?: string
  ok?: boolean
  resource?: string
  operation?: string
  result?: unknown
  data?: unknown
  error?: string
  message?: unknown
}

const props = defineProps<{
  client?: NodeControlPort
  node_uuid: string
  online: boolean
}>()

const tab = ref<string>('containers')
const containerSearch = ref<string>('')
const containerStatusFilter = ref<'all' | 'running' | 'stopped'>('all')
const info = ref<DockerInfo | null>(null)
const containers = ref<DockerContainer[]>([])
const images = ref<DockerImage[]>([])
const networks = ref<DockerNetwork[]>([])
const volumes = ref<DockerVolume[]>([])
const composeProjects = ref<ComposeProject[]>([])
const registryImages = ref<RegistryImage[]>([])
const imageChoicesLoading = ref<boolean>(false)
const configContent = ref<string>('')
const pullingImage = ref<boolean>(false)
const statsByContainer = ref<Map<string, DockerResourceUsage>>(new Map())
const statsError = ref<string>('')

/** 首次加载标记：用于区分"空数据"与"还没拉过"。 */
const initialLoaded = ref<boolean>(false)
const loadError = ref<string>('')
/** 各资源列表的最近一次失败原因；与"确实为空"区分，避免把故障渲染成空态。 */
const listFailures = ref<Record<string, string>>({})

const pullDialog = ref<boolean>(false)
const pullForm = ref<{ repository: string; tag: string; registry_account_id: number | null }>({
  repository: '', tag: 'latest', registry_account_id: null,
})
const pullRegistryAccounts = ref<RegistryAccountOption[]>([])
const pullAccountsLoading = ref<boolean>(false)

const createContainerDialog = ref<boolean>(false)
const containerForm = ref<{ image: string | ImageChoice | null; name: string; command: string; pull_missing: boolean }>({
  image: '', name: '', command: '', pull_missing: true,
})

const composeDialog = ref<boolean>(false)
const composeForm = ref<{ project: string; content: string }>({
  project: '', content: 'services:\n  app:\n    image: nginx:latest\n    ports:\n      - "8080:80"\n',
})

const createNetworkDialog = ref<boolean>(false)
const networkForm = ref<{ name: string; driver: string }>({ name: '', driver: 'bridge' })
const createVolumeDialog = ref<boolean>(false)
const volumeName = ref<string>('')

const execDialog = ref<boolean>(false)
const execTarget = ref<DockerContainer | null>(null)
const execCommand = ref<string>('')
const execOutput = ref<string>('')
const execRunning = ref<boolean>(false)

const detailOpen = ref<boolean>(false)
const detailContainer = ref<DockerContainer | null>(null)

const logsOpen = ref<boolean>(false)
const logsTitle = ref<string>('')
const logsContent = ref<string>('')
const logsLoading = ref<boolean>(false)
const logsError = ref<string>('')
const logsScope = ref<{ resource: 'container' | 'compose'; target: string }>({ resource: 'container', target: '' })

function dispatchDockerRest(payload: Record<string, unknown>): boolean {
  if (!props.node_uuid || !props.online) return false
  const requestId = String(payload.request_id || '')
  const resource = String(payload.resource || '')
  const operation = String(payload.operation || '')
  const { request_id: _rid, resource: _res, operation: _op, ...body } = payload
  void nodeDockerApi.dockerAction(props.node_uuid, resource, operation, body)
    .then((res) => {
      const pending = dockerSession.settle(requestId)
      if (!pending) return
      const envelope = isRecord(res?.data) ? (res.data as DockerRestPayload) : {}
      const outerOk = envelope.ok !== false
      const inner = isRecord(envelope.result) ? (envelope.result as DockerRestPayload) : undefined
      const innerOk = inner ? inner.ok !== false : true
      if (!outerOk || !innerOk) {
        const errPayload = !innerOk && inner ? inner : envelope
        const failure = String(errPayload.error || '') || String(getApiMessage(errPayload, 'node.control.docker.messages.operationFailed'))
        noteFailure(pending.resource, pending.operation, failure)
        message.showError(null, failure)
        return
      }
      const rawResult = inner !== undefined && 'data' in inner
        ? inner.data
        : (envelope.result !== undefined ? envelope.result : envelope.data)
      clearFailure(pending.resource, pending.operation)
      applyResult(pending.resource, pending.operation, rawResult, pending)
    })
    .catch((err: unknown) => {
      const pending = dockerSession.settle(requestId)
      if (!pending) return
      const errData = (err as { response?: { data?: Record<string, unknown> } })?.response?.data
      const failure = String(
        getApiMessage(
          errData || { message: err instanceof Error ? err.message : '' },
          'node.control.docker.messages.operationFailed',
        ),
      )
      noteFailure(pending.resource, pending.operation, failure)
      message.showError(null, failure)
    })
  return true
}

const dockerSession = useDockerSession({
  send: dispatchDockerRest,
  onExpired: (_requestId, request) => {
    message.showError(null, t('node.control.docker.messages.timeout', { action: operationText(request.operation) }))
  },
})

/** 容器列表在等回包（区别于其他资源的后台请求）。 */
const containersLoading = computed(() => dockerSession.busyFor('container', 'list'))

// 列宽按工作台面板的可用宽度核算：节点工作台内面板约 810px（侧边导航已占位），
// 加上左侧选择列共 8 列。弹性列必须同时声明 minWidth 与 maxWidth —— 只给
// minWidth 时 Vuetify 会把多余宽度按比例摊给它们，表格被撑出容器、把「操作」
// 列推出可视区，高频的启停按钮就藏进了横向滚动。
const containerHeaders = computed(() => [
  { title: t('node.control.docker.fields.name'), key: 'name', minWidth: 120, maxWidth: 160 },
  { title: t('node.control.docker.fields.status'), key: 'status', width: 84 },
  { title: t('node.control.docker.fields.image'), key: 'image', minWidth: 110, maxWidth: 160 },
  { title: t('node.control.docker.fields.ports'), key: 'ports', minWidth: 88, maxWidth: 120, sortable: false },
  { title: 'CPU', key: 'cpu', width: 60, align: 'end' as const, sortable: false },
  { title: t('node.control.docker.fields.memory'), key: 'memory', width: 78, align: 'end' as const, sortable: false },
  { title: t('node.control.docker.fields.actions'), key: 'actions', width: 72, align: 'end' as const, sortable: false },
])

const imageHeaders = computed(() => [
  { title: t('node.control.docker.fields.image'), key: 'tags', minWidth: 170 },
  { title: 'ID', key: 'short_id', width: 128 },
  { title: t('node.control.docker.fields.size'), key: 'size', width: 90, align: 'end' as const },
  { title: t('node.control.docker.fields.architecture'), key: 'architecture', width: 84 },
  { title: t('node.control.docker.fields.createdAt'), key: 'created', width: 148 },
  { title: t('node.control.docker.fields.actions'), key: 'actions', width: 64, align: 'end' as const, sortable: false },
])

const networkHeaders = computed(() => [
  { title: t('node.control.docker.fields.name'), key: 'name', minWidth: 160 },
  { title: t('node.control.docker.fields.driver'), key: 'driver', width: 96 },
  { title: t('node.control.docker.fields.scope'), key: 'scope', width: 88 },
  { title: t('node.control.docker.fields.containerCount'), key: 'container_count', width: 88, align: 'end' as const },
  { title: t('node.control.docker.fields.actions'), key: 'actions', width: 64, align: 'end' as const, sortable: false },
])

const volumeHeaders = computed(() => [
  { title: t('node.control.docker.fields.name'), key: 'name', minWidth: 140 },
  { title: t('node.control.docker.fields.driver'), key: 'driver', width: 96 },
  { title: t('node.control.docker.fields.mountpoint'), key: 'mountpoint', minWidth: 200 },
  { title: t('node.control.docker.fields.actions'), key: 'actions', width: 64, align: 'end' as const, sortable: false },
])

const composeHeaders = computed(() => [
  { title: t('node.control.docker.fields.project'), key: 'project', minWidth: 150 },
  { title: t('node.control.docker.fields.container'), key: 'container_count', width: 84, align: 'end' as const },
  { title: t('node.control.docker.fields.runningCount'), key: 'running_count', width: 84, align: 'end' as const },
  { title: t('node.control.docker.fields.updatedAt'), key: 'updated_at', width: 150 },
  { title: t('node.control.docker.fields.actions'), key: 'actions', width: 80, align: 'end' as const, sortable: false },
])

const statusFilterOptions = computed(() => [
  { title: t('node.control.docker.filters.all'), value: 'all' },
  { title: t('node.control.docker.filters.running'), value: 'running' },
  { title: t('node.control.docker.filters.stopped'), value: 'stopped' },
])

/** 按状态筛选后的容器列表，搜索交给 v-data-table。 */
const filteredContainers = computed(() => {
  if (containerStatusFilter.value === 'all') return containers.value
  const wantRunning = containerStatusFilter.value === 'running'
  return containers.value.filter((item) => isDockerRunning(item.status) === wantRunning)
})

/** 概览条汇总。 */
const usageSummary = computed(() => summarizeDockerUsage(containers.value, statsByContainer.value))

/** 概览条 CPU 文案：与 Docker Desktop 一致，同时给出可用核数。 */
const cpuSummaryText = computed(() => {
  const cpuPercent = usageSummary.value.totalCpuPercent.toFixed(2)
  const cores = info.value?.NCPU
  return cores
    ? t('node.control.docker.summary.cpuWithCores', { percent: cpuPercent, cores })
    : `${cpuPercent}%`
})

const memorySummaryText = computed(() => {
  const { totalMemoryUsage, totalMemoryLimit } = usageSummary.value
  if (!totalMemoryLimit) return format.formatBytes(totalMemoryUsage)
  return `${format.formatBytes(totalMemoryUsage)} / ${format.formatBytes(totalMemoryLimit)}`
})

/** 部分容器未取到实时数据时的提示。 */
const statsPartial = computed(() => (
  usageSummary.value.runningCount > usageSummary.value.sampledCount
))

const imageOptions = computed(() => {
  const options: ImageChoice[] = []
  images.value.forEach((image) => {
    const tags = image.tags?.length ? image.tags : [image.id]
    tags.forEach((tag) => {
      if (!tag) return
      options.push({ title: tag, value: tag, source: t('node.control.docker.sources.nodeHost') })
    })
  })
  registryImages.value.forEach((image) => {
    const value = image.push_reference || `${image.repository}:${image.tag}`
    options.push({
      title: value,
      value,
      source: t('node.control.docker.sources.backendRegistry', { architecture: image.architecture || '' }).trim(),
      registryImageId: image.id, registryRepository: image.repository, registryTag: image.tag,
    })
  })
  const seen = new Set<string>()
  return options.filter((item) => {
    if (!item.value || seen.has(item.value)) return false
    seen.add(item.value)
    return true
  })
})

function isRecord(value: unknown): value is DockerPayload {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function objectKeys(value: unknown): string[] {
  return isRecord(value) ? Object.keys(value) : []
}

/** 操作名到文案。 */
function operationText(operation: string): string {
  const key = `node.control.docker.operations.${operation}`
  const text = t(key)
  return text === key ? operation : text
}

/** 状态色：表内与侧栏共用同一映射。 */
function statusColor(status?: string): string {
  if (status === 'running') return 'success'
  if (status === 'paused') return 'warning'
  if (status === 'exited') return 'grey'
  if (status === 'restarting') return 'info'
  return 'primary'
}

function extraImageTags(image: DockerImage): string {
  return Array.isArray(image.tags) && image.tags.length > 1 ? image.tags.slice(1).join(', ') : ''
}

function composeUpdatedAt(project: ComposeProject): string {
  return project.updated_at ? format.formatTimestampToStr(project.updated_at * 1000) : '-'
}

function imageCreatedAt(image: DockerImage): string {
  if (!image.created) return '-'
  const parsed = Date.parse(image.created)
  return Number.isNaN(parsed) ? image.created : format.formatTimestampToStr(parsed)
}

/** 容器端口列：最多展示两个，其余折叠为计数。 */
function containerPorts(container: DockerContainer): string[] {
  return normalizeDockerPorts(container.ports).map(formatDockerPort)
}

/** 容器所属 Compose 项目（用于分组提示）。 */
function composeProjectOf(container: DockerContainer): string | null {
  return dockerComposeProjectOf(container.labels)
}

function usageOf(container: DockerContainer): DockerResourceUsage | undefined {
  return container.id ? statsByContainer.value.get(container.id) : undefined
}

function cpuText(container: DockerContainer): string {
  const usage = usageOf(container)
  if (!usage || usage.cpuPercent === null) return isDockerRunning(container.status) ? '…' : '—'
  return `${usage.cpuPercent.toFixed(2)}%`
}

function memoryText(container: DockerContainer): string {
  const usage = usageOf(container)
  if (!usage || usage.memoryUsage === null) return isDockerRunning(container.status) ? '…' : '—'
  return format.formatBytes(usage.memoryUsage)
}

/**
 * 表格行点击：打开容器详情。
 *
 * 选中列与操作列都已 `@click.stop`，只有点在有内容的单元格上才会走到这里；
 * `return-object=false` 时 Vuetify 回传的是 item-value（容器 id），
 * 因此要按 id 回查真实对象，否则侧栏拿到的是字符串。
 */
function onRowClick(_event: unknown, context: { item: unknown }): void {
  const raw = context.item
  const container = typeof raw === 'string'
    ? containers.value.find((item) => item.id === raw)
    : raw as DockerContainer | undefined
  if (container) openDetail(container)
}

/** 详情侧栏的资源用量。 */
const detailUsage = computed(() => (
  detailContainer.value ? usageOf(detailContainer.value) ?? null : null
))

const detailBusy = computed(() => (
  detailContainer.value ? dockerSession.busyFor('container') : false
))

/** 容器详情是否需要同步刷新（侧栏里改过状态后跟着更新）。 */
function syncDetailFromList(): void {
  const current = detailContainer.value
  if (!current?.id) return
  const updated = containers.value.find((item) => item.id === current.id)
  detailContainer.value = updated ?? null
  if (!updated) detailOpen.value = false
}

/** 记录一次请求失败并收起对应面板的进行中标记。 */
function noteFailure(resource: string, operation: string, failure: string): void {
  if (resource === 'container') {
    if (operation === 'stats') statsBusy.value = false
    if (operation === 'logs') logsLoading.value = false
    if (operation === 'exec') execRunning.value = false
  }
  if (resource === 'image' && operation === 'pull') pullingImage.value = false
  if (operation === 'list') {
    listFailures.value = { ...listFailures.value, [resource]: failure }
  }
}

/** 对应资源重新拉取成功后清掉失败标记。 */
function clearFailure(resource: string, operation: string): void {
  if (operation !== 'list') return
  if (!(resource in listFailures.value)) return
  const next = { ...listFailures.value }
  delete next[resource]
  listFailures.value = next
}

function extractArrayField<T>(data: unknown, field: string): T[] {
  if (Array.isArray(data)) return data as T[]
  if (isRecord(data) && Array.isArray(data[field])) return data[field] as T[]
  if (isRecord(data) && Array.isArray(data.items)) return data.items as T[]
  return []
}

function applyResult(
  resource: string,
  operation: string,
  data: unknown,
  pending: { resource: string; operation: string; refresh: boolean },
): void {
  if (resource === 'container' && operation === 'list') {
    containers.value = extractArrayField<DockerContainer>(data, 'containers')
    initialLoaded.value = true
    syncDetailFromList()
    // 列表一到就补一次资源采样：否则表格的 CPU/内存列要等到下一个
    // 采样周期才有数字，首屏看起来像"读不到数据"。
    if (statsByContainer.value.size === 0) sampleUsage()
    return
  }
  if (resource === 'container' && operation === 'stats') {
    const result = isRecord(data) ? data : {}
    statsByContainer.value = indexContainerStats(result.items)
    statsError.value = ''
    statsBusy.value = false
    return
  }
  if (resource === 'container' && operation === 'logs') {
    logsContent.value = typeof data === 'string' ? data : String((isRecord(data) ? data.stdout : '') || '')
    logsError.value = ''
    logsLoading.value = false
    return
  }
  if (resource === 'container' && operation === 'exec') {
    const result = isRecord(data) ? data : {}
    execOutput.value = String(result.output || '')
    execRunning.value = false
    return
  }
  if (resource === 'image' && operation === 'list') {
    images.value = extractArrayField<DockerImage>(data, 'images')
    return
  }
  if (resource === 'image' && operation === 'pull') {
    pullingImage.value = false
    images.value = []
    message.showSuccess(null, t('node.control.docker.messages.pullCompleted'))
    refreshImages()
    return
  }
  if (resource === 'network' && operation === 'list') {
    networks.value = extractArrayField<DockerNetwork>(data, 'networks').map((item) => ({
      ...item, container_count: objectKeys(item.containers).length,
    }))
    return
  }
  if (resource === 'volume' && operation === 'list') {
    volumes.value = extractArrayField<DockerVolume>(data, 'volumes')
    return
  }
  if (resource === 'compose' && operation === 'list') {
    composeProjects.value = extractArrayField<ComposeProject>(data, 'projects')
    return
  }
  if (resource === 'compose' && operation === 'logs') {
    logsContent.value = typeof data === 'string' ? data : String((isRecord(data) ? data.stdout : '') || '')
    logsError.value = ''
    logsLoading.value = false
    return
  }
  if (resource === 'compose' && operation === 'config') {
    const result = isRecord(data) ? data : {}
    composeForm.value = { project: String(result.project || ''), content: String(result.content || '') }
    composeDialog.value = true
    return
  }
  if (resource === 'config' && operation === 'get') {
    const result = isRecord(data) ? data : {}
    configContent.value = String(result.content || '{}')
    return
  }
  if (resource === 'system' && operation === 'info') {
    info.value = isRecord(data) ? data as DockerInfo : null
    return
  }
  message.showSuccess(null, t('node.control.docker.messages.completed'))
  if (pending.refresh) refreshCurrent()
}

/** 下发请求的统一入口，离线时给出明确提示而不是静默失败。 */
function send(
  resource: string,
  operation: string,
  data: DockerPayload = {},
  options: { readonly refresh?: boolean; readonly target?: string } = {},
): string | null {
  if (!props.online) {
    message.showWarning(null, t('node.control.docker.messages.offline'))
    return null
  }
  return dockerSession.request(resource, operation, data, options)
}

function refreshContainers(): void {
  if (!props.online) return
  loadError.value = ''
  send('container', 'list', { all: true }, { refresh: false })
}

function refreshImages(): void {
  if (!props.online) return
  send('image', 'list', { all: true }, { refresh: false })
}

function refreshNetworks(): void {
  if (!props.online) return
  send('network', 'list', {}, { refresh: false })
}

function refreshVolumes(): void {
  if (!props.online) return
  send('volume', 'list', {}, { refresh: false })
}

function refreshCompose(): void {
  if (!props.online) return
  send('compose', 'list', {}, { refresh: false })
}

function refreshConfig(): void {
  if (!props.online) return
  send('config', 'get', {}, { refresh: false })
}

/** 拉取系统信息与容器列表，构造首屏。 */
function refreshOverview(): void {
  if (!props.online) return
  send('system', 'info', {}, { refresh: false })
  refreshContainers()
}

/** 手动刷新：概览 + 当前页签数据 + 一次资源采样。 */
function refreshAll(): void {
  if (!props.online) return
  refreshOverview()
  refreshCurrent()
  sampleUsage()
  loadRegistryImages()
}

function refreshCurrent(): void {
  if (tab.value === 'containers') refreshContainers()
  else if (tab.value === 'images') refreshImages()
  else if (tab.value === 'networks') refreshNetworks()
  else if (tab.value === 'volumes') refreshVolumes()
  else if (tab.value === 'compose') refreshCompose()
  else if (tab.value === 'config') refreshConfig()
}

// ---- 资源占用采样 ----

const statsBusy = ref<boolean>(false)

/**
 * 采集一次容器资源占用。
 *
 * 采样请求本身走统一的回包通道（`docker:*:result`），结果在 `applyResult`
 * 里消费；这里只负责下发与去重，不等待回包——等待会让面板持有额外计时器，
 * 而回包到达时自然会清掉 busy 标记。
 */
function sampleUsage(): void {
  if (!props.online || statsBusy.value) return
  if (!containers.value.some((item) => isDockerRunning(item.status))) {
    statsByContainer.value = new Map()
    return
  }
  statsBusy.value = true
  const requestId = send('container', 'stats', { batch: true, all: true, running_only: true }, { refresh: false })
  if (!requestId) {
    statsBusy.value = false
  }
}

const statsSampler = useDockerStatsSampler({
  sample: () => sampleUsage(),
  enabled: () => props.online && tab.value === 'containers',
  busy: () => statsBusy.value,
})

// ---- 容器操作 ----

/** 容器启停等操作：危险操作先确认，再下发。 */
async function containerOp(container: DockerContainer, operation: string): Promise<void> {
  const danger = ['stop', 'kill', 'remove'].includes(operation)
  if (danger) {
    const ok = await dialogs.confirm(
      t('node.control.docker.messages.confirmContainerActionTitle', { action: operationText(operation), name: container.name }),
      t('node.control.docker.messages.confirmContainerActionText'),
      'warning',
    )
    if (!ok) return
  }
  send('container', operation, { container: container.id, force: operation === 'remove' }, { target: container.name || '' })
}

/** 批量启停：一次确认后串行下发，避免并发操作把节点压满。 */
const selectedContainers = ref<string[]>([])

const selectedRunningCount = computed(() => containers.value
  .filter((item) => item.id && selectedContainers.value.includes(item.id))
  .filter((item) => isDockerRunning(item.status)).length)

const selectedStoppedCount = computed(() => containers.value
  .filter((item) => item.id && selectedContainers.value.includes(item.id))
  .filter((item) => canStartDockerContainer(item.status)).length)

async function batchContainerOp(operation: 'start' | 'stop'): Promise<void> {
  const targets = containers.value.filter((item) => item.id && selectedContainers.value.includes(item.id))
    .filter((item) => (operation === 'start' ? canStartDockerContainer(item.status) : isDockerRunning(item.status)))
  if (!targets.length) return
  const ok = await dialogs.confirm(
    t('node.control.docker.messages.confirmBatchActionTitle', { action: operationText(operation), count: targets.length }),
    t('node.control.docker.messages.confirmBatchActionText'),
    'warning',
  )
  if (!ok) return
  for (const container of targets) {
    send('container', operation, { container: container.id }, { refresh: false, target: container.name || '' })
  }
  selectedContainers.value = []
  refreshContainers()
}

function openDetail(container: DockerContainer): void {
  detailContainer.value = container
  detailOpen.value = true
}

function openExec(container: DockerContainer): void {
  execTarget.value = container
  execCommand.value = ''
  execOutput.value = ''
  execRunning.value = false
  execDialog.value = true
}

function runExec(): void {
  if (!execTarget.value || !execCommand.value.trim()) return
  execRunning.value = true
  const requestId = send(
    'container', 'exec',
    { container: execTarget.value.id, command: execCommand.value },
    { refresh: false, target: execTarget.value.name || '' },
  )
  if (!requestId) execRunning.value = false
}

// ---- 日志 ----

function openContainerLogs(container: DockerContainer): void {
  logsScope.value = { resource: 'container', target: String(container.id || '') }
  logsTitle.value = container.name || ''
  logsContent.value = ''
  logsError.value = ''
  logsOpen.value = true
  fetchLogs()
}

function openComposeLogs(project: ComposeProject): void {
  logsScope.value = { resource: 'compose', target: String(project.project || '') }
  logsTitle.value = project.project || ''
  logsContent.value = ''
  logsError.value = ''
  logsOpen.value = true
  fetchLogs()
}

function fetchLogs(): void {
  if (!logsScope.value.target) return
  logsLoading.value = true
  logsError.value = ''
  if (logsScope.value.resource === 'container') {
    send('container', 'logs', { container: logsScope.value.target, tail: 500, timestamps: true }, { refresh: false })
    return
  }
  send('compose', 'logs', { project: logsScope.value.target, tail: 500 }, { refresh: false })
}

// ---- 镜像 ----

async function removeImage(image: DockerImage): Promise<void> {
  const imageId = image.tags?.[0] || image.id
  const ok = await dialogs.confirm(
    t('node.control.docker.messages.confirmRemoveImageTitle', { image: imageId }),
    t('node.control.docker.messages.irreversible'),
    'warning',
  )
  if (!ok) return
  send('image', 'remove', { image: imageId, force: true }, { target: String(imageId) })
}

function openPullDialog(): void {
  pullForm.value = { repository: '', tag: 'latest', registry_account_id: null }
  loadPullRegistryAccounts()
  pullDialog.value = true
}

function pullImage(): void {
  if (!pullForm.value.repository) return
  const payload: DockerPayload = { repository: pullForm.value.repository, tag: pullForm.value.tag }
  if (pullForm.value.registry_account_id) payload.registry_account_id = pullForm.value.registry_account_id
  pullingImage.value = true
  const requestId = send('image', 'pull', payload, { refresh: false, target: pullForm.value.repository })
  if (!requestId) pullingImage.value = false
  else pullDialog.value = false
}

function onPullAccountChange(accountId: number | null): void {
  const account = pullRegistryAccounts.value.find((item) => item.id === accountId)
  if (account && account.registry_url !== 'docker.io') {
    const currentRepo = pullForm.value.repository
    if (currentRepo && !currentRepo.includes('/')) {
      pullForm.value.repository = `${account.registry_url}/${currentRepo}`
    }
  }
}

// ---- 容器创建 ----

function openCreateContainerDialog(): void {
  loadRegistryImages()
  refreshImages()
  createContainerDialog.value = true
}

function normalizeImageValue(value: string | ImageChoice | null): string {
  if (!value) return ''
  if (typeof value === 'object') return String(value.value || value.title || '').trim()
  return String(value).trim()
}

function findRegistryImageOption(imageRef: string): ImageChoice | undefined {
  return imageOptions.value.find((item) => item.value === imageRef && item.registryImageId)
}

function createContainer(): void {
  const image = normalizeImageValue(containerForm.value.image)
  if (!image) return
  const registryImage = findRegistryImageOption(image)
  const payload: DockerPayload = { ...containerForm.value, image, pull_missing: Boolean(containerForm.value.pull_missing) }
  if (registryImage?.registryImageId && containerForm.value.pull_missing) {
    payload.registry_image_id = registryImage.registryImageId
  }
  send('container', 'create', payload, { target: containerForm.value.name || image })
  createContainerDialog.value = false
}

// ---- 网络 / 卷 ----

function createNetwork(): void {
  if (!networkForm.value.name) return
  send('network', 'create', { name: networkForm.value.name, options: { driver: networkForm.value.driver } }, { target: networkForm.value.name })
  createNetworkDialog.value = false
}

async function removeNetwork(network: DockerNetwork): Promise<void> {
  const ok = await dialogs.confirm(
    t('node.control.docker.messages.confirmRemoveNetworkTitle', { name: network.name }),
    t('node.control.docker.messages.removeNetworkText'),
    'warning',
  )
  if (!ok) return
  send('network', 'remove', { network: network.id }, { target: network.name || '' })
}

function createVolume(): void {
  if (!volumeName.value) return
  send('volume', 'create', { name: volumeName.value }, { target: volumeName.value })
  createVolumeDialog.value = false
  volumeName.value = ''
}

async function removeVolume(volume: DockerVolume): Promise<void> {
  const ok = await dialogs.confirm(
    t('node.control.docker.messages.confirmRemoveVolumeTitle', { name: volume.name }),
    t('node.control.docker.messages.removeVolumeText'),
    'warning',
  )
  if (!ok) return
  send('volume', 'remove', { volume: volume.name, force: true }, { target: volume.name || '' })
}

// ---- Compose ----

function openComposeDialog(project: ComposeProject | null = null): void {
  if (project) {
    send('compose', 'config', { project: project.project }, { refresh: false })
    composeForm.value = { project: project.project || '', content: '' }
    return
  }
  composeForm.value = {
    project: '',
    content: 'services:\n  app:\n    image: nginx:latest\n    ports:\n      - "8080:80"\n',
  }
  composeDialog.value = true
}

function handleComposeEdit(value: unknown): void {
  composeForm.value.content = String(value ?? '')
}

function saveCompose(): void {
  if (!composeForm.value.project || !composeForm.value.content) return
  send('compose', 'save', composeForm.value, { target: composeForm.value.project })
  composeDialog.value = false
}

function composeOp(project: ComposeProject, operation: string, extra: DockerPayload = {}): void {
  send('compose', operation, { project: project.project, ...extra }, { target: project.project || '' })
}

async function deleteCompose(project: ComposeProject): Promise<void> {
  const ok = await dialogs.confirm(
    t('node.control.docker.messages.confirmDeleteComposeTitle', { project: project.project }),
    t('node.control.docker.messages.deleteComposeText'),
    'warning',
  )
  if (!ok) return
  send('compose', 'delete', { project: project.project, down: true }, { target: project.project || '' })
}

// ---- 配置 ----

function saveConfig(): void {
  send('config', 'update', { daemon_json: configContent.value })
}

function reloadDocker(): void {
  send('config', 'reload', {})
}

async function restartDocker(): Promise<void> {
  const ok = await dialogs.confirm(
    t('node.control.docker.messages.confirmRestartDockerTitle'),
    t('node.control.docker.messages.confirmRestartDockerText'),
    'warning',
  )
  if (!ok) return
  send('config', 'restart_service', {})
}

// ---- 镜像库 ----

function extractPageItems<T>(res: ApiListResponse<T>): T[] {
  return Array.isArray(res?.data?.list) ? res.data.list : []
}

function loadRegistryImages(): void {
  imageChoicesLoading.value = true
  containerImagesApi.listImages({ status: 'ready', pageSize: 100 })
    .then((res) => { registryImages.value = extractPageItems(res as ApiListResponse<RegistryImage>) })
    .catch(() => { registryImages.value = [] })
    .finally(() => { imageChoicesLoading.value = false })
}

function loadPullRegistryAccounts(): void {
  pullAccountsLoading.value = true
  containerImagesApi.listRegistryAccounts({ node_uuid: props.node_uuid })
    .then((res: ApiListResponse<RegistryAccountOption>) => { pullRegistryAccounts.value = res.data?.list || [] })
    .catch(() => { pullRegistryAccounts.value = [] })
    .finally(() => { pullAccountsLoading.value = false })
}

// ---- 生命周期 ----

onMounted(() => {
  loadRegistryImages()
  if (props.online) {
    refreshOverview()
    statsSampler.start()
  }
})

onUnmounted(() => {
  dockerSession.clear()
})

watch(() => props.online, (value) => {
  if (!value) {
    dockerSession.clear()
    statsByContainer.value = new Map()
    statsSampler.stop()
    return
  }
  refreshAll()
})

const dockerRefresh = usePanelRefresh(() => {
  if (props.online) refreshAll()
})

watch(tab, (value) => {
  if (!props.online) return
  if (value === 'containers') {
    refreshContainers()
    sampleUsage()
    statsSampler.start()
    return
  }
  statsSampler.stop()
  if (value === 'images') refreshImages()
  else if (value === 'networks') refreshNetworks()
  else if (value === 'volumes') refreshVolumes()
  else if (value === 'compose') refreshCompose()
  else if (value === 'config') refreshConfig()
})

watch(detailOpen, (value) => {
  if (value) dockerRefresh.markRefreshed()
})
</script>

<template>
  <v-sheet min-height="520" width="100%" class="docker-manager">
    <node-offline-overlay v-if="!online" :flag="true" />

    <template v-else>
      <!-- 概览条：Docker 版本、容器数、实时 CPU/内存占用 -->
      <header class="docker-overview">
        <div class="docker-overview__identity">
          <v-icon icon="mdi-docker" size="22" />
          <div class="docker-overview__name">
            <strong>{{ info?.Name || 'Docker' }}</strong>
            <span>{{ info?.ServerVersion || t('node.control.docker.overview.unknownVersion') }}</span>
          </div>
        </div>
        <div class="docker-overview__metrics">
          <div class="docker-overview__metric">
            <span>{{ t('node.control.docker.overview.containers') }}</span>
            <strong>
              {{ usageSummary.runningCount }}
              <small>/ {{ info?.Containers ?? containers.length }}</small>
            </strong>
          </div>
          <div class="docker-overview__metric">
            <span>CPU</span>
            <strong>
              {{ cpuSummaryText }}
              <v-progress-circular
                v-if="statsBusy"
                indeterminate
                size="12"
                width="2"
                class="docker-overview__spin"
              />
            </strong>
          </div>
          <div class="docker-overview__metric">
            <span>{{ t('node.control.docker.overview.memory') }}</span>
            <strong>{{ memorySummaryText }}</strong>
          </div>
          <div class="docker-overview__metric">
            <span>{{ t('node.control.docker.overview.images') }}</span>
            <strong>{{ info?.Images ?? images.length }}</strong>
          </div>
        </div>
        <v-spacer />
        <div class="docker-overview__actions">
          <v-chip v-if="statsPartial" size="small" variant="tonal" color="warning" prepend-icon="mdi-alert-outline">
            {{ t('node.control.docker.overview.partialStats', { sampled: usageSummary.sampledCount, running: usageSummary.runningCount }) }}
          </v-chip>
          <v-btn
            icon="mdi-refresh"
            variant="text"
            :loading="containersLoading"
            :title="t('node.control.docker.actions.refresh')"
            :aria-label="t('node.control.docker.actions.refresh')"
            @click="refreshAll"
          />
        </div>
      </header>

      <v-alert v-if="loadError" type="error" variant="tonal" density="compact" class="mb-3">
        {{ loadError }}
      </v-alert>

      <!--
        窄屏（约 420px）放不下 6 个标签。Vuetify 在 mobile 断点会关掉滚动箭头，
        即使声明 show-arrows 也不渲染，Compose/配置 因此点不到；这里改为让
        标签条自身可横向滚动（触屏滑动、滚轮、键盘都能到达），不依赖箭头。
      -->
      <v-tabs v-model="tab" color="primary" density="comfortable" show-arrows class="docker-tabs">
        <v-tab value="containers" prepend-icon="mdi-cube-outline">{{ t('node.control.docker.tabs.containers') }}</v-tab>
        <v-tab value="images" prepend-icon="mdi-layers-outline">{{ t('node.control.docker.tabs.images') }}</v-tab>
        <v-tab value="networks" prepend-icon="mdi-lan">{{ t('node.control.docker.tabs.networks') }}</v-tab>
        <v-tab value="volumes" prepend-icon="mdi-database-outline">{{ t('node.control.docker.tabs.volumes') }}</v-tab>
        <v-tab value="compose" prepend-icon="mdi-file-tree-outline">{{ t('node.control.docker.tabs.compose') }}</v-tab>
        <v-tab value="config" prepend-icon="mdi-cog-outline">{{ t('node.control.docker.tabs.config') }}</v-tab>
      </v-tabs>

      <v-window v-model="tab" class="docker-window">
        <!-- 容器 -->
        <v-window-item value="containers">
          <div class="table-toolbar">
            <v-text-field
              v-model="containerSearch"
              :placeholder="t('node.control.docker.search.placeholder')"
              prepend-inner-icon="mdi-magnify"
              density="compact"
              variant="outlined"
              hide-details
              clearable
              class="table-toolbar__search"
            />
            <v-select
              v-model="containerStatusFilter"
              :items="statusFilterOptions"
              item-title="title"
              item-value="value"
              density="compact"
              variant="outlined"
              hide-details
              class="table-toolbar__filter"
            />
            <v-spacer />
            <template v-if="selectedContainers.length">
              <span class="table-toolbar__selection">
                {{ t('node.control.docker.batch.selected', { count: selectedContainers.length }) }}
              </span>
              <v-btn
                variant="tonal"
                size="small"
                prepend-icon="mdi-play"
                :disabled="!selectedStoppedCount"
                @click="batchContainerOp('start')"
              >
                {{ t('node.control.docker.actions.start') }}
              </v-btn>
              <v-btn
                variant="tonal"
                size="small"
                prepend-icon="mdi-stop"
                :disabled="!selectedRunningCount"
                @click="batchContainerOp('stop')"
              >
                {{ t('node.control.docker.actions.stop') }}
              </v-btn>
            </template>
            <v-btn
              color="primary"
              variant="tonal"
              prepend-icon="mdi-plus"
              @click="openCreateContainerDialog"
            >
              {{ t('node.control.docker.actions.createContainer') }}
            </v-btn>
          </div>

          <node-panel-state
            v-if="!initialLoaded && containersLoading"
            kind="loading"
            compact
            :title="t('node.control.docker.messages.loadingContainers')"
          />
          <v-data-table
            v-else
            v-model="selectedContainers"
            :headers="containerHeaders"
            :items="filteredContainers"
            :search="containerSearch"
            :loading="containersLoading"
            :items-per-page="25"
            item-value="id"
            show-select
            density="compact"
            hover
            :return-object="false"
            @click:row="onRowClick"
          >
            <template #no-data>
              <node-panel-state
                v-if="listFailures.container"
                kind="unavailable"
                compact
                :title="t('node.control.docker.messages.loadFailed')"
                :description="listFailures.container"
                :action-label="t('node.control.docker.actions.retry')"
                @action="refreshContainers"
              />
              <node-panel-state
                v-else
                kind="empty"
                compact
                :title="containerSearch || containerStatusFilter !== 'all'
                  ? t('node.control.docker.messages.noMatchingContainers')
                  : t('node.control.docker.messages.noContainers')"
                :description="containerSearch || containerStatusFilter !== 'all'
                  ? t('node.control.docker.messages.noMatchingContainersHint')
                  : t('node.control.docker.messages.noContainersHint')"
              />
            </template>
            <template #item.name="{ item }">
              <div class="docker-name-cell">
                <span class="docker-name-cell__primary" :title="item.name">{{ item.name }}</span>
                <span class="docker-name-cell__secondary" :title="item.short_id">{{ item.short_id }}</span>
                <v-chip
                  v-if="composeProjectOf(item)"
                  size="x-small"
                  variant="text"
                  prepend-icon="mdi-file-tree-outline"
                  class="docker-name-cell__project"
                >
                  {{ composeProjectOf(item) }}
                </v-chip>
              </div>
            </template>
            <template #item.status="{ item }">
              <v-chip :color="statusColor(item.status)" size="small" variant="tonal">{{ item.status }}</v-chip>
            </template>
            <template #item.image="{ item }">
              <span class="docker-image-cell" :title="item.image">{{ item.image }}</span>
            </template>
            <template #item.ports="{ item }">
              <div v-if="containerPorts(item).length" class="docker-ports-cell">
                <code
                  v-for="port in containerPorts(item).slice(0, 2)"
                  :key="port"
                  class="docker-ports-cell__item"
                >{{ port }}</code>
                <span
                  v-if="containerPorts(item).length > 2"
                  class="docker-ports-cell__more"
                  :title="containerPorts(item).join(', ')"
                >
                  +{{ containerPorts(item).length - 2 }}
                </span>
              </div>
              <span v-else class="docker-muted">—</span>
            </template>
            <template #item.cpu="{ item }">
              <span class="docker-numeric">{{ cpuText(item) }}</span>
            </template>
            <template #item.memory="{ item }">
              <span class="docker-numeric">{{ memoryText(item) }}</span>
            </template>
            <template #item.actions="{ item }">
              <div class="row-actions" @click.stop>
                <v-btn
                  v-if="isDockerRunning(item.status)"
                  icon="mdi-stop"
                  size="small"
                  variant="text"
                  :title="t('node.control.docker.actions.stop')"
                  @click="containerOp(item, 'stop')"
                />
                <v-btn
                  v-else-if="canStartDockerContainer(item.status)"
                  icon="mdi-play"
                  size="small"
                  variant="text"
                  color="primary"
                  :title="t('node.control.docker.actions.start')"
                  @click="containerOp(item, 'start')"
                />
                <v-menu location="bottom end">
                  <template #activator="{ props: menuProps }">
                    <v-btn
                      v-bind="menuProps"
                      icon="mdi-dots-horizontal"
                      size="small"
                      variant="text"
                      :title="t('common.actions.more')"
                    />
                  </template>
                  <v-list density="compact">
                    <v-list-item prepend-icon="mdi-information-outline" @click="openDetail(item)">
                      <v-list-item-title>{{ t('node.control.docker.actions.viewDetails') }}</v-list-item-title>
                    </v-list-item>
                    <v-list-item prepend-icon="mdi-text-box-outline" @click="openContainerLogs(item)">
                      <v-list-item-title>{{ t('node.control.docker.actions.viewLogs') }}</v-list-item-title>
                    </v-list-item>
                    <v-list-item
                      prepend-icon="mdi-console"
                      :disabled="!isDockerRunning(item.status)"
                      @click="openExec(item)"
                    >
                      <v-list-item-title>{{ t('node.control.docker.actions.exec') }}</v-list-item-title>
                    </v-list-item>
                    <v-list-item prepend-icon="mdi-restart" @click="containerOp(item, 'restart')">
                      <v-list-item-title>{{ t('node.control.docker.actions.restart') }}</v-list-item-title>
                    </v-list-item>
                    <v-divider />
                    <v-list-item prepend-icon="mdi-delete" base-color="error" @click="containerOp(item, 'remove')">
                      <v-list-item-title>{{ t('common.actions.delete') }}</v-list-item-title>
                    </v-list-item>
                  </v-list>
                </v-menu>
              </div>
            </template>
          </v-data-table>
        </v-window-item>

        <!-- 镜像 -->
        <v-window-item value="images">
          <div class="table-toolbar">
            <v-spacer />
            <v-btn
              color="primary"
              variant="tonal"
              prepend-icon="mdi-download"
              :loading="pullingImage"
              @click="openPullDialog"
            >
              {{ t('node.control.docker.actions.pullImage') }}
            </v-btn>
          </div>
          <v-data-table
            :headers="imageHeaders"
            :items="images"
            :items-per-page="25"
            item-value="id"
            density="compact"
            hover
          >
            <template #no-data>
              <node-panel-state
                v-if="listFailures.image"
                kind="unavailable"
                compact
                :title="t('node.control.docker.messages.loadFailed')"
                :description="listFailures.image"
                :action-label="t('node.control.docker.actions.retry')"
                @action="refreshImages"
              />
              <node-panel-state
                v-else
                kind="empty"
                compact
                :title="t('node.control.docker.messages.noImages')"
                :description="t('node.control.docker.messages.noImagesHint')"
              />
            </template>
            <template #item.tags="{ item }">
              <div class="docker-name-cell">
                <span class="docker-name-cell__primary" :title="item.tags?.[0]">{{ item.tags?.[0] || '<none>' }}</span>
                <span v-if="extraImageTags(item)" class="docker-name-cell__secondary" :title="extraImageTags(item)">
                  {{ extraImageTags(item) }}
                </span>
              </div>
            </template>
            <template #item.size="{ item }">{{ format.formatBytes(item.size || 0) }}</template>
            <template #item.created="{ item }">{{ imageCreatedAt(item) }}</template>
            <template #item.actions="{ item }">
              <v-btn
                icon="mdi-delete"
                size="small"
                variant="text"
                color="error"
                :title="t('common.actions.delete')"
                @click="removeImage(item)"
              />
            </template>
          </v-data-table>
        </v-window-item>

        <!-- 网络 -->
        <v-window-item value="networks">
          <div class="table-toolbar">
            <v-spacer />
            <v-btn color="primary" variant="tonal" prepend-icon="mdi-plus-network" @click="createNetworkDialog = true">
              {{ t('node.control.docker.actions.createNetwork') }}
            </v-btn>
          </div>
          <v-data-table
            :headers="networkHeaders"
            :items="networks"
            :items-per-page="25"
            item-value="id"
            density="compact"
            hover
          >
            <template #no-data>
              <node-panel-state
                v-if="listFailures.network"
                kind="unavailable"
                compact
                :title="t('node.control.docker.messages.loadFailed')"
                :description="listFailures.network"
                :action-label="t('node.control.docker.actions.retry')"
                @action="refreshNetworks"
              />
              <node-panel-state
                v-else
                kind="empty"
                compact
                :title="t('node.control.docker.messages.noNetworks')"
                :description="t('node.control.docker.messages.noNetworksHint')"
              />
            </template>
            <template #item.name="{ item }">
              <div class="docker-name-cell">
                <span class="docker-name-cell__primary">{{ item.name }}</span>
                <span class="docker-name-cell__secondary">{{ item.id?.slice(0, 12) }}</span>
              </div>
            </template>
            <template #item.actions="{ item }">
              <v-btn
                icon="mdi-delete"
                size="small"
                variant="text"
                color="error"
                :title="t('common.actions.delete')"
                @click="removeNetwork(item)"
              />
            </template>
          </v-data-table>
        </v-window-item>

        <!-- 存储卷 -->
        <v-window-item value="volumes">
          <div class="table-toolbar">
            <v-spacer />
            <v-btn color="primary" variant="tonal" prepend-icon="mdi-database-plus-outline" @click="createVolumeDialog = true">
              {{ t('node.control.docker.actions.createVolume') }}
            </v-btn>
          </div>
          <v-data-table
            :headers="volumeHeaders"
            :items="volumes"
            :items-per-page="25"
            item-value="name"
            density="compact"
            hover
          >
            <template #no-data>
              <node-panel-state
                v-if="listFailures.volume"
                kind="unavailable"
                compact
                :title="t('node.control.docker.messages.loadFailed')"
                :description="listFailures.volume"
                :action-label="t('node.control.docker.actions.retry')"
                @action="refreshVolumes"
              />
              <node-panel-state
                v-else
                kind="empty"
                compact
                :title="t('node.control.docker.messages.noVolumes')"
                :description="t('node.control.docker.messages.noVolumesHint')"
              />
            </template>
            <template #item.mountpoint="{ item }">
              <span class="docker-mono" :title="item.mountpoint">{{ item.mountpoint || '—' }}</span>
            </template>
            <template #item.actions="{ item }">
              <v-btn
                icon="mdi-delete"
                size="small"
                variant="text"
                color="error"
                :title="t('common.actions.delete')"
                @click="removeVolume(item)"
              />
            </template>
          </v-data-table>
        </v-window-item>

        <!-- Compose -->
        <v-window-item value="compose">
          <div class="table-toolbar">
            <v-spacer />
            <v-btn color="primary" variant="tonal" prepend-icon="mdi-file-plus-outline" @click="openComposeDialog()">
              {{ t('node.control.docker.actions.createProject') }}
            </v-btn>
          </div>
          <v-data-table
            :headers="composeHeaders"
            :items="composeProjects"
            :items-per-page="25"
            item-value="project"
            density="compact"
            hover
          >
            <template #no-data>
              <node-panel-state
                v-if="listFailures.compose"
                kind="unavailable"
                compact
                :title="t('node.control.docker.messages.loadFailed')"
                :description="listFailures.compose"
                :action-label="t('node.control.docker.actions.retry')"
                @action="refreshCompose"
              />
              <node-panel-state
                v-else
                kind="empty"
                compact
                :title="t('node.control.docker.messages.noComposeProjects')"
                :description="t('node.control.docker.messages.noComposeProjectsHint')"
              />
            </template>
            <template #item.project="{ item }">
              <div class="docker-name-cell">
                <span class="docker-name-cell__primary">{{ item.project }}</span>
                <span class="docker-name-cell__secondary" :title="item.path">{{ item.path }}</span>
              </div>
            </template>
            <template #item.updated_at="{ item }">{{ composeUpdatedAt(item) }}</template>
            <template #item.actions="{ item }">
              <div class="row-actions">
                <v-btn
                  icon="mdi-play"
                  size="small"
                  variant="text"
                  color="primary"
                  :title="t('node.control.docker.actions.up')"
                  @click="composeOp(item, 'up')"
                />
                <v-menu location="bottom end">
                  <template #activator="{ props: menuProps }">
                    <v-btn
                      v-bind="menuProps"
                      icon="mdi-dots-horizontal"
                      size="small"
                      variant="text"
                      :title="t('common.actions.more')"
                    />
                  </template>
                  <v-list density="compact">
                    <v-list-item prepend-icon="mdi-stop" @click="composeOp(item, 'down')">
                      <v-list-item-title>{{ t('node.control.docker.actions.down') }}</v-list-item-title>
                    </v-list-item>
                    <v-list-item prepend-icon="mdi-restart" @click="composeOp(item, 'restart')">
                      <v-list-item-title>{{ t('node.control.docker.actions.restart') }}</v-list-item-title>
                    </v-list-item>
                    <v-list-item prepend-icon="mdi-text-box-outline" @click="openComposeLogs(item)">
                      <v-list-item-title>{{ t('node.control.docker.actions.viewLogs') }}</v-list-item-title>
                    </v-list-item>
                    <v-list-item prepend-icon="mdi-pencil" @click="openComposeDialog(item)">
                      <v-list-item-title>{{ t('common.actions.edit') }}</v-list-item-title>
                    </v-list-item>
                    <v-divider />
                    <v-list-item prepend-icon="mdi-delete" base-color="error" @click="deleteCompose(item)">
                      <v-list-item-title>{{ t('common.actions.delete') }}</v-list-item-title>
                    </v-list-item>
                  </v-list>
                </v-menu>
              </div>
            </template>
          </v-data-table>
        </v-window-item>

        <!-- 配置 -->
        <v-window-item value="config">
          <div class="config-actions">
            <v-btn color="primary" variant="tonal" prepend-icon="mdi-content-save" @click="saveConfig">
              {{ t('node.control.docker.actions.saveConfig') }}
            </v-btn>
            <v-btn variant="tonal" prepend-icon="mdi-reload" @click="reloadDocker">
              {{ t('node.control.docker.actions.reload') }}
            </v-btn>
            <v-btn color="warning" variant="tonal" prepend-icon="mdi-restart" @click="restartDocker">
              {{ t('node.control.docker.actions.restartDocker') }}
            </v-btn>
          </div>
          <CodeEditor
            v-model="configContent"
            language="json"
            schema-id="docker-daemon"
            remote-validation="docker-daemon-config"
            :validation-node-uuid="props.node_uuid"
            :height="420"
            hide-label
          />
        </v-window-item>
      </v-window>

      <!-- 容器详情侧栏 -->
      <docker-container-drawer
        v-model:open="detailOpen"
        :container="detailContainer"
        :usage="detailUsage"
        :busy="detailBusy"
        @action="(operation: string) => detailContainer && containerOp(detailContainer, operation)"
        @logs="detailContainer && openContainerLogs(detailContainer)"
        @exec="detailContainer && openExec(detailContainer)"
        @refresh="() => { sampleUsage(); refreshContainers() }"
      />

      <!-- 日志抽屉 -->
      <docker-log-viewer
        v-model:open="logsOpen"
        :title="logsTitle"
        :content="logsContent"
        :loading="logsLoading"
        :error="logsError"
        @refresh="fetchLogs"
      />

      <!-- 拉取镜像 -->
      <v-dialog v-model="pullDialog" max-width="480">
        <v-card :title="t('node.control.docker.dialogs.pullImage')">
          <v-card-text class="docker-dialog__body">
            <v-select
              v-model="pullForm.registry_account_id"
              :items="pullRegistryAccounts"
              item-title="name"
              item-value="id"
              :label="t('containerImages.registryAccount.selectAccount')"
              :placeholder="t('containerImages.registryAccount.selectAccountPlaceholder')"
              clearable
              :loading="pullAccountsLoading"
              @update:model-value="onPullAccountChange"
            />
            <v-text-field
              v-model="pullForm.repository"
              required
              hide-details="auto"
              :label="t('node.control.docker.fields.repository')"
              placeholder="nginx"
            />
            <v-text-field
              v-model="pullForm.tag"
              hide-details="auto"
              :label="t('node.control.docker.fields.tag')"
              placeholder="latest"
            />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" @click="pullDialog = false">{{ t('common.actions.cancel') }}</v-btn>
            <v-btn color="primary" variant="tonal" :disabled="!pullForm.repository" @click="pullImage">
              {{ t('node.control.docker.actions.pull') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

      <!-- 创建容器 -->
      <v-dialog v-model="createContainerDialog" max-width="640">
        <v-card :title="t('node.control.docker.dialogs.createContainer')">
          <v-card-text class="docker-dialog__body">
            <v-combobox
              v-model="containerForm.image"
              required
              hide-details="auto"
              :items="imageOptions"
              :loading="imageChoicesLoading"
              item-title="title"
              item-value="value"
              :label="t('node.control.docker.fields.image')"
              :hint="t('node.control.docker.hints.imageSource')"
              persistent-hint
            >
              <template #item="{ props: itemProps, item }">
                <v-list-item v-bind="itemProps" :subtitle="String(item.raw?.source || '')" />
              </template>
            </v-combobox>
            <v-text-field v-model="containerForm.name" :label="t('node.control.docker.fields.name')" hide-details="auto" />
            <v-text-field v-model="containerForm.command" :label="t('node.control.docker.fields.command')" hide-details="auto" />
            <v-switch
              v-model="containerForm.pull_missing"
              color="primary"
              density="compact"
              :label="t('node.control.docker.hints.pullMissing')"
              hide-details
            />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" @click="createContainerDialog = false">{{ t('common.actions.cancel') }}</v-btn>
            <v-btn color="primary" variant="tonal" @click="createContainer">
              {{ t('node.control.docker.actions.create') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

      <!-- Compose 编辑 -->
      <v-dialog v-model="composeDialog" max-width="900">
        <v-card :title="t('node.control.docker.dialogs.composeProject')">
          <v-card-text class="docker-dialog__body">
            <v-text-field
              v-model="composeForm.project"
              required
              hide-details="auto"
              :label="t('node.control.docker.fields.projectName')"
            />
            <CodeEditor
              :model-value="composeForm.content"
              language="yaml"
              schema-id="docker-compose"
              :height="400"
              hide-label
              @update:model-value="handleComposeEdit"
            />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" @click="composeDialog = false">{{ t('common.actions.cancel') }}</v-btn>
            <v-btn color="primary" variant="tonal" @click="saveCompose">
              {{ t('node.control.docker.actions.save') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

      <!-- 执行命令 -->
      <v-dialog v-model="execDialog" max-width="880">
        <v-card>
          <v-card-title class="text-subtitle-1">
            {{ t('node.control.docker.dialogs.executeCommand', { name: execTarget?.name }) }}
          </v-card-title>
          <v-card-text class="docker-dialog__body">
            <v-text-field
              v-model="execCommand"
              hide-details="auto"
              :label="t('node.control.docker.fields.command')"
              :disabled="execRunning"
              @keyup.enter="runExec"
            />
            <v-textarea
              v-model="execOutput"
              :label="t('node.control.docker.fields.output')"
              rows="12"
              readonly
              variant="outlined"
              class="docker-exec__output"
            />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" @click="execDialog = false">{{ t('common.actions.close') }}</v-btn>
            <v-btn
              color="primary"
              variant="tonal"
              :loading="execRunning"
              :disabled="!execCommand.trim()"
              @click="runExec"
            >
              {{ t('node.control.docker.actions.execute') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

      <!-- 创建网络 -->
      <v-dialog v-model="createNetworkDialog" max-width="480">
        <v-card :title="t('node.control.docker.dialogs.createNetwork')">
          <v-card-text class="docker-dialog__body">
            <v-text-field v-model="networkForm.name" required hide-details="auto" :label="t('node.control.docker.fields.name')" />
            <v-text-field v-model="networkForm.driver" hide-details="auto" :label="t('node.control.docker.fields.driver')" />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" @click="createNetworkDialog = false">{{ t('common.actions.cancel') }}</v-btn>
            <v-btn color="primary" variant="tonal" :disabled="!networkForm.name" @click="createNetwork">
              {{ t('node.control.docker.actions.create') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

      <!-- 创建存储卷 -->
      <v-dialog v-model="createVolumeDialog" max-width="480">
        <v-card :title="t('node.control.docker.dialogs.createVolume')">
          <v-card-text class="docker-dialog__body">
            <v-text-field v-model="volumeName" hide-details="auto" :label="t('node.control.docker.fields.name')" />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" @click="createVolumeDialog = false">{{ t('common.actions.cancel') }}</v-btn>
            <v-btn color="primary" variant="tonal" :disabled="!volumeName" @click="createVolume">
              {{ t('node.control.docker.actions.create') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </template>
  </v-sheet>
</template>

<style scoped>
.docker-manager {
  background: transparent;
}

/* 概览条：与 Docker Desktop 顶部资源条对应，信息密度高但不抢注意力。 */
.docker-overview {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 12px;
  padding: 10px 14px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: 10px;
  background: rgba(var(--v-theme-surface-variant), 0.24);
}

.docker-overview__identity {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.docker-overview__name {
  display: grid;
  min-width: 0;
  line-height: 1.25;
}

.docker-overview__name strong {
  overflow: hidden;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.docker-overview__name span {
  overflow: hidden;
  color: var(--sm-muted);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.docker-overview__metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 22px;
}

.docker-overview__metric {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.docker-overview__metric > span {
  color: var(--sm-muted);
  font-size: 11px;
}

.docker-overview__metric > strong {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.docker-overview__metric small {
  color: var(--sm-muted);
  font-size: 11px;
  font-weight: 500;
}

.docker-overview__spin {
  opacity: 0.7;
}

.docker-overview__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.docker-window {
  padding-top: 12px;
}

/* mobile 断点下 Vuetify 不给箭头，改为标签条自身可滚动，避免右端标签不可达。 */
.docker-tabs :deep(.v-slide-group__container) {
  overflow-x: auto;
  scrollbar-width: thin;
}

.docker-tabs :deep(.v-slide-group__content) {
  min-width: max-content;
}

.table-toolbar,
.config-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.table-toolbar__search {
  flex: 1 1 220px;
  min-width: 0;
  max-width: 340px;
}

.table-toolbar__filter {
  flex: 0 0 150px;
}

.table-toolbar__selection {
  color: var(--sm-muted);
  font-size: 12px;
}

/* 名称列：主名 + 短 ID + Compose 项目，层级清楚且都能截断。 */
.docker-name-cell {
  display: grid;
  min-width: 0;
  gap: 1px;
  padding: 2px 0;
}

.docker-name-cell__primary {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.docker-name-cell__secondary {
  overflow: hidden;
  color: var(--sm-muted);
  font-family: var(--v-font-monospace, ui-monospace, monospace);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.docker-name-cell__project {
  justify-self: start;
  margin-top: 2px;
}

.docker-image-cell {
  display: block;
  overflow: hidden;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 端口列：等宽字体保证数字对齐，超出折叠为计数。 */
.docker-ports-cell {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.docker-ports-cell__item {
  font-size: 11px;
  white-space: nowrap;
}

.docker-ports-cell__more {
  color: var(--sm-muted);
  font-size: 11px;
}

.docker-numeric {
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  white-space: nowrap;
}

.docker-muted {
  color: var(--sm-muted);
}

.docker-mono {
  display: block;
  overflow: hidden;
  font-family: var(--v-font-monospace, ui-monospace, monospace);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
}

.docker-dialog__body {
  display: grid;
  gap: 14px;
}

.docker-exec__output :deep(textarea) {
  font-family: var(--v-font-monospace, ui-monospace, monospace);
  font-size: 12px;
}

@media screen and (max-width: 900px) {
  .docker-overview {
    align-items: flex-start;
    flex-direction: column;
    gap: 10px;
  }

  .docker-overview__metrics {
    gap: 16px;
  }

  .table-toolbar,
  .config-actions {
    align-items: stretch;
    flex-direction: column;
  }

  .table-toolbar__search,
  .table-toolbar__filter {
    flex: 1 1 auto;
    max-width: none;
  }
}
</style>
