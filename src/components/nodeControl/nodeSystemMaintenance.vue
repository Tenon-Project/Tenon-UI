<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import format from '@/scripts/utils/format'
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
const activeSubTab = ref<'updates' | 'cleanup' | 'protection'>(initialPreviewId.value ? 'cleanup' : 'updates')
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
const maintenanceDialogOpen = ref(false)
const extendDialogOpen = ref(false)
const maintenanceReason = ref('')
const maintenanceDuration = ref(120)
const maintenanceExtensionDuration = ref(120)
const maintenanceStrategy = ref<'block_only' | 'wait' | 'drain' | 'pause'>('drain')
let maintenanceStream: NodeSystemMaintenanceStreamClient | null = null

const capabilitySet = computed(() => new Set(profile.value?.capabilities || []))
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
  for (const [title, ops] of [[systemTitle, system], [packageTitle, packages]] as const) {
    if (!ops.length) continue
    items.push({ type: 'subheader', title })
    items.push(...ops.map(operation => ({ title: operationLabels.value[operation] || operation, value: operation })))
  }
  return items
})
const mutating = computed(() => !['check_system_updates', 'check_package_updates', 'list_installed_packages', 'search_packages', 'get_package_info', 'get_reboot_required'].includes(selected.value))
const isBrew = computed(() => profile.value?.package_manager === 'brew')
const maintenanceEnabled = computed(() => profile.value?.system_maintenance_enabled === true)
const dockerEnabled = computed(() => profile.value?.enabled_features?.docker_manager === true)
const availableUpdates = computed(() => focusedOperation.value?.result?.result?.updates || [])
const availablePackages = computed(() => focusedOperation.value?.result?.result?.packages || [])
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
  if (Array.isArray(inner.packages)) {
    rows.push({ label: t('node.control.systemMaintenance.fields.packageManager'), value: String(inner.packages.length) })
  }
  return rows
})
const maintenanceRemainingText = computed(() => {
  const expiresAt = maintenanceWindow.value?.expires_at
  if (!expiresAt) return ''
  const diffMs = new Date(expiresAt).getTime() - Date.now()
  if (!Number.isFinite(diffMs) || diffMs <= 0) return String(expiresAt)
  const mins = Math.ceil(diffMs / 60000)
  if (mins < 60) return t('node.control.systemMaintenance.statusBar.remaining', { time: `${mins}m` })
  const hours = Math.floor(mins / 60)
  const remMins = mins % 60
  return t('node.control.systemMaintenance.statusBar.remaining', { time: remMins ? `${hours}h ${remMins}m` : `${hours}h` })
})
const selectedUpdatesActionLabel = computed(() => focusedOperation.value?.operation === 'check_package_updates'
  ? t('node.control.systemMaintenance.actions.upgradeSelectedPackages')
  : t('node.control.systemMaintenance.actions.installSelectedUpdates'))
const canViewMaintenance = computed(() => hasPermission('node.maintenance.read'))
const canExecuteMaintenance = computed(() => hasPermission('node.maintenance.execute'))
const canManageMaintenance = computed(() => hasPermission('node.maintenance.manage'))
const showCleanupTab = computed(() => dockerEnabled.value || maintenanceEnabled.value || Boolean(initialPreviewId.value))
const showProtectionTab = computed(() => canManageMaintenance.value && (dockerEnabled.value || maintenanceEnabled.value))
const selectedOperationPermission = computed(() => {
  if (['remove_packages', 'autoremove_packages', 'install_system_updates', 'upgrade_all_packages', 'repair_package_manager', 'release_upgrade'].includes(selected.value)) {
    return canManageMaintenance.value
  }
  if (mutating.value) return canExecuteMaintenance.value
  return canViewMaintenance.value
})

function responseData(response: any) {
  return response?.data?.data ?? response?.data ?? response ?? null
}

function requestBody() {
  return { operation: selected.value, packages: selectedPackageIds.value, update_ids: selectedUpdateIds.value, query: query.value.trim(), package_kind: packageKind.value, idempotency_key: crypto.randomUUID() }
}

function toggleUpdateSelection(updateId: string, checked: unknown) {
  if (checked === true) {
    selectedUpdateIds.value = [...new Set([...selectedUpdateIds.value, updateId])]
  } else {
    selectedUpdateIds.value = selectedUpdateIds.value.filter(id => id !== updateId)
  }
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
    const [profileResponse, historyResponse, modeResponse] = await Promise.all([
      props.online ? getNodeSystemMaintenanceProfileApi(props.nodeUuid) : Promise.resolve(null),
      listNodeSystemMaintenanceOperationsApi(props.nodeUuid),
      getNodeMaintenanceModeApi(props.nodeUuid),
    ])
    if (profileResponse) profile.value = responseData(profileResponse)
    operations.value = responseData(historyResponse) || []
    for (const item of operations.value) applySearchResults(item)
    const mode = responseData(modeResponse)
    maintenanceWindow.value = mode?.status && mode.status !== 'none' ? mode : null
    if (initialOperationId.value) {
      const detail = await getNodeSystemMaintenanceOperationApi(props.nodeUuid, initialOperationId.value)
      focusedOperation.value = responseData(detail)
      applySearchResults(focusedOperation.value)
    }
    markRefreshed()
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.loadProfileFailed'))
  } finally { loading.value = false }
}
async function inspect() {
  if (!props.nodeUuid || !props.online || !maintenanceEnabled.value || !selectedOperationPermission.value || !capabilitySet.value.has(selected.value)) return
  try {
    const response = await preflightNodeSystemMaintenanceApi(props.nodeUuid, requestBody())
    preflight.value = responseData(response)
  } catch (error: any) { message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.preflightFailed')) }
}
async function submit() {
  if (!props.nodeUuid || !props.online || !maintenanceEnabled.value || !selectedOperationPermission.value || !preflight.value?.ok) return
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
    maintenanceDialogOpen.value = false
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
    extendDialogOpen.value = false
    message.showSuccess(null, t('node.control.systemMaintenance.messages.maintenanceExtended'))
    await refresh()
  } catch (error: any) { message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.messages.extendMaintenanceFailed')) }
  finally { loading.value = false }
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
onUnmounted(() => maintenanceStream?.close())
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
      <!-- Compact OS + Maintenance Status Summary Bar -->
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
            <span v-if="maintenanceWindow && maintenanceRemainingText" class="text-caption text-warning font-weight-medium">
              {{ maintenanceRemainingText }}
            </span>
          </div>

          <template v-if="profile?.support_state === 'supported'">
            <div class="maint-summary-bar__item">
              <span class="maint-summary-bar__label">{{ $t('node.control.systemMaintenance.fields.system') }}</span>
              <strong class="text-caption">{{ profile.pretty_name || profile.product_name }} {{ profile.version }}</strong>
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
            <v-alert v-if="online && profile?.support_state !== 'supported'" density="compact" type="info" variant="tonal">
              {{ profile?.message || $t('node.control.systemMaintenance.messages.noCapability') }}
            </v-alert>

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
                <div class="maintenance-actions">
                  <v-btn size="small" color="primary" variant="tonal" :disabled="!online || !maintenanceEnabled || !capabilitySet.has(selected) || !selectedOperationPermission" @click="inspect">{{ $t('node.control.systemMaintenance.actions.preflight') }}</v-btn>
                  <v-btn size="small" color="primary" :disabled="!online || !maintenanceEnabled || !preflight?.ok || !selectedOperationPermission" @click="submit">{{ $t('node.control.systemMaintenance.actions.submit') }}</v-btn>
                </div>
                <v-alert v-if="preflight" :type="preflight.ok ? 'success' : 'error'" density="compact" variant="tonal">
                  {{ preflight.ok ? $t('node.control.systemMaintenance.messages.preflightPassed', { risk: preflight.risk_level }) : (preflight.blockers || []).map((item: any) => item.message).join('; ') }}
                </v-alert>
              </v-card-text>
            </v-card>

            <v-card v-if="focusedOperation" variant="tonal">
              <v-card-title class="maint-card-title">
                <v-icon icon="mdi-progress-clock" size="18" class="maint-card-title__icon" />
                <span>{{ $t('node.control.systemMaintenance.sections.currentTask') }}</span>
              </v-card-title>
              <v-card-text class="maintenance-stack">
                <div class="d-flex align-center ga-2">
                  <strong>{{ operationLabels[focusedOperation.operation as NodeMaintenanceOperation] || focusedOperation.operation }}</strong>
                  <v-chip size="x-small" variant="tonal" color="primary">{{ focusedOperation.status }}</v-chip>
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
                <v-list v-if="availableUpdates.length" density="compact">
                  <v-list-item
                    v-for="update in availableUpdates"
                    :key="update.id"
                    :title="update.title"
                    :subtitle="`${(update.kb || []).join(' ')}${(update.kb || []).length ? ' · ' : ''}${format.formatBytes(Number(update.size_bytes || 0))}`"
                  >
                    <template v-if="maintenanceEnabled && ['windows','macos'].includes(profile?.os_family)" #prepend>
                      <v-checkbox
                        :model-value="selectedUpdateIds.includes(update.id)"
                        hide-details
                        @update:model-value="(checked) => toggleUpdateSelection(update.id, checked)"
                      />
                    </template>
                  </v-list-item>
                </v-list>
                <v-list v-if="availablePackages.length" density="compact">
                  <v-list-item v-for="pkg in availablePackages" :key="pkg.id" :title="pkg.id" :subtitle="pkg.name">
                    <template #append><span>{{ pkg.version || '' }}</span></template>
                  </v-list-item>
                </v-list>
                <v-btn v-if="maintenanceEnabled && ['windows','macos'].includes(profile?.os_family) && selectedUpdateIds.length" size="small" color="primary" variant="tonal" @click="prepareSelectedUpdates">{{ selectedUpdatesActionLabel }}</v-btn>
                <details v-if="focusedOperation.logs?.length">
                  <summary class="text-caption cursor-pointer">{{ $t('node.control.systemMaintenance.sections.rawLogs') }}</summary>
                  <pre class="maintenance-result">{{ focusedOperation.logs.map((line: any) => `[${line.stream}] ${line.content}`).join('\n') }}</pre>
                </details>
              </v-card-text>
            </v-card>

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
