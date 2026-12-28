<template>
  <section class="sm-page worker-dlq-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon icon="mdi-tray-alert" size="26" />
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('workers.dlq.title') }}</h1>
          <p class="worker-page-description">{{ $t('workers.dlq.description') }}</p>
        </div>
      </div>
      <div class="sm-page__actions">
        <v-btn color="primary" variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="loadPage">
          {{ $t('common.actions.refresh') }}
        </v-btn>
      </div>
    </header>

    <v-alert v-if="errorMessage" type="error" variant="tonal" density="compact" class="mb-4">
      {{ errorMessage }}
    </v-alert>

    <div class="worker-summary-grid" aria-live="polite">
      <div class="worker-summary-tile worker-summary-tile--primary" :class="{ 'worker-summary-tile--warning': count > 0 }">
        <div class="worker-metric-icon"><v-icon icon="mdi-alert-octagon-outline" /></div>
        <div class="worker-metric-copy">
          <span>{{ $t('workers.dlq.stats.dlq') }}</span>
          <strong>{{ stats ? count : '—' }}</strong>
        </div>
      </div>
      <div class="worker-summary-tile">
        <div class="worker-metric-icon"><v-icon icon="mdi-tray-full" /></div>
        <div class="worker-metric-copy">
          <span>{{ $t('workers.dlq.stats.pending') }}</span>
          <strong>{{ stats ? queuePendingTotal : '—' }}</strong>
        </div>
      </div>
      <div class="worker-summary-tile">
        <div class="worker-metric-icon"><v-icon icon="mdi-source-branch" /></div>
        <div class="worker-metric-copy">
          <span>{{ $t('workers.dlq.stats.activeQueues') }}</span>
          <strong>{{ stats ? activeQueueCount : '—' }}</strong>
        </div>
      </div>
      <div class="worker-summary-tile">
        <div class="worker-metric-icon"><v-icon icon="mdi-cog-transfer-outline" /></div>
        <div class="worker-metric-copy">
          <span>{{ $t('workers.dlq.stats.handlers') }}</span>
          <strong>{{ stats?.handler_count ?? '—' }}</strong>
        </div>
      </div>
    </div>

    <section class="worker-list-panel" aria-labelledby="worker-list-heading" data-test="worker-list-panel">
      <div class="worker-list-heading">
        <div>
          <h2 id="worker-list-heading">{{ $t('workers.dlq.records') }}</h2>
          <p>{{ stats ? $t('workers.dlq.subtitle', { count }) : $t('workers.dlq.recordsDescription') }}</p>
        </div>
      </div>
      <v-data-table
        :headers="headers"
        :items="items"
        :items-per-page="-1"
        hide-default-footer
        hide-no-data
        item-value="task_id"
        mobile-breakpoint="md"
        density="comfortable"
        class="worker-dlq-table sm-list-table--page"
      >
        <template #thead="{ columns, items: visibleRows }">
          <AppTableState
            :columns="columns"
            :empty="visibleRows.length === 0"
            :loading="loading"
            :rows="3"
            illustration="no-failed-jobs"
            :title="$t('workers.dlq.empty')"
          />
        </template>
        <template #item.task_type="{ item }">
          <div class="worker-cell-stack">
            <strong :title="item.task_type">{{ taskTypeLabel(item.task_type) }}</strong>
            <span class="worker-task-id" :title="item.task_id">{{ item.task_id }}</span>
          </div>
        </template>
        <template #item.queue="{ item }"><span :title="item.queue">{{ queueLabel(item.queue) }}</span></template>
        <template #item.status="{ item }">
          <div class="worker-cell-stack">
            <v-chip size="small" :color="statusColor(item.status)" variant="tonal">{{ statusLabel(item.status) }}</v-chip>
            <span>{{ $t('workers.dlq.stats.attempts', { count: item.attempts ?? 0 }) }}</span>
          </div>
        </template>
        <template #item.failed_at="{ item }">
          <time :datetime="item.failed_at">{{ formatDateTime(item.failed_at) }}</time>
        </template>
        <template #item.error="{ item }">
          <span class="worker-dlq-error" :title="item.error || ''">{{ item.error || '—' }}</span>
        </template>
        <template #item.actions="{ item }">
          <div class="worker-dlq-actions">
            <v-btn icon="mdi-text-box-search-outline" size="small" variant="text"
              :title="$t('workers.dlq.details')" :aria-label="$t('workers.dlq.details')"
              data-test="worker-task-details" @click="selectedTask = item" />
            <v-btn icon="mdi-replay" size="small" variant="text" color="primary"
              :title="$t('workers.dlq.retry')" :aria-label="$t('workers.dlq.retry')"
              data-test="worker-retry" @click="retryItem(item.task_id)" />
            <v-btn icon="mdi-check" size="small" variant="text" color="success"
              :title="$t('workers.dlq.ack')" :aria-label="$t('workers.dlq.ack')"
              data-test="worker-ack" @click="ackItem(item.task_id)" />
          </div>
        </template>
      </v-data-table>

      <div v-if="maxPage > 1" class="worker-dlq-pagination">
        <v-pagination v-model="currentPage" :length="maxPage" density="comfortable" @update:model-value="loadPage" />
      </div>
    </section>

    <details class="worker-runtime-details" data-test="worker-runtime-details">
      <summary>
        <span class="worker-runtime-icon"><v-icon icon="mdi-tune-variant" size="22" /></span>
        <span class="worker-runtime-summary-copy">
          <strong>{{ $t('workers.dlq.runtimeDetails') }}</strong>
          <span>{{ $t('workers.dlq.runtimeDescription') }}</span>
        </span>
        <v-chip v-if="runtimeStats" size="small" :color="runtimeModeColor" variant="tonal">{{ runtimeModeText }}</v-chip>
        <v-icon icon="mdi-chevron-down" class="worker-runtime-chevron" />
      </summary>
      <div v-if="!stats" class="worker-runtime-empty">{{ $t('workers.dlq.runtimeUnavailable') }}</div>
      <template v-else>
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
            <p v-else class="worker-runtime-empty">{{ $t('workers.dlq.stats.noBacklog') }}</p>
          </section>

          <section class="worker-runtime-panel">
            <div class="worker-panel-heading">
              <v-icon icon="mdi-cog-outline" />
              <h2>{{ $t('workers.dlq.stats.registeredHandlers') }}</h2>
            </div>
            <div v-if="handlerRows.length" class="worker-handler-list">
              <div v-for="handler in handlerRows" :key="handler" class="worker-handler-row">
                <v-icon icon="mdi-cog-outline" size="16" />
                <span :title="handler">{{ handlerLabel(handler) }}</span>
              </div>
            </div>
            <p v-else class="worker-runtime-empty">{{ $t('workers.dlq.stats.noHandlers') }}</p>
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
            <p v-else class="worker-runtime-empty">{{ $t('workers.dlq.stats.noCircuitBreakers') }}</p>
          </section>
        </div>

      </template>
    </details>

    <v-dialog :model-value="!!selectedTask" max-width="760" scrollable @update:model-value="value => { if (!value) selectedTask = null }">
      <v-card v-if="selectedTask" class="worker-task-dialog" :title="$t('workers.dlq.details')">
        <v-card-text>
          <dl class="worker-task-facts">
            <dt>{{ $t('workers.dlq.fields.taskId') }}</dt><dd>{{ selectedTask.task_id }}</dd>
            <dt>{{ $t('workers.dlq.fields.type') }}</dt><dd>{{ taskTypeLabel(selectedTask.task_type) }}<small>{{ selectedTask.task_type }}</small></dd>
            <dt>{{ $t('workers.dlq.fields.queue') }}</dt><dd>{{ queueLabel(selectedTask.queue) }}<small>{{ selectedTask.queue }}</small></dd>
            <dt>{{ $t('workers.dlq.fields.status') }}</dt><dd>{{ statusLabel(selectedTask.status) }}</dd>
            <dt>{{ $t('workers.dlq.fields.attempts') }}</dt><dd>{{ selectedTask.attempts }}</dd>
            <dt>{{ $t('workers.dlq.fields.failedAt') }}</dt><dd>{{ formatDateTime(selectedTask.failed_at) }}</dd>
          </dl>
          <h3>{{ $t('workers.dlq.fields.error') }}</h3>
          <pre class="worker-detail-code">{{ selectedTask.error || '—' }}</pre>
          <h3>{{ $t('workers.dlq.fields.payload') }}</h3>
          <pre class="worker-detail-code">{{ stringifyPayload(selectedTask.payload) || '—' }}</pre>
        </v-card-text>
        <v-card-actions><v-spacer /><v-btn @click="selectedTask = null">{{ $t('common.actions.close') }}</v-btn></v-card-actions>
      </v-card>
    </v-dialog>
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
const selectedTask = ref<WorkerDLQRecord | null>(null)
const currentPage = ref(1)
const maxPage = ref(0)
const pageSize = 100
const stats = ref<WorkerStatsResponse | null>(null)

const headers = computed(() => [
  { title: t('workers.dlq.fields.type'), key: 'task_type', minWidth: 150 },
  { title: t('workers.dlq.fields.queue'), key: 'queue', minWidth: 90 },
  { title: t('workers.dlq.fields.status'), key: 'status', minWidth: 100 },
  { title: t('workers.dlq.fields.failedAt'), key: 'failed_at', minWidth: 150 },
  { title: t('workers.dlq.fields.error'), key: 'error', minWidth: 140 },
  { title: t('common.fields.actions'), key: 'actions', sortable: false, width: 144 },
])

const queueRows = computed<WorkerQueueStats[]>(() => {
  const queues = stats.value?.queues || []
  return [...queues].sort((left, right) => right.pending - left.pending || left.name.localeCompare(right.name))
})
const queuePendingTotal = computed(() => queueRows.value.reduce((total, queue) => total + Number(queue.pending || 0), 0))
const activeQueueCount = computed(() => queueRows.value.filter(queue => Number(queue.pending || 0) > 0).length)
const handlerRows = computed(() => stats.value?.handlers || [])
const runtimeStats = computed(() => stats.value?.runtime)
const runtimeModeText = computed(() => t(`workers.dlq.modes.${runtimeStats.value?.mode || 'unknown'}`))
const runtimeModeColor = computed(() => {
  if (runtimeStats.value?.mode === 'embedded') return 'info'
  if (runtimeStats.value?.mode === 'disabled') return 'warning'
  return runtimeStats.value?.mode === 'standalone' ? 'success' : 'secondary'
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
    const [statsResult, dlqResult] = await Promise.allSettled([
      getWorkerStatsApi(),
      listWorkerDLQApi(currentPage.value, pageSize),
    ])
    if (statsResult.status === 'fulfilled') {
      stats.value = statsResult.value.data || null
    } else {
      stats.value = null
      errorMessage.value = getApiErrorMessage(statsResult.reason, t('common.feedback.operationFailed'))
    }
    if (dlqResult.status === 'fulfilled') {
      const dlq = dlqResult.value.data
      maxPage.value = Number(dlq?.maxPage || 0)
      currentPage.value = Number(dlq?.currentPage || 1)
      items.value = Array.isArray(dlq?.list) ? dlq.list : []
    } else {
      errorMessage.value = getApiErrorMessage(dlqResult.reason, t('common.feedback.operationFailed'))
    }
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
    return JSON.stringify(payload, null, 2)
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
.worker-dlq-page { min-width: 0; gap: 12px; }
.worker-page-description { margin: 4px 0 0; color: rgba(var(--v-theme-on-surface), .66); font-size: .875rem; line-height: 1.5; }
.worker-summary-grid { display: grid; gap: 12px; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.worker-summary-tile,
.worker-list-panel,
.worker-runtime-details {
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, .12));
  border-radius: var(--sm-radius, 8px);
  min-width: 0;
}
.worker-summary-tile {
  display: flex; align-items: center; gap: 12px; min-height: 72px; padding: 12px 16px;
}
.worker-metric-icon, .worker-runtime-icon {
  display: grid; place-items: center; flex: 0 0 auto;
  width: 36px; height: 36px; border-radius: 8px;
  color: rgb(var(--v-theme-primary)); background: rgba(var(--v-theme-primary), .09);
}
.worker-summary-tile--warning .worker-metric-icon { color: rgb(var(--v-theme-error)); background: rgba(var(--v-theme-error), .09); }
.worker-summary-tile--warning .worker-metric-copy strong { color: rgb(var(--v-theme-error)); }
.worker-metric-copy { min-width: 0; }
.worker-metric-copy span { display: block; font-size: .8125rem; line-height: 1.4; color: rgba(var(--v-theme-on-surface), .68); overflow-wrap: anywhere; }
.worker-metric-copy strong { display: block; margin-top: 3px; font-size: 1.5rem; line-height: 1.15; font-weight: 650; font-variant-numeric: tabular-nums; }
.worker-list-panel { overflow: hidden; }
.worker-list-heading { padding: 16px 20px 14px; border-bottom: 1px solid rgba(var(--v-border-color), .12); }
.worker-list-heading h2 { font-size: 1.05rem; font-weight: 650; margin: 0; }
.worker-list-heading p { margin: 4px 0 0; color: rgba(var(--v-theme-on-surface), .64); font-size: .8125rem; }
.worker-dlq-table {
  /* This page has a summary row and a list heading above its scroll region. */
  --sm-page-table-height: max(280px, calc(100dvh - 320px));
  background: transparent;
}
.worker-dlq-table :deep(th) { font-size: .8125rem; color: rgba(var(--v-theme-on-surface), .76); }
.worker-dlq-table :deep(td) { font-size: .875rem; padding-block: 10px !important; vertical-align: middle; }
.worker-dlq-table :deep(.v-data-table__wrapper) { overflow-x: auto; }
.worker-cell-stack { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0; }
.worker-cell-stack > strong { font-weight: 600; overflow-wrap: anywhere; }
.worker-cell-stack > span:not(.v-chip), .worker-task-id { font-size: .75rem; color: rgba(var(--v-theme-on-surface), .62); overflow-wrap: anywhere; }
.worker-task-id { max-width: 190px; }
.worker-dlq-error { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; max-width: 260px; }
.worker-dlq-actions { display: inline-flex; align-items: center; flex-wrap: nowrap; gap: 2px; }
.worker-dlq-pagination { display: flex; justify-content: flex-end; padding: 8px 12px; border-top: 1px solid rgba(var(--v-border-color), .12); }
.worker-runtime-details summary { display: flex; align-items: center; gap: 12px; padding: 14px 16px; cursor: pointer; list-style: none; }
.worker-runtime-details summary::-webkit-details-marker { display: none; }
.worker-runtime-details summary:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: -3px; border-radius: var(--sm-radius, 8px); }
.worker-runtime-summary-copy { flex: 1; min-width: 0; }
.worker-runtime-summary-copy strong { display: block; font-size: .9375rem; font-weight: 650; }
.worker-runtime-summary-copy > span { display: block; font-size: .8125rem; line-height: 1.4; margin-top: 3px; color: rgba(var(--v-theme-on-surface), .64); }
.worker-runtime-chevron { transition: transform .15s; }
.worker-runtime-details[open] .worker-runtime-chevron { transform: rotate(180deg); }
.worker-runtime-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); align-items: start; gap: 12px; padding: 0 16px 16px; }
.worker-runtime-panel { min-width: 0; border: 1px solid rgba(var(--v-border-color), .14); border-radius: 6px; padding: 14px; }
.worker-panel-heading { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.worker-panel-heading h2 { font-size: .9375rem; font-weight: 650; margin: 0; }
.worker-panel-heading :deep(.v-icon) { color: rgba(var(--v-theme-on-surface), .64); font-size: 20px; }
.worker-queue-list, .worker-handler-list, .worker-breaker-list { display: grid; gap: 0; max-height: 280px; overflow: auto; }
.worker-queue-row, .worker-handler-row, .worker-breaker-row { display: grid; gap: 10px; align-items: start; padding: 9px 0; border-bottom: 1px solid rgba(var(--v-border-color), .1); font-size: .875rem; }
.worker-queue-row, .worker-breaker-row { grid-template-columns: minmax(0, 1fr) auto; }
.worker-handler-row { grid-template-columns: auto minmax(0, 1fr); align-items: center; }
.worker-handler-row :deep(.v-icon) { color: rgba(var(--v-theme-on-surface), .55); }
.worker-queue-row:last-child,.worker-handler-row:last-child,.worker-breaker-row:last-child { border-bottom: 0; }
.worker-queue-row span,.worker-handler-row span,.worker-runtime-kv strong,.worker-breaker-row strong { overflow-wrap: anywhere; }
.worker-queue-row strong { font-variant-numeric: tabular-nums; }
.worker-runtime-kv { display: grid; grid-template-columns: minmax(108px, 1fr) minmax(0, 1.4fr); align-items: start; gap: 10px; font-size: .875rem; }
.worker-runtime-kv :deep(.v-chip) { justify-self: start; }
.worker-runtime-kv span,.worker-policy-row span,.worker-breaker-row span { color: rgba(var(--v-theme-on-surface), .66); font-size: .8125rem; }
.worker-runtime-kv strong { font-size: .875rem; font-weight: 550; }
.worker-runtime-kv--compact { margin-bottom: 12px; }
.worker-policy-list { display: grid; gap: 10px; }
.worker-policy-row { display: flex; flex-direction: column; gap: 4px; padding-bottom: 10px; border-bottom: 1px solid rgba(var(--v-border-color), .1); font-size: .875rem; }
.worker-policy-row:last-child { padding-bottom: 0; border-bottom: 0; }
.worker-breaker-row > div { display: flex; flex-direction: column; gap: 4px; }
.worker-runtime-empty { color: rgba(var(--v-theme-on-surface), .65); font-size: .875rem; padding: 8px 0; margin: 0; }
.worker-runtime-details > .worker-runtime-empty { padding: 0 16px 16px; }
.worker-task-facts { display: grid; grid-template-columns: minmax(100px, auto) minmax(0, 1fr); gap: 10px 16px; font-size: .875rem; margin: 0 0 20px; }
.worker-task-facts dt { color: rgba(var(--v-theme-on-surface), .65); }
.worker-task-facts dd { margin: 0; overflow-wrap: anywhere; }
.worker-task-facts small { display: block; opacity: .72; }
.worker-task-dialog h3 { font-size: .875rem; margin-bottom: 8px; }
.worker-detail-code { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0 0 16px; padding: 12px; border-radius: 6px; background: rgba(var(--v-theme-on-surface), .045); font-size: .8125rem; }
@media (max-width: 1050px) {
  .worker-summary-grid { grid-template-columns: repeat(2, minmax(0,1fr)); }
}
@media (max-width: 960px) {
  .worker-runtime-grid { grid-template-columns: minmax(0,1fr); }
  .worker-task-id, .worker-dlq-error { max-width: none; }
  .worker-dlq-table :deep(.v-data-table__td-value) { min-width: 0; text-align: start; }
}
@media (max-width: 600px) {
  .worker-summary-grid { gap: 8px; }
  .worker-summary-tile { min-height: 66px; padding: 10px; gap: 8px; }
  .worker-metric-icon { width: 30px; height: 30px; }
  .worker-metric-copy strong { font-size: 1.25rem; }
  .worker-runtime-details summary { padding: 12px; gap: 8px; }
  .worker-runtime-details summary > :deep(.v-chip) { display: none; }
  .worker-runtime-grid { padding: 0 10px 10px; }
  .worker-list-heading { padding: 14px; }
  .worker-task-facts { grid-template-columns: 1fr; gap: 4px; }
  .worker-task-facts dd { margin-bottom: 8px; }
}
@media (prefers-reduced-motion: reduce) { .worker-runtime-chevron { transition: none; } }
</style>
