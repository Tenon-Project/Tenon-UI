<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { displayBrowserDateTime } from '@/shared/time/datetime'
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
}>()

const { t } = useI18n()

const loadingReleases = ref(false)
const upgrading = ref(false)
const releasesInfo = ref<AgentReleasesResponse>({ latest_version: '', releases: [] })
const upgradeOps = ref<NodeAgentUpgradeOperation[]>([])
let pollTimer: ReturnType<typeof setTimeout> | null = null
let pollAttempts = 0
const MAX_POLL_ATTEMPTS = 60
const POLL_INTERVAL_MS = 3000

const ACTIVE_UPGRADE_STATUSES = new Set(['pending', 'sent', 'running'])
const activeUpgradeOp = computed(() => (
  upgradeOps.value.find((op) => ACTIVE_UPGRADE_STATUSES.has(String(op.status || '').toLowerCase())) ?? null
))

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
  if (!activeUpgradeOp.value || !props.nodeUuid || pollAttempts >= MAX_POLL_ATTEMPTS) return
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
  try {
    const opsRes = await listNodeAgentUpgradeOperationsApi(props.nodeUuid)
    const data = (opsRes?.data ?? opsRes) as { items?: NodeAgentUpgradeOperation[] } | NodeAgentUpgradeOperation[]
    upgradeOps.value = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : [])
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
  try {
    const [relRes, opsRes] = await Promise.allSettled([
      listAgentReleasesApi(),
      listNodeAgentUpgradeOperationsApi(props.nodeUuid),
    ])
    if (relRes.status === 'fulfilled') {
      const data = (relRes.value?.data ?? relRes.value) as AgentReleasesResponse
      releasesInfo.value = {
        latest_version: String(data?.latest_version || ''),
        releases: Array.isArray(data?.releases) ? data.releases : [],
      }
    }
    if (opsRes.status === 'fulfilled') {
      const data = (opsRes.value?.data ?? opsRes.value) as { items?: NodeAgentUpgradeOperation[] } | NodeAgentUpgradeOperation[]
      upgradeOps.value = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : [])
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
    const data = (res?.data ?? res) as { channel?: string; task_id?: string }
    if (data?.channel === 'ssh' && data?.task_id) {
      message.showSuccess(null, t('node.control.install.agentUpgrade.sshStarted'))
      emit('ssh-task-started', String(data.task_id))
    } else {
      message.showSuccess(null, t('node.control.install.agentUpgrade.grpcStarted'))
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
    case 'failed': return 'error'
    case 'running':
    case 'sent': return 'info'
    default: return 'warning'
  }
}

function formatOpTime(value: string | null | undefined): string {
  return displayBrowserDateTime(value, '--')
}

onMounted(() => { void loadData(false) })
onActivated(() => {
  if (activeUpgradeOp.value) schedulePollIfActive()
})
onDeactivated(() => { stopPolling() })
onBeforeUnmount(() => { stopPolling() })
watch(() => props.nodeUuid, () => {
  stopPolling()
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
          <div class="text-caption text-medium-emphasis mt-1">
            <template v-if="recommendedChannel === 'grpc'">
              {{ $t('node.control.install.agentUpgrade.channelGrpc') }}
            </template>
            <template v-else-if="recommendedChannel === 'ssh'">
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
          :disabled="recommendedChannel === 'none' || !resolvedLatestVersion"
          @click="triggerSmartUpgrade"
        >
          {{ $t('node.control.install.agentUpgrade.oneClickUpgrade') }}
        </v-btn>
      </div>
    </div>

    <div v-if="activeUpgradeOp" class="agent-upgrade-card__progress" data-testid="agent-upgrade-live-progress">
      <div class="d-flex align-center justify-space-between text-caption">
        <span>
          {{ $t('node.control.install.agentUpgrade.inProgressBanner', { status: activeUpgradeOp.status }) }}
          <code v-if="activeUpgradeOp.target_version || resolvedLatestVersion" class="ml-1">
            v{{ normalizeVersionToken(activeUpgradeOp.target_version || resolvedLatestVersion) }}
          </code>
        </span>
        <v-chip size="x-small" variant="tonal" :color="statusColor(activeUpgradeOp.status)">
          {{ activeUpgradeOp.status }}
        </v-chip>
      </div>
      <v-progress-linear indeterminate :color="statusColor(activeUpgradeOp.status)" height="4" rounded />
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
            <td class="text-caption text-medium-emphasis agent-upgrade-card__tabular">{{ formatOpTime(op.created_at) }}</td>
            <td><code>{{ op.target_version ? formatVersionBadge(op.target_version) : '--' }}</code></td>
            <td>
              <v-chip size="x-small" variant="tonal" :color="statusColor(op.status)">
                {{ op.status }}
              </v-chip>
            </td>
            <td class="text-caption text-medium-emphasis">
              {{ op.error_message || op.error_code || '--' }}
            </td>
          </tr>
        </tbody>
      </v-table>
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
</style>
