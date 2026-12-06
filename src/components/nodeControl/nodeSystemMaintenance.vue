<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import NodeOfflineOverlay from '@/components/nodeControl/nodeOfflineOverlay.vue'
import NodeNetworkDiagnostics from './NodeNetworkDiagnostics.vue'
import NodeDiagnosticPackage from './NodeDiagnosticPackage.vue'
import NodeInventoryPanel from './NodeInventoryPanel.vue'
import NodePackageInventoryPanel from './NodePackageInventoryPanel.vue'
import NodeMaintenancePreviewPanel from './NodeMaintenancePreviewPanel.vue'
import NodeMaintenanceProtectionRules from './NodeMaintenanceProtectionRules.vue'
import NodePatchAssessmentPanel from './NodePatchAssessmentPanel.vue'
import NodeSbomPanel from './NodeSbomPanel.vue'
import NodeVulnerabilityPanel from './NodeVulnerabilityPanel.vue'
import NodeSystemLogs from './NodeSystemLogs.vue'
import { hasPermission } from '@/shared/session/user'
import { NodeSystemMaintenanceStreamClient } from '@/shared/realtime/nodeSystemMaintenanceStream'
import {
  cancelNodeSystemMaintenanceOperationApi,
  confirmNodeSystemMaintenanceOperationApi,
  createNodeSystemMaintenanceOperationApi,
  getNodeSystemMaintenanceProfileApi,
  getNodeSystemMaintenanceOperationApi,
  listNodeSystemMaintenanceOperationsApi,
  getNodeMaintenanceModeApi,
  enterNodeMaintenanceModeApi,
  exitNodeMaintenanceModeApi,
  extendNodeMaintenanceModeApi,
  preflightNodeSystemMaintenanceApi,
  createNodeAgentUpgradeOperationApi,
  listNodeAgentUpgradeOperationsApi,
  type NodeMaintenanceOperation,
} from '@/shared/api/node_manager'

const props = defineProps<{ nodeUuid: string; online: boolean }>()
const { t } = useI18n()
const route = useRoute() ?? { query: {} }
const initialPreviewId = computed(() => {
  const value = route.query.preview_id
  return typeof value === 'string' && /^[0-9a-f-]{8,64}$/i.test(value) ? value : ''
})
const initialOperationId = computed(() => {
  const value = route.query.operation_id
  return typeof value === 'string' && /^[0-9a-f-]{8,64}$/i.test(value) ? value : ''
})
const profile = ref<Record<string, any> | null>(null)
const executionIdentity = computed(() => {
  const values = 'node.control.systemMaintenance.values'
  const accountType = profile.value?.os_family === 'windows' ? 'administrator' : 'root'
  const status = profile.value?.elevated === true ? 'Yes' : 'No'
  return `${profile.value?.execution_identity || t(`${values}.unknown`)}${t(`${values}.${accountType}${status}`)}`
})
const operations = ref<Record<string, any>[]>([])
const focusedOperation = ref<Record<string, any> | null>(null)
const selected = ref<NodeMaintenanceOperation>('check_system_updates')
const query = ref('')
const selectedPackageIds = ref<string[]>([])
const packageOptions = ref<{ title: string; value: string; kind: 'formula' | 'cask' }[]>([])
const selectedUpdateIds = ref<string[]>([])
const packageKind = ref<'formula' | 'cask'>('formula')
const loading = ref(false)
const preflight = ref<Record<string, any> | null>(null)
const pendingConfirmation = ref<{ id: string; token: string } | null>(null)
const confirmationOpen = ref(false)
const maintenanceWindow = ref<Record<string, any> | null>(null)
const maintenanceReason = ref('')
const maintenanceDuration = ref(120)
const maintenanceExtensionDuration = ref(120)
const maintenanceStrategy = ref<'block_only' | 'wait' | 'drain' | 'pause'>('drain')
const agentUpgradeVersion = ref('')
const agentUpgradeSourceUrl = ref('')
const agentUpgradeSourceSha256 = ref('')
const agentUpgradeRequirementsUrl = ref('')
const agentUpgradeRequirementsSha256 = ref('')
const agentUpgradeOperations = ref<Record<string, any>[]>([])
let maintenanceStream: NodeSystemMaintenanceStreamClient | null = null

const capabilitySet = computed(() => new Set(profile.value?.capabilities || []))
/** 维护操作标识 → 本地化标签；用 computed 以便跟随语言切换。 */
const operationLabels = computed<Partial<Record<NodeMaintenanceOperation, string>>>(() => ({
  check_system_updates: t('node.control.systemMaintenance.ops.check_system_updates'), install_system_updates: t('node.control.systemMaintenance.ops.install_system_updates'), get_reboot_required: t('node.control.systemMaintenance.ops.get_reboot_required'),
  check_package_updates: t('node.control.systemMaintenance.ops.check_package_updates'), refresh_package_metadata: t('node.control.systemMaintenance.ops.refresh_package_metadata'),
  list_installed_packages: t('node.control.systemMaintenance.ops.list_installed_packages'), search_packages: t('node.control.systemMaintenance.ops.search_packages'), get_package_info: t('node.control.systemMaintenance.ops.get_package_info'),
  install_packages: t('node.control.systemMaintenance.ops.install_packages'), remove_packages: t('node.control.systemMaintenance.ops.remove_packages'), upgrade_packages: t('node.control.systemMaintenance.ops.upgrade_packages'),
  upgrade_all_packages: t('node.control.systemMaintenance.ops.upgrade_all_packages'), clean_package_cache: t('node.control.systemMaintenance.ops.clean_package_cache'),
  autoremove_packages: t('node.control.systemMaintenance.ops.autoremove_packages'), repair_package_manager: t('node.control.systemMaintenance.ops.repair_package_manager'), release_upgrade: t('node.control.systemMaintenance.ops.release_upgrade'),
}))
const systemUpdateOperations = new Set<NodeMaintenanceOperation>(['check_system_updates', 'install_system_updates', 'get_reboot_required'])
const maintenanceOperationItems = computed(() => {
  const capabilities = (profile.value?.capabilities || [] as string[])
    .filter((operation: string): operation is NodeMaintenanceOperation => operation in operationLabels.value)
  const system: NodeMaintenanceOperation[] = capabilities.filter((operation: NodeMaintenanceOperation) => systemUpdateOperations.has(operation))
  const packages: NodeMaintenanceOperation[] = capabilities.filter((operation: NodeMaintenanceOperation) => !systemUpdateOperations.has(operation))
  const platform = profile.value?.os_family
  const systemTitle = platform === 'windows'
    ? t('node.control.systemMaintenance.operationTitles.win')
    : (platform === 'macos' ? t('node.control.systemMaintenance.operationTitles.mac') : t('node.control.systemMaintenance.operationTitles.sys'))
  const packageTitle = platform === 'windows'
    ? t('node.control.systemMaintenance.operationTitles.winget')
    : (platform === 'macos'
      ? t('node.control.systemMaintenance.operationTitles.brew')
      : t('node.control.systemMaintenance.operationTitles.pkg', { manager: profile.value?.package_manager || t('node.control.systemMaintenance.operationTitles.pkgFallback') }))
  const items: Array<{ type?: 'subheader'; title: string; value?: NodeMaintenanceOperation }> = []
  for (const [title, operations] of [[systemTitle, system], [packageTitle, packages]] as const) {
    if (!operations.length) continue
    items.push({ type: 'subheader', title })
    items.push(...operations.map(operation => ({ title: operationLabels.value[operation] || operation, value: operation })))
  }
  return items
})
const mutating = computed(() => !['check_system_updates', 'check_package_updates', 'list_installed_packages', 'search_packages', 'get_package_info', 'get_reboot_required'].includes(selected.value))
const isBrew = computed(() => profile.value?.package_manager === 'brew')
const maintenanceEnabled = computed(() => profile.value?.system_maintenance_enabled === true)
const dockerEnabled = computed(() => profile.value?.enabled_features?.docker_manager === true)
const agentUpgradeEnabled = computed(() => profile.value?.enabled_features?.node_upgrade === true)
const availableUpdates = computed(() => focusedOperation.value?.result?.result?.updates || [])
const availablePackages = computed(() => focusedOperation.value?.result?.result?.packages || [])
const selectedUpdatesActionLabel = computed(() => focusedOperation.value?.operation === 'check_package_updates'
  ? t('node.control.systemMaintenance.actions.upgradeSelectedPackages')
  : t('node.control.systemMaintenance.actions.installSelectedUpdates'))
const canViewMaintenance = computed(() => hasPermission('node.maintenance.read'))
const canExecuteMaintenance = computed(() => hasPermission('node.maintenance.execute'))
const canManageMaintenance = computed(() => hasPermission('node.maintenance.manage'))
const canViewDiagnostics = computed(() => hasPermission('node.diagnostics.read'))
const canViewLogs = computed(() => hasPermission('node.logs.read'))
const canViewInventory = computed(() => hasPermission('node.inventory.read'))
const canViewPatchAssessment = computed(() => hasPermission('node.patch.read'))
const canViewVulnerabilities = computed(() => hasPermission('node.vulnerability.read'))
const selectedOperationPermission = computed(() => {
  if (['remove_packages', 'autoremove_packages', 'install_system_updates', 'upgrade_all_packages', 'repair_package_manager', 'release_upgrade'].includes(selected.value)) {
    return canManageMaintenance.value
  }
  if (mutating.value) return canExecuteMaintenance.value
  return canViewMaintenance.value
})
const agentUpgradeValid = computed(() => [agentUpgradeSourceUrl.value, agentUpgradeRequirementsUrl.value].every(value => /^https:\/\/[^\s/?#]+[^\s]*$/i.test(value)) && [agentUpgradeSourceSha256.value, agentUpgradeRequirementsSha256.value].every(value => /^[a-f0-9]{64}$/.test(value)))

function responseData(response: any) {
  // axios 拦截器会返回业务包络；测试和少数调用方仍可能提供 AxiosResponse。
  return response?.data?.data ?? response?.data ?? response ?? null
}

function requestBody() {
  return { operation: selected.value, packages: selectedPackageIds.value, update_ids: selectedUpdateIds.value, query: query.value.trim(), package_kind: packageKind.value, idempotency_key: crypto.randomUUID() }
}
function applySearchResults(operation: Record<string, any> | null) {
  const items = operation?.result?.result?.packages
  if (!Array.isArray(items)) return
  packageOptions.value = items
    .filter((item: any) => item && typeof item.id === 'string' && typeof item.name === 'string' && (item.kind === 'formula' || item.kind === 'cask'))
    .map((item: any) => ({ title: item.name, value: item.id, kind: item.kind }))
  selectedPackageIds.value = selectedPackageIds.value.filter(id => packageOptions.value.some(option => option.value === id))
}
async function focusOperation(item: Record<string, any>) {
  if (!props.nodeUuid || !item?.operation_id) return
  const response = await getNodeSystemMaintenanceOperationApi(props.nodeUuid, item.operation_id)
  focusedOperation.value = responseData(response)
  applySearchResults(focusedOperation.value)
}
function connectMaintenanceStream(operationId: string) {
  maintenanceStream?.close()
  if (!operationId) return
  maintenanceStream = new NodeSystemMaintenanceStreamClient(operationId)
  maintenanceStream.onEvent(event => {
    const existingLogs = focusedOperation.value?.operation_id === operationId ? focusedOperation.value.logs : undefined
    focusedOperation.value = { ...focusedOperation.value, ...event.operation, ...(existingLogs ? { logs: existingLogs } : {}) }
    const index = operations.value.findIndex(item => item.operation_id === operationId)
    if (index >= 0) operations.value[index] = event.operation
  })
  void maintenanceStream.connect()
}
function prepareSelectedUpdates() {
  if (focusedOperation.value?.operation === 'check_package_updates') {
    const selectedItems = availableUpdates.value.filter((item: any) => selectedUpdateIds.value.includes(item.id))
    const kinds = [...new Set(selectedItems.map((item: any) => item.categories?.includes('cask') ? 'cask' : 'formula'))]
    if (kinds.length !== 1) {
      message.showError(null, t('node.control.systemMaintenance.messages.formulaCaskSeparate'))
      return
    }
    selected.value = 'upgrade_packages'
    selectedPackageIds.value = selectedUpdateIds.value
    packageKind.value = kinds[0] as 'formula' | 'cask'
    selectedUpdateIds.value = []
  } else {
    selected.value = 'install_system_updates'
  }
  preflight.value = null
}
async function refresh() {
  if (!props.nodeUuid || !canViewMaintenance.value) return
  loading.value = true
  try {
    const [profileResponse, historyResponse, modeResponse, agentUpgradeResponse] = await Promise.all([
      getNodeSystemMaintenanceProfileApi(props.nodeUuid), listNodeSystemMaintenanceOperationsApi(props.nodeUuid),
      getNodeMaintenanceModeApi(props.nodeUuid),
      listNodeAgentUpgradeOperationsApi(props.nodeUuid),
    ])
    profile.value = responseData(profileResponse)
    operations.value = responseData(historyResponse) || []
    for (const item of operations.value) applySearchResults(item)
    const mode = responseData(modeResponse)
    maintenanceWindow.value = mode?.status && mode.status !== 'none' ? mode : null
    agentUpgradeOperations.value = responseData(agentUpgradeResponse)?.items || []
    if (initialOperationId.value) {
      const detail = await getNodeSystemMaintenanceOperationApi(props.nodeUuid, initialOperationId.value)
      focusedOperation.value = responseData(detail)
      applySearchResults(focusedOperation.value)
    }
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.loadProfileFailed'))
  } finally { loading.value = false }
}
async function submitAgentUpgrade() {
  if (!props.nodeUuid || !agentUpgradeEnabled.value || !agentUpgradeValid.value || !canManageMaintenance.value) return
  loading.value = true
  try {
    await createNodeAgentUpgradeOperationApi(props.nodeUuid, { target_version: agentUpgradeVersion.value.trim(), source_url: agentUpgradeSourceUrl.value.trim(), source_sha256: agentUpgradeSourceSha256.value.trim(), requirements_url: agentUpgradeRequirementsUrl.value.trim(), requirements_sha256: agentUpgradeRequirementsSha256.value.trim(), idempotency_key: crypto.randomUUID() })
    message.showSuccess(null, t('node.control.systemMaintenance.messages.agentUpgradeSubmitted'))
    await refresh()
  } catch (error: any) { message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.agentUpgradeFailed')) } finally { loading.value = false }
}
async function inspect() {
  if (!props.nodeUuid || !maintenanceEnabled.value || !selectedOperationPermission.value || !capabilitySet.value.has(selected.value)) return
  try {
    const response = await preflightNodeSystemMaintenanceApi(props.nodeUuid, requestBody())
    preflight.value = responseData(response)
  } catch (error: any) { message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.preflightFailed')) }
}
async function submit() {
  if (!props.nodeUuid || !maintenanceEnabled.value || !selectedOperationPermission.value || !preflight.value?.ok) return
  loading.value = true
  try {
    const response = await createNodeSystemMaintenanceOperationApi(props.nodeUuid, requestBody())
    const data = responseData(response) || {}
    focusedOperation.value = data
    if (data.confirmation_token) {
      pendingConfirmation.value = { id: data.operation_id, token: data.confirmation_token }
      confirmationOpen.value = true
    }
    message.showSuccess(null, data.status === 'waiting_approval' ? t('node.control.systemMaintenance.messages.taskSubmittedForApproval') : t('node.control.systemMaintenance.messages.taskSubmitted'))
    await refresh()
  } catch (error: any) { message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.taskSubmitFailed')) }
  finally { loading.value = false }
}
async function confirm() {
  if (!props.nodeUuid || !pendingConfirmation.value) return
  await confirmNodeSystemMaintenanceOperationApi(props.nodeUuid, pendingConfirmation.value.id, pendingConfirmation.value.token)
  pendingConfirmation.value = null
  confirmationOpen.value = false
  message.showSuccess(null, t('node.control.systemMaintenance.messages.highRiskConfirmed'))
  await refresh()
}
async function cancel(id: string) {
  await cancelNodeSystemMaintenanceOperationApi(props.nodeUuid, id)
  message.showSuccess(null, t('node.control.systemMaintenance.messages.cancelRequested'))
  await refresh()
}
async function enterMaintenanceMode() {
  if (!props.nodeUuid || !maintenanceReason.value.trim()) return
  loading.value = true
  try {
    await enterNodeMaintenanceModeApi(props.nodeUuid, {
      reason: maintenanceReason.value.trim(), duration_minutes: maintenanceDuration.value,
      task_strategy: maintenanceStrategy.value, idempotency_key: crypto.randomUUID(),
    })
    message.showSuccess(null, t('node.control.systemMaintenance.messages.maintenanceSubmitted'))
    await refresh()
  } catch (error: any) { message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.enterMaintenanceFailed')) }
  finally { loading.value = false }
}
async function exitMaintenanceMode() {
  if (!props.nodeUuid || !maintenanceWindow.value?.window_id) return
  loading.value = true
  try {
    await exitNodeMaintenanceModeApi(props.nodeUuid, maintenanceWindow.value.window_id)
    message.showSuccess(null, t('node.control.systemMaintenance.messages.maintenanceExited'))
    await refresh()
  } catch (error: any) { message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.exitMaintenanceFailed')) }
  finally { loading.value = false }
}
async function extendMaintenanceMode() {
  if (!props.nodeUuid || !maintenanceWindow.value?.window_id) return
  loading.value = true
  try {
    await extendNodeMaintenanceModeApi(props.nodeUuid, maintenanceWindow.value.window_id, {
      duration_minutes: maintenanceExtensionDuration.value,
    })
    message.showSuccess(null, t('node.control.systemMaintenance.messages.maintenanceExtended'))
    await refresh()
  } catch (error: any) { message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.extendMaintenanceFailed')) }
  finally { loading.value = false }
}
onMounted(() => {
  if (props.online && canViewMaintenance.value) void refresh()
})
watch(() => props.online, (online) => {
  if (online && canViewMaintenance.value) void refresh()
})
watch(() => String(focusedOperation.value?.operation_id || ''), connectMaintenanceStream)
onUnmounted(() => maintenanceStream?.close())
</script>

<template>
  <div class="node-system-maintenance">
    <!-- 离线时整块内容都拿不到，必须给出状态而不是留空白。 -->
    <node-offline-overlay v-if="!online" :flag="true" />
    <template v-else>
    <header class="node-operation-toolbar">
      <div class="node-operation-toolbar__title">
        <v-icon icon="mdi-update" size="18" class="node-operation-toolbar__icon" />
        <span>{{ $t('node.control.tabs.systemMaintenance') }}</span>
      </div>
      <v-btn size="small" variant="tonal" color="primary" prepend-icon="mdi-refresh" :loading="loading" @click="refresh">{{ $t('node.control.systemMaintenance.actions.refresh') }}</v-btn>
    </header>
    <template v-if="canViewMaintenance">
    <v-alert v-if="profile?.support_state !== 'supported'" density="compact" type="info" variant="tonal">{{ profile?.message || $t('node.control.systemMaintenance.messages.noCapability') }}</v-alert>
    <v-card>
      <v-card-title class="maint-card-title">
        <v-icon icon="mdi-wrench-clock" size="18" class="maint-card-title__icon" />
        <span>{{ $t('node.control.systemMaintenance.sections.maintenanceMode') }}</span>
      </v-card-title>
      <v-card-text v-if="maintenanceWindow" class="maintenance-stack">
        <v-alert type="warning" density="compact" variant="tonal">{{ $t('node.control.systemMaintenance.fields.currentStatus') }}{{ maintenanceWindow.status }}; {{ $t('node.control.systemMaintenance.hints.newTasksBlocked') }}{{ maintenanceWindow.reason }}</v-alert>
        <div class="maintenance-meta">{{ $t('node.control.systemMaintenance.fields.drainStatus') }}{{ maintenanceWindow.drain_status }}; {{ $t('node.control.systemMaintenance.fields.expiresAt') }}{{ maintenanceWindow.expires_at }}</div>
        <div class="d-flex align-center ga-3 flex-wrap">
          <v-text-field v-permission="'node.maintenance.manage'" v-model.number="maintenanceExtensionDuration" type="number" :label="$t('node.control.systemMaintenance.fields.extendDuration')" min="1" max="10080" density="compact" variant="outlined" hide-details style="max-width: 180px" />
          <v-btn v-permission="'node.maintenance.manage'" size="small" color="primary" variant="tonal" :loading="loading" :disabled="maintenanceExtensionDuration < 1 || maintenanceExtensionDuration > 10080" @click="extendMaintenanceMode">{{ $t('node.control.systemMaintenance.actions.extendMaintenance') }}</v-btn>
          <v-btn v-permission="'node.maintenance.manage'" size="small" color="primary" variant="tonal" :loading="loading" @click="exitMaintenanceMode">{{ $t('node.control.systemMaintenance.actions.exitMaintenance') }}</v-btn>
        </div>
      </v-card-text>
      <v-card-text v-else class="maintenance-stack">
        <div class="maintenance-form-grid">
          <v-text-field v-model="maintenanceReason" class="maintenance-form-grid__full" density="compact" variant="outlined" required hide-details="auto" :label="$t('node.control.systemMaintenance.fields.reason')" maxlength="512" />
          <v-text-field v-model.number="maintenanceDuration" density="compact" variant="outlined" required hide-details="auto" type="number" :label="$t('node.control.systemMaintenance.fields.duration')" min="1" max="10080" />
          <v-select v-model="maintenanceStrategy" density="compact" variant="outlined" required hide-details="auto" :label="$t('node.control.systemMaintenance.fields.strategy')" :items="[{ title: $t('node.control.systemMaintenance.strategies.blockOnly'), value: 'block_only' }, { title: $t('node.control.systemMaintenance.strategies.wait'), value: 'wait' }, { title: $t('node.control.systemMaintenance.strategies.drain'), value: 'drain' }, { title: $t('node.control.systemMaintenance.strategies.pause'), value: 'pause' }]" />
        </div>
        <div class="maintenance-actions">
          <v-btn v-permission="'node.maintenance.manage'" size="small" color="warning" variant="tonal" prepend-icon="mdi-wrench-outline" :loading="loading" :disabled="!online || !maintenanceReason.trim()" @click="enterMaintenanceMode">{{ $t('node.control.systemMaintenance.actions.enterMaintenance') }}</v-btn>
        </div>
      </v-card-text>
    </v-card>
    <NodeMaintenancePreviewPanel v-if="dockerEnabled || maintenanceEnabled || initialPreviewId" :node-uuid="nodeUuid" :online="online" :docker-enabled="dockerEnabled" :package-cache-enabled="maintenanceEnabled" :initial-preview-id="initialPreviewId" />
    <NodeMaintenanceProtectionRules v-if="canManageMaintenance && (dockerEnabled || maintenanceEnabled)" :node-uuid="nodeUuid" />
    <v-card v-if="profile?.support_state === 'supported'" variant="tonal">
      <v-card-text class="profile-grid">
        <span>{{ $t('node.control.systemMaintenance.fields.system') }}</span><strong>{{ profile.pretty_name || profile.product_name }} {{ profile.version }}</strong>
        <span>{{ $t('node.control.systemMaintenance.fields.packageManager') }}</span><strong>{{ profile.package_manager || $t('node.control.systemMaintenance.values.systemUpdateOnly') }}</strong>
        <span>{{ $t('node.control.systemMaintenance.fields.executionIdentity') }}</span><strong>{{ executionIdentity }}</strong>
        <template v-if="profile.os_family === 'windows'"><span>Windows Update</span><strong>{{ profile.windows_update_api_supported ? `${profile.windows_update_service_state || $t('node.control.systemMaintenance.values.unknown')} / ${profile.windows_update_policy_state || $t('node.control.systemMaintenance.values.unknown')}${profile.windows_update_wsus_managed ? ' / WSUS' : ''}` : $t('node.control.systemMaintenance.values.windowsApiUnavailable') }}</strong></template>
        <span>{{ $t('node.control.systemMaintenance.fields.rebootRequired') }}</span><strong>{{ profile.reboot_required ? $t('node.control.systemMaintenance.values.rebootRequired') : $t('node.control.systemMaintenance.values.notReported') }}</strong>
      </v-card-text>
    </v-card>
    <v-card v-if="profile?.support_state === 'supported' && maintenanceEnabled" data-testid="controlled-maintenance">
      <v-card-title class="maint-card-title">
        <v-icon icon="mdi-package-up" size="18" class="maint-card-title__icon" />
        <span>{{ $t('node.control.systemMaintenance.sections.controlledOperations') }}</span>
      </v-card-title>
      <v-card-text class="maintenance-stack">
        <v-select v-model="selected" density="compact" variant="outlined" hide-details="auto" :label="$t('node.control.systemMaintenance.fields.operation')" :items="maintenanceOperationItems" item-title="title" item-value="value" />
        <v-text-field v-if="['search_packages'].includes(selected)" v-model="query" density="compact" variant="outlined" hide-details="auto" :label="$t('node.control.systemMaintenance.fields.searchPackages')" />
        <v-autocomplete v-if="['get_package_info','install_packages','remove_packages','upgrade_packages'].includes(selected)" v-model="selectedPackageIds" density="compact" variant="outlined" :items="packageOptions.filter(item => !isBrew || item.kind === packageKind)" :label="$t('node.control.systemMaintenance.fields.selectFromSearch')" multiple chips closable-chips :disabled="!packageOptions.length" :hint="$t('node.control.systemMaintenance.hints.searchFirst')" persistent-hint />
        <v-btn-toggle v-if="isBrew" v-model="packageKind" density="compact" mandatory divided><v-btn value="formula">Formula</v-btn><v-btn value="cask">Cask</v-btn></v-btn-toggle>
        <v-alert v-if="mutating" type="warning" density="compact" variant="tonal">{{ $t('node.control.systemMaintenance.hints.mutatingNotice') }}</v-alert>
        <div class="maintenance-actions"><v-btn size="small" color="primary" variant="tonal" :disabled="!online || !maintenanceEnabled || !capabilitySet.has(selected) || !selectedOperationPermission" @click="inspect">{{ $t('node.control.systemMaintenance.actions.preflight') }}</v-btn><v-btn size="small" color="primary" :disabled="!maintenanceEnabled || !preflight?.ok || !selectedOperationPermission" @click="submit">{{ $t('node.control.systemMaintenance.actions.submit') }}</v-btn></div>
      </v-card-text>
    </v-card>
    <v-card v-if="canManageMaintenance && (agentUpgradeEnabled || agentUpgradeOperations.length)" variant="tonal" class="agent-upgrade-card">
      <v-card-title class="maint-card-title">
        <v-icon icon="mdi-cloud-upload-outline" size="18" class="maint-card-title__icon" />
        <span>{{ $t('node.control.systemMaintenance.sections.agentUpgrade') }}</span>
      </v-card-title>
      <v-card-text class="maintenance-stack">
        <div v-if="agentUpgradeEnabled" class="hint">{{ $t('node.control.systemMaintenance.hints.agentUpgradeNotice') }}</div>
        <v-expansion-panels v-if="agentUpgradeEnabled" variant="accordion" class="agent-upgrade-panels">
          <v-expansion-panel :title="$t('node.control.systemMaintenance.sections.emergencyFallback')" :text="$t('node.control.systemMaintenance.hints.emergencyFallback')">
            <template #text>
              <div class="maintenance-stack pt-2">
                <v-text-field v-model="agentUpgradeVersion" density="compact" variant="outlined" hide-details="auto" :label="$t('node.control.systemMaintenance.fields.targetVersion')" maxlength="64" />
                <v-text-field v-model="agentUpgradeSourceUrl" density="compact" variant="outlined" hide-details="auto" :label="$t('node.control.systemMaintenance.fields.artifactUrl')" maxlength="2048" />
                <v-text-field v-model="agentUpgradeSourceSha256" density="compact" variant="outlined" hide-details="auto" :label="$t('node.control.systemMaintenance.fields.artifactSha')" maxlength="64" />
                <v-text-field v-model="agentUpgradeRequirementsUrl" density="compact" variant="outlined" hide-details="auto" :label="$t('node.control.systemMaintenance.fields.requirementsUrl')" maxlength="2048" />
                <v-text-field v-model="agentUpgradeRequirementsSha256" density="compact" variant="outlined" hide-details="auto" :label="$t('node.control.systemMaintenance.fields.requirementsSha')" maxlength="64" />
                <div class="maintenance-actions"><v-btn size="small" color="warning" variant="tonal" :disabled="!agentUpgradeValid" :loading="loading" @click="submitAgentUpgrade">{{ $t('node.control.systemMaintenance.actions.submitReviewedUpgrade') }}</v-btn></div>
              </div>
            </template>
          </v-expansion-panel>
        </v-expansion-panels>
        <v-list v-if="agentUpgradeOperations.length" density="compact"><v-list-item v-for="item in agentUpgradeOperations" :key="item.operation_id" :title="item.target_version || $t('node.control.systemMaintenance.sections.agentUpgrade')" :subtitle="`${item.status}${item.error_message ? `：${item.error_message}` : ''}`" /></v-list>
      </v-card-text>
    </v-card>
    <v-alert v-if="maintenanceEnabled && preflight" :type="preflight.ok ? 'success' : 'error'" density="compact" variant="tonal">{{ preflight.ok ? $t('node.control.systemMaintenance.messages.preflightPassed').replace('{risk}', preflight.risk_level) : (preflight.blockers || []).map((item: any) => item.message).join('; ') }}</v-alert>
    <v-dialog v-model="confirmationOpen" max-width="520"><v-card><v-card-title>{{ $t('node.control.systemMaintenance.dialogs.confirmHighRiskTitle') }}</v-card-title><v-card-text>{{ $t('node.control.systemMaintenance.dialogs.confirmHighRiskText') }}</v-card-text><v-card-actions><v-spacer/><v-btn @click="confirmationOpen = false; pendingConfirmation = null">{{ $t('node.control.systemMaintenance.actions.cancel') }}</v-btn><v-btn v-permission="'node.maintenance.manage'" color="error" @click="confirm">{{ $t('node.control.systemMaintenance.actions.confirmExplicitly') }}</v-btn></v-card-actions></v-card></v-dialog>
    <v-card v-if="focusedOperation" variant="tonal"><v-card-title class="maint-card-title"><v-icon icon="mdi-progress-clock" size="18" class="maint-card-title__icon" /><span>{{ $t('node.control.systemMaintenance.sections.currentTask') }}</span></v-card-title><v-card-text class="maintenance-stack"><div><strong>{{ focusedOperation.operation }}</strong> · {{ focusedOperation.status }}</div><div v-if="focusedOperation.progress" class="maintenance-meta">{{ $t('node.control.systemMaintenance.fields.phase') }}{{ focusedOperation.progress.phase || $t('node.control.systemMaintenance.values.waitingState') }}; {{ $t('node.control.systemMaintenance.fields.currentPackage') }}{{ focusedOperation.progress.current_package || $t('node.control.systemMaintenance.values.none') }}; {{ focusedOperation.progress.completed || 0 }} / {{ focusedOperation.progress.total || 0 }}</div><v-list v-if="availableUpdates.length" density="compact"><v-list-item v-for="update in availableUpdates" :key="update.id" :title="update.title" :subtitle="`${(update.kb || []).join(' ')} · ${update.size_bytes || 0} bytes`"><template v-if="maintenanceEnabled && ['windows','macos'].includes(profile?.os_family)" #prepend><v-checkbox :model-value="selectedUpdateIds.includes(update.id)" hide-details @update:model-value="(checked: boolean | null) => selectedUpdateIds = checked === true ? [...new Set([...selectedUpdateIds, update.id])] : selectedUpdateIds.filter(id => id !== update.id)" /></template></v-list-item></v-list><v-list v-if="availablePackages.length" density="compact"><v-list-item v-for="pkg in availablePackages" :key="pkg.id" :title="pkg.id" :subtitle="pkg.name"><template #append><span>{{ pkg.version || '' }}</span></template></v-list-item></v-list><v-btn v-if="maintenanceEnabled && ['windows','macos'].includes(profile?.os_family) && selectedUpdateIds.length" size="small" color="primary" variant="tonal" @click="prepareSelectedUpdates">{{ selectedUpdatesActionLabel }}</v-btn><pre v-if="focusedOperation.result" class="maintenance-result">{{ JSON.stringify(focusedOperation.result, null, 2) }}</pre><details v-if="focusedOperation.logs?.length"><summary>{{ $t('node.control.systemMaintenance.sections.rawLogs') }}</summary><pre class="maintenance-result">{{ focusedOperation.logs.map((line: any) => `[${line.stream}] ${line.content}`).join('\n') }}</pre></details></v-card-text></v-card>
    <v-card v-if="maintenanceEnabled || operations.length">
      <v-card-title class="maint-card-title">
        <v-icon icon="mdi-history" size="18" class="maint-card-title__icon" />
        <span>{{ $t('node.control.systemMaintenance.sections.history') }}</span>
      </v-card-title>
      <v-card-text>
        <div v-if="!operations.length" class="maintenance-empty">
          <v-icon icon="mdi-information-outline" size="18" />
          <span>{{ $t('node.control.systemMaintenance.messages.noTasks') }}</span>
        </div>
        <v-list v-else density="compact">
          <v-list-item v-for="item in operations" :key="item.operation_id" :title="item.operation" :subtitle="`${item.status}${item.error_message ? `：${item.error_message}` : ''}`" @click="focusOperation(item)">
            <template #append>
              <v-btn v-if="canExecuteMaintenance && ['pending','prechecking','waiting_confirmation','waiting_approval','running'].includes(item.status)" size="x-small" variant="text" @click.stop="cancel(item.operation_id)">{{ $t('node.control.systemMaintenance.actions.cancel') }}</v-btn>
            </template>
          </v-list-item>
        </v-list>
      </v-card-text>
    </v-card>
    </template>
    <NodeNetworkDiagnostics v-if="canViewDiagnostics" :node-uuid="nodeUuid" :online="online" />
    <NodeDiagnosticPackage v-if="canViewDiagnostics" :node-uuid="nodeUuid" :online="online" />
    <NodeSystemLogs v-if="canViewLogs" :node-uuid="nodeUuid" :online="online" />
    <NodeInventoryPanel v-if="canViewInventory" :node-uuid="nodeUuid" :online="online" />
    <NodePackageInventoryPanel v-if="canViewInventory" :node-uuid="nodeUuid" :online="online" />
    <NodePatchAssessmentPanel v-if="canViewPatchAssessment" :node-uuid="nodeUuid" />
    <NodeSbomPanel v-if="canViewInventory" :node-uuid="nodeUuid" />
    <NodeVulnerabilityPanel v-if="canViewVulnerabilities" :node-uuid="nodeUuid" />
    </template>
  </div>
</template>

<style scoped>
.node-system-maintenance {
  display: grid;
  gap: 14px;
  min-width: 0;
}

/* 统一系统维护页内各子卡片为清爽圆角分组块，避免继承工作区 .v-card + .v-card 的顶边横线与透明叠层 */
.node-system-maintenance :deep(> .v-card) {
  margin-top: 0 !important;
  padding: 14px 16px !important;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12)) !important;
  border-radius: 10px !important;
  background: rgba(var(--v-theme-on-surface), 0.025) !important;
  box-shadow: none !important;
}

.node-system-maintenance :deep(> .v-card > .v-card-title) {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 0 12px 0 !important;
  font-size: 14px !important;
  font-weight: 700 !important;
  line-height: 1.35;
}

.node-system-maintenance :deep(> .v-card > .v-card-text) {
  padding: 0 !important;
}

.node-operation-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
  padding: 8px 14px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.node-operation-toolbar__title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: rgb(var(--v-theme-on-surface));
  font-size: 14px;
  font-weight: 700;
  line-height: 1.35;
}

.node-operation-toolbar__icon,
.maint-card-title__icon {
  color: rgb(var(--v-theme-primary));
  opacity: 0.9;
}

.maint-card-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.maintenance-stack {
  display: grid;
  gap: 14px;
  padding-top: 2px;
}

.maintenance-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 12px;
  padding-top: 4px;
  align-items: start;
}

.maintenance-form-grid__full {
  grid-column: 1 / -1;
}

.maintenance-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.maintenance-meta {
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 13px;
}

.maintenance-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 13px;
  line-height: 1.45;
}

.agent-upgrade-panels {
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 8px;
  overflow: hidden;
}

.agent-upgrade-panels :deep(.v-expansion-panel) {
  background: rgba(var(--v-theme-surface-variant), 0.2);
}

.agent-upgrade-panels :deep(.v-expansion-panel__shadow) {
  box-shadow: none;
}

.hint {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 13px;
  line-height: 1.45;
}

.profile-grid {
  display: grid;
  grid-template-columns: minmax(96px, 0.35fr) 1fr;
  gap: 8px 16px;
  font-size: 13px;
}

.profile-grid span {
  color: rgba(var(--v-theme-on-surface), 0.62);
}

.maintenance-result {
  white-space: pre-wrap;
  max-height: 260px;
  overflow: auto;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  font-size: 12px;
}

@media (max-width: 640px) {
  .maintenance-form-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .node-operation-toolbar {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
