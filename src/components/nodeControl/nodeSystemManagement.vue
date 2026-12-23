<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import message from '@/scripts/utils/message'
import {
  confirmNodeSystemManagementRollbackApi,
  createNodeSystemManagementOperationApi,
  getNodeSystemManagementCapabilitiesApi,
  listNodeSystemManagementOperationsApi,
  refreshNodeSystemManagementCapabilitiesApi,
  type NodeFirewallRuleDraft,
  type NodeSystemManagementRequest,
} from '@/shared/api/node_manager'

interface ServiceRecord {
  id?: string
  name: string
  display_name?: string
  status?: string
  startup?: string
  backend?: string
  raw_status?: string
  description?: string
  pid?: number | string | null
  memory?: string | null
  load_state?: string | null
}

interface FirewallRuleRecord {
  id?: string
  name?: string
  direction?: string
  action?: string
  protocol?: string
  destination_ports?: string[]
  source_addresses?: string[]
  persistent?: boolean
}

const props = withDefaults(defineProps<{
  nodeUuid: string
  online: boolean
  domain?: 'service' | 'firewall'
  operationEvent?: Record<string, any> | null
}>(), {
  domain: 'service',
  operationEvent: null,
})

const { t } = useI18n()
const capability = ref<Record<string, any> | null>(null)
const operations = ref<Record<string, any>[]>([])
const loading = ref(false)
const submitting = ref(false)
const autoProbedNode = ref('')

// Service workspace state
const serviceSearch = ref('')
const serviceStatusFilter = ref<'all' | 'active' | 'inactive' | 'failed'>('all')
const manualServiceName = ref('')
const detailDrawerOpen = ref(false)
const historyDrawerOpen = ref(false)
const selectedService = ref<ServiceRecord | null>(null)
const selectedServiceLogs = ref<string[]>([])
const selectedServiceDetail = ref<Record<string, unknown> | null>(null)
const loadingServiceIds = ref<Record<string, boolean>>({})

// Firewall workspace state
const firewallDialogOpen = ref(false)
const rule = ref<NodeFirewallRuleDraft>({
  name: '',
  direction: 'in',
  action: 'allow',
  protocol: 'tcp',
  destination_ports: [],
  source_addresses: [],
  address_family: 'any',
  persistent: true,
})
const preview = ref<Record<string, any> | null>(null)

function responseData(response: any) {
  return response?.data?.data ?? response?.data ?? response ?? null
}

const currentDomain = computed<'service' | 'firewall'>(() => props.domain || 'service')
const serviceSupported = computed(() => Boolean(capability.value?.service_backend) && Array.isArray(capability.value?.service_operations))
const firewallSupported = computed(() => Boolean(capability.value?.firewall_backend) && Array.isArray(capability.value?.firewall_capabilities))
const domainSupported = computed(() => (
  currentDomain.value === 'service' ? serviceSupported.value : firewallSupported.value
))
const isAvailable = computed(() => Boolean(props.online && domainSupported.value))
const serviceOpsSet = computed(() => new Set<string>(capability.value?.service_operations || []))
const firewallOpsSet = computed(() => new Set<string>(capability.value?.firewall_capabilities || []))

const unavailableIcon = computed(() => (
  currentDomain.value === 'service' ? 'mdi-cog-off-outline' : 'mdi-shield-off-outline'
))
const unavailableHeading = computed(() => {
  if (!props.online) return t('node.control.systemManagement.unavailable.offlineTitle')
  return currentDomain.value === 'service'
    ? t('node.control.systemManagement.unavailable.serviceTitle')
    : t('node.control.systemManagement.unavailable.firewallTitle')
})
const unavailableSubtitle = computed(() => {
  if (!props.online) {
    return currentDomain.value === 'service'
      ? t('node.control.systemManagement.unavailable.offlineServiceSubtitle')
      : t('node.control.systemManagement.unavailable.offlineFirewallSubtitle')
  }
  return currentDomain.value === 'service'
    ? t('node.control.systemManagement.unavailable.serviceSubtitle')
    : t('node.control.systemManagement.unavailable.firewallSubtitle')
})

const serviceHeaders = computed(() => [
  { title: t('node.control.systemManagement.columns.serviceName'), key: 'name', sortable: true },
  { title: t('node.control.systemManagement.columns.status'), key: 'status', sortable: true, width: '120px' },
  { title: t('node.control.systemManagement.columns.startup'), key: 'startup', sortable: true, width: '120px' },
  { title: t('node.control.systemManagement.columns.actions'), key: 'actions', sortable: false, align: 'end' as const },
])

const firewallHeaders = computed(() => [
  { title: t('node.control.systemManagement.columns.ruleName'), key: 'name', sortable: true },
  { title: t('node.control.systemManagement.columns.direction'), key: 'direction', sortable: true, width: '100px' },
  { title: t('node.control.systemManagement.columns.action'), key: 'action', sortable: true, width: '100px' },
  { title: t('node.control.systemManagement.columns.protocolPorts'), key: 'protocol', sortable: false },
  { title: t('node.control.systemManagement.columns.sourceAddresses'), key: 'source_addresses', sortable: false },
  { title: t('node.control.systemManagement.columns.actions'), key: 'actions', sortable: false, align: 'end' as const, width: '80px' },
])

// Extract latest structured service list from completed operations
const services = computed<ServiceRecord[]>(() => {
  const op = operations.value.find(
    (item) => item.domain === 'service' && item.operation === 'list' && item.status === 'succeeded',
  )
  const raw = op?.result?.changes?.services
    ?? op?.result?.after?.services
    ?? op?.result?.services
    ?? op?.result?.items
    ?? op?.result?.result?.services
  return Array.isArray(raw) ? raw : []
})

const filteredServices = computed(() => {
  const kw = serviceSearch.value.trim().toLowerCase()
  return services.value.filter((svc) => {
    const status = String(svc.status || '').toLowerCase()
    if (serviceStatusFilter.value === 'active' && !['active', 'running'].includes(status)) return false
    if (serviceStatusFilter.value === 'inactive' && !['inactive', 'stopped', 'dead'].includes(status)) return false
    if (serviceStatusFilter.value === 'failed' && status !== 'failed') return false
    if (!kw) return true
    return String(svc.name || '').toLowerCase().includes(kw)
      || String(svc.display_name || '').toLowerCase().includes(kw)
  })
})

// Extract latest firewall status & rules
const firewallStatusOp = computed(() => (
  operations.value.find((item) => item.domain === 'firewall' && item.operation === 'status' && item.status === 'succeeded') || null
))
const firewallStatusPayload = computed<Record<string, any> | null>(() => {
  const res = firewallStatusOp.value?.result
  if (!res) return null
  return res.changes?.status ?? res.after?.status ?? res.status ?? res
})
const firewallRules = computed<FirewallRuleRecord[]>(() => {
  const op = operations.value.find(
    (item) => item.domain === 'firewall' && item.operation === 'list' && item.status === 'succeeded',
  )
  const raw = op?.result?.changes?.rules
    ?? op?.result?.after?.rules
    ?? op?.result?.rules
    ?? op?.result?.items
    ?? op?.result?.result?.rules
  return Array.isArray(raw) ? raw : []
})

// Domain-scoped operations history for right drawer
const scopedOperations = computed(() => (
  operations.value.filter((item) => item.domain === currentDomain.value)
))

// Operations awaiting 60s connectivity confirmation to prevent auto-rollback
const pendingRollbackOps = computed(() => (
  scopedOperations.value.filter(
    (item) => item.result?.changes?.rollback_confirmation_token && !item.result?.rollback_confirmed,
  )
))

const detailMetadataRows = computed(() => {
  const merged = { ...(selectedService.value || {}), ...(selectedServiceDetail.value || {}) } as Record<string, unknown>
  const entries: Array<{ label: string; value: string }> = []
  const add = (labelKey: string, value: unknown) => {
    if (value === undefined || value === null || value === '') return
    entries.push({ label: t(labelKey), value: String(value) })
  }
  add('node.control.systemManagement.columns.status', merged.status)
  add('node.control.systemManagement.columns.startup', merged.startup)
  add('node.control.systemManagement.detail.backend', merged.backend)
  add('node.control.systemManagement.detail.rawStatus', merged.raw_status)
  add('node.control.systemManagement.detail.loadState', merged.load_state)
  add('node.control.systemManagement.detail.pid', merged.pid)
  add('node.control.systemManagement.detail.memory', merged.memory)
  add('node.control.systemManagement.detail.description', merged.description)
  return entries
})

function key() { return crypto.randomUUID() }
function splitValues(value: string) { return value.split(/[\s,]+/).map(item => item.trim()).filter(Boolean) }
function firewallDraft(): NodeFirewallRuleDraft {
  return {
    ...rule.value,
    source_addresses: splitValues(String((rule.value.source_addresses || []).join(','))),
    destination_addresses: splitValues(String((rule.value.destination_addresses || []).join(','))),
    source_ports: splitValues(String((rule.value.source_ports || []).join(','))),
    destination_ports: splitValues(String((rule.value.destination_ports || []).join(','))),
  }
}

function serviceStatusColor(status?: string): string {
  const s = String(status || '').toLowerCase()
  if (['active', 'running'].includes(s)) return 'success'
  if (s === 'failed') return 'error'
  return 'default'
}

function formatOpTime(value?: string | null): string {
  return displayBrowserDateTime(value, '--')
}

function opSummary(item: Record<string, any>): string {
  if (item.error_message) return String(item.error_message)
  if (Array.isArray(item.service_ids) && item.service_ids.length) return item.service_ids.join(', ')
  if (item.resource_id) return String(item.resource_id)
  if (item.result?.message) return String(item.result.message)
  return ''
}

function isServiceLoading(svc: ServiceRecord): boolean {
  const id = svc.id || svc.name
  return Boolean(loadingServiceIds.value[id])
}

async function refresh(requestProbe = false) {
  if (!props.nodeUuid) return
  loading.value = true
  try {
    if (requestProbe && props.online) {
      await refreshNodeSystemManagementCapabilitiesApi(props.nodeUuid)
    }
    const [capabilityResponse, operationsResponse] = await Promise.all([
      props.online ? getNodeSystemManagementCapabilitiesApi(props.nodeUuid) : Promise.resolve(null),
      listNodeSystemManagementOperationsApi(props.nodeUuid),
    ])
    if (capabilityResponse) {
      capability.value = responseData(capabilityResponse)
    }
    operations.value = responseData(operationsResponse) || []
    syncSelectedServiceFromOps()
    syncFirewallPreviewFromOps()

    // Auto-trigger capability probe once when an online node hasn't reported capabilities yet
    const reasons = Array.isArray(capability.value?.reasons) ? capability.value.reasons : []
    if (
      !requestProbe
      && props.online
      && reasons.includes('capability_not_reported')
      && autoProbedNode.value !== props.nodeUuid
    ) {
      autoProbedNode.value = props.nodeUuid
      await refreshNodeSystemManagementCapabilitiesApi(props.nodeUuid)
      const reprobeCap = await getNodeSystemManagementCapabilitiesApi(props.nodeUuid)
      if (reprobeCap) capability.value = responseData(reprobeCap)
    }
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemManagement.messages.loadFailed'))
  } finally {
    loading.value = false
  }
}

function handleRedetect() {
  void refresh(true)
}

function syncSelectedServiceFromOps() {
  if (!selectedService.value) return
  const svcId = selectedService.value.id || selectedService.value.name
  const logsOp = operations.value.find(
    (item) => item.domain === 'service' && item.operation === 'logs' && item.status === 'succeeded'
      && (item.service_ids || []).includes(svcId),
  )
  if (logsOp?.result) {
    const rawLogs = logsOp.result?.changes?.logs
      ?? logsOp.result?.after?.logs
      ?? logsOp.result?.logs
      ?? logsOp.result?.entries
      ?? logsOp.result?.lines
    if (Array.isArray(rawLogs)) {
      selectedServiceLogs.value = rawLogs.map(String)
    } else if (typeof rawLogs === 'string' && rawLogs.trim()) {
      selectedServiceLogs.value = rawLogs.split('\n')
    } else if (logsOp.result?.output) {
      selectedServiceLogs.value = String(logsOp.result.output).split('\n')
    }
  }
  const detailOp = operations.value.find(
    (item) => item.domain === 'service' && item.operation === 'detail' && item.status === 'succeeded'
      && (item.service_ids || []).includes(svcId),
  )
  if (detailOp?.result) {
    const detail = detailOp.result?.changes?.service
      ?? detailOp.result?.after?.service
      ?? detailOp.result?.service
      ?? detailOp.result
    if (detail && typeof detail === 'object') {
      selectedServiceDetail.value = detail as Record<string, unknown>
    }
  }
}

function syncFirewallPreviewFromOps() {
  if (!firewallDialogOpen.value) return
  const previewOp = operations.value.find(
    (item) => item.domain === 'firewall' && item.operation === 'preview' && item.status === 'succeeded',
  )
  const p = previewOp?.result?.changes?.preview ?? previewOp?.result?.preview
  if (p && typeof p === 'object') {
    preview.value = p
  }
}

async function submit(request: NodeSystemManagementRequest, rowKey?: string) {
  if (!props.online) return null
  submitting.value = true
  if (rowKey) loadingServiceIds.value = { ...loadingServiceIds.value, [rowKey]: true }
  try {
    const response = await createNodeSystemManagementOperationApi(props.nodeUuid, request)
    const created = responseData(response) || {}
    const createdPreview = created.preview ?? created.result?.changes?.preview
    if (createdPreview) preview.value = createdPreview
    message.showSuccess(
      null,
      created.status === 'waiting_approval'
        ? t('node.control.systemManagement.messages.submittedForApproval')
        : t('node.control.systemManagement.messages.submitted'),
    )
    await refresh()
    return created
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemManagement.messages.submitFailed'))
    return null
  } finally {
    submitting.value = false
    if (rowKey) {
      const next = { ...loadingServiceIds.value }
      delete next[rowKey]
      loadingServiceIds.value = next
    }
  }
}

async function runServiceAction(operation: string, targetServiceId?: string) {
  const id = (targetServiceId || manualServiceName.value).trim()
  if (operation !== 'list' && !id) return
  await submit(
    {
      domain: 'service',
      operation: operation as any,
      service_ids: operation === 'list' ? [] : [id],
      idempotency_key: key(),
    },
    operation !== 'list' ? id : undefined,
  )
}

async function openServiceDrawer(svc: ServiceRecord) {
  selectedService.value = svc
  selectedServiceLogs.value = []
  selectedServiceDetail.value = null
  detailDrawerOpen.value = true
  syncSelectedServiceFromOps()
  if (props.online && serviceOpsSet.value.has('detail')) {
    await runServiceAction('detail', svc.id || svc.name)
  }
}

async function fetchServiceLogs() {
  if (!selectedService.value) return
  await runServiceAction('logs', selectedService.value.id || selectedService.value.name)
}

async function runFirewallSimple(operation: 'status' | 'list') {
  await submit({ domain: 'firewall', operation, idempotency_key: key() })
}

async function deleteFirewallRule(item: FirewallRuleRecord) {
  const ruleId = item.id || item.name
  if (!ruleId) return
  await submit({
    domain: 'firewall',
    operation: 'delete',
    resource_id: ruleId,
    idempotency_key: key(),
  })
}

function openCreateFirewallDialog() {
  preview.value = null
  rule.value = {
    name: '',
    direction: 'in',
    action: 'allow',
    protocol: 'tcp',
    destination_ports: [],
    source_addresses: [],
    address_family: 'any',
    persistent: true,
  }
  firewallDialogOpen.value = true
}

async function previewFirewallRule() {
  if (!rule.value.name.trim()) return
  await submit({
    domain: 'firewall',
    operation: 'preview',
    rule: firewallDraft(),
    preview_operation: 'create',
    idempotency_key: key(),
  })
}

async function createFirewallRule() {
  if (!rule.value.name.trim()) return
  const res = await submit({
    domain: 'firewall',
    operation: 'create',
    rule: firewallDraft(),
    preview_operation: 'create',
    idempotency_key: key(),
  })
  if (res) {
    firewallDialogOpen.value = false
    preview.value = null
  }
}

async function confirmRollback(item: Record<string, any>) {
  const token = item?.result?.changes?.rollback_confirmation_token
  if (!token) return
  try {
    await confirmNodeSystemManagementRollbackApi(props.nodeUuid, item.operation_id, token)
    message.showSuccess(null, t('node.control.systemManagement.messages.rollbackConfirmed'))
    await refresh()
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemManagement.messages.rollbackFailed'))
  }
}

usePanelRefresh(() => {
  void refresh()
})

onMounted(() => {
  void refresh()
})
watch(() => props.nodeUuid, () => {
  autoProbedNode.value = ''
  capability.value = null
  void refresh()
})
watch(() => props.online, (online) => {
  if (online) void refresh()
})
watch(() => props.operationEvent, (event) => {
  if (!event?.operation_id) return
  const index = operations.value.findIndex(item => item.operation_id === event.operation_id)
  if (index >= 0) operations.value.splice(index, 1, event)
  else operations.value.unshift(event)
  syncSelectedServiceFromOps()
  syncFirewallPreviewFromOps()
})
</script>

<template>
  <div class="node-system-management">
    <!-- Clean centered unavailable state: no top toolbar, no alert bars, no raw codes -->
    <section
      v-if="!isAvailable"
      class="management-unavailable-card"
      data-testid="system-management-unavailable"
    >
      <div class="management-unavailable-card__icon">
        <v-icon :icon="unavailableIcon" size="28" />
      </div>
      <h3 class="management-unavailable-card__title">{{ unavailableHeading }}</h3>
      <p class="management-unavailable-card__subtitle">{{ unavailableSubtitle }}</p>
      <v-btn
        data-testid="redetect-capabilities-btn"
        size="small"
        variant="tonal"
        color="primary"
        prepend-icon="mdi-refresh"
        :loading="loading"
        :disabled="!online"
        @click="handleRedetect"
      >
        {{ $t('node.control.systemManagement.unavailable.redetect') }}
      </v-btn>
    </section>

    <template v-else>
      <header class="node-operation-toolbar">
        <div class="node-operation-toolbar__title">
          <v-icon
            :icon="currentDomain === 'service' ? 'mdi-cog-outline' : 'mdi-shield-lock-outline'"
            size="18"
            color="primary"
          />
          <span>
            {{ currentDomain === 'service'
              ? $t('node.control.tabs.services')
              : $t('node.control.tabs.firewall') }}
          </span>
        </div>
        <div class="d-flex align-center flex-wrap ga-2">
          <v-btn
            data-testid="operations-history-btn"
            size="small"
            variant="tonal"
            prepend-icon="mdi-history"
            @click="historyDrawerOpen = true"
          >
            {{ $t('node.control.systemManagement.sections.recentOperations') }}
            <v-chip v-if="scopedOperations.length" size="x-small" variant="tonal" class="ml-1">
              {{ scopedOperations.length }}
            </v-chip>
          </v-btn>
          <v-btn
            data-testid="refresh-capabilities-btn"
            size="small"
            variant="tonal"
            color="primary"
            prepend-icon="mdi-radar"
            :loading="loading"
            :disabled="!online"
            @click="refresh(true)"
          >
            {{ $t('node.control.systemManagement.actions.refreshCapabilities') }}
          </v-btn>
        </div>
      </header>

      <!-- 60s 防火墙回滚连通性确认横幅 -->
      <v-alert
        v-for="item in pendingRollbackOps"
        :key="item.operation_id"
        type="warning"
        variant="tonal"
        density="compact"
      >
        <div class="d-flex align-center justify-space-between flex-wrap ga-2">
          <span>{{ item.domain }} · {{ item.operation }} — {{ $t('node.control.systemManagement.messages.confirmRollbackHint') }}</span>
          <v-btn
            size="small"
            color="warning"
            variant="flat"
            :disabled="item.result?.rollback_confirmation_requested"
            @click="confirmRollback(item)"
          >
            {{ item.result?.rollback_confirmation_requested ? $t('node.control.systemManagement.actions.waitingNodeConfirm') : $t('node.control.systemManagement.actions.confirmConnectivity') }}
          </v-btn>
        </div>
      </v-alert>

      <!-- 服务管理工作台 -->
      <v-card v-if="currentDomain === 'service'" variant="outlined" data-testid="services-workspace">
        <v-card-text class="management-stack">
          <div class="d-flex flex-wrap align-center justify-space-between ga-2">
            <div class="d-flex align-center flex-wrap ga-2">
              <v-chip size="small" variant="tonal" color="primary">{{ capability?.service_backend }}</v-chip>
              <v-text-field
                v-model="serviceSearch"
                density="compact"
                variant="outlined"
                hide-details
                clearable
                prepend-inner-icon="mdi-magnify"
                :placeholder="$t('node.control.systemManagement.service.searchPlaceholder')"
                style="min-width: 200px"
              />
              <v-btn-toggle v-model="serviceStatusFilter" mandatory density="compact" variant="outlined" divided>
                <v-btn value="all" size="small">{{ $t('node.control.systemManagement.service.filterAll') }}</v-btn>
                <v-btn value="active" size="small">{{ $t('node.control.systemManagement.service.filterActive') }}</v-btn>
                <v-btn value="inactive" size="small">{{ $t('node.control.systemManagement.service.filterInactive') }}</v-btn>
                <v-btn value="failed" size="small">{{ $t('node.control.systemManagement.service.filterFailed') }}</v-btn>
              </v-btn-toggle>
            </div>
            <v-btn
              data-testid="services-fetch-btn"
              size="small"
              color="primary"
              variant="tonal"
              prepend-icon="mdi-refresh"
              :loading="submitting"
              :disabled="!online || !serviceOpsSet.has('list')"
              @click="runServiceAction('list')"
            >
              {{ $t('node.control.systemManagement.service.fetchList') }}
            </v-btn>
          </div>

          <v-data-table
            v-if="filteredServices.length"
            data-testid="services-data-table"
            :headers="serviceHeaders"
            :items="filteredServices"
            item-value="name"
            density="compact"
            class="border rounded"
            :items-per-page="20"
          >
            <template #item.name="{ item }">
              <div class="py-1">
                <div class="font-weight-medium">{{ item.name }}</div>
                <div v-if="item.display_name && item.display_name !== item.name" class="text-caption text-medium-emphasis">
                  {{ item.display_name }}
                </div>
              </div>
            </template>
            <template #item.status="{ item }">
              <v-chip size="x-small" variant="tonal" :color="serviceStatusColor(item.status)">
                {{ item.status || '--' }}
              </v-chip>
            </template>
            <template #item.startup="{ item }">
              <span class="text-caption">{{ item.startup || '--' }}</span>
            </template>
            <template #item.actions="{ item }">
              <div class="d-inline-flex ga-1">
                <v-btn
                  v-if="serviceOpsSet.has('start')"
                  size="x-small"
                  variant="text"
                  color="success"
                  icon="mdi-play"
                  :title="$t('node.control.systemManagement.serviceActions.start')"
                  :loading="isServiceLoading(item)"
                  :disabled="!online || isServiceLoading(item)"
                  @click="runServiceAction('start', item.id || item.name)"
                />
                <v-btn
                  v-if="serviceOpsSet.has('restart')"
                  size="x-small"
                  variant="text"
                  color="warning"
                  icon="mdi-restart"
                  :title="$t('node.control.systemManagement.serviceActions.restart')"
                  :loading="isServiceLoading(item)"
                  :disabled="!online || isServiceLoading(item)"
                  @click="runServiceAction('restart', item.id || item.name)"
                />
                <v-btn
                  v-if="serviceOpsSet.has('reload')"
                  size="x-small"
                  variant="text"
                  color="info"
                  icon="mdi-reload"
                  :title="$t('node.control.systemManagement.serviceActions.reload')"
                  :loading="isServiceLoading(item)"
                  :disabled="!online || isServiceLoading(item)"
                  @click="runServiceAction('reload', item.id || item.name)"
                />
                <v-btn
                  v-if="serviceOpsSet.has('stop')"
                  size="x-small"
                  variant="text"
                  color="error"
                  icon="mdi-stop"
                  :title="$t('node.control.systemManagement.serviceActions.stop')"
                  :loading="isServiceLoading(item)"
                  :disabled="!online || isServiceLoading(item)"
                  @click="runServiceAction('stop', item.id || item.name)"
                />
                <v-btn
                  v-if="serviceOpsSet.has('enable')"
                  size="x-small"
                  variant="text"
                  color="primary"
                  icon="mdi-check-circle-outline"
                  :title="$t('node.control.systemManagement.serviceActions.enable')"
                  :loading="isServiceLoading(item)"
                  :disabled="!online || isServiceLoading(item)"
                  @click="runServiceAction('enable', item.id || item.name)"
                />
                <v-btn
                  v-if="serviceOpsSet.has('disable')"
                  size="x-small"
                  variant="text"
                  icon="mdi-cancel"
                  :title="$t('node.control.systemManagement.serviceActions.disable')"
                  :loading="isServiceLoading(item)"
                  :disabled="!online || isServiceLoading(item)"
                  @click="runServiceAction('disable', item.id || item.name)"
                />
                <v-btn
                  size="x-small"
                  variant="text"
                  icon="mdi-text-box-outline"
                  :title="$t('node.control.systemManagement.serviceActions.detailLogs')"
                  @click="openServiceDrawer(item)"
                />
              </div>
            </template>
          </v-data-table>

          <div v-else class="d-flex flex-column ga-3 pa-4 rounded border">
            <div class="management-empty">
              <v-icon icon="mdi-information-outline" size="18" />
              <span>
                {{ services.length
                  ? $t('node.control.systemManagement.service.emptyFiltered')
                  : $t('node.control.systemManagement.service.emptyInitial') }}
              </span>
            </div>
            <div class="d-flex flex-wrap align-center ga-2">
              <v-text-field
                v-model="manualServiceName"
                density="compact"
                variant="outlined"
                hide-details
                :label="$t('node.control.systemManagement.fields.serviceName')"
                style="max-width: 280px"
              />
              <v-btn
                size="small"
                variant="tonal"
                color="primary"
                :disabled="!online || !manualServiceName.trim() || submitting"
                @click="runServiceAction('detail')"
              >
                {{ $t('node.control.systemManagement.serviceActions.queryDetail') }}
              </v-btn>
              <v-btn
                size="small"
                variant="tonal"
                color="warning"
                :disabled="!online || !manualServiceName.trim() || submitting"
                @click="runServiceAction('restart')"
              >
                {{ $t('node.control.systemManagement.serviceActions.restart') }}
              </v-btn>
            </div>
          </div>
        </v-card-text>
      </v-card>

      <!-- 防火墙规则工作台 -->
      <v-card v-else variant="outlined" data-testid="firewall-workspace">
        <v-card-text class="management-stack">
          <div class="d-flex flex-wrap align-center justify-space-between ga-2">
            <div class="d-flex align-center flex-wrap ga-2">
              <v-chip size="small" variant="tonal" color="primary">{{ capability?.firewall_backend }}</v-chip>
              <v-chip
                v-if="firewallStatusPayload"
                size="small"
                variant="tonal"
                :color="firewallStatusPayload.enabled ? 'success' : 'warning'"
              >
                {{ firewallStatusPayload.enabled
                  ? $t('node.control.systemManagement.firewall.enabled')
                  : $t('node.control.systemManagement.firewall.disabled') }}
              </v-chip>
            </div>
            <div class="d-flex align-center flex-wrap ga-2">
              <v-btn
                size="small"
                variant="tonal"
                prepend-icon="mdi-shield-check-outline"
                :loading="submitting"
                :disabled="!online || !firewallOpsSet.has('status')"
                @click="runFirewallSimple('status')"
              >
                {{ $t('node.control.systemManagement.firewallActions.status') }}
              </v-btn>
              <v-btn
                data-testid="firewall-fetch-btn"
                size="small"
                variant="tonal"
                prepend-icon="mdi-refresh"
                :loading="submitting"
                :disabled="!online || !firewallOpsSet.has('list')"
                @click="runFirewallSimple('list')"
              >
                {{ $t('node.control.systemManagement.firewallActions.list') }}
              </v-btn>
              <v-btn
                v-if="firewallOpsSet.has('create')"
                size="small"
                color="primary"
                variant="flat"
                prepend-icon="mdi-plus"
                :disabled="!online"
                @click="openCreateFirewallDialog"
              >
                {{ $t('node.control.systemManagement.firewallActions.create') }}
              </v-btn>
            </div>
          </div>

          <v-data-table
            v-if="firewallRules.length"
            data-testid="firewall-data-table"
            :headers="firewallHeaders"
            :items="firewallRules"
            density="compact"
            class="border rounded"
            :items-per-page="20"
          >
            <template #item.name="{ item }">
              <span class="font-weight-medium">{{ item.name || item.id || '--' }}</span>
            </template>
            <template #item.direction="{ item }">
              {{ item.direction || '--' }}
            </template>
            <template #item.action="{ item }">
              <v-chip size="x-small" variant="tonal" :color="item.action === 'allow' ? 'success' : 'error'">
                {{ item.action || '--' }}
              </v-chip>
            </template>
            <template #item.protocol="{ item }">
              <code>{{ item.protocol || 'any' }} {{ (item.destination_ports || []).join(', ') }}</code>
            </template>
            <template #item.source_addresses="{ item }">
              <span class="text-caption">{{ (item.source_addresses || []).join(', ') || 'any' }}</span>
            </template>
            <template #item.actions="{ item }">
              <v-btn
                v-if="firewallOpsSet.has('delete') && (item.id || item.name)"
                size="x-small"
                variant="text"
                color="error"
                icon="mdi-delete-outline"
                :title="$t('common.actions.delete')"
                :disabled="!online || submitting"
                @click="deleteFirewallRule(item)"
              />
            </template>
          </v-data-table>

          <div v-else class="management-empty pa-3 rounded border">
            <v-icon icon="mdi-information-outline" size="18" />
            <span>{{ $t('node.control.systemManagement.firewall.emptyRules') }}</span>
          </div>
        </v-card-text>
      </v-card>

      <!-- 右侧分域操作历史抽屉 -->
      <v-navigation-drawer
        v-model="historyDrawerOpen"
        data-testid="operations-history-drawer"
        location="right"
        temporary
        width="440"
      >
        <div class="pa-4 d-flex flex-column ga-3">
          <div class="d-flex align-center justify-space-between">
            <div>
              <div class="text-subtitle-1 font-weight-bold">{{ $t('node.control.systemManagement.sections.recentOperations') }}</div>
              <div class="text-caption text-medium-emphasis">
                {{ currentDomain === 'service'
                  ? $t('node.control.tabs.services')
                  : $t('node.control.tabs.firewall') }}
              </div>
            </div>
            <v-btn icon="mdi-close" size="small" variant="text" @click="historyDrawerOpen = false" />
          </div>

          <div v-if="!scopedOperations.length" class="management-empty">
            <v-icon icon="mdi-information-outline" size="18" />
            <span>{{ $t('node.control.systemManagement.messages.noOperations') }}</span>
          </div>

          <v-list v-else density="compact" lines="two" class="pa-0">
            <v-list-item
              v-for="item in scopedOperations"
              :key="item.operation_id"
              class="px-2 rounded border mb-2"
            >
              <template #title>
                <div class="d-flex align-center justify-space-between ga-2">
                  <span class="font-weight-medium text-body-2">{{ item.domain }} · {{ item.operation }}</span>
                  <v-chip
                    size="x-small"
                    variant="tonal"
                    :color="item.status === 'succeeded' ? 'success' : item.status === 'failed' ? 'error' : 'info'"
                  >
                    {{ item.status }}
                  </v-chip>
                </div>
              </template>
              <template #subtitle>
                <div class="text-caption text-medium-emphasis">{{ formatOpTime(item.submitted_at || item.created_at) }}</div>
                <div v-if="opSummary(item)" class="text-caption mt-1">{{ opSummary(item) }}</div>
                <div v-if="item.result?.changes?.rollback_confirmation_token && !item.result?.rollback_confirmed" class="mt-2">
                  <v-btn
                    size="x-small"
                    color="warning"
                    variant="flat"
                    :disabled="item.result?.rollback_confirmation_requested"
                    @click="confirmRollback(item)"
                  >
                    {{ item.result?.rollback_confirmation_requested
                      ? $t('node.control.systemManagement.actions.waitingNodeConfirm')
                      : $t('node.control.systemManagement.actions.confirmConnectivity') }}
                  </v-btn>
                </div>
              </template>
            </v-list-item>
          </v-list>
        </div>
      </v-navigation-drawer>

      <!-- 新建防火墙规则弹窗 -->
      <v-dialog v-if="currentDomain === 'firewall'" v-model="firewallDialogOpen" max-width="580">
        <v-card>
          <v-card-title>{{ $t('node.control.systemManagement.firewallActions.create') }}</v-card-title>
          <v-card-text class="management-stack">
            <v-text-field v-model="rule.name" density="compact" variant="outlined" hide-details="auto" :label="$t('node.control.systemManagement.fields.ruleName')" />
            <div class="form-grid">
              <v-select v-model="rule.direction" density="compact" variant="outlined" hide-details :label="$t('node.control.systemManagement.fields.direction')" :items="[{ title: $t('node.control.systemManagement.options.inbound'), value: 'in' }, { title: $t('node.control.systemManagement.options.outbound'), value: 'out' }]" />
              <v-select v-model="rule.action" density="compact" variant="outlined" hide-details :label="$t('node.control.systemManagement.fields.action')" :items="[{ title: $t('node.control.systemManagement.options.allow'), value: 'allow' }, { title: $t('node.control.systemManagement.options.deny'), value: 'deny' }, { title: $t('node.control.systemManagement.options.reject'), value: 'reject' }]" />
              <v-select v-model="rule.protocol" density="compact" variant="outlined" hide-details :label="$t('node.control.systemManagement.fields.protocol')" :items="['tcp', 'udp', 'icmp', 'any']" />
              <v-select v-model="rule.address_family" density="compact" variant="outlined" hide-details :label="$t('node.control.systemManagement.fields.addressFamily')" :items="['any', 'ipv4', 'ipv6']" />
            </div>
            <v-text-field
              :model-value="(rule.destination_ports || []).join(',')"
              density="compact"
              variant="outlined"
              :label="$t('node.control.systemManagement.fields.destinationPorts')"
              :hint="$t('node.control.systemManagement.hints.destinationPorts')"
              persistent-hint
              @update:model-value="rule.destination_ports = splitValues(String($event))"
            />
            <v-text-field
              :model-value="(rule.source_addresses || []).join(',')"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.systemManagement.fields.sourceAddresses')"
              @update:model-value="rule.source_addresses = splitValues(String($event))"
            />
            <v-alert type="warning" density="compact" variant="tonal">
              {{ $t('node.control.systemManagement.hints.previewFirst') }}
            </v-alert>

            <div v-if="preview" class="pa-3 rounded border d-flex flex-column ga-2">
              <div class="text-subtitle-2 font-weight-bold">{{ $t('node.control.systemManagement.fields.previewLabel') }}</div>
              <div v-if="preview.summary" class="text-body-2">{{ preview.summary }}</div>
              <div v-if="Array.isArray(preview.commands) && preview.commands.length" class="d-flex flex-column ga-1">
                <code v-for="(cmd, idx) in preview.commands" :key="idx" class="text-caption pa-1 rounded bg-surface-variant">{{ cmd }}</code>
              </div>
              <div v-if="Array.isArray(preview.warnings) && preview.warnings.length">
                <v-alert v-for="(warn, idx) in preview.warnings" :key="idx" type="warning" variant="tonal" density="compact" class="mb-1">
                  {{ warn }}
                </v-alert>
              </div>
            </div>
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" @click="firewallDialogOpen = false">{{ $t('common.actions.cancel') }}</v-btn>
            <v-btn
              v-if="firewallOpsSet.has('preview')"
              variant="tonal"
              color="secondary"
              :loading="submitting"
              :disabled="!rule.name.trim()"
              @click="previewFirewallRule"
            >
              {{ $t('node.control.systemManagement.actions.generatePreview') }}
            </v-btn>
            <v-btn
              color="primary"
              variant="flat"
              :loading="submitting"
              :disabled="!rule.name.trim()"
              @click="createFirewallRule"
            >
              {{ $t('node.control.systemManagement.actions.submitFirewall') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

      <!-- 服务详情与日志侧边抽屉 -->
      <v-navigation-drawer v-if="currentDomain === 'service'" v-model="detailDrawerOpen" data-testid="service-detail-drawer" location="right" temporary width="480">
        <div v-if="selectedService" class="pa-4 d-flex flex-column ga-3">
          <div class="d-flex align-center justify-space-between">
            <div>
              <div class="text-subtitle-1 font-weight-bold">{{ selectedService.name }}</div>
              <div class="text-caption text-medium-emphasis">{{ selectedService.display_name || selectedService.backend }}</div>
            </div>
            <v-btn icon="mdi-close" size="small" variant="text" @click="detailDrawerOpen = false" />
          </div>

          <div class="d-flex flex-wrap ga-2">
            <v-btn v-if="serviceOpsSet.has('start')" size="small" color="success" variant="tonal" :disabled="!online || submitting" @click="runServiceAction('start', selectedService.id || selectedService.name)">
              {{ $t('node.control.systemManagement.serviceActions.start') }}
            </v-btn>
            <v-btn v-if="serviceOpsSet.has('restart')" size="small" color="warning" variant="tonal" :disabled="!online || submitting" @click="runServiceAction('restart', selectedService.id || selectedService.name)">
              {{ $t('node.control.systemManagement.serviceActions.restart') }}
            </v-btn>
            <v-btn v-if="serviceOpsSet.has('reload')" size="small" color="info" variant="tonal" :disabled="!online || submitting" @click="runServiceAction('reload', selectedService.id || selectedService.name)">
              {{ $t('node.control.systemManagement.serviceActions.reload') }}
            </v-btn>
            <v-btn v-if="serviceOpsSet.has('stop')" size="small" color="error" variant="tonal" :disabled="!online || submitting" @click="runServiceAction('stop', selectedService.id || selectedService.name)">
              {{ $t('node.control.systemManagement.serviceActions.stop') }}
            </v-btn>
            <v-btn v-if="serviceOpsSet.has('enable')" size="small" color="primary" variant="tonal" :disabled="!online || submitting" @click="runServiceAction('enable', selectedService.id || selectedService.name)">
              {{ $t('node.control.systemManagement.serviceActions.enable') }}
            </v-btn>
            <v-btn v-if="serviceOpsSet.has('disable')" size="small" variant="tonal" :disabled="!online || submitting" @click="runServiceAction('disable', selectedService.id || selectedService.name)">
              {{ $t('node.control.systemManagement.serviceActions.disable') }}
            </v-btn>
            <v-btn v-if="serviceOpsSet.has('logs')" size="small" color="primary" variant="flat" :disabled="!online || submitting" @click="fetchServiceLogs">
              {{ $t('node.control.systemManagement.serviceActions.fetchLogs') }}
            </v-btn>
          </div>

          <div v-if="detailMetadataRows.length" class="detail-meta-grid pa-3 rounded border">
            <div v-for="row in detailMetadataRows" :key="row.label" class="detail-meta-row">
              <span class="text-caption text-medium-emphasis">{{ row.label }}</span>
              <span class="text-body-2 font-weight-medium text-break">{{ row.value }}</span>
            </div>
          </div>

          <pre v-if="selectedServiceLogs.length" class="service-logs-box">{{ selectedServiceLogs.join('\n') }}</pre>
          <div v-else class="text-caption text-medium-emphasis">
            {{ $t('node.control.systemManagement.service.logsEmptyHint') }}
          </div>
        </div>
      </v-navigation-drawer>
    </template>
  </div>
</template>

<style scoped>
.node-system-management { display: grid; gap: 14px; }

.management-unavailable-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 10px;
  min-height: 280px;
  padding: 36px 24px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: 12px;
  background: rgba(var(--v-theme-on-surface), 0.02);
}

.management-unavailable-card__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface), 0.56);
}

.management-unavailable-card__title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
}

.management-unavailable-card__subtitle {
  margin: 0 0 6px;
  max-width: 420px;
  font-size: 13px;
  line-height: 1.55;
  color: rgba(var(--v-theme-on-surface), 0.62);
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
  color: rgba(var(--v-theme-on-surface), 0.86);
  font-size: 14px;
  font-weight: 800;
}
.management-stack { display: grid; gap: 14px; }
.management-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 13px;
}
.form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
.detail-meta-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 10px 14px;
}
.detail-meta-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.service-logs-box {
  max-height: 420px;
  overflow: auto;
  padding: 10px;
  border-radius: 8px;
  background: #1a1c1e;
  color: #e6edf3;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
}
@media (max-width: 560px) {
  .node-operation-toolbar { align-items: flex-start; flex-direction: column; }
}
</style>
