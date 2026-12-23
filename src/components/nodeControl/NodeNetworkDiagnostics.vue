<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import {
  createNodeNetworkDiagnosticApi,
  getNodeNetworkDiagnosticApi,
  listNodeNetworkDiagnosticsApi,
  type NodeNetworkDiagnosticRun,
} from '@/shared/api/node_manager'

const props = defineProps<{ nodeUuid: string; online: boolean }>()
const { t } = useI18n()

type DiagnosticKind = NodeNetworkDiagnosticRun['kind']

const kind = ref<DiagnosticKind>('dns')
const target = ref('')
const port = ref(443)
const timeoutSeconds = ref(5)
const loading = ref(false)
const run = ref<NodeNetworkDiagnosticRun | null>(null)
const historyRuns = ref<NodeNetworkDiagnosticRun[]>([])

const kindOptions = computed<Array<{ title: string; value: DiagnosticKind }>>(() => [
  { title: t('node.control.networkDiagnostics.kinds.dns'), value: 'dns' },
  { title: t('node.control.networkDiagnostics.kinds.tcp'), value: 'tcp' },
  { title: t('node.control.networkDiagnostics.kinds.tls'), value: 'tls' },
  { title: t('node.control.networkDiagnostics.kinds.http'), value: 'http' },
  { title: t('node.control.networkDiagnostics.kinds.https'), value: 'https' },
  { title: t('node.control.networkDiagnostics.kinds.route'), value: 'route' },
  { title: t('node.control.networkDiagnostics.kinds.mtu'), value: 'mtu' },
  { title: t('node.control.networkDiagnostics.kinds.ntp'), value: 'ntp' },
  { title: t('node.control.networkDiagnostics.kinds.time'), value: 'time' },
])

const kindLabelMap = computed<Record<DiagnosticKind, string>>(() => Object.fromEntries(
  kindOptions.value.map((o) => [o.value, o.title]),
) as Record<DiagnosticKind, string>)

const needsPort = computed(() => ['tcp', 'tls', 'http', 'https'].includes(kind.value))
const needsTarget = computed(() => kind.value !== 'time')
const canSubmit = computed(() => props.online && !!props.nodeUuid && (!needsTarget.value || !!target.value.trim()) && (!needsPort.value || port.value > 0))

function formatStatusLabel(status: NodeNetworkDiagnosticRun['status']): string {
  const labels: Record<NodeNetworkDiagnosticRun['status'], string> = {
    pending: t('node.control.networkDiagnostics.statuses.pending'),
    sent: t('node.control.networkDiagnostics.statuses.sent'),
    succeeded: t('node.control.networkDiagnostics.statuses.succeeded'),
    failed: t('node.control.networkDiagnostics.statuses.failed'),
  }
  return labels[status] || status
}

function statusColor(status: NodeNetworkDiagnosticRun['status']): string {
  if (status === 'succeeded') return 'success'
  if (status === 'failed') return 'error'
  return 'info'
}

const statusText = computed(() => (run.value ? formatStatusLabel(run.value.status) : ''))

const clockOffsetText = computed(() => {
  if (run.value?.kind !== 'time') return ''
  const offset = run.value.result?.clock_offset_ms
  if (typeof offset !== 'number') return ''
  if (offset === 0) return t('node.control.networkDiagnostics.clockOffset.synced')
  return t(
    offset > 0
      ? 'node.control.networkDiagnostics.clockOffset.ahead'
      : 'node.control.networkDiagnostics.clockOffset.behind',
    { ms: Math.abs(offset) },
  )
})

const timeSynchronizationText = computed(() => {
  if (run.value?.kind !== 'time') return ''
  const state = run.value.result?.time_synchronization_state
  if (state === 'synchronized') return t('node.control.networkDiagnostics.timeSync.synchronized')
  if (state === 'unsynchronized') return t('node.control.networkDiagnostics.timeSync.unsynchronized')
  if (state === 'unknown') return t('node.control.networkDiagnostics.timeSync.unknown')
  return ''
})

function formatScalar(value: unknown): string {
  if (value === null || value === undefined || value === '') return '--'
  if (typeof value === 'boolean') return value ? t('node.control.networkDiagnostics.values.yes') : t('node.control.networkDiagnostics.values.no')
  if (typeof value === 'number' || typeof value === 'string') return String(value)
  if (Array.isArray(value)) {
    if (!value.length) return '--'
    return value.map((item) => formatScalar(item)).join(', ')
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
    if (!entries.length) return '--'
    return entries.map(([k, v]) => `${k}: ${formatScalar(v)}`).join(' · ')
  }
  return String(value)
}

interface StructuredMetric {
  label: string
  value: string
  chipColor?: string
}

const KNOWN_RESULT_FIELDS = new Set<string>([
  'addresses',
  'ips',
  'records',
  'canonical_name',
  'resolver',
  'latency_ms',
  'duration_ms',
  'connected',
  'reachable',
  'resolved_ip',
  'remote_ip',
  'port',
  'tls_version',
  'protocol',
  'cipher',
  'subject',
  'issuer',
  'not_before',
  'not_after',
  'days_remaining',
  'san',
  'status_code',
  'status_text',
  'url',
  'final_url',
  'server',
  'content_type',
  'headers',
  'destination',
  'gateway',
  'interface',
  'dev',
  'source_ip',
  'mtu',
  'path_mtu',
  'df_probe',
  'stratum',
  'offset_ms',
  'delay_ms',
  'clock_offset_ms',
  'time_synchronization_state',
  'node_time',
  'panel_time',
])

const structuredMetrics = computed<StructuredMetric[]>(() => {
  const res = run.value?.result
  if (!res || typeof res !== 'object') return []
  const items: StructuredMetric[] = []
  for (const [key, val] of Object.entries(res)) {
    if (key === 'hops' || val === null || val === undefined || val === '') continue
    const label = KNOWN_RESULT_FIELDS.has(key)
      ? t(`node.control.networkDiagnostics.resultFields.${key}`)
      : key.replace(/_/g, ' ')
    let formatted = formatScalar(val)
    if (key.endsWith('_ms') && typeof val === 'number') formatted = `${val} ms`
    let chipColor: string | undefined
    if ((key === 'connected' || key === 'reachable') && typeof val === 'boolean') {
      chipColor = val ? 'success' : 'error'
    } else if (key === 'status_code' && typeof val === 'number') {
      chipColor = val >= 200 && val < 400 ? 'success' : (val >= 500 ? 'error' : 'warning')
    }
    items.push({ label, value: formatted, chipColor })
  }
  return items
})

const routeHops = computed<Array<{ hop: string; address: string; rtt: string }>>(() => {
  const hops = run.value?.result?.hops
  if (!Array.isArray(hops)) return []
  return hops.map((item, idx) => {
    if (item && typeof item === 'object') {
      const row = item as Record<string, unknown>
      return {
        hop: String(row.hop ?? row.ttl ?? idx + 1),
        address: formatScalar(row.address ?? row.ip ?? row.host ?? '*'),
        rtt: row.rtt_ms !== undefined ? `${row.rtt_ms} ms` : formatScalar(row.rtt ?? '--'),
      }
    }
    return { hop: String(idx + 1), address: formatScalar(item), rtt: '--' }
  })
})

function isDiagnosticRun(value: unknown): value is NodeNetworkDiagnosticRun {
  return !!value && typeof value === 'object' && 'run_id' in value && 'status' in value
}

function responseData(response: unknown): NodeNetworkDiagnosticRun | null {
  const outer = response as { data?: unknown }
  const data = outer?.data
  const candidate = data && typeof data === 'object' && 'data' in data
    ? (data as { data?: unknown }).data
    : data
  return isDiagnosticRun(candidate) ? candidate : null
}

function upsertHistory(item: NodeNetworkDiagnosticRun | null) {
  if (!item) return
  historyRuns.value = [item, ...historyRuns.value.filter((entry) => entry.run_id !== item.run_id)].slice(0, 30)
}

async function loadHistory() {
  if (!props.nodeUuid || typeof listNodeNetworkDiagnosticsApi !== 'function') return
  try {
    const res = await listNodeNetworkDiagnosticsApi(props.nodeUuid)
    const outer = (res as { data?: unknown })?.data
    const payload = outer && typeof outer === 'object' && 'data' in outer ? (outer as { data?: unknown }).data : outer
    const items = (payload as { items?: NodeNetworkDiagnosticRun[] } | NodeNetworkDiagnosticRun[])
    const list = Array.isArray(items) ? items : (Array.isArray(items?.items) ? items.items : [])
    historyRuns.value = list
  } catch {
    // non-fatal if history endpoint is unavailable
  }
}

async function submit() {
  if (!canSubmit.value) return
  loading.value = true
  try {
    const response = await createNodeNetworkDiagnosticApi(props.nodeUuid, {
      kind: kind.value, target: needsTarget.value ? target.value.trim() : '', port: needsPort.value ? port.value : 0,
      timeout_seconds: timeoutSeconds.value, idempotency_key: crypto.randomUUID(),
    })
    run.value = responseData(response)
    upsertHistory(run.value)
    message.showSuccess(null, t('node.control.networkDiagnostics.messages.dispatched'))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.networkDiagnostics.messages.submitFailed'))
  } finally {
    loading.value = false
  }
}

async function refreshResult() {
  if (!props.nodeUuid || !run.value?.run_id) return
  loading.value = true
  try {
    run.value = responseData(await getNodeNetworkDiagnosticApi(props.nodeUuid, run.value.run_id))
    upsertHistory(run.value)
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.networkDiagnostics.messages.loadFailed'))
  } finally {
    loading.value = false
  }
}

onMounted(() => { void loadHistory() })
watch(() => props.nodeUuid, () => {
  run.value = null
  historyRuns.value = []
  void loadHistory()
})
defineExpose({ refresh: loadHistory })
</script>

<template>
  <v-card class="node-network-diagnostics" variant="tonal">
    <v-card-title class="text-subtitle-1">
      <v-icon icon="mdi-lan-check" size="18" color="primary" />
      <span>{{ $t('node.control.networkDiagnostics.title') }}</span>
    </v-card-title>
    <v-card-text class="node-network-diagnostics__body">
      <div class="node-network-diagnostics__form">
        <v-select
          v-model="kind"
          class="node-network-diagnostics__field node-network-diagnostics__field--kind"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.networkDiagnostics.fields.kind')"
          :items="kindOptions"
        />
        <v-text-field
          v-if="needsTarget"
          v-model="target"
          class="node-network-diagnostics__field node-network-diagnostics__field--target"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.networkDiagnostics.fields.target')"
          maxlength="253"
          autocomplete="off"
        />
        <v-text-field
          v-if="needsPort"
          v-model.number="port"
          class="node-network-diagnostics__field node-network-diagnostics__field--port"
          density="compact"
          variant="outlined"
          hide-details
          type="number"
          :label="$t('node.control.networkDiagnostics.fields.port')"
          min="1"
          max="65535"
        />
        <v-text-field
          v-model.number="timeoutSeconds"
          class="node-network-diagnostics__field node-network-diagnostics__field--timeout"
          density="compact"
          variant="outlined"
          hide-details
          type="number"
          :label="$t('node.control.networkDiagnostics.fields.timeoutSeconds')"
          min="1"
          max="15"
        />
        <div class="node-network-diagnostics__actions">
          <v-btn v-permission="'node.diagnostics.execute'" data-testid="network-diagnostics-submit" height="40" color="primary" variant="flat" prepend-icon="mdi-play-outline" :disabled="!canSubmit" :loading="loading" @click="submit">{{ $t('node.control.networkDiagnostics.actions.submit') }}</v-btn>
          <v-btn v-if="run" height="40" variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="refreshResult">{{ $t('node.control.networkDiagnostics.actions.refresh') }}</v-btn>
        </div>
      </div>

      <v-alert v-if="run" :type="run.status === 'failed' ? 'error' : run.status === 'succeeded' ? 'success' : 'info'" density="compact" variant="tonal">
        {{ $t('node.control.networkDiagnostics.statusPrefix', { status: statusText }) }}<span v-if="run.error_message">{{ $t('node.control.networkDiagnostics.errorSuffix', { message: run.error_message }) }}</span>
      </v-alert>
      <v-alert v-if="clockOffsetText" density="compact" type="info" variant="tonal">{{ clockOffsetText }}</v-alert>
      <v-alert v-if="timeSynchronizationText" density="compact" :type="run?.result?.time_synchronization_state === 'unsynchronized' ? 'warning' : 'info'" variant="tonal">{{ timeSynchronizationText }}</v-alert>

      <!-- Structured Per-Kind Result Cards -->
      <div v-if="structuredMetrics.length || routeHops.length" class="netdiag-cards" data-testid="network-diagnostics-result-cards">
        <div v-if="structuredMetrics.length" class="netdiag-metric-grid">
          <article v-for="metric in structuredMetrics" :key="metric.label" class="netdiag-metric-card">
            <span class="netdiag-metric-card__label">{{ metric.label }}</span>
            <v-chip v-if="metric.chipColor" size="x-small" variant="tonal" :color="metric.chipColor" class="align-self-start">
              {{ metric.value }}
            </v-chip>
            <strong v-else class="netdiag-metric-card__value">{{ metric.value }}</strong>
          </article>
        </div>

        <v-table v-if="routeHops.length" density="compact" class="border rounded">
          <thead>
            <tr>
              <th>{{ $t('node.control.networkDiagnostics.hops.hop') }}</th>
              <th>{{ $t('node.control.networkDiagnostics.hops.address') }}</th>
              <th>{{ $t('node.control.networkDiagnostics.hops.rtt') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="hop in routeHops" :key="`${hop.hop}-${hop.address}`">
              <td>{{ hop.hop }}</td>
              <td class="text-caption font-mono">{{ hop.address }}</td>
              <td class="text-caption">{{ hop.rtt }}</td>
            </tr>
          </tbody>
        </v-table>
      </div>

      <!-- Recent Probe History Table -->
      <div v-if="historyRuns.length" class="d-flex flex-column ga-2" data-testid="network-diagnostics-history">
        <div class="text-caption font-weight-bold text-medium-emphasis">{{ $t('node.control.networkDiagnostics.history.title', { count: historyRuns.length }) }}</div>
        <v-table density="compact" class="border rounded">
          <thead>
            <tr>
              <th>{{ $t('node.control.networkDiagnostics.history.columns.time') }}</th>
              <th>{{ $t('node.control.networkDiagnostics.history.columns.kind') }}</th>
              <th>{{ $t('node.control.networkDiagnostics.history.columns.target') }}</th>
              <th>{{ $t('node.control.networkDiagnostics.history.columns.status') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in historyRuns"
              :key="item.run_id"
              class="cursor-pointer"
              :class="{ 'bg-primary-lighten-5': run?.run_id === item.run_id }"
              @click="run = item"
            >
              <td class="text-caption">{{ displayBrowserDateTime(item.created_at, '--') }}</td>
              <td>{{ kindLabelMap[item.kind] || item.kind }}</td>
              <td class="text-caption">{{ item.target ? `${item.target}${item.port ? `:${item.port}` : ''}` : '--' }}</td>
              <td>
                <v-chip size="x-small" variant="tonal" :color="statusColor(item.status)">
                  {{ formatStatusLabel(item.status) }}
                </v-chip>
              </td>
            </tr>
          </tbody>
        </v-table>
      </div>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-network-diagnostics__body { display: grid; gap: 14px; }
.node-network-diagnostics__form { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.node-network-diagnostics__field { min-width: 0; }
.node-network-diagnostics__field--kind { flex: 0 1 160px; min-width: 132px; }
.node-network-diagnostics__field--target { flex: 1 1 200px; min-width: 160px; }
.node-network-diagnostics__field--port { flex: 0 1 104px; min-width: 90px; }
.node-network-diagnostics__field--timeout { flex: 0 1 124px; min-width: 104px; }
.node-network-diagnostics__actions { display: flex; flex: 0 0 auto; flex-wrap: wrap; align-items: center; gap: 8px; }
.netdiag-cards { display: grid; gap: 12px; }
.netdiag-metric-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 8px; }
.netdiag-metric-card { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 8px; border: 1px solid rgba(var(--v-border-color), 0.14); background: rgba(var(--v-theme-surface), 0.65); min-width: 0; }
.netdiag-metric-card__label { font-size: 11px; color: rgba(var(--v-theme-on-surface), 0.62); }
.netdiag-metric-card__value { font-size: 13px; overflow-wrap: anywhere; }

@media (max-width: 640px) {
  .node-network-diagnostics__field--kind,
  .node-network-diagnostics__field--port,
  .node-network-diagnostics__field--timeout {
    flex: 1 1 calc(50% - 4px);
    min-width: 130px;
  }

  .node-network-diagnostics__field--target,
  .node-network-diagnostics__actions {
    flex: 1 1 100%;
  }
}
</style>
