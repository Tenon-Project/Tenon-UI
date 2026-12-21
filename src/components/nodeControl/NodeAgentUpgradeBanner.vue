<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import {
  createNodeAgentUpgradeOperationApi,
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
const manualSubmitting = ref(false)
const releasesInfo = ref<AgentReleasesResponse>({ latest_version: '', releases: [] })
const upgradeOps = ref<NodeAgentUpgradeOperation[]>([])
const showManualFallback = ref<string[]>([])
let pollTimer: ReturnType<typeof setTimeout> | null = null
let pollAttempts = 0
const MAX_POLL_ATTEMPTS = 60
const POLL_INTERVAL_MS = 3000

const ACTIVE_UPGRADE_STATUSES = new Set(['pending', 'sent', 'running'])
const activeUpgradeOp = computed(() => (
  upgradeOps.value.find((op) => ACTIVE_UPGRADE_STATUSES.has(String(op.status || '').toLowerCase())) ?? null
))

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

const manualForm = reactive({
  target_version: '',
  source_url: '',
  source_sha256: '',
  requirements_url: '',
  requirements_sha256: '',
  wheelhouse_url: '',
  wheelhouse_sha256: '',
})

const currentVersion = computed(() => props.agentVersion?.trim() || '--')
const resolvedLatestVersion = computed(() => props.latestAgentVersion?.trim() || releasesInfo.value.latest_version || '')
const hasNewVersion = computed(() => {
  if (props.upgradeAvailable) return true
  if (!resolvedLatestVersion.value || !props.agentVersion?.trim()) return false
  return resolvedLatestVersion.value !== props.agentVersion.trim()
})
const isLinux = computed(() => String(props.osType || '').toLowerCase().startsWith('linux'))
const recommendedChannel = computed<'grpc' | 'ssh' | 'none'>(() => {
  if (props.online && isLinux.value && props.nodeUpgradeEnabled) return 'grpc'
  if (props.hasSavedCredential) return 'ssh'
  return 'none'
})

function newKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

async function loadData() {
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
  } finally {
    loadingReleases.value = false
  }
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
      await loadData()
    }
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    upgrading.value = false
  }
}

async function submitManualUpgrade() {
  if (manualSubmitting.value || !props.nodeUuid) return
  if (!manualForm.source_url.trim() || !manualForm.source_sha256.trim() || !manualForm.requirements_url.trim() || !manualForm.requirements_sha256.trim()) {
    message.showWarning(null, t('node.control.install.agentUpgrade.manualRequired'))
    return
  }
  manualSubmitting.value = true
  try {
    await createNodeAgentUpgradeOperationApi(props.nodeUuid, {
      target_version: manualForm.target_version.trim() || undefined,
      source_url: manualForm.source_url.trim(),
      source_sha256: manualForm.source_sha256.trim(),
      requirements_url: manualForm.requirements_url.trim(),
      requirements_sha256: manualForm.requirements_sha256.trim(),
      ...(manualForm.wheelhouse_url.trim() ? { wheelhouse_url: manualForm.wheelhouse_url.trim(), wheelhouse_sha256: manualForm.wheelhouse_sha256.trim() } : {}),
      idempotency_key: newKey('manual-upg'),
    })
    message.showSuccess(null, t('node.control.install.agentUpgrade.grpcStarted'))
    await loadData()
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    manualSubmitting.value = false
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

onMounted(() => { void loadData() })
onActivated(() => {
  if (activeUpgradeOp.value) schedulePollIfActive()
})
onDeactivated(() => { stopPolling() })
onBeforeUnmount(() => { stopPolling() })
watch(() => props.nodeUuid, () => {
  stopPolling()
  pollAttempts = 0
  void loadData()
})
</script>

<template>
  <v-card variant="outlined" class="agent-upgrade-banner mb-4" data-testid="agent-upgrade-banner">
    <v-card-text class="pa-4 d-flex flex-column ga-3">
      <div class="d-flex flex-wrap align-center justify-space-between ga-3">
        <div class="d-flex align-center ga-3">
          <v-avatar :color="hasNewVersion ? 'warning' : 'primary'" variant="tonal" rounded="lg" size="40">
            <v-icon :icon="hasNewVersion ? 'mdi-arrow-up-bold-circle-outline' : 'mdi-check-decagram-outline'" />
          </v-avatar>
          <div>
            <div class="d-flex align-center flex-wrap ga-2">
              <span class="text-subtitle-2 font-weight-bold">
                {{ $t('node.control.install.agentUpgrade.title') }}
              </span>
              <v-chip size="x-small" variant="tonal" color="primary">
                {{ $t('node.control.install.agentUpgrade.currentVersion', { version: currentVersion }) }}
              </v-chip>
              <v-chip v-if="resolvedLatestVersion" size="x-small" variant="tonal" :color="hasNewVersion ? 'warning' : 'success'">
                {{ $t('node.control.install.agentUpgrade.latestVersion', { version: resolvedLatestVersion }) }}
              </v-chip>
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

        <div class="d-flex align-center ga-2">
          <v-btn
            size="small"
            variant="text"
            icon="mdi-refresh"
            :loading="loadingReleases"
            :title="$t('common.actions.refresh')"
            @click="loadData"
          />
          <v-btn
            data-testid="agent-one-click-upgrade"
            size="small"
            :color="hasNewVersion ? 'warning' : 'primary'"
            variant="flat"
            prepend-icon="mdi-rocket-launch-outline"
            :loading="upgrading"
            :disabled="recommendedChannel === 'none'"
            @click="triggerSmartUpgrade"
          >
            {{ hasNewVersion ? $t('node.control.install.agentUpgrade.upgradeToLatest') : $t('node.control.install.agentUpgrade.redeployLatest') }}
          </v-btn>
        </div>
      </div>

      <div v-if="activeUpgradeOp" class="d-flex flex-column ga-2" data-testid="agent-upgrade-live-progress">
        <div class="d-flex align-center justify-space-between text-caption">
          <span>
            {{ $t('node.control.install.agentUpgrade.inProgressBanner', { version: activeUpgradeOp.target_version || resolvedLatestVersion || '--', status: activeUpgradeOp.status }) }}
          </span>
          <v-chip size="x-small" variant="tonal" :color="statusColor(activeUpgradeOp.status)">
            {{ activeUpgradeOp.status }}
          </v-chip>
        </div>
        <v-progress-linear indeterminate :color="statusColor(activeUpgradeOp.status)" height="4" rounded />
      </div>

      <v-expansion-panels v-model="showManualFallback" variant="accordion" flat class="agent-upgrade-fallback">
        <v-expansion-panel value="manual">
          <v-expansion-panel-title class="text-caption py-2 px-3">
            {{ $t('node.control.install.agentUpgrade.advancedTitle') }}
            <v-chip v-if="upgradeOps.length" size="x-small" variant="tonal" class="ml-2">
              {{ upgradeOps.length }}
            </v-chip>
          </v-expansion-panel-title>
          <v-expansion-panel-text class="pt-2">
            <div class="manual-upgrade-grid mb-3">
              <v-text-field v-model="manualForm.target_version" density="compact" variant="outlined" hide-details :label="$t('node.control.install.agentUpgrade.targetVersion')" />
              <v-text-field v-model="manualForm.source_url" density="compact" variant="outlined" hide-details :label="$t('node.control.install.agentUpgrade.sourceUrl')" />
              <v-text-field v-model="manualForm.source_sha256" density="compact" variant="outlined" hide-details :label="$t('node.control.install.agentUpgrade.sourceSha256')" />
              <v-text-field v-model="manualForm.requirements_url" density="compact" variant="outlined" hide-details :label="$t('node.control.install.agentUpgrade.requirementsUrl')" />
              <v-text-field v-model="manualForm.requirements_sha256" density="compact" variant="outlined" hide-details :label="$t('node.control.install.agentUpgrade.requirementsSha256')" />
              <v-text-field v-model="manualForm.wheelhouse_url" density="compact" variant="outlined" hide-details :label="$t('node.control.install.agentUpgrade.wheelhouseUrl')" />
            </div>
            <div class="d-flex justify-end mb-3">
              <v-btn size="small" variant="tonal" color="primary" :loading="manualSubmitting" @click="submitManualUpgrade">
                {{ $t('node.control.install.agentUpgrade.submitManual') }}
              </v-btn>
            </div>

            <v-table v-if="upgradeOps.length" density="compact" class="border rounded">
              <thead>
                <tr>
                  <th>{{ $t('node.control.install.agentUpgrade.targetVersion') }}</th>
                  <th>{{ $t('node.control.install.tasks.fields.status') }}</th>
                  <th>{{ $t('node.control.install.tasks.fields.result') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="op in upgradeOps.slice(0, 8)" :key="op.operation_id">
                  <td><code>{{ op.target_version || '--' }}</code></td>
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
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.agent-upgrade-banner {
  border-radius: 10px;
}

.agent-upgrade-fallback :deep(.v-expansion-panel) {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: transparent;
}

.manual-upgrade-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 8px;
}
</style>
