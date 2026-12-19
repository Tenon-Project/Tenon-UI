<template>
  <section class="sm-page worker-dlq-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon icon="mdi-tray-alert" size="26" />
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('workers.dlq.title') }}</h1>
        </div>
      </div>
      <div class="sm-page__actions">
        <v-btn color="primary" prepend-icon="mdi-refresh" :loading="loading" @click="loadPage">
          {{ $t('common.actions.refresh') }}
        </v-btn>
      </div>
    </header>

    <v-alert v-if="errorMessage" type="error" variant="tonal" density="compact" class="mb-4">
      {{ errorMessage }}
    </v-alert>

    <div class="worker-summary-grid" aria-live="polite">
      <div class="worker-summary-tile">
        <v-icon icon="mdi-tray-full" />
        <div>
          <span>{{ $t('workers.dlq.stats.pending') }}</span>
          <strong>{{ queuePendingTotal }}</strong>
        </div>
      </div>
      <div class="worker-summary-tile">
        <v-icon icon="mdi-source-branch" />
        <div>
          <span>{{ $t('workers.dlq.stats.activeQueues') }}</span>
          <strong>{{ activeQueueCount }}</strong>
        </div>
      </div>
      <div class="worker-summary-tile">
        <v-icon icon="mdi-cog-transfer-outline" />
        <div>
          <span>{{ $t('workers.dlq.stats.handlers') }}</span>
          <strong>{{ stats?.handler_count ?? 0 }}</strong>
        </div>
      </div>
      <div class="worker-summary-tile" :class="{ 'worker-summary-tile--warning': (stats?.dlq.count ?? count) > 0 }">
        <v-icon icon="mdi-alert-octagon-outline" />
        <div>
          <span>{{ $t('workers.dlq.stats.dlq') }}</span>
          <strong>{{ stats?.dlq.count ?? count }}</strong>
        </div>
      </div>
    </div>

    <div class="worker-runtime-grid">
      <section class="worker-runtime-panel">
        <div class="worker-panel-heading">
          <v-icon icon="mdi-format-list-numbered" />
          <h2>{{ $t('workers.dlq.stats.queueBacklog') }}</h2>
        </div>
        <div v-if="queueRows.length" class="worker-queue-list">
          <div v-for="queue in queueRows" :key="queue.name" class="worker-queue-row">
            <span :title="queue.name">{{ queueLabel(queue.name) }}</span>
            <strong>{{ queue.pending }}</strong>
          </div>
        </div>
        <v-empty-state
          v-else
          icon="mdi-check-circle-outline"
          :title="$t('workers.dlq.stats.noBacklog')"
        />
      </section>

      <section class="worker-runtime-panel">
        <div class="worker-panel-heading">
          <v-icon icon="mdi-cog-outline" />
          <h2>{{ $t('workers.dlq.stats.registeredHandlers') }}</h2>
        </div>
        <div v-if="handlerPreview.length" class="worker-handler-list">
          <v-chip
            v-for="handler in handlerPreview"
            :key="handler"
            size="small"
            variant="tonal"
            :title="handler"
          >
            {{ handlerLabel(handler) }}
          </v-chip>
        </div>
        <v-empty-state
          v-else
          icon="mdi-cog-off-outline"
          :title="$t('workers.dlq.stats.noHandlers')"
        />
      </section>

      <section class="worker-runtime-panel">
        <div class="worker-panel-heading">
          <v-icon icon="mdi-server-network" />
          <h2>{{ $t('workers.dlq.stats.runtime') }}</h2>
        </div>
        <div class="worker-runtime-kv">
          <span>{{ $t('workers.dlq.stats.mode') }}</span>
          <v-chip size="small" :color="runtimeModeColor" variant="tonal">{{ runtimeModeText }}</v-chip>
          <span>{{ $t('workers.dlq.stats.embeddedQueues') }}</span>
          <strong>{{ runtimeStats?.embedded_queues?.map(name => queueLabel(name)).join(' · ') || '-' }}</strong>
          <span>{{ $t('workers.dlq.stats.maxConcurrent') }}</span>
          <strong>{{ runtimeStats?.embedded_max_concurrent ?? '-' }}</strong>
          <span>{{ $t('workers.dlq.stats.pollTimeout') }}</span>
          <strong>{{ runtimeStats?.embedded_poll_timeout ?? '-' }}s</strong>
          <span>{{ $t('workers.dlq.stats.pollInterval') }}</span>
          <strong>{{ runtimeStats?.embedded_poll_interval ?? '-' }}s</strong>
        </div>
      </section>

      <section class="worker-runtime-panel">
        <div class="worker-panel-heading">
          <v-icon icon="mdi-timer-sync-outline" />
          <h2>{{ $t('workers.dlq.stats.retryPolicies') }}</h2>
        </div>
        <div class="worker-policy-list">
          <div v-for="policy in retryPolicyRows" :key="policy.name" class="worker-policy-row">
            <strong>{{ policy.label }}</strong>
            <span>
              {{ $t('workers.dlq.stats.attempts', { count: policy.max_attempts }) }}
              · {{ $t('workers.dlq.stats.delay', { base: policy.base_delay_ms, max: policy.max_delay_ms }) }}
              · x{{ policy.backoff_factor }}
              · {{ policy.jitter ? $t('workers.dlq.stats.jitterOn') : $t('workers.dlq.stats.jitterOff') }}
            </span>
          </div>
        </div>
      </section>

      <section class="worker-runtime-panel">
        <div class="worker-panel-heading">
          <v-icon icon="mdi-electric-switch" />
          <h2>{{ $t('workers.dlq.stats.circuitBreakers') }}</h2>
        </div>
        <div class="worker-runtime-kv worker-runtime-kv--compact">
          <span>{{ $t('workers.dlq.stats.queueThreshold') }}</span>
          <strong>{{ degradationPolicy?.queue_full_threshold ?? '-' }}</strong>
          <span>{{ $t('workers.dlq.stats.dependencyCheckInterval') }}</span>
          <strong>{{ degradationPolicy?.dependency_check_interval ?? '-' }}s</strong>
        </div>
        <div v-if="circuitBreakerRows.length" class="worker-breaker-list">
          <div v-for="breaker in circuitBreakerRows" :key="breaker.name" class="worker-breaker-row">
            <div>
              <strong :title="breaker.name">{{ breakerLabel(breaker.name) }}</strong>
              <span>{{ $t('workers.dlq.stats.failures', { count: breaker.failure_count, threshold: breaker.failure_threshold }) }}</span>
            </div>
            <v-chip size="small" :color="breakerColor(breaker.state)" variant="tonal">
              {{ breakerStateLabel(breaker.state) }}
            </v-chip>
          </div>
        </div>
        <v-empty-state
          v-else
          icon="mdi-shield-check-outline"
          :title="$t('workers.dlq.stats.noCircuitBreakers')"
        />
      </section>
    </div>

    <v-data-table
      :headers="headers"
      :items="items"
      hide-no-data
      item-value="task_id"
      density="comfortable"
      class="worker-dlq-table"
    >
      <template #thead="{ columns, items: visibleRows }">
        <AppTableState
          :columns="columns"
          :empty="visibleRows.length === 0"
          :loading="loading"
          :rows="5"
          icon="mdi-tray-remove"
        />
      </template>
      <template #item.queue="{ item }"><span :title="item.queue">{{ queueLabel(item.queue) }}</span></template>
      <template #item.task_type="{ item }">
        <span :title="item.task_type">{{ taskTypeLabel(item.task_type) }}</span>
      </template>
      <template #item.status="{ item }">
        <v-chip size="small" :color="statusColor(item.status)" variant="tonal">
          {{ statusLabel(item.status) }}
        </v-chip>
      </template>
      <template #item.failed_at="{ item }">
        <time :datetime="item.failed_at">{{ formatDateTime(item.failed_at) }}</time>
      </template>
      <template #item.error="{ item }">
        <span class="worker-dlq-error" :title="item.error || ''">{{ item.error }}</span>
      </template>
      <template #item.payload="{ item }">
        <code :title="stringifyPayload(item.payload)">{{ stringifyPayload(item.payload) }}</code>
      </template>
      <template #item.actions="{ item }">
        <div class="worker-dlq-actions">
          <v-btn
            icon="mdi-replay"
            size="small"
            variant="text"
            :title="$t('workers.dlq.retry')"
            @click="retryItem(item.task_id)"
          />
          <v-btn
            icon="mdi-check"
            size="small"
            variant="text"
            color="success"
            :title="$t('workers.dlq.ack')"
            @click="ackItem(item.task_id)"
          />
        </div>
      </template>
    </v-data-table>

    <div v-if="maxPage > 1" class="worker-dlq-pagination">
      <v-pagination
        v-model="currentPage"
        :length="maxPage"
        density="comfortable"
        @update:model-value="loadPage"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import message from '@/scripts/utils/message'
import { getApiErrorMessage } from '@/scripts/utils/apiError'
import AppTableState from '@/components/common/AppTableState.vue'
import {
  ackWorkerDLQApi,
  getWorkerStatsApi,
  listWorkerDLQApi,
  retryWorkerDLQApi,
  type WorkerDLQRecord,
  type WorkerCircuitBreaker,
  type WorkerQueueStats,
  type WorkerRetryPolicy,
  type WorkerStatsResponse,
} from '@/shared/api/workers'

import { taskLabel } from './taskLabels'

const { t, te, locale } = useI18n()
const queueLabel = (name: string) => taskLabel(name, locale.value)
const loading = ref(false)
const errorMessage = ref('')
const items = ref<WorkerDLQRecord[]>([])
const count = ref(0)
const currentPage = ref(1)
const maxPage = ref(0)
const pageSize = 100
const stats = ref<WorkerStatsResponse | null>(null)

const headers = computed(() => [
  { title: t('workers.dlq.fields.taskId'), key: 'task_id', minWidth: 180 },
  { title: t('workers.dlq.fields.type'), key: 'task_type', minWidth: 160 },
  { title: t('workers.dlq.fields.queue'), key: 'queue', width: 120 },
  { title: t('workers.dlq.fields.status'), key: 'status', width: 120 },
  { title: t('workers.dlq.fields.attempts'), key: 'attempts', width: 110 },
  { title: t('workers.dlq.fields.failedAt'), key: 'failed_at', minWidth: 180 },
  { title: t('workers.dlq.fields.error'), key: 'error', minWidth: 220 },
  { title: t('workers.dlq.fields.payload'), key: 'payload', minWidth: 240 },
  { title: t('common.fields.actions'), key: 'actions', sortable: false, width: 110 },
])

const queueRows = computed<WorkerQueueStats[]>(() => {
  const queues = stats.value?.queues || []
  return [...queues].sort((left, right) => right.pending - left.pending || left.name.localeCompare(right.name))
})
const queuePendingTotal = computed(() => queueRows.value.reduce((total, queue) => total + Number(queue.pending || 0), 0))
const activeQueueCount = computed(() => queueRows.value.filter(queue => Number(queue.pending || 0) > 0).length)
const handlerPreview = computed(() => (stats.value?.handlers || []).slice(0, 12))
const runtimeStats = computed(() => stats.value?.runtime)
const runtimeModeText = computed(() => t(`workers.dlq.modes.${runtimeStats.value?.mode || 'unknown'}`))
const runtimeModeColor = computed(() => {
  if (runtimeStats.value?.mode === 'embedded') return 'info'
  if (runtimeStats.value?.mode === 'disabled') return 'warning'
  return 'success'
})
const retryPolicyRows = computed(() => {
  const policies = stats.value?.retry_policies || {}
  return Object.entries(policies).map(([name, policy]) => ({
    name,
    label: t(`workers.dlq.retryPolicies.${name}`),
    ...(policy as WorkerRetryPolicy),
  }))
})
const degradationPolicy = computed(() => stats.value?.degradation?.policy)
const circuitBreakerRows = computed(() => stats.value?.degradation?.circuit_breakers || [])

const taskTypeKeys: Record<string, string> = {
  'plugin.node_bundle.sync': 'workers.dlq.taskTypes.pluginNodeBundleSync',
}

async function loadPage() {
  loading.value = true
  errorMessage.value = ''
  try {
    const [statsRes, dlqRes] = await Promise.all([
      getWorkerStatsApi(),
      listWorkerDLQApi(currentPage.value, pageSize),
    ])
    stats.value = statsRes.data || null
    maxPage.value = Number(dlqRes.data?.maxPage || 0)
    currentPage.value = Number(dlqRes.data?.currentPage || 1)
    items.value = Array.isArray(dlqRes.data?.list) ? dlqRes.data.list : []
    count.value = stats.value?.dlq.count ?? items.value.length
  } catch (error: unknown) {
    errorMessage.value = getApiErrorMessage(error, t('common.feedback.operationFailed'))
  } finally {
    loading.value = false
  }
}

async function retryItem(taskId: string) {
  try {
    await retryWorkerDLQApi(taskId)
    message.showSuccess(null, t('workers.dlq.retryDone'))
    await loadPage()
  } catch (error: unknown) {
    message.showError(null, getApiErrorMessage(error, t('common.feedback.operationFailed')))
  }
}

async function ackItem(taskId: string) {
  try {
    await ackWorkerDLQApi(taskId)
    message.showSuccess(null, t('workers.dlq.ackDone'))
    await loadPage()
  } catch (error: unknown) {
    message.showError(null, getApiErrorMessage(error, t('common.feedback.operationFailed')))
  }
}

function stringifyPayload(payload: Record<string, unknown>) {
  try {
    return JSON.stringify(payload)
  } catch {
    return ''
  }
}

function translateIfExists(key: string, fallback: string, params?: Record<string, unknown>): string {
  return te(key) ? t(key, params || {}) : fallback
}

function taskTypeLabel(value: string | null | undefined): string {
  const raw = String(value || '')
  if (!raw) return '-'
  const key = taskTypeKeys[raw]
  if (key) return t(key)
  return translateIfExists(`workers.dlq.taskTypes.${raw.replace(/[^a-zA-Z0-9]+/g, '_')}`, taskLabel(raw, locale.value))
}

function handlerLabel(value: string | null | undefined): string {
  const raw = String(value || '')
  if (!raw) return '-'
  if (raw.startsWith('handler:')) {
    return t('workers.dlq.handlerName', { name: taskTypeLabel(raw.slice('handler:'.length)) })
  }
  return taskTypeLabel(raw)
}

function breakerLabel(value: string | null | undefined): string {
  return handlerLabel(value)
}

function statusLabel(status: string | null | undefined): string {
  const raw = String(status || '')
  if (!raw) return '-'
  return translateIfExists(`workers.dlq.statuses.${raw}`, raw)
}

function statusColor(status: string | null | undefined): string {
  if (status === 'failed') return 'error'
  if (status === 'queued' || status === 'pending') return 'warning'
  if (status === 'retrying' || status === 'running') return 'info'
  if (status === 'done' || status === 'acknowledged') return 'success'
  return 'grey'
}

function breakerStateLabel(state: WorkerCircuitBreaker['state']) {
  return translateIfExists(`workers.dlq.breakerStates.${state}`, String(state || '-'))
}

function formatDateTime(value: string | null | undefined): string {
  return displayBrowserDateTime(value, value || '-')
}

function breakerColor(state: WorkerCircuitBreaker['state']) {
  if (state === 'open') return 'error'
  if (state === 'half_open') return 'warning'
  return 'success'
}

onMounted(loadPage)
</script>

<style scoped>
.worker-summary-grid {
  display: grid;
  gap: 16px;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.worker-summary-tile {
  align-items: center;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: var(--sm-radius, 8px);
  box-shadow: var(--sm-shadow);
  display: flex;
  gap: 12px;
  min-height: 76px;
  padding: 16px;
}

.worker-summary-tile :deep(.v-icon) {
  color: rgb(var(--v-theme-primary));
  font-size: 24px;
}

.worker-summary-tile--warning :deep(.v-icon) {
  color: rgb(var(--v-theme-warning));
}

.worker-summary-tile span {
  color: rgba(var(--v-theme-on-surface), 0.66);
  display: block;
  font-size: 12px;
  line-height: 1.4;
}

.worker-summary-tile strong {
  display: block;
  font-size: 22px;
  font-weight: 700;
  line-height: 1.2;
  margin-top: 2px;
}

.worker-runtime-grid {
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}

.worker-runtime-panel {
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: var(--sm-radius, 8px);
  box-shadow: var(--sm-shadow);
  min-width: 0;
  min-height: 170px;
  overflow: hidden;
  padding: 16px;
}

.worker-panel-heading {
  align-items: center;
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}

.worker-panel-heading h2 {
  font-size: 15px;
  font-weight: 650;
  line-height: 1.3;
  margin: 0;
}

.worker-panel-heading :deep(.v-icon) {
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 20px;
}

.worker-queue-list {
  display: grid;
  gap: 8px;
}

.worker-queue-row {
  align-items: center;
  background: rgba(var(--v-theme-on-surface), 0.035);
  border-radius: 6px;
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr) auto;
  min-height: 36px;
  padding: 7px 10px;
}

.worker-queue-row span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.worker-queue-row strong {
  font-variant-numeric: tabular-nums;
}

.worker-handler-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.worker-handler-list :deep(.v-chip) {
  max-width: 100%;
}

.worker-handler-list :deep(.v-chip__content) {
  overflow: hidden;
  text-overflow: ellipsis;
}

.worker-runtime-kv {
  display: grid;
  gap: 10px 12px;
  grid-template-columns: minmax(120px, auto) minmax(0, 1fr);
}

.worker-runtime-kv--compact {
  margin-bottom: 12px;
}

.worker-runtime-kv span,
.worker-policy-row span,
.worker-breaker-row span {
  color: rgba(var(--v-theme-on-surface), 0.66);
  font-size: 13px;
}

.worker-runtime-kv strong {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.worker-policy-list,
.worker-breaker-list {
  display: grid;
  gap: 8px;
}

.worker-policy-row,
.worker-breaker-row {
  background: rgba(var(--v-theme-on-surface), 0.035);
  border-radius: 6px;
  display: grid;
  gap: 8px;
  min-height: 44px;
  padding: 8px 10px;
}

.worker-policy-row strong,
.worker-breaker-row strong {
  font-size: 13px;
}

.worker-breaker-row {
  align-items: center;
  grid-template-columns: minmax(0, 1fr) auto;
}

.worker-dlq-table {
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: var(--sm-radius, 8px);
  box-shadow: var(--sm-shadow);
  background: rgb(var(--v-theme-surface));
  overflow: hidden;
}

.worker-dlq-table :deep(th),
.worker-dlq-table :deep(td) {
  white-space: nowrap;
}

.worker-dlq-error {
  display: inline-block;
  max-width: 360px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.worker-dlq-actions {
  display: flex;
  gap: 4px;
}

.worker-dlq-pagination {
  display: flex;
  justify-content: flex-end;
}

code {
  display: inline-block;
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 1080px) {
  .worker-summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .worker-runtime-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .worker-summary-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
