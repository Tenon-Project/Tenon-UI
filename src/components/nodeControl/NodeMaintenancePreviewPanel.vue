<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import format from '@/scripts/utils/format'
import {
  cancelNodeMaintenancePreviewApi,
  createDockerMaintenancePreviewApi,
  createPackageCacheMaintenancePreviewApi,
  executeDockerMaintenancePreviewApi,
  executePackageCacheMaintenancePreviewApi,
  getDockerMaintenancePreviewApi,
  getPackageCacheMaintenancePreviewApi,
  type NodeMaintenancePreview,
  type NodeMaintenancePreviewKind,
} from '@/shared/api/node_manager'

const props = defineProps<{ nodeUuid: string; online: boolean; initialPreviewId?: string; dockerEnabled: boolean; packageCacheEnabled: boolean }>()
const { t, te } = useI18n()

const preview = ref<NodeMaintenancePreview | null>(null)
const selectedResourceIds = ref<string[]>([])
const allowVolumeDeletion = ref(false)
const loading = shallowRef(false)
const submitting = shallowRef(false)

let pollTimer: ReturnType<typeof setTimeout> | null = null
let pollCount = 0
const MAX_POLLS = 40
const POLL_INTERVAL_MS = 3000
const ACTIVE_STATUSES = new Set(['requested', 'executing', 'running'])

const estimatedReclaimableBytes = computed(() => preview.value?.snapshot?.estimated_reclaimable_bytes || 0)
const actualFreedBytes = computed(() => {
  const value = preview.value?.execution_result?.actual_freed_bytes
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
})
const beforeReclaimableBytes = computed(() => {
  const value = preview.value?.execution_result?.before_reclaimable_bytes
  return typeof value === 'number' && Number.isFinite(value) ? value : null
})
const afterReclaimableBytes = computed(() => {
  const value = preview.value?.execution_result?.after_reclaimable_bytes
  return typeof value === 'number' && Number.isFinite(value) ? value : null
})
const executionItems = computed(() => {
  const value = preview.value?.execution_result?.items
  if (!Array.isArray(value)) return []
  return value.flatMap((item): Array<{ resource_type: string; resource_id: string; status: string; reason: string }> => {
    if (!item || typeof item !== 'object') return []
    const row = item as Record<string, unknown>
    if (typeof row.resource_type !== 'string' || typeof row.resource_id !== 'string' || typeof row.status !== 'string') return []
    return [{ resource_type: row.resource_type, resource_id: row.resource_id, status: row.status, reason: typeof row.reason === 'string' ? row.reason : '' }]
  })
})
const previewEnabled = computed(() => preview.value?.kind === 'docker' ? props.dockerEnabled : props.packageCacheEnabled)
const canExecute = computed(() => previewEnabled.value && preview.value?.status === 'ready' && selectedResourceIds.value.length > 0)
const canCancel = computed(() => ['requested', 'ready', 'waiting_approval'].includes(preview.value?.status || ''))
const hasDefaultProtectedVolumes = computed(() => preview.value?.kind === 'docker' && preview.value.items.some(item => item.resource_type === 'volume' && item.protected && item.protection_reason === 'volume_default'))
const isPollingActive = computed(() => Boolean(preview.value?.status && ACTIVE_STATUSES.has(preview.value.status)))

function statusLabel(status: string | undefined): string {
  const key = `node.control.systemMaintenance.preview.statuses.${status || ''}`
  return te(key) ? t(key) : (status || '--')
}

function statusColor(status: string | undefined): string {
  switch (status) {
    case 'executed': return 'success'
    case 'ready': return 'primary'
    case 'waiting_approval': return 'warning'
    case 'failed': return 'error'
    case 'requested':
    case 'executing':
    case 'running': return 'info'
    default: return 'default'
  }
}

function stopPolling() {
  if (pollTimer !== null) {
    clearTimeout(pollTimer)
    pollTimer = null
  }
}

function schedulePoll() {
  stopPolling()
  if (!isPollingActive.value || !preview.value || !props.nodeUuid || pollCount >= MAX_POLLS) return
  pollTimer = setTimeout(() => {
    pollTimer = null
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      schedulePoll()
      return
    }
    pollCount += 1
    void refresh(true)
  }, POLL_INTERVAL_MS)
}

function canSelectItem(item: NodeMaintenancePreview['items'][number]) {
  return (item.selectable && !item.protected)
    || (allowVolumeDeletion.value && item.resource_type === 'volume' && item.protected && item.protection_reason === 'volume_default')
}

watch(allowVolumeDeletion, enabled => {
  if (!enabled) {
    selectedResourceIds.value = selectedResourceIds.value.filter(id => preview.value?.items.some(item => item.resource_id === id && item.resource_type !== 'volume'))
  }
})

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data
    ? (data as { data?: T }).data || null
    : data as T || null
}

function previewApi(kind: NodeMaintenancePreviewKind, previewId?: string) {
  if (kind === 'docker') {
    return previewId ? getDockerMaintenancePreviewApi(props.nodeUuid, previewId) : createDockerMaintenancePreviewApi(props.nodeUuid, crypto.randomUUID())
  }
  return previewId ? getPackageCacheMaintenancePreviewApi(props.nodeUuid, previewId) : createPackageCacheMaintenancePreviewApi(props.nodeUuid, crypto.randomUUID())
}

async function start(kind: NodeMaintenancePreviewKind) {
  if (!props.nodeUuid || !props.online || !(kind === 'docker' ? props.dockerEnabled : props.packageCacheEnabled)) return
  stopPolling()
  pollCount = 0
  loading.value = true
  try {
    const data = dataOf<{ preview_id: string }>(await previewApi(kind))
    if (!data?.preview_id) throw new Error(t('node.control.systemMaintenance.preview.requestFailed'))
    preview.value = {
      preview_id: data.preview_id, node_uuid: props.nodeUuid, kind, status: 'requested', snapshot: {}, snapshot_sha256: '',
      expires_at: '', error_message: '', approval_request_id: '', selected_resource_ids: [], execution_result: {}, executed_at: null, items: [],
    }
    selectedResourceIds.value = []
    allowVolumeDeletion.value = false
    message.showSuccess(null, t('node.control.systemMaintenance.preview.requestedSuccess'))
    schedulePoll()
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.preview.requestFailed'))
  } finally {
    loading.value = false
  }
}

async function refresh(silent = false) {
  if (!preview.value || !props.nodeUuid) return
  if (!silent) loading.value = true
  try {
    const data = dataOf<NodeMaintenancePreview>(await previewApi(preview.value.kind, preview.value.preview_id))
    if (!data) throw new Error(t('node.control.systemMaintenance.preview.loadFailed'))
    preview.value = data
    selectedResourceIds.value = data.selected_resource_ids?.length
      ? data.selected_resource_ids.filter(id => data.items.some(item => item.resource_id === id && canSelectItem(item)))
      : selectedResourceIds.value.filter(id => data.items.some(item => item.resource_id === id && canSelectItem(item)))
    if (ACTIVE_STATUSES.has(data.status)) {
      schedulePoll()
    } else {
      pollCount = 0
      stopPolling()
    }
  } catch (error: any) {
    if (!silent) {
      message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.preview.loadFailed'))
    }
  } finally {
    if (!silent) loading.value = false
  }
}

async function loadInitialPreview(previewId: string) {
  if (!props.nodeUuid || !previewId || preview.value?.preview_id === previewId) return
  loading.value = true
  try {
    for (const kind of ['docker', 'package-cache'] as const) {
      try {
        const data = dataOf<NodeMaintenancePreview>(await previewApi(kind, previewId))
        if (!data || data.node_uuid !== props.nodeUuid || data.preview_id !== previewId) continue
        preview.value = data
        selectedResourceIds.value = data.selected_resource_ids?.filter(id => data.items.some(item => item.resource_id === id && canSelectItem(item))) || []
        allowVolumeDeletion.value = false
        if (ACTIVE_STATUSES.has(data.status)) schedulePoll()
        return
      } catch (error: any) {
        if (error?.response?.status && error.response.status !== 404) throw error
      }
    }
    message.showError(null, t('node.control.systemMaintenance.preview.notFound'))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.preview.loadFailed'))
  } finally {
    loading.value = false
  }
}

watch(() => [props.nodeUuid, props.initialPreviewId] as const, ([, previewId]) => {
  stopPolling()
  pollCount = 0
  if (previewId) void loadInitialPreview(previewId)
}, { immediate: true })

async function submitExecution() {
  const current = preview.value
  if (!current || !canExecute.value) return
  submitting.value = true
  try {
    const request = { snapshot_sha256: current.snapshot_sha256, resource_ids: selectedResourceIds.value, allow_volume_deletion: allowVolumeDeletion.value, idempotency_key: crypto.randomUUID() }
    const response = current.kind === 'docker'
      ? await executeDockerMaintenancePreviewApi(props.nodeUuid, current.preview_id, request)
      : await executePackageCacheMaintenancePreviewApi(props.nodeUuid, current.preview_id, request)
    const result = dataOf<{ status?: string }>(response)
    message.showSuccess(
      null,
      result?.status === 'waiting_approval'
        ? t('node.control.systemMaintenance.preview.approvalSubmitted')
        : t('node.control.systemMaintenance.preview.executeSubmitted'),
    )
    pollCount = 0
    await refresh()
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.preview.executeFailed'))
  } finally {
    submitting.value = false
  }
}

async function cancel() {
  if (!preview.value || !canCancel.value) return
  submitting.value = true
  try {
    const result = dataOf<{ status?: string }>(await cancelNodeMaintenancePreviewApi(props.nodeUuid, preview.value.kind, preview.value.preview_id, crypto.randomUUID()))
    if (result?.status) preview.value = { ...preview.value, status: result.status }
    stopPolling()
    message.showSuccess(null, t('node.control.systemMaintenance.preview.canceled'))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.preview.cancelFailed'))
  } finally {
    submitting.value = false
  }
}

onBeforeUnmount(stopPolling)
</script>

<template>
  <v-card class="node-maintenance-preview" variant="tonal">
    <v-card-title class="text-subtitle-1 d-flex align-center ga-2">
      <v-icon icon="mdi-broom" size="18" color="primary" />
      <span>{{ $t('node.control.systemMaintenance.diskCleanup') }}</span>
    </v-card-title>
    <v-card-text class="node-maintenance-preview__body">
      <div class="node-maintenance-preview__actions">
        <v-btn
          v-if="dockerEnabled"
          v-permission="'node.maintenance.manage'"
          data-testid="docker-preview-start"
          size="small"
          color="primary"
          prepend-icon="mdi-docker"
          :disabled="!online"
          :loading="loading"
          @click="start('docker')"
        >
          {{ $t('node.control.systemMaintenance.preview.scanDocker') }}
        </v-btn>
        <v-btn
          v-if="packageCacheEnabled"
          v-permission="'node.maintenance.manage'"
          data-testid="package-cache-preview-start"
          size="small"
          variant="tonal"
          prepend-icon="mdi-package-variant"
          :disabled="!online"
          :loading="loading"
          @click="start('package-cache')"
        >
          {{ $t('node.control.systemMaintenance.preview.scanPackageCache') }}
        </v-btn>
        <v-btn v-if="preview" size="small" variant="text" prepend-icon="mdi-refresh" :loading="loading" @click="refresh(false)">
          {{ $t('node.control.systemMaintenance.preview.refresh') }}
        </v-btn>
      </div>

      <v-alert v-if="!online" density="compact" type="warning" variant="tonal">
        {{ $t('node.control.systemMaintenance.preview.offlineHint') }}
      </v-alert>

      <template v-else-if="preview">
        <v-progress-linear v-if="isPollingActive" indeterminate color="info" height="3" rounded />
        <v-alert v-if="preview.error_message" density="compact" type="error" variant="tonal">{{ preview.error_message }}</v-alert>

        <!-- Preview Scope Section -->
        <section class="node-maintenance-preview__section">
          <div class="d-flex align-center justify-space-between flex-wrap ga-2">
            <span class="text-caption font-weight-bold">{{ $t('node.control.systemMaintenance.preview.sectionPreview') }}</span>
            <div class="d-flex align-center ga-2">
              <v-chip size="x-small" variant="tonal" :color="statusColor(preview.status)">
                {{ statusLabel(preview.status) }}
              </v-chip>
              <span class="node-maintenance-preview__meta">
                {{ $t('node.control.systemMaintenance.preview.estimatedReclaimable') }}: <strong>{{ format.formatBytes(estimatedReclaimableBytes) }}</strong>
              </span>
            </div>
          </div>

          <v-alert v-if="preview.status === 'waiting_approval'" density="compact" type="warning" variant="tonal">
            {{ $t('node.control.systemMaintenance.preview.waitingApproval', { id: preview.approval_request_id || $t('node.control.systemMaintenance.preview.pendingId') }) }}
          </v-alert>

          <v-list v-if="preview.items.length" density="compact" class="node-maintenance-preview__items">
            <v-list-item v-for="item in preview.items" :key="`${item.resource_type}:${item.resource_id}`">
              <template #prepend>
                <v-checkbox
                  v-if="previewEnabled && canSelectItem(item)"
                  v-model="selectedResourceIds"
                  :value="item.resource_id"
                  density="compact"
                  hide-details
                />
              </template>
              <v-list-item-title>{{ item.resource_type }}: {{ item.resource_id }}</v-list-item-title>
              <v-list-item-subtitle>
                {{ $t('node.control.systemMaintenance.preview.estimatedReclaimable') }}: {{ format.formatBytes(item.reclaimable_bytes || 0) }}
                <span v-if="item.protected">
                  · {{ $t('node.control.systemMaintenance.preview.protected', { reason: item.protection_reason || $t('node.control.systemMaintenance.preview.policyMatched') }) }}
                </span>
              </v-list-item-subtitle>
            </v-list-item>
          </v-list>
          <v-alert v-else-if="preview.status === 'ready'" density="compact" type="info" variant="tonal">
            {{ $t('node.control.systemMaintenance.preview.noReclaimable') }}
          </v-alert>

          <v-checkbox
            v-if="previewEnabled && hasDefaultProtectedVolumes"
            v-permission="'node.maintenance.manage'"
            v-model="allowVolumeDeletion"
            :label="$t('node.control.systemMaintenance.preview.allowVolumeDeletion')"
            density="compact"
            hide-details
          />

          <div class="node-maintenance-preview__actions">
            <v-btn
              v-if="previewEnabled"
              v-permission="'node.maintenance.manage'"
              data-testid="maintenance-preview-execute"
              color="warning"
              size="small"
              :disabled="!canExecute"
              :loading="submitting"
              @click="submitExecution"
            >
              {{ $t('node.control.systemMaintenance.preview.executeButton') }}
            </v-btn>
            <v-btn
              v-if="canCancel"
              v-permission="'node.maintenance.manage'"
              data-testid="maintenance-preview-cancel"
              size="small"
              variant="text"
              :loading="submitting"
              @click="cancel"
            >
              {{ $t('node.control.systemMaintenance.preview.cancelButton') }}
            </v-btn>
          </div>
        </section>

        <!-- Execution Result Section -->
        <section v-if="actualFreedBytes !== null || executionItems.length" class="node-maintenance-preview__section">
          <span class="text-caption font-weight-bold">{{ $t('node.control.systemMaintenance.preview.sectionExecution') }}</span>
          <v-alert
            v-if="actualFreedBytes !== null"
            :type="preview.status === 'executed' ? 'success' : 'info'"
            density="compact"
            variant="tonal"
          >
            {{ $t('node.control.systemMaintenance.preview.actualFreed', { size: format.formatBytes(actualFreedBytes) }) }}
            <span v-if="beforeReclaimableBytes !== null && afterReclaimableBytes !== null">
              · {{ $t('node.control.systemMaintenance.preview.beforeAfter', { before: format.formatBytes(beforeReclaimableBytes), after: format.formatBytes(afterReclaimableBytes) }) }}
            </span>
          </v-alert>
          <v-list v-if="executionItems.length" density="compact" class="node-maintenance-preview__items">
            <v-list-item
              v-for="item in executionItems"
              :key="`execution:${item.resource_type}:${item.resource_id}`"
              :title="`${item.resource_type}: ${item.resource_id}`"
              :subtitle="`${statusLabel(item.status)}${item.reason ? ` · ${item.reason}` : ''}`"
            />
          </v-list>
        </section>
      </template>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-maintenance-preview__body { display: grid; gap: 12px; }
.node-maintenance-preview__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.node-maintenance-preview__section { display: grid; gap: 10px; padding-top: 8px; border-top: 1px solid rgba(var(--v-border-color), 0.12); }
.node-maintenance-preview__meta { color: rgba(var(--v-theme-on-surface), .68); font-size: 12px; }
.node-maintenance-preview__items { border-top: 1px solid rgba(var(--v-theme-on-surface), .1); }
</style>
