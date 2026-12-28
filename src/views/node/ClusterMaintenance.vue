<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import message from '@/scripts/utils/message'
import { hasPermission } from '@/shared/session/user'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import nodeManager from '@/shared/api/node_manager'
import nodeGroup from '@/shared/api/node_group'
import { createDockerMaintenancePreviewApi, createPackageCacheMaintenancePreviewApi, getDockerMaintenancePreviewApi, getPackageCacheMaintenancePreviewApi, type NodeMaintenancePreview } from '@/shared/api/node_manager'
import {
  cancelClusterMaintenanceRunApi,
  createClusterMaintenanceRunApi,
  getClusterMaintenanceRunApi,
  getClusterMaintenanceRunTimelineApi,
  listClusterMaintenanceRunsApi,
  releaseClusterMaintenanceBatchApi,
  type ClusterMaintenanceActionType,
  type ClusterMaintenanceRun,
  type ClusterMaintenanceTimelineItem,
} from '@/shared/api/cluster_maintenance'
import { ClusterMaintenanceRunStreamClient } from '@/shared/realtime/clusterMaintenanceRunStream'
import { useClusterWorkspaceContext } from '@/modules/groups/workspace/context'
import ClusterGlobalPoliciesPanel from '@/components/nodeControl/ClusterGlobalPoliciesPanel.vue'

type NodeOption = { uuid: string; name: string; tags: string[]; platform: string }

const nodes = ref<NodeOption[]>([])
const route = useRoute()
const workspace = useClusterWorkspaceContext()
const activeViewTab = shallowRef<'runs' | 'policies'>(route.query.tab === 'policies' ? 'policies' : 'runs')
const runs = ref<ClusterMaintenanceRun[]>([])
const selectedNodeUuids = ref<string[]>([])
const excludedNodeUuids = ref<string[]>([])
const selectedGroupId = computed<number | null>({
  get: () => workspace.selectedGroupId.value,
  set: value => { workspace.selectedGroupId.value = value },
})
const selectedTag = shallowRef<string | null>(null)
const selectedRegionTag = shallowRef<string | null>(null)
const selectedRoleTag = shallowRef<string | null>(null)
const selectedHardwareTag = shallowRef<string | null>(null)
const selectedPoolTag = shallowRef<string | null>(null)
const selectedPlatform = shallowRef<string | null>(null)
const actionType = shallowRef<ClusterMaintenanceActionType>('system_maintenance')
const operation = shallowRef('install_system_updates')
const remediationPackages = shallowRef('')
const agentTargetVersion = shallowRef('')
const agentSourceUrl = shallowRef('')
const agentSourceSha256 = shallowRef('')
const agentRequirementsUrl = shallowRef('')
const agentRequirementsSha256 = shallowRef('')
const managementDomain = shallowRef<'service' | 'firewall'>('service')
const managementServiceId = shallowRef('')
const firewallRuleName = shallowRef('')
const firewallDirection = shallowRef<'in' | 'out'>('in')
const firewallAction = shallowRef<'allow' | 'deny' | 'reject'>('allow')
const firewallProtocol = shallowRef<'tcp' | 'udp'>('tcp')
const firewallDestinationPorts = shallowRef('')
const batchSize = shallowRef(1)
const batchPercentage = shallowRef<number | null>(null)
const maxConcurrent = shallowRef<number | null>(null)
const batchIntervalSeconds = shallowRef(0)
const canary = shallowRef(true)
const maxUnavailable = shallowRef(1)
const minimumAgentVersion = shallowRef('')
const requireTimeSynchronized = shallowRef(false)
const healthTimeoutSeconds = shallowRef(300)
const healthRetryIntervalSeconds = shallowRef(30)
const healthMaxAttempts = shallowRef(3)
const deadlineMinutes = shallowRef(60)
const loading = shallowRef(false)
const submitting = shallowRef(false)
const releaseDialogOpen = shallowRef(false)
const releaseTarget = shallowRef<{ runId: string; batchId: string } | null>(null)
const releaseReason = shallowRef('')
const streamClients = new Map<string, ClusterMaintenanceRunStreamClient>()
const dockerPreviews = ref<Record<string, NodeMaintenancePreview>>({})
const dockerSelections = ref<Record<string, string[]>>({})
const dockerVolumeDeletion = ref<Record<string, boolean>>({})
const dockerPreviewLoading = shallowRef(false)
const packageCachePreviews = ref<Record<string, NodeMaintenancePreview>>({})
const packageCacheSelections = ref<Record<string, string[]>>({})
const packageCachePreviewLoading = shallowRef(false)
const timelines = ref<Record<string, ClusterMaintenanceTimelineItem[]>>({})
const timelineLoading = ref<Record<string, boolean>>({})

const actionOptions = computed(() => {
  if (actionType.value === 'system_maintenance') {
    return [
      { title: '安装指定软件包', value: 'install_packages' },
      { title: '卸载指定软件包', value: 'remove_packages' },
      { title: '升级指定补丁包', value: 'upgrade_packages' },
      { title: '安装系统安全更新', value: 'install_system_updates' },
      { title: '升级全部软件包', value: 'upgrade_all_packages' },
    ]
  }
  if (actionType.value === 'system_operation') {
    return [{ title: '重启节点', value: 'reboot' }, { title: '关闭节点', value: 'shutdown' }]
  }
  if (actionType.value === 'maintenance_preview' || actionType.value === 'package_cache_preview') return []
  return managementDomain.value === 'service'
    ? [{ title: '启动服务', value: 'start' }, { title: '停止服务', value: 'stop' }, { title: '重启服务', value: 'restart' }, { title: '重载服务', value: 'reload' }, { title: '启用服务', value: 'enable' }, { title: '禁用服务', value: 'disable' }]
    : [{ title: '创建防火墙规则', value: 'create' }]
})
const nodeOptions = computed(() => nodes.value.map(item => ({ title: item.name, value: item.uuid })))
const groupOptions = computed(() => workspace.groups.value.map(item => ({ title: item.name, value: item.id })))
const tagOptions = computed(() => Array.from(new Set(nodes.value.flatMap(item => item.tags))).sort().map(tag => ({ title: tag, value: tag })))
const regionTagOptions = computed(() => classifiedTagOptions('region:', 'datacenter:'))
const roleTagOptions = computed(() => classifiedTagOptions('role:'))
const hardwareTagOptions = computed(() => classifiedTagOptions('hardware:'))
const poolTagOptions = computed(() => classifiedTagOptions('pool:'))
const platformOptions = computed(() => Array.from(new Set(nodes.value.map(item => item.platform).filter(Boolean))).sort().map(platform => ({ title: platform, value: platform })))
const packageNames = computed(() => Array.from(new Set(remediationPackages.value.split(',').map(item => item.trim()).filter(item => /^[A-Za-z0-9+_.:-]{1,128}$/.test(item)))))
const firewallPorts = computed(() => Array.from(new Set(firewallDestinationPorts.value.split(',').map(item => item.trim()).filter(item => /^[0-9]{1,5}(?:-[0-9]{1,5})?$/.test(item))))
  .filter(item => {
    const [start, end] = item.split('-').map(Number)
    return start >= 1 && start <= 65535 && (!end || (end >= start && end <= 65535))
  }))
const firewallRule = computed(() => ({
  name: firewallRuleName.value.trim(), direction: firewallDirection.value, action: firewallAction.value,
  protocol: firewallProtocol.value, destination_ports: firewallPorts.value,
}))
const validManagementTarget = computed(() => managementDomain.value === 'service'
  ? /^[A-Za-z0-9][A-Za-z0-9_.@-]{0,127}$/.test(managementServiceId.value)
  : /^[\w .:@/-]{1,128}$/.test(firewallRule.value.name) && firewallRule.value.destination_ports.length > 0)
const validAgentUpgrade = computed(() => [agentSourceUrl.value, agentRequirementsUrl.value].every(value => /^https:\/\/[^\s/?#]+[^\s]*$/i.test(value)) && [agentSourceSha256.value, agentRequirementsSha256.value].every(value => /^[a-f0-9]{64}$/.test(value)))
const effectiveNodeUuids = computed(() => selectedNodeUuids.value.filter(nodeUuid => !excludedNodeUuids.value.includes(nodeUuid)))
const dockerSelectionsReady = computed(() => effectiveNodeUuids.value.length > 0 && effectiveNodeUuids.value.every(nodeUuid => {
  const preview = dockerPreviews.value[nodeUuid]
  return preview?.status === 'ready' && Boolean(preview.snapshot_sha256) && (dockerSelections.value[nodeUuid] || []).length > 0
}))
const packageCacheSelectionsReady = computed(() => effectiveNodeUuids.value.length > 0 && effectiveNodeUuids.value.every(nodeUuid => {
  const preview = packageCachePreviews.value[nodeUuid]
  return preview?.status === 'ready' && Boolean(preview.snapshot_sha256) && (packageCacheSelections.value[nodeUuid] || []).length > 0
}))
const requestedBatchSize = computed(() => batchPercentage.value === null ? batchSize.value : Math.max(1, Math.ceil(effectiveNodeUuids.value.length * batchPercentage.value / 100)))
const effectiveBatchSize = computed(() => Math.min(requestedBatchSize.value, maxConcurrent.value || requestedBatchSize.value))
const canSubmit = computed(() => effectiveNodeUuids.value.length > 0 && batchSize.value > 0
  && batchIntervalSeconds.value >= 0 && batchIntervalSeconds.value <= 3600
  && (maxConcurrent.value === null || (maxConcurrent.value >= 1 && maxConcurrent.value <= 100))
  && healthTimeoutSeconds.value >= 30 && healthTimeoutSeconds.value <= 3600
  && healthRetryIntervalSeconds.value >= 10 && healthRetryIntervalSeconds.value <= 300
  && healthMaxAttempts.value >= 1 && healthMaxAttempts.value <= 20
  && (batchPercentage.value === null || (batchPercentage.value >= 1 && batchPercentage.value <= 100)) && maxUnavailable.value >= Math.min(effectiveBatchSize.value, effectiveNodeUuids.value.length)
  && (actionType.value !== 'system_maintenance' || !['install_packages', 'remove_packages', 'upgrade_packages'].includes(operation.value) || packageNames.value.length > 0)
  && (actionType.value !== 'system_management' || validManagementTarget.value)
  && (actionType.value !== 'agent_upgrade' || validAgentUpgrade.value)
  && (actionType.value !== 'maintenance_preview' || dockerSelectionsReady.value)
  && (actionType.value !== 'package_cache_preview' || packageCacheSelectionsReady.value))
const canViewRuns = computed(() => hasPermission('cluster.maintenance.read'))
const canExecuteRuns = computed(() => hasPermission('cluster.maintenance.execute'))
const canReleaseBatches = computed(() => hasPermission('cluster.maintenance.release'))
const showMoreTargets = shallowRef<number[]>([])
const showPolicySettings = shallowRef<number[]>([])
const submitValidationHint = computed(() => {
  if (!effectiveNodeUuids.value.length) {
    return selectedNodeUuids.value.length && excludedNodeUuids.value.length
      ? '全部已选节点均被排除，请调整目标或排除范围'
      : '请在步骤 1 中选择至少 1 台目标节点'
  }
  if (batchSize.value <= 0 || batchIntervalSeconds.value < 0 || batchIntervalSeconds.value > 3600) {
    return '请检查批次大小（>=1）与批次间隔（0–3600 秒）'
  }
  if (maxUnavailable.value < Math.min(effectiveBatchSize.value, effectiveNodeUuids.value.length)) {
    return `最大不可用数（${maxUnavailable.value}）不能小于当前批次并发数（${Math.min(effectiveBatchSize.value, effectiveNodeUuids.value.length)}）`
  }
  if (actionType.value === 'system_maintenance' && ['install_packages', 'remove_packages', 'upgrade_packages'].includes(operation.value) && !packageNames.value.length) {
    return '请填写至少一个有效的软件包名称'
  }
  if (actionType.value === 'system_management' && !validManagementTarget.value) {
    return managementDomain.value === 'service'
      ? '请填写有效的服务标识（如 sshd）'
      : '请填写防火墙规则名称并配置至少一个有效端口（1-65535）'
  }
  if (actionType.value === 'agent_upgrade' && !validAgentUpgrade.value) {
    return '请填写 HTTPS 制品与依赖地址，以及 64 位小写 SHA-256 校验值'
  }
  if (actionType.value === 'maintenance_preview' && !dockerSelectionsReady.value) {
    return '请先为所有目标节点采集 Docker 预览并勾选至少一项待清理资源'
  }
  if (actionType.value === 'package_cache_preview' && !packageCacheSelectionsReady.value) {
    return '请先为所有目标节点采集包缓存预览并勾选至少一项缓存来源'
  }
  if (!canSubmit.value) {
    return '请检查高级发布策略与健康检查参数范围'
  }
  return ''
})
const policySummaryText = computed(() => {
  const batchText = batchPercentage.value ? `每批 ${batchPercentage.value}%` : `每批 ${batchSize.value} 台`
  const canaryText = canary.value ? '先执行金丝雀批次' : '无金丝雀'
  return `${batchText} · 最大不可用 ${maxUnavailable.value} 台 · 截止 ${deadlineMinutes.value} 分钟 · ${canaryText} · 健康检查超时 ${healthTimeoutSeconds.value}s / 最多 ${healthMaxAttempts.value} 次`
})

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data
    ? (data as { data?: T }).data || null
    : data as T || null
}

function idempotencyKey() {
  return `cluster-maintenance-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
}

function healthGateSummary(gate: { check_name: string; status: string; attempt: number; result: Record<string, unknown> }) {
  const failures = Array.isArray(gate.result.failures)
    ? gate.result.failures.filter((item): item is string => typeof item === 'string').join('；')
    : ''
  return `${gate.check_name}: ${gate.status}（第 ${gate.attempt} 次${failures ? `，${failures}` : ''}）`
}

function normalizeNodes(value: unknown): NodeOption[] {
  const rows = Array.isArray(value) ? value : (value as { list?: unknown[] })?.list
  if (!Array.isArray(rows)) return []
  return rows.flatMap((item): NodeOption[] => {
    if (!item || typeof item !== 'object') return []
    const raw = item as { uuid?: unknown; node_uuid?: unknown; name?: unknown; node_name?: unknown; tags?: unknown; node_tags?: unknown; baseData?: { platform?: unknown } }
    const uuid = typeof raw.uuid === 'string' ? raw.uuid : typeof raw.node_uuid === 'string' ? raw.node_uuid : ''
    const name = typeof raw.name === 'string' ? raw.name : typeof raw.node_name === 'string' ? raw.node_name : uuid
    const tags = Array.isArray(raw.tags) ? raw.tags : Array.isArray(raw.node_tags) ? raw.node_tags : []
    const platform = typeof raw.baseData?.platform === 'string' ? raw.baseData.platform : ''
    return uuid ? [{ uuid, name, tags: tags.filter((tag): tag is string => typeof tag === 'string'), platform }] : []
  })
}

function classifiedTagOptions(...prefixes: string[]) {
  const lowerPrefixes = prefixes.map(prefix => prefix.toLowerCase())
  return tagOptions.value.filter(option => lowerPrefixes.some(prefix => option.value.toLowerCase().startsWith(prefix)))
}

async function refresh() {
  if (!canViewRuns.value && !canExecuteRuns.value) return
  loading.value = true
  try {
    const [nodeResponse, runResponse] = await Promise.all([
      nodeManager.getNodeListApi({ page: 1, pageSize: 500 }),
      canViewRuns.value ? listClusterMaintenanceRunsApi() : Promise.resolve(null),
    ])
    nodes.value = normalizeNodes(dataOf<unknown>(nodeResponse))
    runs.value = canViewRuns.value ? dataOf<ClusterMaintenanceRun[]>(runResponse) || [] : []
    syncStreams()
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '无法读取集群维护任务')
  } finally {
    loading.value = false
  }
}

function routeValues(value: unknown, options: { maximum: number; pattern: RegExp }): string[] {
  if (typeof value !== 'string' || value.length > 4096) return []
  return Array.from(new Set(value.split(',').map(item => item.trim()).filter(item => options.pattern.test(item)))).slice(0, options.maximum)
}

async function applyPatchRemediationScope() {
  const groupIds = routeValues(route.query.target_group_ids, { maximum: 100, pattern: /^[1-9][0-9]{0,9}$/ })
  const tags = routeValues(route.query.target_tags, { maximum: 100, pattern: /^[^\s,]{1,64}$/ })
  if (!groupIds.length && !tags.length) return
  const visible = new Set(nodes.value.map(node => node.uuid))
  const targets = new Set(selectedNodeUuids.value)
  for (const groupId of groupIds) {
    try {
      const response = await nodeGroup.getResolvedNodes(Number(groupId))
      const data = dataOf<{ nodes?: Array<{ uuid?: string }> }>(response)
      for (const node of data?.nodes || []) {
        if (typeof node.uuid === 'string' && visible.has(node.uuid)) targets.add(node.uuid)
      }
    } catch {
      message.showError(null, `无法展开补丁基线节点组 ${groupId}`)
    }
  }
  for (const tag of tags) {
    for (const node of nodes.value) if (node.tags.includes(tag)) targets.add(node.uuid)
  }
  selectedNodeUuids.value = Array.from(targets)
}

async function addSelectedGroupTargets() {
  if (!canExecuteRuns.value || selectedGroupId.value === null) return
  try {
    const response = await nodeGroup.getResolvedNodes(selectedGroupId.value)
    const data = dataOf<{ nodes?: Array<{ uuid?: string }> }>(response)
    const resolved = (data?.nodes || []).flatMap(item => typeof item.uuid === 'string' && nodes.value.some(node => node.uuid === item.uuid) ? [item.uuid] : [])
    if (!resolved.length) throw new Error('节点组没有可维护节点')
    selectedNodeUuids.value = Array.from(new Set([...selectedNodeUuids.value, ...resolved]))
    message.showSuccess(null, `已将 ${resolved.length} 个节点固化到当前维护范围`)
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '无法展开节点组')
  }
}

function addSelectedTagTargets() {
  if (!selectedTag.value) return
  addMatchingTagTargets(selectedTag.value, '标签')
}

function addMatchingTagTargets(tag: string, label: string) {
  if (!canExecuteRuns.value) return
  const matched = nodes.value.filter(node => node.tags.includes(tag)).map(node => node.uuid)
  if (!matched.length) {
    message.showError(null, `当前可见节点中没有匹配该${label}的节点`)
    return
  }
  selectedNodeUuids.value = Array.from(new Set([...selectedNodeUuids.value, ...matched]))
  message.showSuccess(null, `已将 ${matched.length} 个${label}匹配节点固化到当前维护范围`)
}

function addSelectedPlatformTargets() {
  if (!canExecuteRuns.value || !selectedPlatform.value) return
  const matched = nodes.value.filter(node => node.platform === selectedPlatform.value).map(node => node.uuid)
  if (!matched.length) { message.showError(null, '当前可见节点中没有匹配该操作系统的节点'); return }
  selectedNodeUuids.value = Array.from(new Set([...selectedNodeUuids.value, ...matched]))
  message.showSuccess(null, `已将 ${matched.length} 个操作系统匹配节点固化到当前维护范围`)
}

async function refreshRun(runId: string) {
  if (!canViewRuns.value) return
  try {
    const run = dataOf<ClusterMaintenanceRun>(await getClusterMaintenanceRunApi(runId))
    if (run) runs.value = runs.value.map(item => item.run_id === runId ? run : item)
  } catch {
    // 权限或运行状态变化时由下一次手动刷新收敛，避免实时重连产生提示噪音。
  }
}

async function loadTimeline(runId: string) {
  if (!canViewRuns.value || timelineLoading.value[runId]) return
  timelineLoading.value = { ...timelineLoading.value, [runId]: true }
  try {
    const timeline = dataOf<ClusterMaintenanceTimelineItem[]>(await getClusterMaintenanceRunTimelineApi(runId)) || []
    timelines.value = { ...timelines.value, [runId]: timeline }
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '无法读取维护审计时间线')
  } finally {
    timelineLoading.value = { ...timelineLoading.value, [runId]: false }
  }
}

function syncStreams() {
  const runIds = new Set(runs.value.map(item => item.run_id))
  for (const [runId, client] of streamClients) {
    if (!runIds.has(runId)) { client.close(); streamClients.delete(runId) }
  }
  for (const runId of runIds) {
    if (streamClients.has(runId)) continue
    const client = new ClusterMaintenanceRunStreamClient(runId)
    client.onEvent(event => { void refreshRun(event.run_id) })
    streamClients.set(runId, client)
    void client.connect()
  }
}

function switchActionType(value: ClusterMaintenanceActionType) {
  actionType.value = value
  operation.value = value === 'system_maintenance' ? 'install_system_updates' : value === 'system_operation' ? 'reboot' : value === 'maintenance_preview' || value === 'package_cache_preview' || value === 'agent_upgrade' ? '' : 'restart'
}

function switchManagementDomain(value: 'service' | 'firewall') {
  managementDomain.value = value
  operation.value = value === 'service' ? 'restart' : 'create'
}

function canSelectDockerItem(nodeUuid: string, item: NodeMaintenancePreview['items'][number]) {
  return (item.selectable && !item.protected)
    || (dockerVolumeDeletion.value[nodeUuid] && item.resource_type === 'volume' && item.protected && item.protection_reason === 'volume_default')
}

function updateDockerVolumeDeletion(nodeUuid: string, enabled: boolean) {
  dockerVolumeDeletion.value = { ...dockerVolumeDeletion.value, [nodeUuid]: enabled }
  if (!enabled) {
    dockerSelections.value = {
      ...dockerSelections.value,
      [nodeUuid]: (dockerSelections.value[nodeUuid] || []).filter(resourceId => dockerPreviews.value[nodeUuid]?.items.some(item => item.resource_id === resourceId && item.resource_type !== 'volume')),
    }
  }
}

async function requestDockerPreviews() {
  if (!canExecuteRuns.value || !effectiveNodeUuids.value.length || dockerPreviewLoading.value) return
  dockerPreviewLoading.value = true
  try {
    const requested = await Promise.all(effectiveNodeUuids.value.map(async nodeUuid => {
      const result = dataOf<{ preview_id?: string }>(await createDockerMaintenancePreviewApi(nodeUuid, crypto.randomUUID()))
      if (!result?.preview_id) throw new Error('Docker 预览响应无效')
      return [nodeUuid, {
        preview_id: result.preview_id, node_uuid: nodeUuid, kind: 'docker' as const, status: 'requested', snapshot: {}, snapshot_sha256: '',
        expires_at: '', error_message: '', approval_request_id: '', selected_resource_ids: [], execution_result: {}, executed_at: null, items: [],
      } as NodeMaintenancePreview] as [string, NodeMaintenancePreview]
    }))
    dockerPreviews.value = Object.fromEntries(requested)
    dockerSelections.value = {}
    dockerVolumeDeletion.value = {}
    message.showSuccess(null, '已请求各节点 Docker 只读预览，请刷新后选择固定资源')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '请求 Docker 预览失败')
  } finally {
    dockerPreviewLoading.value = false
  }
}

async function refreshDockerPreviews() {
  const entries = Object.entries(dockerPreviews.value)
  if (!entries.length || dockerPreviewLoading.value) return
  dockerPreviewLoading.value = true
  try {
    const refreshed = await Promise.all(entries.map(async ([nodeUuid, preview]) => {
      const result = dataOf<NodeMaintenancePreview>(await getDockerMaintenancePreviewApi(nodeUuid, preview.preview_id))
      if (!result) throw new Error('Docker 预览详情无效')
      const selected = (dockerSelections.value[nodeUuid] || []).filter(resourceId => result.items.some(item => item.resource_id === resourceId && canSelectDockerItem(nodeUuid, item)))
      dockerSelections.value = { ...dockerSelections.value, [nodeUuid]: selected }
      return [nodeUuid, result] as const
    }))
    dockerPreviews.value = Object.fromEntries(refreshed)
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '刷新 Docker 预览失败')
  } finally {
    dockerPreviewLoading.value = false
  }
}

function canSelectPackageCacheItem(item: NodeMaintenancePreview['items'][number]) {
  return item.resource_type === 'package_cache' && item.selectable && !item.protected
}

async function requestPackageCachePreviews() {
  if (!canExecuteRuns.value || !effectiveNodeUuids.value.length || packageCachePreviewLoading.value) return
  packageCachePreviewLoading.value = true
  try {
    const requested = await Promise.all(effectiveNodeUuids.value.map(async nodeUuid => {
      const result = dataOf<{ preview_id?: string }>(await createPackageCacheMaintenancePreviewApi(nodeUuid, crypto.randomUUID()))
      if (!result?.preview_id) throw new Error('包缓存预览响应无效')
      return [nodeUuid, {
        preview_id: result.preview_id, node_uuid: nodeUuid, kind: 'package-cache' as const, status: 'requested', snapshot: {}, snapshot_sha256: '',
        expires_at: '', error_message: '', approval_request_id: '', selected_resource_ids: [], execution_result: {}, executed_at: null, items: [],
      } as NodeMaintenancePreview] as [string, NodeMaintenancePreview]
    }))
    packageCachePreviews.value = Object.fromEntries(requested)
    packageCacheSelections.value = {}
    message.showSuccess(null, '已请求各节点包缓存只读预览，请刷新后选择固定缓存来源')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '请求包缓存预览失败')
  } finally {
    packageCachePreviewLoading.value = false
  }
}

async function refreshPackageCachePreviews() {
  const entries = Object.entries(packageCachePreviews.value)
  if (!entries.length || packageCachePreviewLoading.value) return
  packageCachePreviewLoading.value = true
  try {
    const refreshed = await Promise.all(entries.map(async ([nodeUuid, preview]) => {
      const result = dataOf<NodeMaintenancePreview>(await getPackageCacheMaintenancePreviewApi(nodeUuid, preview.preview_id))
      if (!result) throw new Error('包缓存预览详情无效')
      packageCacheSelections.value = {
        ...packageCacheSelections.value,
        [nodeUuid]: (packageCacheSelections.value[nodeUuid] || []).filter(resourceId => result.items.some(item => item.resource_id === resourceId && canSelectPackageCacheItem(item))),
      }
      return [nodeUuid, result] as const
    }))
    packageCachePreviews.value = Object.fromEntries(refreshed)
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '刷新包缓存预览失败')
  } finally {
    packageCachePreviewLoading.value = false
  }
}

async function submit() {
  if (!canExecuteRuns.value || !canSubmit.value || submitting.value) return
  submitting.value = true
  try {
    const actionSnapshot = actionType.value === 'system_maintenance'
      ? { operation: operation.value, packages: ['install_packages', 'remove_packages', 'upgrade_packages'].includes(operation.value) ? packageNames.value : [], query: '', package_kind: 'formula' }
      : actionType.value === 'system_operation'
        ? { operation: operation.value }
        : actionType.value === 'maintenance_preview'
          ? { selections: effectiveNodeUuids.value.map(nodeUuid => {
              const preview = dockerPreviews.value[nodeUuid]
              return {
                node_uuid: nodeUuid, preview_id: preview.preview_id, snapshot_sha256: preview.snapshot_sha256,
                resource_ids: dockerSelections.value[nodeUuid] || [], allow_volume_deletion: Boolean(dockerVolumeDeletion.value[nodeUuid]),
              }
            }) }
        : actionType.value === 'package_cache_preview'
          ? { selections: effectiveNodeUuids.value.map(nodeUuid => {
              const preview = packageCachePreviews.value[nodeUuid]
              return { node_uuid: nodeUuid, preview_id: preview.preview_id, snapshot_sha256: preview.snapshot_sha256, resource_ids: packageCacheSelections.value[nodeUuid] || [], allow_volume_deletion: false }
            }) }
        : actionType.value === 'agent_upgrade'
          ? { target_version: agentTargetVersion.value.trim(), source_url: agentSourceUrl.value.trim(), source_sha256: agentSourceSha256.value.trim(), requirements_url: agentRequirementsUrl.value.trim(), requirements_sha256: agentRequirementsSha256.value.trim() }
        : {
            domain: managementDomain.value, operation: operation.value,
            resource_id: managementDomain.value === 'service' ? managementServiceId.value.trim() : '',
            service_ids: [], rule: managementDomain.value === 'firewall' ? firewallRule.value : null, preview_operation: 'create',
          }
    const run = dataOf<ClusterMaintenanceRun>(await createClusterMaintenanceRunApi({
      node_uuids: effectiveNodeUuids.value,
      action_type: actionType.value,
      action_snapshot: actionSnapshot,
      batch_size: batchSize.value,
      batch_percentage: batchPercentage.value,
      max_concurrent: maxConcurrent.value,
      batch_interval_seconds: batchIntervalSeconds.value,
      health_policy: {
        minimum_agent_version: minimumAgentVersion.value.trim(), require_time_synchronized: requireTimeSynchronized.value,
        timeout_seconds: healthTimeoutSeconds.value, retry_interval_seconds: healthRetryIntervalSeconds.value,
        max_attempts: healthMaxAttempts.value,
      },
      canary: canary.value,
      max_unavailable: maxUnavailable.value,
      deadline_minutes: deadlineMinutes.value,
      idempotency_key: idempotencyKey(),
    }))
    if (run) {
      runs.value = [run, ...runs.value.filter(item => item.run_id !== run.run_id)]
      syncStreams()
    }
    message.showSuccess(null, '滚动维护任务已创建')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '创建集群维护任务失败')
  } finally {
    submitting.value = false
  }
}

async function cancel(run: ClusterMaintenanceRun) {
  if (!canExecuteRuns.value) return
  try {
    await cancelClusterMaintenanceRunApi(run.run_id)
    await refresh()
    message.showSuccess(null, '集群维护已请求取消')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '取消集群维护失败')
  }
}

function openRelease(runId: string, batchId: string) {
  if (!canReleaseBatches.value) return
  releaseTarget.value = { runId, batchId }
  releaseReason.value = ''
  releaseDialogOpen.value = true
}

async function release() {
  if (!canReleaseBatches.value || !releaseTarget.value || !releaseReason.value.trim()) return
  submitting.value = true
  try {
    await releaseClusterMaintenanceBatchApi(releaseTarget.value.runId, releaseTarget.value.batchId, releaseReason.value.trim())
    releaseDialogOpen.value = false
    await refresh()
    message.showSuccess(null, '已人工放行')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '人工放行失败')
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  const remediation = route.query.remediation_packages
  if (typeof remediation === 'string' && remediation) {
    actionType.value = 'system_maintenance'
    operation.value = 'upgrade_packages'
    remediationPackages.value = remediation
  }
  void (async () => {
    await refresh()
    await applyPatchRemediationScope()
  })()
})

onBeforeUnmount(() => {
  for (const client of streamClients.values()) client.close()
  streamClients.clear()
})
</script>

<template>
  <section class="sm-page cluster-maintenance">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon" aria-hidden="true">
          <v-icon icon="mdi-wrench-clock-outline" size="24" />
        </div>
        <div>
          <h1 class="sm-page__heading">集群滚动维护</h1>
        </div>
      </div>
      <div class="sm-page__actions">
        <v-btn-toggle v-model="activeViewTab" mandatory density="compact" variant="outlined" divided color="primary" class="mr-2">
          <v-btn value="runs" size="small">滚动维护</v-btn>
          <v-btn value="policies" size="small" data-testid="cluster-maintenance-policies-tab">全局策略</v-btn>
        </v-btn-toggle>
        <v-btn data-testid="cluster-maintenance-refresh" icon="mdi-refresh" variant="text" title="刷新维护任务" :loading="loading" @click="refresh" />
      </div>
    </header>

    <section v-if="activeViewTab === 'policies'" class="sm-panel">
      <div class="sm-panel__body">
        <ClusterGlobalPoliciesPanel />
      </div>
    </section>

    <template v-else>
    <section v-if="canExecuteRuns" class="sm-panel">
      <div class="sm-panel__body cluster-maintenance__form">
        <div class="cluster-maintenance__step">
          <div class="cluster-maintenance__step-header">
            <div class="cluster-maintenance__step-title">
              <span class="cluster-maintenance__step-badge">1</span>
              <h2 class="cluster-maintenance__section-title">选择维护目标节点</h2>
            </div>
            <v-chip size="small" variant="tonal" :color="effectiveNodeUuids.length ? 'primary' : 'default'">
              已选 {{ effectiveNodeUuids.length }} 台{{ excludedNodeUuids.length ? `（已排除 ${excludedNodeUuids.length}）` : '' }}
            </v-chip>
          </div>

          <v-select
            v-model="selectedNodeUuids"
            required
            hide-details="auto"
            variant="outlined"
            density="comfortable"
            :items="nodeOptions"
            label="目标节点"
            multiple
            chips
            closable-chips
          />

          <div class="cluster-maintenance__quick-targets">
            <div class="cluster-maintenance__group-target">
              <v-select
                v-model="selectedGroupId"
                :items="groupOptions"
                label="从节点组添加"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                clearable
              />
              <v-btn data-testid="cluster-maintenance-add-group" variant="tonal" :disabled="selectedGroupId === null" @click="addSelectedGroupTargets">展开并添加</v-btn>
            </div>
            <div class="cluster-maintenance__group-target">
              <v-select
                v-model="selectedTag"
                :items="tagOptions"
                label="按标签添加"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                clearable
              />
              <v-btn data-testid="cluster-maintenance-add-tag" variant="tonal" :disabled="!selectedTag" @click="addSelectedTagTargets">匹配并添加</v-btn>
            </div>
          </div>

          <v-expansion-panels v-model="showMoreTargets" variant="accordion" class="cluster-maintenance__accordion">
            <v-expansion-panel>
              <v-expansion-panel-title class="text-body-2 font-weight-medium">
                按属性批量筛选与排除节点（区域 / 角色 / 硬件 / 资源池 / 系统）
              </v-expansion-panel-title>
              <v-expansion-panel-text>
                <div class="d-flex flex-column ga-3 pt-1">
                  <v-select
                    v-model="excludedNodeUuids"
                    :items="nodeOptions"
                    label="排除节点（提交前从目标范围剔除）"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    multiple
                    chips
                    clearable
                  />
                  <div class="cluster-maintenance__target-grid">
                    <div class="cluster-maintenance__group-target"><v-select v-model="selectedRegionTag" :items="regionTagOptions" label="按数据中心/区域标签添加" placeholder="region: / datacenter:" variant="outlined" density="comfortable" hide-details clearable /><v-btn data-testid="cluster-maintenance-add-region" variant="tonal" :disabled="!selectedRegionTag" @click="selectedRegionTag && addMatchingTagTargets(selectedRegionTag, '数据中心/区域')">添加</v-btn></div>
                    <div class="cluster-maintenance__group-target"><v-select v-model="selectedRoleTag" :items="roleTagOptions" label="按角色标签添加" placeholder="role:" variant="outlined" density="comfortable" hide-details clearable /><v-btn data-testid="cluster-maintenance-add-role" variant="tonal" :disabled="!selectedRoleTag" @click="selectedRoleTag && addMatchingTagTargets(selectedRoleTag, '角色')">添加</v-btn></div>
                    <div class="cluster-maintenance__group-target"><v-select v-model="selectedHardwareTag" :items="hardwareTagOptions" label="按硬件标签添加" placeholder="hardware:" variant="outlined" density="comfortable" hide-details clearable /><v-btn data-testid="cluster-maintenance-add-hardware" variant="tonal" :disabled="!selectedHardwareTag" @click="selectedHardwareTag && addMatchingTagTargets(selectedHardwareTag, '硬件')">添加</v-btn></div>
                    <div class="cluster-maintenance__group-target"><v-select v-model="selectedPoolTag" :items="poolTagOptions" label="按资源池标签添加" placeholder="pool:" variant="outlined" density="comfortable" hide-details clearable /><v-btn data-testid="cluster-maintenance-add-pool" variant="tonal" :disabled="!selectedPoolTag" @click="selectedPoolTag && addMatchingTagTargets(selectedPoolTag, '资源池')">添加</v-btn></div>
                  </div>
                  <div class="cluster-maintenance__group-target">
                    <v-select v-model="selectedPlatform" :items="platformOptions" label="按操作系统添加" variant="outlined" density="comfortable" hide-details clearable />
                    <v-btn data-testid="cluster-maintenance-add-platform" variant="tonal" :disabled="!selectedPlatform" @click="addSelectedPlatformTargets">匹配并添加</v-btn>
                  </div>
                </div>
              </v-expansion-panel-text>
            </v-expansion-panel>
          </v-expansion-panels>
        </div>

        <v-divider />

        <div class="cluster-maintenance__step">
          <div class="cluster-maintenance__step-header">
            <div class="cluster-maintenance__step-title">
              <span class="cluster-maintenance__step-badge">2</span>
              <h2 class="cluster-maintenance__section-title">选择维护类型与参数</h2>
            </div>
          </div>

          <div class="cluster-maintenance__toggles mb-3">
            <v-btn-toggle :model-value="actionType" mandatory variant="outlined" color="primary" @update:model-value="switchActionType">
              <v-btn value="system_maintenance">软件包维护</v-btn>
              <v-btn value="maintenance_preview">Docker 清理</v-btn>
              <v-btn value="package_cache_preview">包缓存清理</v-btn>
              <v-btn value="system_operation">重启或关机</v-btn>
              <v-btn value="system_management">服务或防火墙</v-btn>
              <v-btn value="agent_upgrade">Agent 升级</v-btn>
            </v-btn-toggle>
            <v-btn-toggle v-if="actionType === 'system_management'" :model-value="managementDomain" mandatory variant="outlined" color="primary" @update:model-value="switchManagementDomain">
              <v-btn value="service">服务维护</v-btn>
              <v-btn value="firewall">防火墙规则</v-btn>
            </v-btn-toggle>
          </div>

          <v-select
            v-if="actionType !== 'maintenance_preview' && actionType !== 'package_cache_preview' && actionType !== 'agent_upgrade'"
            v-model="operation"
            required
            hide-details="auto"
            variant="outlined"
            density="comfortable"
            :items="actionOptions"
            label="维护操作"
          />
          <v-text-field
            v-if="['install_packages', 'remove_packages', 'upgrade_packages'].includes(operation)"
            v-model="remediationPackages"
            required
            hide-details="auto"
            variant="outlined"
            density="comfortable"
            placeholder="例如 openssl, curl"
            label="软件包名（逗号分隔）"
            maxlength="4096"
          />
          <v-text-field
            v-if="actionType === 'system_management' && managementDomain === 'service'"
            v-model="managementServiceId"
            required
            hide-details="auto"
            variant="outlined"
            density="comfortable"
            placeholder="例如 sshd 或 nginx"
            label="服务标识"
            maxlength="128"
            autocomplete="off"
          />

          <div v-if="actionType === 'system_management' && managementDomain === 'firewall'" class="cluster-maintenance__firewall-rule">
            <v-text-field v-model="firewallRuleName" required hide-details="auto" variant="outlined" density="comfortable" label="规则名称" maxlength="128" autocomplete="off" />
            <v-select v-model="firewallDirection" :items="[{ title: '入站', value: 'in' }, { title: '出站', value: 'out' }]" variant="outlined" density="comfortable" hide-details="auto" label="方向" />
            <v-select v-model="firewallAction" :items="[{ title: '允许', value: 'allow' }, { title: '拒绝', value: 'deny' }, { title: '拒绝并响应', value: 'reject' }]" variant="outlined" density="comfortable" hide-details="auto" label="动作" />
            <v-select v-model="firewallProtocol" :items="[{ title: 'TCP', value: 'tcp' }, { title: 'UDP', value: 'udp' }]" variant="outlined" density="comfortable" hide-details="auto" label="协议" />
            <v-text-field v-model="firewallDestinationPorts" variant="outlined" density="comfortable" label="目标端口（逗号分隔）" maxlength="255" placeholder="例如 80, 443, 8000-8080" hint="仅支持 1-65535 或端口范围" persistent-hint />
          </div>

          <div v-if="actionType === 'agent_upgrade'" class="cluster-maintenance__firewall-rule">
            <v-text-field v-model="agentTargetVersion" variant="outlined" density="comfortable" hide-details="auto" label="目标 Agent 版本（可选）" maxlength="64" />
            <v-text-field v-model="agentSourceUrl" required hide-details="auto" variant="outlined" density="comfortable" label="升级制品 HTTPS 地址" maxlength="2048" />
            <v-text-field v-model="agentSourceSha256" required hide-details="auto" variant="outlined" density="comfortable" label="升级制品 SHA-256" maxlength="64" />
            <v-text-field v-model="agentRequirementsUrl" variant="outlined" density="comfortable" hide-details="auto" label="依赖清单 HTTPS 地址" maxlength="2048" />
            <v-text-field v-model="agentRequirementsSha256" variant="outlined" density="comfortable" hide-details="auto" label="依赖清单 SHA-256" maxlength="64" />
          </div>

          <div v-if="actionType === 'maintenance_preview'" class="cluster-maintenance__docker-preview">
            <div class="cluster-maintenance__docker-actions">
              <v-btn data-testid="cluster-docker-preview-request" color="primary" variant="tonal" :disabled="!effectiveNodeUuids.length" :loading="dockerPreviewLoading" @click="requestDockerPreviews">采集 Docker 预览</v-btn>
              <v-btn v-if="Object.keys(dockerPreviews).length" data-testid="cluster-docker-preview-refresh" variant="text" :loading="dockerPreviewLoading" @click="refreshDockerPreviews">刷新预览</v-btn>
            </div>
            <v-alert v-if="!Object.keys(dockerPreviews).length" density="compact" type="info" variant="tonal">选择目标节点后采集只读 Docker 预览</v-alert>
            <v-expansion-panels v-else variant="accordion">
              <v-expansion-panel v-for="nodeUuid in effectiveNodeUuids" :key="nodeUuid">
                <v-expansion-panel-title>{{ nodes.find(item => item.uuid === nodeUuid)?.name || nodeUuid }} · {{ dockerPreviews[nodeUuid]?.status || '未采集' }}</v-expansion-panel-title>
                <v-expansion-panel-text v-if="dockerPreviews[nodeUuid]">
                  <v-alert v-if="dockerPreviews[nodeUuid].error_message" density="compact" type="error" variant="tonal">{{ dockerPreviews[nodeUuid].error_message }}</v-alert>
                  <v-list density="compact">
                    <v-list-item v-for="item in dockerPreviews[nodeUuid].items" :key="`${nodeUuid}:${item.resource_type}:${item.resource_id}`">
                      <template #prepend><v-checkbox v-if="canSelectDockerItem(nodeUuid, item)" v-model="dockerSelections[nodeUuid]" :value="item.resource_id" density="compact" hide-details /></template>
                      <v-list-item-title>{{ item.resource_type }}: {{ item.resource_id }}</v-list-item-title>
                      <v-list-item-subtitle>预计 {{ item.reclaimable_bytes }} B<span v-if="item.protected">；受保护：{{ item.protection_reason || '策略' }}</span></v-list-item-subtitle>
                    </v-list-item>
                  </v-list>
                  <v-checkbox v-if="dockerPreviews[nodeUuid].items.some(item => item.resource_type === 'volume' && item.protection_reason === 'volume_default')" :model-value="dockerVolumeDeletion[nodeUuid] || false" label="允许删除未使用数据卷（双人审批）" density="compact" hide-details @update:model-value="updateDockerVolumeDeletion(nodeUuid, Boolean($event))" />
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </div>

          <div v-if="actionType === 'package_cache_preview'" class="cluster-maintenance__docker-preview">
            <div class="cluster-maintenance__docker-actions">
              <v-btn data-testid="cluster-package-cache-preview-request" color="primary" variant="tonal" :disabled="!effectiveNodeUuids.length" :loading="packageCachePreviewLoading" @click="requestPackageCachePreviews">采集包缓存预览</v-btn>
              <v-btn v-if="Object.keys(packageCachePreviews).length" data-testid="cluster-package-cache-preview-refresh" variant="text" :loading="packageCachePreviewLoading" @click="refreshPackageCachePreviews">刷新预览</v-btn>
            </div>
            <v-alert v-if="!Object.keys(packageCachePreviews).length" density="compact" type="info" variant="tonal">选择目标节点后采集只读包缓存预览</v-alert>
            <v-expansion-panels v-else variant="accordion">
              <v-expansion-panel v-for="nodeUuid in effectiveNodeUuids" :key="nodeUuid">
                <v-expansion-panel-title>{{ nodes.find(item => item.uuid === nodeUuid)?.name || nodeUuid }} · {{ packageCachePreviews[nodeUuid]?.status || '未采集' }}</v-expansion-panel-title>
                <v-expansion-panel-text v-if="packageCachePreviews[nodeUuid]">
                  <v-alert v-if="packageCachePreviews[nodeUuid].error_message" density="compact" type="error" variant="tonal">{{ packageCachePreviews[nodeUuid].error_message }}</v-alert>
                  <v-list density="compact"><v-list-item v-for="item in packageCachePreviews[nodeUuid].items" :key="`${nodeUuid}:${item.resource_id}`"><template #prepend><v-checkbox v-if="canSelectPackageCacheItem(item)" v-model="packageCacheSelections[nodeUuid]" :value="item.resource_id" :aria-label="`选择缓存来源 ${item.resource_id}`" density="compact" hide-details /></template><v-list-item-title>缓存来源: {{ item.resource_id }}</v-list-item-title><v-list-item-subtitle>预计 {{ item.reclaimable_bytes }} B<span v-if="item.protected">；受保护：{{ item.protection_reason || '策略' }}</span></v-list-item-subtitle></v-list-item></v-list>
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </div>
        </div>

        <v-divider />

        <div class="cluster-maintenance__step">
          <div class="cluster-maintenance__step-header">
            <div class="cluster-maintenance__step-title">
              <span class="cluster-maintenance__step-badge">3</span>
              <h2 class="cluster-maintenance__section-title">发布策略与提交</h2>
            </div>
          </div>

          <div class="cluster-maintenance__policy-summary">
            <v-icon icon="mdi-tune-variant" size="18" class="text-medium-emphasis" />
            <span>{{ policySummaryText }}</span>
          </div>

          <v-expansion-panels v-model="showPolicySettings" variant="accordion" class="cluster-maintenance__accordion">
            <v-expansion-panel>
              <v-expansion-panel-title class="text-body-2 font-weight-medium">
                高级发布批次与健康检查参数（可选）
              </v-expansion-panel-title>
              <v-expansion-panel-text>
                <div class="d-flex flex-column ga-4 pt-2">
                  <div class="cluster-maintenance__policy">
                    <v-text-field v-model.number="batchSize" type="number" min="1" max="100" variant="outlined" density="comfortable" hide-details="auto" label="批次大小" />
                    <v-text-field v-model.number="batchPercentage" type="number" min="1" max="100" variant="outlined" density="comfortable" hide-details="auto" label="批次百分比（可选，优先）" />
                    <v-text-field v-model.number="maxConcurrent" type="number" min="1" max="100" variant="outlined" density="comfortable" label="最大并发节点数（可选）" hint="限制同一批次同时下发的节点数" persistent-hint />
                    <v-text-field v-model.number="batchIntervalSeconds" type="number" min="0" max="3600" variant="outlined" density="comfortable" label="批次间隔（秒）" hint="上一批通过并退出维护模式后再等待" persistent-hint />
                    <v-text-field v-model.number="maxUnavailable" type="number" min="1" max="100" variant="outlined" density="comfortable" hide-details="auto" label="最大不可用数" />
                    <v-text-field v-model.number="deadlineMinutes" type="number" min="5" max="10080" variant="outlined" density="comfortable" hide-details="auto" label="截止时间（分钟）" />
                    <v-switch v-model="canary" color="primary" inset hide-details label="先执行金丝雀批次" />
                  </div>
                  <v-divider />
                  <div class="cluster-maintenance__health-policy">
                    <v-text-field v-model="minimumAgentVersion" variant="outlined" density="comfortable" hide-details="auto" label="最低 Agent 版本（可选）" maxlength="64" />
                    <v-switch v-model="requireTimeSynchronized" color="primary" inset hide-details label="要求时间已同步" />
                    <v-text-field v-model.number="healthTimeoutSeconds" type="number" min="30" max="3600" variant="outlined" density="comfortable" hide-details="auto" label="健康检查超时（秒）" />
                    <v-text-field v-model.number="healthRetryIntervalSeconds" type="number" min="10" max="300" variant="outlined" density="comfortable" hide-details="auto" label="健康检查重试间隔（秒）" />
                    <v-text-field v-model.number="healthMaxAttempts" type="number" min="1" max="20" variant="outlined" density="comfortable" hide-details="auto" label="健康检查最大尝试次数" />
                  </div>
                </div>
              </v-expansion-panel-text>
            </v-expansion-panel>
          </v-expansion-panels>

          <div class="cluster-maintenance__actions">
            <div v-if="submitValidationHint" class="cluster-maintenance__validation-hint">
              <v-icon icon="mdi-information-outline" size="16" />
              <span>{{ submitValidationHint }}</span>
            </div>
            <v-spacer />
            <v-btn data-testid="cluster-maintenance-create" color="primary" variant="flat" :disabled="!canSubmit" :loading="submitting" @click="submit">创建滚动维护</v-btn>
          </div>
        </div>
      </div>
    </section>

    <section v-if="canViewRuns" class="sm-panel">
      <div class="sm-panel__body cluster-maintenance__runs">
      <div class="cluster-maintenance__step-header">
        <h2 class="cluster-maintenance__section-title">运行详情</h2>
        <v-chip size="small" variant="tonal">共 {{ runs.length }} 项</v-chip>
      </div>
      <div v-if="!runs.length" class="cluster-maintenance__empty">
        <StateIllustration name="no-scheduled-jobs" :width="144" />
        <p class="text-body-2 text-medium-emphasis mb-0">暂无集群维护任务，可在上方配置目标节点与操作后发起滚动维护。</p>
      </div>
      <v-expansion-panels v-else variant="accordion">
        <v-expansion-panel v-for="run in runs" :key="run.run_id">
          <v-expansion-panel-title>{{ run.status }} · {{ run.target_snapshot.length }} 个节点 · {{ run.action_snapshot.operation }}</v-expansion-panel-title>
          <v-expansion-panel-text>
            <div class="cluster-maintenance__run-meta">截止：{{ displayBrowserDateTime(run.deadline_at, '-') }}<span v-if="run.failure_reason">；{{ run.failure_reason }}</span></div>
            <div class="d-flex flex-wrap ga-2 mb-2">
              <v-btn size="small" variant="text" :loading="timelineLoading[run.run_id] || false" @click="loadTimeline(run.run_id)">审计时间线</v-btn>
              <v-btn v-if="canExecuteRuns && !['completed', 'partially_completed', 'failed', 'cancelled'].includes(run.status)" size="small" color="warning" variant="tonal" @click="cancel(run)">取消</v-btn>
            </div>
            <v-list v-if="timelines[run.run_id]" density="compact" class="cluster-maintenance__timeline">
              <v-list-item v-for="entry in timelines[run.run_id]" :key="entry.audit_id" :title="entry.phase || entry.content" :subtitle="`${entry.status} · ${displayBrowserDateTime(entry.time, '-')}`" />
            </v-list>
            <v-list density="compact">
              <v-list-item v-for="batch in run.batches" :key="batch.batch_id">
                <v-list-item-title>批次 {{ batch.ordinal }} · {{ batch.status }} · 尝试 {{ batch.attempt }}</v-list-item-title>
                <v-list-item-subtitle>节点：{{ batch.nodes.map(item => `${item.node_uuid} (${item.status}${item.recovery_action?.status ? `，恢复:${item.recovery_action.status}` : ''})`).join('；') }}</v-list-item-subtitle>
                <div v-if="batch.health_gates.length" class="cluster-maintenance__gates">健康检查：{{ batch.health_gates.map(healthGateSummary).join('；') }}</div>
                <template #append>
                  <v-btn v-if="canReleaseBatches && batch.status === 'paused'" size="small" color="warning" variant="text" @click="openRelease(run.run_id, batch.batch_id)">人工放行</v-btn>
                </template>
              </v-list-item>
            </v-list>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
      </div>
    </section>

    <v-dialog v-if="canReleaseBatches" v-model="releaseDialogOpen" width="calc(100vw - 24px)" max-width="520" scrollable>
      <v-card>
        <v-card-title class="text-subtitle-1">人工放行</v-card-title>
        <v-card-text><v-textarea v-model="releaseReason" required hide-details="auto" variant="outlined" density="comfortable" label="放行原因" maxlength="512" /></v-card-text>
        <v-card-actions><v-spacer /><v-btn variant="text" @click="releaseDialogOpen = false">取消</v-btn><v-btn color="warning" variant="flat" :disabled="!releaseReason.trim()" :loading="submitting" @click="release">放行</v-btn></v-card-actions>
      </v-card>
    </v-dialog>
    </template>
  </section>
</template>

<style scoped>
.cluster-maintenance__form { display: grid; gap: 20px; }
.cluster-maintenance__step { display: grid; gap: 14px; }
.cluster-maintenance__step-header { align-items: center; display: flex; flex-wrap: wrap; gap: 10px; justify-content: space-between; }
.cluster-maintenance__step-title { align-items: center; display: flex; gap: 10px; }
.cluster-maintenance__step-badge { align-items: center; background: rgba(var(--v-theme-primary), 0.12); color: rgb(var(--v-theme-primary)); display: inline-flex; font-size: 13px; font-weight: 700; height: 24px; justify-content: center; border-radius: 999px; width: 24px; }
.cluster-maintenance__quick-targets { display: grid; gap: 12px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.cluster-maintenance__accordion :deep(.v-expansion-panel) { background: rgba(var(--v-theme-surface-variant), 0.25); }
.cluster-maintenance__policy-summary { align-items: center; background: rgba(var(--v-theme-surface-variant), 0.35); border-radius: 8px; color: rgba(var(--v-theme-on-surface), .78); display: flex; font-size: 13px; gap: 8px; padding: 10px 14px; }
.cluster-maintenance__toggles { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.cluster-maintenance__toggles :deep(.v-btn-toggle) { flex-wrap: wrap; height: auto; }
.cluster-maintenance__actions { align-items: center; display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; }
.cluster-maintenance__validation-hint { align-items: center; color: rgba(var(--v-theme-on-surface), .68); display: inline-flex; font-size: 13px; gap: 6px; }
.cluster-maintenance__policy { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; align-items: center; }
.cluster-maintenance__health-policy { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; align-items: center; }
.cluster-maintenance__group-target { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; }
.cluster-maintenance__target-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.cluster-maintenance__runs { display: grid; gap: 12px; }
.cluster-maintenance__empty { align-items: center; display: flex; flex-direction: column; justify-content: center; padding: 28px 16px; text-align: center; }
.cluster-maintenance__firewall-rule { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.cluster-maintenance__docker-preview { display: grid; gap: 12px; }
.cluster-maintenance__docker-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.cluster-maintenance__form :deep(input), .cluster-maintenance__form :deep(button) { scroll-margin-top: 80px; }
.cluster-maintenance__timeline { max-height: 240px; overflow: auto; }
.cluster-maintenance__section-title { margin: 0; font-size: 16px; font-weight: 600; }
.cluster-maintenance__run-meta, .cluster-maintenance__gates { margin: 8px 0; color: rgba(var(--v-theme-on-surface), .7); font-size: 13px; overflow-wrap: anywhere; }
@media (max-width: 800px) { .cluster-maintenance__quick-targets, .cluster-maintenance__policy, .cluster-maintenance__health-policy, .cluster-maintenance__firewall-rule, .cluster-maintenance__group-target, .cluster-maintenance__target-grid { grid-template-columns: 1fr; } }
</style>
