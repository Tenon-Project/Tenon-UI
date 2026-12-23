<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import format from '@/scripts/utils/format'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import {
  createNodeDiagnosticJobApi,
  getNodeDiagnosticDownloadApi,
  getNodeDiagnosticJobApi,
  listNodeDiagnosticJobsApi,
  type NodeDiagnosticJob,
  type NodeDiagnosticTemplate,
} from '@/shared/api/node_manager'
import { getApiErrorMessage } from '@/scripts/utils/apiError'
import { safeHttpUrl } from '@/shared/utils/safeNavigation'

const props = defineProps<{ nodeUuid: string; online: boolean }>()
const { t, te } = useI18n()

const template = ref<NodeDiagnosticTemplate>('network')
const job = ref<NodeDiagnosticJob | null>(null)
const historyJobs = ref<NodeDiagnosticJob[]>([])
const loading = ref(false)
const canCollect = computed(() => props.online && !!props.nodeUuid)

const TEMPLATE_KEYS: NodeDiagnosticTemplate[] = ['network', 'disk', 'offline', 'time', 'docker', 'gpu', 'update', 'service', 'agent']
const templateOptions = computed(() => TEMPLATE_KEYS.map((value) => ({
  value,
  title: templateLabel(value),
})))

function templateLabel(value: string): string {
  const key = `node.control.diagnostics.packages.templates.${value}`
  return te(key) ? t(key) : value
}

function statusLabel(value: string): string {
  const key = `node.control.diagnostics.packages.statuses.${value}`
  return te(key) ? t(key) : value
}

function statusColor(status: string): string {
  if (status === 'succeeded') return 'success'
  if (status === 'failed') return 'error'
  if (status === 'expired') return 'default'
  return 'info'
}

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data ? (data as { data?: T }).data || null : data as T || null
}

async function loadHistory() {
  if (!props.nodeUuid || typeof listNodeDiagnosticJobsApi !== 'function') return
  try {
    const res = await listNodeDiagnosticJobsApi(props.nodeUuid)
    const items = dataOf<{ items?: NodeDiagnosticJob[] }>(res)?.items
    if (Array.isArray(items)) {
      historyJobs.value = items
      if (!job.value && items.length) job.value = items[0]
    }
  } catch { /* ignore history load failures when endpoint unavailable */ }
}

async function collect() {
  if (!canCollect.value) return
  loading.value = true
  try {
    job.value = dataOf<NodeDiagnosticJob>(await createNodeDiagnosticJobApi(props.nodeUuid, { template: template.value, idempotency_key: crypto.randomUUID() }))
    if (job.value) {
      historyJobs.value = [job.value, ...historyJobs.value.filter(item => item.job_id !== job.value!.job_id)]
    }
    message.showSuccess(null, t('node.control.diagnostics.packages.messages.collectDispatched'))
  } catch (error: unknown) {
    message.showError(null, getApiErrorMessage(error, t('node.control.diagnostics.packages.messages.collectFailed')))
  } finally {
    loading.value = false
  }
}

async function refresh() {
  if (!job.value || !props.nodeUuid) {
    await loadHistory()
    return
  }
  loading.value = true
  try {
    job.value = dataOf<NodeDiagnosticJob>(await getNodeDiagnosticJobApi(props.nodeUuid, job.value.job_id))
    await loadHistory()
  } catch (error: unknown) {
    message.showError(null, getApiErrorMessage(error, t('node.control.diagnostics.packages.messages.statusFailed')))
  } finally {
    loading.value = false
  }
}

async function download(targetJob: NodeDiagnosticJob | null = job.value) {
  if (!targetJob || targetJob.status !== 'succeeded') return
  try {
    const data = dataOf<{ url: string }>(await getNodeDiagnosticDownloadApi(props.nodeUuid, targetJob.job_id))
    const url = safeHttpUrl(data?.url)
    if (!url) {
      message.showError(null, t('node.control.diagnostics.packages.messages.invalidDownloadUrl'))
      return
    }
    window.open(url, '_blank', 'noopener,noreferrer')
  } catch (error: unknown) {
    message.showError(null, getApiErrorMessage(error, t('node.control.diagnostics.packages.messages.downloadFailed')))
  }
}

onMounted(() => { void loadHistory() })
watch(() => props.nodeUuid, () => {
  job.value = null
  historyJobs.value = []
  void loadHistory()
})
defineExpose({ refresh: loadHistory })
</script>

<template>
  <v-card class="node-diagnostic-package" variant="tonal">
    <v-card-title class="text-subtitle-1 d-flex align-center ga-2">
      <v-icon icon="mdi-package-variant-closed" size="18" color="primary" />
      <span>{{ $t('node.control.diagnostics.packages.title') }}</span>
    </v-card-title>
    <v-card-text class="node-diagnostic-package__body">
      <div class="node-diagnostic-package__bar">
        <v-select
          v-model="template"
          class="node-diagnostic-package__select"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.diagnostics.packages.templateLabel')"
          :items="templateOptions"
        />
        <div class="node-diagnostic-package__actions">
          <v-btn
            v-permission="'node.diagnostics.execute'"
            data-testid="diagnostic-collect"
            height="40"
            color="primary"
            variant="flat"
            prepend-icon="mdi-archive-arrow-down-outline"
            :disabled="!canCollect"
            :loading="loading"
            @click="collect"
          >
            {{ $t('node.control.diagnostics.packages.collect') }}
          </v-btn>
          <v-btn v-if="job" height="40" variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="refresh">
            {{ $t('node.control.diagnostics.packages.refresh') }}
          </v-btn>
          <v-btn
            v-if="job?.status === 'succeeded'"
            v-permission="'node.diagnostics.download'"
            height="40"
            variant="tonal"
            prepend-icon="mdi-download"
            @click="download(job)"
          >
            {{ $t('node.control.diagnostics.packages.download') }}
          </v-btn>
        </div>
      </div>
      <v-alert v-if="job" :type="job.status === 'failed' ? 'error' : job.status === 'succeeded' ? 'success' : 'info'" density="compact" variant="tonal">
        {{ $t('node.control.diagnostics.packages.statusPrefix', { status: statusLabel(job.status) }) }}
        <span v-if="job.error_message"> · {{ job.error_message }}</span>
      </v-alert>
      <v-table v-if="historyJobs.length" density="compact" class="border rounded">
        <thead>
          <tr>
            <th>{{ $t('node.control.diagnostics.packages.columns.time') }}</th>
            <th>{{ $t('node.control.diagnostics.packages.columns.template') }}</th>
            <th>{{ $t('node.control.diagnostics.packages.columns.status') }}</th>
            <th>{{ $t('node.control.diagnostics.packages.columns.size') }}</th>
            <th class="text-right">{{ $t('node.control.diagnostics.packages.columns.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in historyJobs" :key="item.job_id">
            <td class="text-caption">{{ displayBrowserDateTime(item.created_at, '--') }}</td>
            <td>{{ templateLabel(item.template) }}</td>
            <td>
              <v-chip size="x-small" variant="tonal" :color="statusColor(item.status)">
                {{ statusLabel(item.status) }}
              </v-chip>
            </td>
            <td class="text-caption">{{ item.size_bytes ? format.formatBytes(item.size_bytes) : '--' }}</td>
            <td class="text-right">
              <v-btn
                v-if="item.status === 'succeeded'"
                v-permission="'node.diagnostics.download'"
                size="x-small"
                variant="text"
                icon="mdi-download"
                @click="download(item)"
              />
            </td>
          </tr>
        </tbody>
      </v-table>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-diagnostic-package__body { display: grid; gap: 12px; }
.node-diagnostic-package__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.node-diagnostic-package__select { flex: 1 1 220px; max-width: 340px; min-width: 180px; }
.node-diagnostic-package__actions { display: flex; flex: 0 0 auto; flex-wrap: wrap; align-items: center; gap: 8px; }

@media (max-width: 640px) {
  .node-diagnostic-package__select { max-width: none; flex: 1 1 100%; }
  .node-diagnostic-package__actions { flex: 1 1 100%; }
}
</style>
