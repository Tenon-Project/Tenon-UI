<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import dialogs from '@/scripts/utils/dialogs'
import message from '@/scripts/utils/message'
import format from '@/scripts/utils/format'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import NodeOfflineBanner from '@/components/nodeControl/NodeOfflineBanner.vue'
import NodeMaintenancePreviewPanel from './NodeMaintenancePreviewPanel.vue'
import NodeMaintenanceProtectionRules from './NodeMaintenanceProtectionRules.vue'
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'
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
  type NodeMaintenanceOperation,
  type NodeMaintenanceRequest,
} from '@/shared/api/node_manager'

interface UpgradableRow {
  id: string
  name: string
  currentVersion: string
  newVersion: string
  detail: string
  categories: string[]
}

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

const activeSubTab = ref<'updates' | 'cleanup' | 'protection'>(initialPreviewId.value ? 'cleanup' : 'updates')
const profile = ref<Record<string, any> | null>(null)
const operations = ref<Record<string, any>[]>([])
const focusedOperation = ref<Record<string, any> | null>(null)
const selectedUpdateIds = ref<string[]>([])
const loading = ref(false)
const actionLoading = ref<string>('')
const preflightBlockerMessage = ref('')
const pendingConfirmation = ref<{ id: string; token: string } | null>(null)
const confirmationOpen = ref(false)
const maintenanceWindow = ref<Record<string, any> | null>(null)
const maintenanceDialogOpen = ref(false)
const extendDialogOpen = ref(false)
const maintenanceReason = ref('')
const maintenanceDuration = ref(120)
const maintenanceExtensionDuration = ref(120)
const maintenanceStrategy = ref<'block_only' | 'wait' | 'drain' | 'pause'>('drain')
let maintenanceStream: NodeSystemMaintenanceStreamClient | null = null

const capabilitySet = computed(() => new Set<string>(profile.value?.capabilities || []))
const maintenanceEnabled = computed(() => profile.value?.system_maintenance_enabled === true)
const dockerEnabled = computed(() => profile.value?.enabled_features?.docker_manager === true)
const canViewMaintenance = computed(() => hasPermission('node.maintenance.read'))
const canExecuteMaintenance = computed(() => hasPermission('node.maintenance.execute'))
const canManageMaintenance = computed(() => hasPermission('node.maintenance.manage'))
const showCleanupTab = computed(() => dockerEnabled.value || maintenanceEnabled.value || Boolean(initialPreviewId.value))
const showProtectionTab = computed(() => canManageMaintenance.value && (dockerEnabled.value || maintenanceEnabled.value))

const systemDisplayName = computed(() => {
  const name = String(profile.value?.pretty_name || profile.value?.product_name || '').trim()
  const version = String(profile.value?.version || '').trim()
  if (!name) return version || t('node.control.systemMaintenance.values.unknown')
  if (!version || name.toLowerCase().includes(version.toLowerCase())) return name
  const parenIndex = version.indexOf('(')
  const versionCore = (parenIndex >= 0 ? version.slice(0, parenIndex) : version).trim()
  if (versionCore && name.toLowerCase().includes(versionCore.toLowerCase())) {
    const suffix = parenIndex >= 0 ? version.slice(parenIndex).trim() : ''
    return suffix && !name.toLowerCase().includes(suffix.toLowerCase()) ? `${name} ${suffix}` : name
  }
  return `${name} ${version}`
})

const executionIdentity = computed(() => {
  const values = 'node.control.systemMaintenance.values'
  const accountType = profile.value?.os_family === 'windows' ? 'administrator' : 'root'
  const status = profile.value?.elevated === true ? 'Yes' : 'No'
  return `${profile.value?.execution_identity || t(`${values}.unknown`)}${t(`${values}.${accountType}${status}`)}`
})

const maintenanceRemainingText = computed(() => {
  const expiresAt = maintenanceWindow.value?.expires_at
  if (!expiresAt) return ''
  const diffMs = new Date(expiresAt).getTime() - Date.now()
  if (!Number.isFinite(diffMs) || diffMs <= 0) return displayBrowserDateTime(expiresAt, String(expiresAt))
  const mins = Math.ceil(diffMs / 60000)
  if (mins < 60) return t('node.control.systemMaintenance.statusBar.remaining', { duration: `${mins}m` })
  const hours = Math.floor(mins / 60)
  const remMins = mins % 60
  return t('node.control.systemMaintenance.statusBar.remaining', { duration: remMins ? `${hours}h ${remMins}m` : `${hours}h` })
})

const operationLabels = computed<Partial<Record<NodeMaintenanceOperation, string>>>(() => ({
  check_system_updates: t('node.control.systemMaintenance.ops.check_system_updates'),
  install_system_updates: t('node.control.systemMaintenance.ops.install_system_updates'),
  get_reboot_required: t('node.control.systemMaintenance.ops.get_reboot_required'),
  check_package_updates: t('node.control.systemMaintenance.ops.check_package_updates'),
  refresh_package_metadata: t('node.control.systemMaintenance.ops.refresh_package_metadata'),
  list_installed_packages: t('node.control.systemMaintenance.ops.list_installed_packages'),
  search_packages: t('node.control.systemMaintenance.ops.search_packages'),
  get_package_info: t('node.control.systemMaintenance.ops.get_package_info'),
  install_packages: t('node.control.systemMaintenance.ops.install_packages'),
  remove_packages: t('node.control.systemMaintenance.ops.remove_packages'),
  upgrade_packages: t('node.control.systemMaintenance.ops.upgrade_packages'),
  upgrade_all_packages: t('node.control.systemMaintenance.ops.upgrade_all_packages'),
  clean_package_cache: t('node.control.systemMaintenance.ops.clean_package_cache'),
  autoremove_packages: t('node.control.systemMaintenance.ops.autoremove_packages'),
  repair_package_manager: t('node.control.systemMaintenance.ops.repair_package_manager'),
  release_upgrade: t('node.control.systemMaintenance.ops.release_upgrade'),
}))

const checkOperation = computed<NodeMaintenanceOperation | null>(() => {
  if (capabilitySet.value.has('check_system_updates')) return 'check_system_updates'
  if (capabilitySet.value.has('check_package_updates')) return 'check_package_updates'
  return null
})

const canRefreshMetadata = computed(() => (
  canExecuteMaintenance.value && capabilitySet.value.has('refresh_package_metadata')
))

const upgradeAllOperation = computed<NodeMaintenanceOperation | null>(() => {
  if (capabilitySet.value.has('upgrade_all_packages')) return 'upgrade_all_packages'
  if (capabilitySet.value.has('install_system_updates')) return 'install_system_updates'
  return null
})

const canUpgradeAll = computed(() => (
  canManageMaintenance.value && upgradeAllOperation.value !== null
))

const canUpgradeSelected = computed(() => {
  if (!selectedUpdateIds.value.length) return false
  if (latestCheckSourceOperation.value === 'check_package_updates') {
    return canExecuteMaintenance.value && capabilitySet.value.has('upgrade_packages')
  }
  const osFamily = profile.value?.os_family
  if (osFamily === 'windows' || osFamily === 'macos') {
    if (capabilitySet.value.has('install_system_updates')) return canManageMaintenance.value
    if (capabilitySet.value.has('upgrade_packages')) return canExecuteMaintenance.value
    return false
  }
  if (capabilitySet.value.has('upgrade_packages')) return canExecuteMaintenance.value
  if (capabilitySet.value.has('install_system_updates')) return canManageMaintenance.value
  return false
})

const latestCheckOperation = computed<Record<string, any> | null>(() => {
  const focused = focusedOperation.value
  if (
    focused
    && ['check_system_updates', 'check_package_updates'].includes(String(focused.operation || ''))
    && (focused.status === 'succeeded' || Array.isArray(focused.result?.result?.updates))
  ) {
    return focused
  }
  return operations.value.find(
    (item) => ['check_system_updates', 'check_package_updates'].includes(String(item.operation || ''))
      && item.status === 'succeeded',
  ) || null
})

const latestCheckSourceOperation = computed(() => String(latestCheckOperation.value?.operation || 'check_system_updates'))

function parseUpgradableItem(item: Record<string, any>): UpgradableRow {
  const id = String(item.id || item.name || '')
  const rawTitle = String(item.title || item.name || id).trim()
  const categories = Array.isArray(item.categories) ? item.categories.map(String) : []
  let name = id || rawTitle
  let currentVersion = String(item.current_version || '').trim()
  let newVersion = String(item.new_version || item.version || '').trim()
  let detail = ''

  // Parse apt-get simulated output: "Inst pkg [old_ver] (new_ver repo [arch])"
  const aptWithOld = /^Inst\s+(\S+)\s+\[([^\]]+)\]\s+\(([^\s)]+)([^)]*)\)/.exec(rawTitle)
  const aptNewOnly = !aptWithOld ? /^Inst\s+(\S+)\s+\(([^\s)]+)([^)]*)\)/.exec(rawTitle) : null

  if (aptWithOld) {
    name = id || aptWithOld[1]
    currentVersion = currentVersion || aptWithOld[2]
    newVersion = newVersion || aptWithOld[3]
    detail = aptWithOld[4].trim()
  } else if (aptNewOnly) {
    name = id || aptNewOnly[1]
    currentVersion = currentVersion || '--'
    newVersion = newVersion || aptNewOnly[2]
    detail = aptNewOnly[3].trim()
  } else {
    const parts: string[] = []
    if (rawTitle && rawTitle !== id) parts.push(rawTitle)
    if (Array.isArray(item.kb) && item.kb.length) parts.push(item.kb.join(', '))
    if (Number(item.size_bytes || 0) > 0) parts.push(format.formatBytes(Number(item.size_bytes)))
    detail = parts.join(' · ')
  }

  return {
    id,
    name: name || id,
    currentVersion: currentVersion || '--',
    newVersion: newVersion || '--',
    detail: detail || '--',
    categories,
  }
}

const upgradableRows = computed<UpgradableRow[]>(() => {
  const raw = latestCheckOperation.value?.result?.result?.updates
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item: any) => item && (item.id || item.title || item.name))
    .map((item: any) => parseUpgradableItem(item))
})

const allUpdatesSelected = computed(() => (
  upgradableRows.value.length > 0 && upgradableRows.value.every((row) => selectedUpdateIds.value.includes(row.id))
))
const someUpdatesSelected = computed(() => (
  selectedUpdateIds.value.length > 0 && !allUpdatesSelected.value
))

const focusedResultSummary = computed<Array<{ label: string; value: string }>>(() => {
  const raw = focusedOperation.value?.result
  if (!raw || typeof raw !== 'object') return []
  const inner = (raw.result && typeof raw.result === 'object') ? raw.result : raw
  const rows: Array<{ label: string; value: string }> = []
  if (typeof inner.summary === 'string' && inner.summary) rows.push({ label: t('common.fields.summary'), value: inner.summary })
  if (typeof inner.message === 'string' && inner.message) rows.push({ label: t('common.fields.message'), value: inner.message })
  if (typeof inner.reboot_required === 'boolean') {
    rows.push({
      label: t('node.control.systemMaintenance.fields.rebootRequired'),
      value: inner.reboot_required ? t('node.control.systemMaintenance.statusBar.rebootYes') : t('node.control.systemMaintenance.statusBar.rebootNo'),
    })
  }
  if (typeof inner.reclaimed_bytes === 'number') {
    rows.push({ label: t('node.control.systemMaintenance.preview.estimatedReclaimable'), value: format.formatBytes(inner.reclaimed_bytes) })
  }
  if (Array.isArray(inner.updates)) {
    rows.push({ label: t('node.control.systemMaintenance.operationTitles.sys'), value: String(inner.updates.length) })
  }
  return rows
})

function responseData(response: any) {
  return response?.data?.data ?? response?.data ?? response ?? null
}

function toggleSelectAllUpdates(checked: unknown) {
  if (checked === true) {
    selectedUpdateIds.value = upgradableRows.value.map((row) => row.id)
  } else {
    selectedUpdateIds.value = []
  }
}

function toggleUpdateSelection(updateId: string, checked: unknown) {
  if (checked === true) {
    selectedUpdateIds.value = [...new Set([...selectedUpdateIds.value, updateId])]
  } else {
    selectedUpdateIds.value = selectedUpdateIds.value.filter((id) => id !== updateId)
  }
}

function operationLabel(op: string): string {
  return operationLabels.value[op as NodeMaintenanceOperation] || op
}

function operationStatusColor(status: string): string {
  switch (String(status || '').toLowerCase()) {
    case 'succeeded': return 'success'
    case 'failed': return 'error'
    case 'running':
    case 'prechecking': return 'info'
    case 'waiting_approval':
    case 'waiting_confirmation':
    case 'pending': return 'warning'
    default: return 'default'
  }
}

function formatOpTime(value?: string | null): string {
  return displayBrowserDateTime(value, '--')
}

async function focusOperation(item: Record<string, any>) {
  if (!props.nodeUuid || !item?.operation_id) return
  const response = await getNodeSystemMaintenanceOperationApi(props.nodeUuid, item.operation_id)
  focusedOperation.value = responseData(response)
}

function connectMaintenanceStream(operationId: string) {
  maintenanceStream?.close()
  if (!operationId) return
  maintenanceStream = new NodeSystemMaintenanceStreamClient(operationId)
  maintenanceStream.onEvent((event) => {
    const existingLogs = focusedOperation.value?.operation_id === operationId ? focusedOperation.value.logs : undefined
    focusedOperation.value = { ...focusedOperation.value, ...event.operation, ...(existingLogs ? { logs: existingLogs } : {}) }
    const index = operations.value.findIndex((item) => item.operation_id === operationId)
    if (index >= 0) operations.value[index] = event.operation
  })
  void maintenanceStream.connect()
}

async function refresh() {
  if (!props.nodeUuid || !canViewMaintenance.value) return
  loading.value = true
  try {
    const [profileResponse, historyResponse, modeResponse] = await Promise.all([
      props.online ? getNodeSystemMaintenanceProfileApi(props.nodeUuid) : Promise.resolve(null),
      listNodeSystemMaintenanceOperationsApi(props.nodeUuid),
      getNodeMaintenanceModeApi(props.nodeUuid),
    ])
    if (profileResponse) profile.value = responseData(profileResponse)
    operations.value = responseData(historyResponse) || []
    const mode = responseData(modeResponse)
    maintenanceWindow.value = mode?.status && mode.status !== 'none' ? mode : null
    if (initialOperationId.value) {
      const detail = await getNodeSystemMaintenanceOperationApi(props.nodeUuid, initialOperationId.value)
      focusedOperation.value = responseData(detail)
    }
    markRefreshed()
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.loadProfileFailed'))
  } finally {
    loading.value = false
  }
}

async function runMaintenanceOperation(
  request: Omit<NodeMaintenanceRequest, 'idempotency_key'>,
  options?: { runPreflight?: boolean; confirmTitle?: string; confirmText?: string },
) {
  if (!props.nodeUuid || !props.online || !maintenanceEnabled.value) return
  preflightBlockerMessage.value = ''
  const payload: NodeMaintenanceRequest = {
    ...request,
    idempotency_key: crypto.randomUUID(),
  }

  actionLoading.value = request.operation
  try {
    if (options?.runPreflight) {
      const preflightRes = await preflightNodeSystemMaintenanceApi(props.nodeUuid, payload)
      const preflightData = responseData(preflightRes)
      if (!preflightData?.ok) {
        const blockerText = (preflightData?.blockers || []).map((item: any) => item.message).filter(Boolean).join('; ')
        preflightBlockerMessage.value = blockerText || t('node.control.systemMaintenance.messages.preflightFailed')
        message.showError(null, preflightBlockerMessage.value)
        return
      }
    }

    if (options?.confirmTitle && options?.confirmText) {
      const confirmed = await dialogs.confirm(options.confirmTitle, options.confirmText, 'warning')
      if (!confirmed) return
    }

    const response = await createNodeSystemMaintenanceOperationApi(props.nodeUuid, payload)
    const data = responseData(response) || {}
    focusedOperation.value = data
    if (data.confirmation_token) {
      pendingConfirmation.value = { id: data.operation_id, token: data.confirmation_token }
      confirmationOpen.value = true
    }
    message.showSuccess(
      null,
      data.status === 'waiting_approval'
        ? t('node.control.systemMaintenance.messages.taskSubmittedForApproval')
        : t('node.control.systemMaintenance.messages.taskSubmitted'),
    )
    await refresh()
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.taskSubmitFailed'))
  } finally {
    actionLoading.value = ''
  }
}

async function checkUpdates() {
  if (!checkOperation.value || !canViewMaintenance.value) return
  selectedUpdateIds.value = []
  await runMaintenanceOperation({ operation: checkOperation.value })
}

async function refreshMetadata() {
  if (!canRefreshMetadata.value) return
  await runMaintenanceOperation({ operation: 'refresh_package_metadata' })
}

async function upgradeAll() {
  if (!canUpgradeAll.value || !upgradeAllOperation.value) return
  await runMaintenanceOperation(
    { operation: upgradeAllOperation.value },
    {
      runPreflight: true,
      confirmTitle: t('node.control.systemMaintenance.dialogs.confirmUpgradeAllTitle'),
      confirmText: t('node.control.systemMaintenance.dialogs.confirmUpgradeAllText'),
    },
  )
}

async function upgradeSelected() {
  if (!canUpgradeSelected.value || !selectedUpdateIds.value.length) return
  const count = selectedUpdateIds.value.length
  const osFamily = profile.value?.os_family

  let req: Omit<NodeMaintenanceRequest, 'idempotency_key'>
  if (latestCheckSourceOperation.value === 'check_package_updates') {
    const selectedItems = upgradableRows.value.filter((row) => selectedUpdateIds.value.includes(row.id))
    const kinds = [...new Set(selectedItems.map((row) => row.categories.includes('cask') ? 'cask' : 'formula'))]
    if (kinds.length !== 1) {
      message.showError(null, t('node.control.systemMaintenance.messages.formulaCaskSeparate'))
      return
    }
    req = {
      operation: 'upgrade_packages',
      packages: [...selectedUpdateIds.value],
      package_kind: kinds[0] as 'formula' | 'cask',
    }
  } else if ((osFamily === 'windows' || osFamily === 'macos') && capabilitySet.value.has('install_system_updates')) {
    req = {
      operation: 'install_system_updates',
      update_ids: [...selectedUpdateIds.value],
    }
  } else {
    req = {
      operation: 'upgrade_packages',
      packages: [...selectedUpdateIds.value],
      package_kind: 'formula',
    }
  }

  await runMaintenanceOperation(req, {
    runPreflight: true,
    confirmTitle: t('node.control.systemMaintenance.dialogs.confirmUpgradeSelectedTitle'),
    confirmText: t('node.control.systemMaintenance.dialogs.confirmUpgradeSelectedText', { count }),
  })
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
      reason: maintenanceReason.value.trim(),
      duration_minutes: maintenanceDuration.value,
      task_strategy: maintenanceStrategy.value,
      idempotency_key: crypto.randomUUID(),
    })
    maintenanceDialogOpen.value = false
    message.showSuccess(null, t('node.control.systemMaintenance.messages.maintenanceSubmitted'))
    await refresh()
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.enterMaintenanceFailed'))
  } finally {
    loading.value = false
  }
}

async function exitMaintenanceMode() {
  if (!props.nodeUuid || !maintenanceWindow.value?.window_id) return
  loading.value = true
  try {
    await exitNodeMaintenanceModeApi(props.nodeUuid, maintenanceWindow.value.window_id)
    message.showSuccess(null, t('node.control.systemMaintenance.messages.maintenanceExited'))
    await refresh()
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.exitMaintenanceFailed'))
  } finally {
    loading.value = false
  }
}

async function extendMaintenanceMode() {
  if (!props.nodeUuid || !maintenanceWindow.value?.window_id) return
  loading.value = true
  try {
    await extendNodeMaintenanceModeApi(props.nodeUuid, maintenanceWindow.value.window_id, {
      duration_minutes: maintenanceExtensionDuration.value,
    })
    extendDialogOpen.value = false
    message.showSuccess(null, t('node.control.systemMaintenance.messages.maintenanceExtended'))
    await refresh()
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.extendMaintenanceFailed'))
  } finally {
    loading.value = false
  }
}

const { markRefreshed } = usePanelRefresh(
  () => {
    if (canViewMaintenance.value) void refresh()
  },
  {
    pause: () => {
      maintenanceStream?.close()
      maintenanceStream = null
    },
    resume: () => {
      const opId = String(focusedOperation.value?.operation_id || '')
      if (opId) connectMaintenanceStream(opId)
    },
  },
)

onMounted(() => {
  if (canViewMaintenance.value) void refresh()
})
watch(() => props.online, (online) => {
  if (online && canViewMaintenance.value) void refresh()
})
watch(() => String(focusedOperation.value?.operation_id || ''), connectMaintenanceStream)
watch(upgradableRows, (rows) => {
  const validIds = new Set(rows.map((r) => r.id))
  selectedUpdateIds.value = selectedUpdateIds.value.filter((id) => validIds.has(id))
})
onUnmounted(() => maintenanceStream?.close())

defineExpose({
  profile,
  focusedOperation,
  selectedUpdateIds,
  maintenanceExtensionDuration,
  checkUpdates,
  refreshMetadata,
  upgradeAll,
  upgradeSelected,
  extendMaintenanceMode,
})
</script>

<template>
  <div class="node-system-maintenance">
    <NodeOfflineBanner :online="online" />

    <header class="node-operation-toolbar">
      <div class="node-operation-toolbar__title">
        <v-icon icon="mdi-update" size="18" class="node-operation-toolbar__icon" />
        <span>{{ $t('node.control.tabs.systemMaintenance') }}</span>
      </div>
      <v-btn size="small" variant="tonal" color="primary" prepend-icon="mdi-refresh" :loading="loading" @click="refresh">
        {{ $t('node.control.systemMaintenance.actions.refresh') }}
      </v-btn>
    </header>

    <template v-if="canViewMaintenance">
      <!-- Compact System + Maintenance Mode Summary Bar -->
      <section class="maint-summary-bar" data-testid="maintenance-summary-bar">
        <div class="maint-summary-bar__facts">
          <div class="maint-summary-bar__item">
            <span class="maint-summary-bar__label">{{ $t('node.control.systemMaintenance.sections.maintenanceMode') }}</span>
            <v-chip
              size="x-small"
              variant="tonal"
              :color="maintenanceWindow ? 'warning' : 'success'"
              :prepend-icon="maintenanceWindow ? 'mdi-wrench-clock' : 'mdi-check-circle-outline'"
            >
              {{
                maintenanceWindow
                  ? $t('node.control.systemMaintenance.statusBar.maintenanceActive')
                  : $t('node.control.systemMaintenance.statusBar.maintenanceInactive')
              }}
            </v-chip>
            <span v-if="maintenanceWindow && maintenanceRemainingText" data-testid="maintenance-remaining" class="text-caption text-warning font-weight-medium">
              {{ maintenanceRemainingText }}
            </span>
          </div>

          <template v-if="profile?.support_state === 'supported'">
            <div class="maint-summary-bar__item">
              <span class="maint-summary-bar__label">{{ $t('node.control.systemMaintenance.fields.system') }}</span>
              <strong data-testid="maintenance-system-name" class="text-caption">{{ systemDisplayName }}</strong>
            </div>
            <div class="maint-summary-bar__item">
              <span class="maint-summary-bar__label">{{ $t('node.control.systemMaintenance.fields.packageManager') }}</span>
              <strong class="text-caption">{{ profile.package_manager || $t('node.control.systemMaintenance.values.systemUpdateOnly') }}</strong>
            </div>
            <div class="maint-summary-bar__item">
              <span class="maint-summary-bar__label">{{ $t('node.control.systemMaintenance.fields.executionIdentity') }}</span>
              <strong class="text-caption">{{ executionIdentity }}</strong>
            </div>
            <div v-if="profile.os_family === 'windows'" class="maint-summary-bar__item">
              <span class="maint-summary-bar__label">Windows Update</span>
              <strong class="text-caption">
                {{
                  profile.windows_update_api_supported
                    ? `${profile.windows_update_service_state || $t('node.control.systemMaintenance.values.unknown')} / ${profile.windows_update_policy_state || $t('node.control.systemMaintenance.values.unknown')}${profile.windows_update_wsus_managed ? ' / WSUS' : ''}`
                    : $t('node.control.systemMaintenance.values.windowsApiUnavailable')
                }}
              </strong>
            </div>
            <v-chip
              size="x-small"
              variant="tonal"
              :color="profile.reboot_required ? 'warning' : 'default'"
              :prepend-icon="profile.reboot_required ? 'mdi-restart-alert' : 'mdi-check'"
            >
              {{
                profile.reboot_required
                  ? $t('node.control.systemMaintenance.statusBar.rebootYes')
                  : $t('node.control.systemMaintenance.statusBar.rebootNo')
              }}
            </v-chip>
          </template>
        </div>

        <div class="maint-summary-bar__actions">
          <template v-if="maintenanceWindow">
            <v-btn
              v-permission="'node.maintenance.manage'"
              size="x-small"
              color="primary"
              variant="tonal"
              prepend-icon="mdi-clock-plus-outline"
              :loading="loading"
              @click="extendDialogOpen = true"
            >
              {{ $t('node.control.systemMaintenance.actions.extendMaintenance') }}
            </v-btn>
            <v-btn
              v-permission="'node.maintenance.manage'"
              size="x-small"
              color="warning"
              variant="tonal"
              prepend-icon="mdi-exit-to-app"
              :loading="loading"
              @click="exitMaintenanceMode"
            >
              {{ $t('node.control.systemMaintenance.actions.exitMaintenance') }}
            </v-btn>
          </template>
          <v-btn
            v-else
            v-permission="'node.maintenance.manage'"
            data-testid="open-maintenance-mode-dialog"
            size="x-small"
            color="warning"
            variant="tonal"
            prepend-icon="mdi-wrench-outline"
            :disabled="!online"
            @click="maintenanceDialogOpen = true"
          >
            {{ $t('node.control.systemMaintenance.actions.enterMaintenance') }}
          </v-btn>
        </div>
      </section>

      <v-alert v-if="maintenanceWindow" type="warning" density="compact" variant="tonal">
        {{ $t('node.control.systemMaintenance.fields.currentStatus') }}{{ maintenanceWindow.status }} ·
        {{ $t('node.control.systemMaintenance.hints.newTasksBlocked') }}{{ maintenanceWindow.reason }}
        <span v-if="maintenanceWindow.drain_status">
          ({{ $t('node.control.systemMaintenance.fields.drainStatus') }}{{ maintenanceWindow.drain_status }})
        </span>
      </v-alert>

      <v-tabs v-model="activeSubTab" density="compact" color="primary" class="border-b">
        <v-tab value="updates" prepend-icon="mdi-package-up">{{ $t('node.control.tabs.systemMaintenance') }}</v-tab>
        <v-tab v-if="showCleanupTab" value="cleanup" prepend-icon="mdi-broom">{{ $t('node.control.systemMaintenance.diskCleanup') }}</v-tab>
        <v-tab v-if="showProtectionTab" value="protection" prepend-icon="mdi-shield-lock-outline">{{ $t('node.control.systemMaintenance.sections.protectionRules') }}</v-tab>
      </v-tabs>

      <v-window v-model="activeSubTab">
        <v-window-item value="updates" class="pt-3">
          <div class="d-flex flex-column ga-3">
            <div v-if="online && profile?.support_state !== 'supported'" class="maintenance-empty pa-4 rounded border">
              <v-icon icon="mdi-information-outline" size="18" />
              <span>{{ profile?.message || $t('node.control.systemMaintenance.messages.noCapability') }}</span>
            </div>

            <!-- 1Panel-Style Software Updates Workspace -->
            <v-card v-if="profile?.support_state === 'supported' && maintenanceEnabled" data-testid="controlled-maintenance">
              <v-card-text class="maintenance-stack">
                <div class="maint-action-bar">
                  <div class="maint-action-bar__left">
                    <v-btn
                      v-if="checkOperation"
                      data-testid="maint-check-updates"
                      size="small"
                      color="primary"
                      variant="tonal"
                      prepend-icon="mdi-magnify"
                      :loading="actionLoading === checkOperation"
                      :disabled="!online || Boolean(actionLoading)"
                      @click="checkUpdates"
                    >
                      {{ $t('node.control.systemMaintenance.actions.checkUpdates') }}
                    </v-btn>
                    <v-btn
                      v-if="canRefreshMetadata"
                      data-testid="maint-refresh-metadata"
                      size="small"
                      variant="tonal"
                      prepend-icon="mdi-database-refresh-outline"
                      :loading="actionLoading === 'refresh_package_metadata'"
                      :disabled="!online || Boolean(actionLoading)"
                      @click="refreshMetadata"
                    >
                      {{ $t('node.control.systemMaintenance.actions.refreshRepos') }}
                    </v-btn>
                  </div>
                  <div class="maint-action-bar__right">
                    <v-btn
                      data-testid="maint-upgrade-selected"
                      size="small"
                      color="primary"
                      variant="tonal"
                      prepend-icon="mdi-package-up"
                      :loading="actionLoading === 'upgrade_packages' || (actionLoading === 'install_system_updates' && selectedUpdateIds.length > 0)"
                      :disabled="!online || !canUpgradeSelected || Boolean(actionLoading)"
                      @click="upgradeSelected"
                    >
                      {{ $t('node.control.systemMaintenance.actions.upgradeSelected', { count: selectedUpdateIds.length }) }}
                    </v-btn>
                    <v-btn
                      v-if="canUpgradeAll"
                      data-testid="maint-upgrade-all"
                      size="small"
                      color="primary"
                      variant="flat"
                      prepend-icon="mdi-arrow-up-bold-circle-outline"
                      :loading="actionLoading === upgradeAllOperation && selectedUpdateIds.length === 0"
                      :disabled="!online || Boolean(actionLoading)"
                      @click="upgradeAll"
                    >
                      {{ $t('node.control.systemMaintenance.actions.upgradeAll') }}
                    </v-btn>
                  </div>
                </div>

                <v-alert v-if="preflightBlockerMessage" type="error" density="compact" variant="tonal" closable @click:close="preflightBlockerMessage = ''">
                  {{ preflightBlockerMessage }}
                </v-alert>

                <div v-if="upgradableRows.length" class="d-flex flex-column ga-2">
                  <div class="text-caption text-medium-emphasis">
                    {{ $t('node.control.systemMaintenance.updatesTable.availableCount', { count: upgradableRows.length }) }}
                  </div>
                  <v-table density="compact" class="border rounded maint-updates-table" data-testid="upgradable-packages-table">
                    <thead>
                      <tr>
                        <th style="width: 44px">
                          <v-checkbox
                            :model-value="allUpdatesSelected"
                            :indeterminate="someUpdatesSelected"
                            density="compact"
                            hide-details
                            @update:model-value="toggleSelectAllUpdates"
                          />
                        </th>
                        <th>{{ $t('node.control.systemMaintenance.updatesTable.package') }}</th>
                        <th>{{ $t('node.control.systemMaintenance.updatesTable.currentVersion') }}</th>
                        <th>{{ $t('node.control.systemMaintenance.updatesTable.newVersion') }}</th>
                        <th>{{ $t('node.control.systemMaintenance.updatesTable.detail') }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="row in upgradableRows" :key="row.id">
                        <td>
                          <v-checkbox
                            :model-value="selectedUpdateIds.includes(row.id)"
                            density="compact"
                            hide-details
                            @update:model-value="(checked) => toggleUpdateSelection(row.id, checked)"
                          />
                        </td>
                        <td class="font-weight-medium">{{ row.name }}</td>
                        <td><code class="text-caption">{{ row.currentVersion }}</code></td>
                        <td><code class="text-caption text-primary font-weight-medium">{{ row.newVersion }}</code></td>
                        <td class="text-caption text-medium-emphasis">{{ row.detail }}</td>
                      </tr>
                    </tbody>
                  </v-table>
                </div>

                <div v-else class="maint-empty-box" data-testid="upgradable-packages-empty">
                  <v-icon :icon="latestCheckOperation ? 'mdi-check-circle-outline' : 'mdi-package-variant-closed'" size="22" class="text-medium-emphasis" />
                  <span>
                    {{ latestCheckOperation
                      ? $t('node.control.systemMaintenance.updatesTable.emptyUpToDate')
                      : $t('node.control.systemMaintenance.updatesTable.emptyUnchecked') }}
                  </span>
                </div>
              </v-card-text>
            </v-card>

            <!-- Active / Focused Task Progress & Logs -->
            <v-card v-if="focusedOperation" variant="tonal" data-testid="focused-maintenance-task">
              <v-card-title class="maint-card-title">
                <v-icon icon="mdi-progress-clock" size="18" class="maint-card-title__icon" />
                <span>{{ $t('node.control.systemMaintenance.sections.currentTask') }}</span>
              </v-card-title>
              <v-card-text class="maintenance-stack">
                <div class="d-flex align-center flex-wrap ga-2">
                  <strong>{{ operationLabel(focusedOperation.operation) }}</strong>
                  <v-chip size="x-small" variant="tonal" :color="operationStatusColor(focusedOperation.status)">
                    {{ focusedOperation.status }}
                  </v-chip>
                </div>
                <div v-if="focusedOperation.progress" class="maintenance-meta">
                  {{ $t('node.control.systemMaintenance.fields.phase') }}{{ focusedOperation.progress.phase || $t('node.control.systemMaintenance.values.waitingState') }};
                  {{ $t('node.control.systemMaintenance.fields.currentPackage') }}{{ focusedOperation.progress.current_package || $t('node.control.systemMaintenance.values.none') }};
                  {{ focusedOperation.progress.completed || 0 }} / {{ focusedOperation.progress.total || 0 }}
                </div>
                <div v-if="focusedResultSummary.length" class="d-flex flex-wrap ga-3 text-caption">
                  <span v-for="entry in focusedResultSummary" :key="entry.label">
                    <span class="text-medium-emphasis">{{ entry.label }}:</span> <strong>{{ entry.value }}</strong>
                  </span>
                </div>
                <details v-if="focusedOperation.logs?.length">
                  <summary class="text-caption cursor-pointer">{{ $t('node.control.systemMaintenance.sections.rawLogs') }}</summary>
                  <pre class="maintenance-result">{{ focusedOperation.logs.map((line: any) => `[${line.stream}] ${line.content}`).join('\n') }}</pre>
                </details>
              </v-card-text>
            </v-card>

            <!-- Concise Update History -->
            <v-card v-if="maintenanceEnabled || operations.length">
              <v-card-title class="maint-card-title">
                <v-icon icon="mdi-history" size="18" class="maint-card-title__icon" />
                <span>{{ $t('node.control.systemMaintenance.sections.updateHistory') }}</span>
              </v-card-title>
              <v-card-text>
                <div v-if="!operations.length" class="maintenance-empty">
                  <v-icon icon="mdi-information-outline" size="18" />
                  <span>{{ $t('node.control.systemMaintenance.messages.noTasks') }}</span>
                </div>
                <v-list v-else density="compact">
                  <v-list-item
                    v-for="item in operations"
                    :key="item.operation_id"
                    :title="operationLabel(item.operation)"
                    :subtitle="`${item.status}${item.submitted_at ? ` · ${formatOpTime(item.submitted_at)}` : ''}${item.error_message ? `：${item.error_message}` : ''}`"
                    @click="focusOperation(item)"
                  >
                    <template #append>
                      <v-btn
                        v-if="canExecuteMaintenance && ['pending','prechecking','waiting_confirmation','waiting_approval','running'].includes(item.status)"
                        size="x-small"
                        variant="text"
                        @click.stop="cancel(item.operation_id)"
                      >
                        {{ $t('node.control.systemMaintenance.actions.cancel') }}
                      </v-btn>
                    </template>
                  </v-list-item>
                </v-list>
              </v-card-text>
            </v-card>
          </div>
        </v-window-item>

        <v-window-item v-if="showCleanupTab" value="cleanup" class="pt-3">
          <NodeMaintenancePreviewPanel :node-uuid="nodeUuid" :online="online" :docker-enabled="dockerEnabled" :package-cache-enabled="maintenanceEnabled" :initial-preview-id="initialPreviewId" />
        </v-window-item>

        <v-window-item v-if="showProtectionTab" value="protection" class="pt-3">
          <NodeMaintenanceProtectionRules :node-uuid="nodeUuid" node-only />
        </v-window-item>
      </v-window>

      <!-- Compact Enter Maintenance Mode Dialog -->
      <v-dialog v-model="maintenanceDialogOpen" max-width="520">
        <v-card data-testid="enter-maintenance-dialog">
          <v-card-title>{{ $t('node.control.systemMaintenance.dialogs.maintenanceTitle') }}</v-card-title>
          <v-card-text class="maintenance-stack">
            <v-text-field
              v-model="maintenanceReason"
              density="compact"
              variant="outlined"
              required
              hide-details="auto"
              :label="$t('node.control.systemMaintenance.fields.reason')"
              maxlength="512"
            />
            <div class="maintenance-form-grid">
              <v-text-field
                v-model.number="maintenanceDuration"
                density="compact"
                variant="outlined"
                required
                hide-details="auto"
                type="number"
                :label="$t('node.control.systemMaintenance.fields.duration')"
                min="1"
                max="10080"
              />
              <v-select
                v-model="maintenanceStrategy"
                density="compact"
                variant="outlined"
                required
                hide-details="auto"
                :label="$t('node.control.systemMaintenance.fields.strategy')"
                :items="[
                  { title: $t('node.control.systemMaintenance.strategies.blockOnly'), value: 'block_only' },
                  { title: $t('node.control.systemMaintenance.strategies.wait'), value: 'wait' },
                  { title: $t('node.control.systemMaintenance.strategies.drain'), value: 'drain' },
                  { title: $t('node.control.systemMaintenance.strategies.pause'), value: 'pause' },
                ]"
              />
            </div>
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" @click="maintenanceDialogOpen = false">{{ $t('node.control.systemMaintenance.actions.cancel') }}</v-btn>
            <v-btn
              v-permission="'node.maintenance.manage'"
              color="warning"
              variant="flat"
              :loading="loading"
              :disabled="!online || !maintenanceReason.trim()"
              @click="enterMaintenanceMode"
            >
              {{ $t('node.control.systemMaintenance.actions.enterMaintenance') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

      <!-- Compact Extend Maintenance Window Dialog -->
      <v-dialog v-model="extendDialogOpen" max-width="420">
        <v-card data-testid="extend-maintenance-dialog">
          <v-card-title>{{ $t('node.control.systemMaintenance.dialogs.extendTitle') }}</v-card-title>
          <v-card-text>
            <v-text-field
              v-model.number="maintenanceExtensionDuration"
              type="number"
              :label="$t('node.control.systemMaintenance.fields.extendDuration')"
              min="1"
              max="10080"
              density="compact"
              variant="outlined"
              hide-details
            />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" @click="extendDialogOpen = false">{{ $t('node.control.systemMaintenance.actions.cancel') }}</v-btn>
            <v-btn
              v-permission="'node.maintenance.manage'"
              color="primary"
              variant="flat"
              :loading="loading"
              :disabled="maintenanceExtensionDuration < 1 || maintenanceExtensionDuration > 10080"
              @click="extendMaintenanceMode"
            >
              {{ $t('node.control.systemMaintenance.actions.extendMaintenance') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

      <v-dialog v-model="confirmationOpen" max-width="520">
        <v-card>
          <v-card-title>{{ $t('node.control.systemMaintenance.dialogs.confirmHighRiskTitle') }}</v-card-title>
          <v-card-text>{{ $t('node.control.systemMaintenance.dialogs.confirmHighRiskText') }}</v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn @click="confirmationOpen = false; pendingConfirmation = null">{{ $t('node.control.systemMaintenance.actions.cancel') }}</v-btn>
            <v-btn v-permission="'node.maintenance.manage'" color="error" @click="confirm">{{ $t('node.control.systemMaintenance.actions.confirmExplicitly') }}</v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </template>
  </div>
</template>

<style scoped>
.node-system-maintenance {
  display: grid;
  gap: 14px;
  min-width: 0;
}

.node-system-maintenance :deep(.v-card) {
  margin-top: 0 !important;
  padding: 14px 16px !important;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12)) !important;
  border-radius: 10px !important;
  background: rgba(var(--v-theme-on-surface), 0.025) !important;
  box-shadow: none !important;
}

.node-system-maintenance :deep(.v-card > .v-card-title) {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 0 12px 0 !important;
  font-size: 14px !important;
  font-weight: 700 !important;
  line-height: 1.35;
}

.node-system-maintenance :deep(.v-card > .v-card-text) {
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

.maint-summary-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 16px;
  padding: 10px 14px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.maint-summary-bar__facts {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 18px;
}

.maint-summary-bar__item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.maint-summary-bar__label {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
}

.maint-summary-bar__actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.maint-action-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.maint-action-bar__left,
.maint-action-bar__right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.maint-updates-table {
  background: transparent !important;
  max-height: 360px;
  overflow: auto;
}

.maint-empty-box {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 28px 16px;
  border-radius: 8px;
  border: 1px dashed rgba(var(--v-border-color), 0.2);
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 13px;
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
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}

.maintenance-meta {
  font-size: 12.5px;
  color: rgba(var(--v-theme-on-surface), 0.68);
}

.maintenance-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 13px;
}

.maintenance-result {
  max-height: 320px;
  overflow: auto;
  padding: 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
