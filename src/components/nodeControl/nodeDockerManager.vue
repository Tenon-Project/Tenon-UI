<script setup lang="ts">
/**
 * nodeDockerManager — 节点 Docker 工作台协调器。
 *
 * 顶部概览条常驻，各资源页签与对话框拆分至 `docker/` 子组件；
 * 本文件只负责 REST 会话调度、状态聚合、资源采样与确认弹窗。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { authenticationRevision } from '@/shared/auth/tokenStorage'

import format from '@/scripts/utils/format'
import message from '@/scripts/utils/message'
import dialogs from '@/scripts/utils/dialogs'
import containerImagesApi from '@/shared/api/container_images'
import { registryAccountList, type PageResult } from '@/shared/container-images/types'
import nodeDockerApi from '@/shared/api/node_docker'
import { getApiMessage } from '@/scripts/utils/apiMessage'
import CodeEditor from '@/components/editor/CodeEditor.vue'
import NodeOfflineOverlay from '@/components/nodeControl/nodeOfflineOverlay.vue'
import DockerContainerDrawer from '@/components/nodeControl/docker/DockerContainerDrawer.vue'
import DockerLogViewer from '@/components/nodeControl/docker/DockerLogViewer.vue'
import DockerContainersTab from '@/components/nodeControl/docker/DockerContainersTab.vue'
import DockerImagesTab from '@/components/nodeControl/docker/DockerImagesTab.vue'
import DockerNetworksTab from '@/components/nodeControl/docker/DockerNetworksTab.vue'
import DockerVolumesTab from '@/components/nodeControl/docker/DockerVolumesTab.vue'
import DockerComposeTab from '@/components/nodeControl/docker/DockerComposeTab.vue'
import DockerExecDialog from '@/components/nodeControl/docker/DockerExecDialog.vue'
import DockerResourceDialogs from '@/components/nodeControl/docker/DockerResourceDialogs.vue'
import type {
  ApiListResponse,
  ComposeProject,
  DockerContainer,
  DockerImage,
  DockerInfo,
  DockerNetwork,
  DockerPayload,
  DockerRestPayload,
  DockerVolume,
  ImageChoice,
  RegistryAccountOption,
  RegistryImage,
} from '@/components/nodeControl/docker/types'
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'
import { useDockerSession } from '@/modules/nodes/node-control/composables/useDockerSession'
import { useDockerStatsSampler } from '@/modules/nodes/node-control/composables/useDockerStatsSampler'
import type { NodeControlPort } from '@/modules/nodes/node-control/api/NodeControlClient'
import {
  canStartDockerContainer,
  indexContainerStats,
  isDockerRunning,
  summarizeDockerUsage,
  type DockerResourceUsage,
} from '@/modules/nodes/node-control/dockerFormat'

const { t } = useI18n()

const props = defineProps<{
  client?: NodeControlPort
  node_uuid: string
  online: boolean
}>()

const tab = ref<string>('containers')
const containerSearch = ref<string>('')
const containerStatusFilter = ref<'all' | 'running' | 'stopped'>('all')
const selectedContainers = ref<string[]>([])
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
const statsBusy = ref<boolean>(false)

/** 首次加载标记：用于区分"空数据"与"还没拉过"。 */
const initialLoaded = ref<boolean>(false)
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
const logsSnapshotVersion = ref(0)
let activeLogsRequestId: string | null = null
const logsResourceKey = computed(() => JSON.stringify([authenticationRevision.value, props.node_uuid, logsScope.value.resource, logsScope.value.target]))

function isRecord(value: unknown): value is DockerPayload {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function objectKeys(value: unknown): string[] {
  return isRecord(value) ? Object.keys(value) : []
}

function operationText(operation: string): string {
  const key = `node.control.docker.operations.${operation}`
  const text = t(key)
  return text === key ? operation : text
}

function dispatchDockerRest(payload: Record<string, unknown>): boolean {
  if (!props.node_uuid || !props.online) return false
  const requestId = String(payload.request_id || '')
  const resource = String(payload.resource || '')
  const operation = String(payload.operation || '')
  const { request_id: _rid, resource: _res, operation: _op, ...body } = payload
  void nodeDockerApi.dockerAction(props.node_uuid, resource, operation, body)
    .then((res) => {
      const pending = dockerSession.settle(requestId)
      if (!pending || (pending.operation === 'logs' && requestId !== activeLogsRequestId)) return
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
      if (!pending || (pending.operation === 'logs' && requestId !== activeLogsRequestId)) return
      const response = (err as { response?: { data?: Record<string, unknown>; status?: number } })?.response
      const errData = response?.data
      if (pending.operation === 'logs' && ([401, 403, 404].includes(response?.status || 0) || errData?.code === 'PERMISSION_DENIED')) {
        logsContent.value = ''
        logsSnapshotVersion.value += 1
      }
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
  onExpired: (requestId, request) => {
    if (request.operation === 'logs' && requestId !== activeLogsRequestId) return
    const failure = t('node.control.docker.messages.timeout', { action: operationText(request.operation) })
    if (request.operation === 'logs') noteFailure(request.resource, request.operation, failure)
    message.showError(null, failure)
  },
})

const containersLoading = computed(() => dockerSession.busyFor('container', 'list'))
const composeLoading = computed(() => dockerSession.busyFor('compose', 'list'))
const imagesPruning = computed(() => dockerSession.busyFor('image', 'prune'))
const networksPruning = computed(() => dockerSession.busyFor('network', 'prune'))
const volumesPruning = computed(() => dockerSession.busyFor('volume', 'prune'))
const composePruning = computed(() => dockerSession.busyFor('compose', 'rm'))

const usageSummary = computed(() => summarizeDockerUsage(containers.value, statsByContainer.value))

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

const detailUsage = computed(() => (
  detailContainer.value?.id ? statsByContainer.value.get(detailContainer.value.id) ?? null : null
))

const detailBusy = computed(() => (
  detailContainer.value ? dockerSession.busyFor('container') : false
))

function syncDetailFromList(): void {
  const current = detailContainer.value
  if (!current?.id) return
  const updated = containers.value.find((item) => item.id === current.id)
  detailContainer.value = updated ?? null
  if (!updated) detailOpen.value = false
}

function noteFailure(resource: string, operation: string, failure: string): void {
  if (operation === 'logs' && (resource === 'container' || resource === 'compose')) {
    activeLogsRequestId = null
    logsLoading.value = false
    logsError.value = failure
  }
  if (resource === 'container') {
    if (operation === 'stats') statsBusy.value = false
    if (operation === 'exec') execRunning.value = false
  }
  if (resource === 'image' && operation === 'pull') pullingImage.value = false
  if (operation === 'list') {
    listFailures.value = { ...listFailures.value, [resource]: failure }
  }
}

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
  if ((resource === 'container' || resource === 'compose') && operation === 'logs') {
    activeLogsRequestId = null
    logsContent.value = typeof data === 'string' ? data : String((isRecord(data) ? data.stdout : '') || '')
    logsSnapshotVersion.value += 1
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

function refreshOverview(): void {
  if (!props.online) return
  send('system', 'info', {}, { refresh: false })
  refreshContainers()
}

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

function sampleUsage(): void {
  if (!props.online || statsBusy.value) return
  if (!containers.value.some((item) => isDockerRunning(item.status))) {
    statsByContainer.value = new Map()
    return
  }
  statsBusy.value = true
  const requestId = send('container', 'stats', { batch: true, all: true, running_only: true }, { refresh: false })
  if (!requestId) statsBusy.value = false
}

const statsSampler = useDockerStatsSampler({
  sample: () => sampleUsage(),
  enabled: () => props.online && tab.value === 'containers',
  busy: () => statsBusy.value,
})

// ---- 容器操作 ----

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
  execOutput.value = ''
  execRunning.value = false
  execDialog.value = true
}

function runExec(command: string): void {
  if (!execTarget.value || !command.trim()) return
  execRunning.value = true
  const requestId = send(
    'container', 'exec',
    { container: execTarget.value.id, command },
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
  activeLogsRequestId = logsScope.value.resource === 'container'
    ? send('container', 'logs', { container: logsScope.value.target, tail: 500, timestamps: true }, { refresh: false })
    : send('compose', 'logs', { project: logsScope.value.target, tail: 500 }, { refresh: false })
  if (!activeLogsRequestId) {
    logsLoading.value = false
    logsError.value = t('node.control.docker.messages.offline')
  }
}

// ---- 镜像 / 网络 / 卷 / Compose ----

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

async function pruneImages(): Promise<void> {
  const ok = await dialogs.confirm(
    t('node.control.docker.messages.confirmPruneImagesTitle'),
    t('node.control.docker.messages.confirmPruneImagesText'),
    'warning',
  )
  if (!ok) return
  send('image', 'prune', {}, { refresh: true })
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

async function pruneNetworks(): Promise<void> {
  const ok = await dialogs.confirm(
    t('node.control.docker.messages.confirmPruneNetworksTitle'),
    t('node.control.docker.messages.confirmPruneNetworksText'),
    'warning',
  )
  if (!ok) return
  send('network', 'prune', {}, { refresh: true })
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

async function pruneVolumes(): Promise<void> {
  const ok = await dialogs.confirm(
    t('node.control.docker.messages.confirmPruneVolumesTitle'),
    t('node.control.docker.messages.confirmPruneVolumesText'),
    'warning',
  )
  if (!ok) return
  send('volume', 'prune', {}, { refresh: true })
}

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

function saveCompose(): void {
  if (!composeForm.value.project || !composeForm.value.content) return
  send('compose', 'save', composeForm.value, { target: composeForm.value.project })
  composeDialog.value = false
}

function composeOp(project: ComposeProject, operation: string, extra: DockerPayload = {}): void {
  send('compose', operation, { project: project.project, ...extra }, { target: project.project || '' })
}

async function pruneCompose(): Promise<void> {
  const targets = composeProjects.value.filter(
    (project) => Boolean(project.project) && ((project.container_count ?? 0) > (project.running_count ?? 0) || (project.running_count ?? 0) === 0),
  )
  if (!targets.length) {
    message.showWarning(null, t('node.control.docker.messages.noStoppedComposeToPrune'))
    return
  }
  const ok = await dialogs.confirm(
    t('node.control.docker.messages.confirmPruneComposeTitle', { count: targets.length }),
    t('node.control.docker.messages.confirmPruneComposeText'),
    'warning',
  )
  if (!ok) return
  for (const project of targets) {
    send('compose', 'rm', { project: project.project }, { refresh: false, target: project.project || '' })
  }
  refreshCompose()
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
    .then((res: { data?: RegistryAccountOption[] | PageResult<RegistryAccountOption> }) => { pullRegistryAccounts.value = registryAccountList(res.data) ?? [] })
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

function clearLogSnapshot(): void {
  activeLogsRequestId = null
  logsLoading.value = false
  logsContent.value = ''
  logsError.value = ''
}

watch(logsOpen, open => { if (!open) clearLogSnapshot() }, { flush: 'sync' })
watch([() => props.node_uuid, authenticationRevision], () => {
  logsOpen.value = false
  clearLogSnapshot()
}, { flush: 'sync' })

onUnmounted(() => {
  clearLogSnapshot()
  dockerSession.clear()
})

watch(() => props.online, (value) => {
  if (!value) {
    dockerSession.clear()
    if (logsLoading.value) noteFailure(logsScope.value.resource, 'logs', t('node.control.docker.messages.offline'))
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

      <v-tabs v-model="tab" color="primary" density="comfortable" show-arrows class="docker-tabs">
        <v-tab value="containers" prepend-icon="mdi-cube-outline">{{ t('node.control.docker.tabs.containers') }}</v-tab>
        <v-tab value="images" prepend-icon="mdi-layers-outline">{{ t('node.control.docker.tabs.images') }}</v-tab>
        <v-tab value="networks" prepend-icon="mdi-lan">{{ t('node.control.docker.tabs.networks') }}</v-tab>
        <v-tab value="volumes" prepend-icon="mdi-database-outline">{{ t('node.control.docker.tabs.volumes') }}</v-tab>
        <v-tab value="compose" prepend-icon="mdi-file-tree-outline">{{ t('node.control.docker.tabs.compose') }}</v-tab>
        <v-tab value="config" prepend-icon="mdi-cog-outline">{{ t('node.control.docker.tabs.config') }}</v-tab>
      </v-tabs>

      <v-window v-model="tab" class="docker-window">
        <v-window-item value="containers">
          <docker-containers-tab
            v-model:selected="selectedContainers"
            v-model:search="containerSearch"
            v-model:status-filter="containerStatusFilter"
            :containers="containers"
            :stats-by-container="statsByContainer"
            :loading="containersLoading"
            :initial-loaded="initialLoaded"
            :load-failure="listFailures.container"
            @create="openCreateContainerDialog"
            @batch-op="batchContainerOp"
            @container-op="containerOp"
            @open-detail="openDetail"
            @open-logs="openContainerLogs"
            @open-exec="openExec"
            @refresh="refreshContainers"
          />
        </v-window-item>

        <v-window-item value="images">
          <docker-images-tab
            :images="images"
            :pulling="pullingImage"
            :pruning="imagesPruning"
            :load-failure="listFailures.image"
            @pull="openPullDialog"
            @prune="pruneImages"
            @remove="removeImage"
            @refresh="refreshImages"
          />
        </v-window-item>

        <v-window-item value="networks">
          <docker-networks-tab
            :networks="networks"
            :pruning="networksPruning"
            :load-failure="listFailures.network"
            @create="createNetworkDialog = true"
            @prune="pruneNetworks"
            @remove="removeNetwork"
            @refresh="refreshNetworks"
          />
        </v-window-item>

        <v-window-item value="volumes">
          <docker-volumes-tab
            :volumes="volumes"
            :pruning="volumesPruning"
            :load-failure="listFailures.volume"
            @create="createVolumeDialog = true"
            @prune="pruneVolumes"
            @remove="removeVolume"
            @refresh="refreshVolumes"
          />
        </v-window-item>

        <v-window-item value="compose">
          <docker-compose-tab
            :projects="composeProjects"
            :loading="composeLoading"
            :pruning="composePruning"
            :load-failure="listFailures.compose"
            @create="openComposeDialog()"
            @edit="openComposeDialog"
            @prune="pruneCompose"
            @compose-op="composeOp"
            @logs="openComposeLogs"
            @delete="deleteCompose"
            @refresh="refreshCompose"
          />
        </v-window-item>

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

      <docker-container-drawer
        v-model:open="detailOpen"
        :container="detailContainer"
        :usage="detailUsage"
        :busy="detailBusy"
        @action="(operation) => detailContainer && containerOp(detailContainer, operation)"
        @logs="detailContainer && openContainerLogs(detailContainer)"
        @exec="detailContainer && openExec(detailContainer)"
        @refresh="() => { sampleUsage(); refreshContainers() }"
      />

      <docker-log-viewer
        v-model:open="logsOpen"
        :title="logsTitle"
        :resource-key="logsResourceKey"
        :snapshot-version="logsSnapshotVersion"
        :content="logsContent"
        :loading="logsLoading"
        :error="logsError"
        @refresh="fetchLogs"
      />

      <docker-exec-dialog
        v-model:open="execDialog"
        :container-name="execTarget?.name || ''"
        :output="execOutput"
        :running="execRunning"
        @execute="runExec"
        @clear-output="execOutput = ''"
      />

      <docker-resource-dialogs
        v-model:pull-dialog="pullDialog"
        v-model:create-container-dialog="createContainerDialog"
        v-model:compose-dialog="composeDialog"
        v-model:create-network-dialog="createNetworkDialog"
        v-model:create-volume-dialog="createVolumeDialog"
        v-model:pull-form="pullForm"
        v-model:container-form="containerForm"
        v-model:compose-form="composeForm"
        v-model:network-form="networkForm"
        v-model:volume-name="volumeName"
        :pull-registry-accounts="pullRegistryAccounts"
        :pull-accounts-loading="pullAccountsLoading"
        :image-options="imageOptions"
        :image-choices-loading="imageChoicesLoading"
        @pull-account-change="onPullAccountChange"
        @pull-image="pullImage"
        @create-container="createContainer"
        @save-compose="saveCompose"
        @create-network="createNetwork"
        @create-volume="createVolume"
      />
    </template>
  </v-sheet>
</template>

<style scoped>
.docker-manager {
  background: transparent;
}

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

.docker-tabs :deep(.v-slide-group__container) {
  overflow-x: auto;
  scrollbar-width: thin;
}

.docker-tabs :deep(.v-slide-group__content) {
  min-width: max-content;
}

.config-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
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

  .config-actions {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
