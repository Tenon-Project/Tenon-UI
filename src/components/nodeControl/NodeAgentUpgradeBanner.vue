<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { NodeSystemMaintenanceStreamClient } from '@/shared/realtime/nodeSystemMaintenanceStream'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import {
  listAgentReleasesApi,
  listNodeAgentUpgradeOperationsApi,
  smartUpgradeNodeAgentApi,
  type AgentReleasesResponse,
  type NodeAgentUpgradeOperation,
} from '@/shared/api/node_manager'

const props = withDefaults(defineProps<{
  nodeUuid: string
  online?: boolean
  agentVersion?: string
  latestAgentVersion?: string
  upgradeAvailable?: boolean
  hasSavedCredential?: boolean
  nodeUpgradeEnabled?: boolean
  osType?: string
}>(), {
  online: false,
  agentVersion: '',
  latestAgentVersion: '',
  upgradeAvailable: false,
  hasSavedCredential: false,
  nodeUpgradeEnabled: false,
  osType: '',
})

const emit = defineEmits<{
  (e: 'ssh-task-started', taskId: string): void
  (e: 'upgrade-completed'): void
}>()

const { t } = useI18n()

const loadingReleases = ref(false)
const upgrading = ref(false)
const releasesInfo = ref<AgentReleasesResponse>({ latest_version: '', releases: [] })
const upgradeOps = ref<NodeAgentUpgradeOperation[]>([])
let pollTimer: ReturnType<typeof setTimeout> | null = null
let pollAttempts = 0
const MAX_POLL_ATTEMPTS = 600
const POLL_INTERVAL_MS = 3000
let stream: NodeSystemMaintenanceStreamClient | null = null
let streamOperationId = ''
let panelActive = true
let nodeGeneration = 0
let operationRevision = 0
let versionTimer: ReturnType<typeof setTimeout> | null = null
let versionChecks = 0
let completionTarget = ''
const reportedCompletions = new Set<string>()

const ACTIVE_UPGRADE_STATUSES = new Set(['pending', 'sent', 'running'])
const activeUpgradeOp = computed(() => (
  upgradeOps.value.find((op) => ACTIVE_UPGRADE_STATUSES.has(String(op.status || '').toLowerCase())) ?? null
))

function stopVersionPolling() {
  if (versionTimer !== null) clearTimeout(versionTimer)
  versionTimer = null
}

function refreshVersionUntilObserved() {
  stopVersionPolling()
  if (!panelActive || !props.nodeUuid || versionChecks >= 12) return
  emit('upgrade-completed')
  versionChecks += 1
  if (completionTarget && normalizeVersionToken(props.agentVersion) !== completionTarget) {
    versionTimer = setTimeout(refreshVersionUntilObserved, POLL_INTERVAL_MS)
  }
}

function notifySuccessfulUpgrade(operation: NodeAgentUpgradeOperation) {
  if (reportedCompletions.has(operation.operation_id)) return
  reportedCompletions.add(operation.operation_id)
  completionTarget = normalizeVersionToken(operation.target_version || String(operation.result?.version || ''))
  versionChecks = 0
  refreshVersionUntilObserved()
}

function stopStream() {
  stream?.close()
  stream = null
  streamOperationId = ''
}

function ensureOperationStream() {
  const op = activeUpgradeOp.value
  if (!panelActive || !op) { stopStream(); return }
  if (streamOperationId === op.operation_id && stream) return
  stopStream()
  const generation = nodeGeneration
  const client = new NodeSystemMaintenanceStreamClient(op.operation_id)
  stream = client
  streamOperationId = op.operation_id
  client.onEvent((event) => {
    if (generation !== nodeGeneration || stream !== client || event.event !== 'agent_upgrade') return
    const received = event.operation as unknown as NodeAgentUpgradeOperation
    if (received.operation_id !== op.operation_id || received.node_uuid !== props.nodeUuid || typeof received.status !== 'string') return
    operationRevision += 1
    commitOperations([received, ...upgradeOps.value.filter(item => item.operation_id !== received.operation_id)])
  })
  void client.connect()
}

// The service persists snapshots: a terminal state may arrive over SSE before
// a past HTTP request completes. Merge monotonically and never revert it.
function commitOperations(items: NodeAgentUpgradeOperation[]) {
  const previous = new Map(upgradeOps.value.map(op => [op.operation_id, op]))
  upgradeOps.value = items.map(op => {
    const old = previous.get(op.operation_id)
    if (old && !ACTIVE_UPGRADE_STATUSES.has(old.status) && ACTIVE_UPGRADE_STATUSES.has(op.status)) return old
    if (old && old.status === 'running' && ['sent', 'pending'].includes(op.status)) return old
    if (op.status === 'succeeded' && old && ACTIVE_UPGRADE_STATUSES.has(old.status)) notifySuccessfulUpgrade(op)
    return op
  })
  // A kept-alive panel may have been left while an upgrade was in progress.
  // On reopening, a successful receipt newer than the version currently shown
  // also requests an authoritative overview refresh, never faking the version.
  const newest = upgradeOps.value[0]
  if (newest?.status === 'succeeded' && newest.target_version &&
      normalizeVersionToken(newest.target_version) !== normalizeVersionToken(props.agentVersion) &&
      normalizeVersionToken(newest.target_version) === resolvedLatestVersion.value) notifySuccessfulUpgrade(newest)
  ensureOperationStream()
}

function normalizeVersionToken(raw: string | null | undefined): string {
  const trimmed = String(raw || '').trim()
  if (!trimmed || trimmed.toLowerCase() === 'unknown') return ''
  return trimmed.replace(/^v/i, '')
}

function formatVersionBadge(raw: string): string {
  const normalized = normalizeVersionToken(raw)
  return normalized ? `v${normalized}` : t('node.control.install.agentUpgrade.versionUnknown')
}

const normalizedCurrentVersion = computed(() => normalizeVersionToken(props.agentVersion))
const isUnknownVersion = computed(() => !normalizedCurrentVersion.value)
const currentVersionDisplay = computed(() => formatVersionBadge(props.agentVersion))

const resolvedLatestVersion = computed(() => (
  normalizeVersionToken(props.latestAgentVersion) || normalizeVersionToken(releasesInfo.value.latest_version)
))
const latestVersionDisplay = computed(() => (
  resolvedLatestVersion.value ? `v${resolvedLatestVersion.value}` : '--'
))

const hasNewVersion = computed(() => {
  if (resolvedLatestVersion.value && resolvedLatestVersion.value === normalizedCurrentVersion.value) return false
  if (props.upgradeAvailable) return true
  if (!resolvedLatestVersion.value) return false
  if (isUnknownVersion.value) return true
  return resolvedLatestVersion.value !== normalizedCurrentVersion.value
})

const statusChip = computed(() => {
  if (hasNewVersion.value) {
    return { color: 'warning', label: t('node.control.install.agentUpgrade.statusUpdateAvailable') }
  }
  if (resolvedLatestVersion.value && !isUnknownVersion.value) {
    return { color: 'success', label: t('node.control.install.agentUpgrade.statusUpToDate') }
  }
  return { color: 'default', label: t('node.control.install.agentUpgrade.statusUnknown') }
})

const isLinux = computed(() => String(props.osType || '').toLowerCase().startsWith('linux'))
const recommendedChannel = computed<'grpc' | 'ssh' | 'none'>(() => {
  if (props.online && isLinux.value && props.nodeUpgradeEnabled) return 'grpc'
  if (props.hasSavedCredential) return 'ssh'
  return 'none'
})

function stopPolling() {
  if (pollTimer !== null) {
    clearTimeout(pollTimer)
    pollTimer = null
  }
}

function schedulePollIfActive() {
  stopPolling()
  if (!panelActive || !activeUpgradeOp.value || !props.nodeUuid || pollAttempts >= MAX_POLL_ATTEMPTS) return
  pollTimer = setTimeout(() => {
    pollTimer = null
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      schedulePollIfActive()
      return
    }
    pollAttempts += 1
    void refreshOperationsOnly()
  }, POLL_INTERVAL_MS)
}

async function refreshOperationsOnly() {
  if (!props.nodeUuid) return
  const generation = nodeGeneration
  const revision = operationRevision
  try {
    const opsRes = await listNodeAgentUpgradeOperationsApi(props.nodeUuid)
    if (generation !== nodeGeneration || revision !== operationRevision) return
    const data = (opsRes?.data ?? opsRes) as { items?: NodeAgentUpgradeOperation[] } | NodeAgentUpgradeOperation[]
    commitOperations(Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []))
  } catch {
    // keep silent during background polling
  } finally {
    if (activeUpgradeOp.value) {
      schedulePollIfActive()
    } else {
      pollAttempts = 0
      stopPolling()
    }
  }
}

function newKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

async function loadData(notify = false) {
  if (!props.nodeUuid) return
  loadingReleases.value = true
  const generation = nodeGeneration
  const revision = operationRevision
  try {
    const [relRes, opsRes] = await Promise.allSettled([
      listAgentReleasesApi(),
      listNodeAgentUpgradeOperationsApi(props.nodeUuid),
    ])
    if (generation !== nodeGeneration) return
    if (relRes.status === 'fulfilled') {
      const data = (relRes.value?.data ?? relRes.value) as AgentReleasesResponse
      releasesInfo.value = {
        latest_version: String(data?.latest_version || ''),
        releases: Array.isArray(data?.releases) ? data.releases : [],
      }
    }
    if (opsRes.status === 'fulfilled' && revision === operationRevision) {
      const data = (opsRes.value?.data ?? opsRes.value) as { items?: NodeAgentUpgradeOperation[] } | NodeAgentUpgradeOperation[]
      commitOperations(Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []))
    }
    if (activeUpgradeOp.value) {
      pollAttempts = 0
      schedulePollIfActive()
    } else {
      stopPolling()
    }
    if (notify) {
      if (!resolvedLatestVersion.value) {
        message.showWarning(null, t('node.control.install.agentUpgrade.checkedNoRelease'))
      } else if (hasNewVersion.value) {
        message.showSuccess(null, t('node.control.install.agentUpgrade.checkedHasUpdate', { version: resolvedLatestVersion.value }))
      } else {
        message.showSuccess(null, t('node.control.install.agentUpgrade.checkedUpToDate'))
      }
    }
  } finally {
    loadingReleases.value = false
  }
}

function handleCheckUpdates() {
  void loadData(true)
}

async function triggerSmartUpgrade() {
  if (upgrading.value || !props.nodeUuid) return
  const code = await collectOperationTwoFactorCode()
  if (code === null) return

  upgrading.value = true
  try {
    const res = await smartUpgradeNodeAgentApi(props.nodeUuid, {
      channel: 'auto',
      target_version: resolvedLatestVersion.value || undefined,
      idempotency_key: newKey('smart-upg'),
      code,
    })
    const data = (res?.data ?? res) as NodeAgentUpgradeOperation & { channel?: string; task_id?: string }
    if (data?.channel === 'ssh' && data?.task_id) {
      message.showSuccess(null, t('node.control.install.agentUpgrade.sshStarted'))
      emit('ssh-task-started', String(data.task_id))
    } else {
      message.showSuccess(null, t('node.control.install.agentUpgrade.grpcStarted'))
      if (data.operation_id && data.status) {
        operationRevision += 1
        commitOperations([data, ...upgradeOps.value.filter(op => op.operation_id !== data.operation_id)])
      }
      await loadData(false)
    }
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    upgrading.value = false
  }
}

function statusColor(status: string): string {
  switch (status) {
    case 'succeeded': return 'success'
    case 'failed':
    case 'timeout': return 'error'
    case 'running':
    case 'sent': return 'info'
    default: return 'warning'
  }
}

function formatOpTime(value: string | null | undefined): string {
  return displayBrowserDateTime(value, '--')
}

const STATUS_KEYS: Record<string, string> = {
  pending: 'pending', sent: 'sent', running: 'running',
  succeeded: 'succeeded', failed: 'failed', timeout: 'timeout',
}
function statusLabel(status: string): string {
  return t(`node.control.install.agentUpgrade.operationStatus.${STATUS_KEYS[status] || 'unknown'}`)
}
function resultLabel(op: NodeAgentUpgradeOperation): string {
  if (op.error_message || op.error_code) return op.error_message || op.error_code
  return statusLabel(op.status)
}

const selectedOperationId = ref('')
const selectedOperation = computed(() =>
  upgradeOps.value.find(op => op.operation_id === selectedOperationId.value)
  || activeUpgradeOp.value || upgradeOps.value[0] || null)
function progressValue(op: NodeAgentUpgradeOperation): number | undefined {
  const percent = op.result?.percent
  return typeof percent === 'number' && Number.isFinite(percent) && percent >= 0 && percent <= 100 ? percent : undefined
}
function operationLines(op: NodeAgentUpgradeOperation): { time: string; message: string }[] {
  const lines: { time: string; message: string }[] = []
  const add = (time: string | null | undefined, message: string) => {
    if (time) lines.push({ time, message })
  }
  add(op.created_at, statusLabel('pending'))
  add(op.sent_at, statusLabel('sent'))
  add(op.started_at, statusLabel('running'))
  if (Array.isArray(op.result?.logs)) {
    for (const raw of op.result.logs) {
      if (!raw || typeof raw !== 'object' || typeof raw.message !== 'string' || typeof raw.time !== 'string') continue
      add(raw.time, raw.message)
    }
  }
  add(op.completed_at, resultLabel(op))
  return lines.sort((a, b) => a.time.localeCompare(b.time))
}


onMounted(() => { void loadData(false) })
onActivated(() => {
  panelActive = true
  void loadData(false)
})
onDeactivated(() => { panelActive = false; stopPolling(); stopStream(); stopVersionPolling() })
onBeforeUnmount(() => { panelActive = false; nodeGeneration += 1; stopPolling(); stopStream(); stopVersionPolling() })
watch(() => props.agentVersion, () => {
  if (completionTarget === normalizeVersionToken(props.agentVersion)) stopVersionPolling()
})
watch(() => props.nodeUuid, () => {
  nodeGeneration += 1
  operationRevision += 1
  stopPolling()
  stopStream()
  stopVersionPolling()
  reportedCompletions.clear()
  completionTarget = ''
  selectedOperationId.value = ''
  upgradeOps.value = []
  pollAttempts = 0
  void loadData(false)
})

defineExpose({ refresh: () => loadData(false) })
</script>

<template>
  <section class="agent-upgrade-card" data-testid="agent-upgrade-banner">
    <div class="agent-upgrade-card__top">
      <div class="agent-upgrade-card__identity">
        <v-avatar :color="hasNewVersion ? 'warning' : 'success'" variant="tonal" rounded="lg" size="42">
          <v-icon :icon="hasNewVersion ? 'mdi-arrow-up-bold-circle-outline' : 'mdi-check-decagram-outline'" size="22" />
        </v-avatar>
        <div class="agent-upgrade-card__meta">
          <div class="agent-upgrade-card__heading">
            <span class="text-subtitle-2 font-weight-bold">
              {{ $t('node.control.install.agentUpgrade.title') }}
            </span>
            <v-chip
              data-testid="agent-upgrade-status-chip"
              size="x-small"
              variant="tonal"
              :color="statusChip.color"
            >
              {{ statusChip.label }}
            </v-chip>
          </div>
          <div class="agent-upgrade-card__versions">
            <span class="agent-upgrade-card__version-item">
              <span class="text-medium-emphasis">{{ $t('node.control.install.agentUpgrade.currentVersionLabel') }}</span>
              <strong data-testid="agent-current-version" class="agent-upgrade-card__mono">{{ currentVersionDisplay }}</strong>
            </span>
            <span class="agent-upgrade-card__sep">·</span>
            <span class="agent-upgrade-card__version-item">
              <span class="text-medium-emphasis">{{ $t('node.control.install.agentUpgrade.latestVersionLabel') }}</span>
              <strong data-testid="agent-latest-version" class="agent-upgrade-card__mono">{{ latestVersionDisplay }}</strong>
            </span>
          </div>
          <div v-if="recommendedChannel !== 'grpc'" class="text-caption text-medium-emphasis mt-1">
            <template v-if="recommendedChannel === 'ssh'">
              {{ $t('node.control.install.agentUpgrade.channelSsh') }}
            </template>
            <template v-else>
              {{ $t('node.control.install.agentUpgrade.channelUnavailable') }}
            </template>
          </div>
        </div>
      </div>

      <div class="agent-upgrade-card__actions">
        <v-btn
          data-testid="agent-check-update"
          size="small"
          variant="tonal"
          color="primary"
          prepend-icon="mdi-refresh"
          :loading="loadingReleases"
          @click="handleCheckUpdates"
        >
          {{ $t('node.control.install.agentUpgrade.checkUpdate') }}
        </v-btn>
        <v-btn
          v-if="hasNewVersion || isUnknownVersion"
          data-testid="agent-one-click-upgrade"
          size="small"
          color="primary"
          variant="flat"
          prepend-icon="mdi-rocket-launch-outline"
          :loading="upgrading"
          :disabled="recommendedChannel === 'none' || !resolvedLatestVersion || Boolean(activeUpgradeOp)"
          @click="triggerSmartUpgrade"
        >
          {{ $t('node.control.install.agentUpgrade.oneClickUpgrade') }}
        </v-btn>
      </div>
    </div>

    <div v-if="activeUpgradeOp" class="agent-upgrade-card__progress" data-testid="agent-upgrade-live-progress">
      <div class="d-flex align-center justify-space-between text-caption">
        <span>
          {{ $t('node.control.install.agentUpgrade.inProgressBanner', { status: statusLabel(activeUpgradeOp.status) }) }}
          <code v-if="activeUpgradeOp.target_version || resolvedLatestVersion" class="ml-1">
            v{{ normalizeVersionToken(activeUpgradeOp.target_version || resolvedLatestVersion) }}
          </code>
        </span>
        <v-chip size="x-small" variant="tonal" :color="statusColor(activeUpgradeOp.status)">
          {{ statusLabel(activeUpgradeOp.status) }}
        </v-chip>
      </div>
      <v-progress-linear :indeterminate="progressValue(activeUpgradeOp) === undefined" :model-value="progressValue(activeUpgradeOp) || 0" :color="statusColor(activeUpgradeOp.status)" height="4" rounded />
    </div>

    <div v-if="upgradeOps.length" class="agent-upgrade-card__history" data-testid="agent-upgrade-history">
      <div class="agent-upgrade-card__history-title">
        <v-icon icon="mdi-history" size="15" />
        <span>{{ $t('node.control.install.agentUpgrade.upgradeHistory') }}</span>
      </div>
      <v-table density="compact" class="agent-upgrade-card__table border rounded">
        <thead>
          <tr>
            <th>{{ $t('node.control.install.tasks.fields.time') }}</th>
            <th>{{ $t('node.control.install.agentUpgrade.targetVersion') }}</th>
            <th>{{ $t('node.control.install.tasks.fields.status') }}</th>
            <th>{{ $t('node.control.install.tasks.fields.result') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="op in upgradeOps.slice(0, 6)" :key="op.operation_id">
            <td class="text-caption text-medium-emphasis agent-upgrade-card__tabular">{{ formatOpTime(op.created_at || op.sent_at || op.started_at || op.completed_at) }}</td>
            <td><code>{{ op.target_version ? formatVersionBadge(op.target_version) : '--' }}</code></td>
            <td>
              <v-chip size="x-small" variant="tonal" :color="statusColor(op.status)">
                {{ statusLabel(op.status) }}
              </v-chip>
            </td>
            <td class="text-caption text-medium-emphasis">
              {{ resultLabel(op) }}
              <v-btn size="x-small" variant="text" :aria-label="$t('node.control.install.agentUpgrade.viewLog')" @click="selectedOperationId = op.operation_id">{{ $t('node.control.install.agentUpgrade.viewLog') }}</v-btn>
            </td>
          </tr>
        </tbody>
      </v-table>
    </div>
    <div v-if="selectedOperation" class="agent-upgrade-card__history" data-testid="agent-upgrade-log">
      <div class="agent-upgrade-card__history-title">
        <v-icon icon="mdi-text-box-outline" size="15" />
        <span>{{ $t('node.control.install.agentUpgrade.logTitle') }}</span>
        <code>{{ formatVersionBadge(selectedOperation.target_version) }}</code>
      </div>
      <div v-if="operationLines(selectedOperation).length" class="agent-upgrade-card__log" role="log" aria-live="polite">
        <div v-for="(line, index) in operationLines(selectedOperation)" :key="index">
          <span class="agent-upgrade-card__tabular text-medium-emphasis">{{ formatOpTime(line.time) }}</span>
          <span>{{ line.message }}</span>
        </div>
      </div>
      <div v-else class="text-caption text-medium-emphasis">{{ $t('node.control.install.agentUpgrade.noLog') }}</div>
    </div>
  </section>
</template>

<style scoped>
.agent-upgrade-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.agent-upgrade-card__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}

.agent-upgrade-card__identity {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
  flex: 1 1 320px;
}

.agent-upgrade-card__meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.agent-upgrade-card__heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.agent-upgrade-card__versions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 13px;
}

.agent-upgrade-card__version-item {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
}

.agent-upgrade-card__sep {
  color: rgba(var(--v-theme-on-surface), 0.32);
}

.agent-upgrade-card__mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}

.agent-upgrade-card__tabular {
  font-variant-numeric: tabular-nums;
}

.agent-upgrade-card__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.agent-upgrade-card__progress {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid rgba(var(--v-border-color), 0.1);
}

.agent-upgrade-card__history {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid rgba(var(--v-border-color), 0.1);
}

.agent-upgrade-card__history-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.72);
}

.agent-upgrade-card__table {
  background: transparent !important;
}
.agent-upgrade-card__log {
  max-height: 240px;
  overflow: auto;
  padding: 10px;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.035);
  font-size: 12px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.agent-upgrade-card__log > div { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
