<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { getApiErrorMessage } from '@/scripts/utils/apiError'
import {
  createNodeSystemLogFollowApi,
  createNodeSystemLogQueryApi,
  downloadNodeSystemLogApi,
  getNodeSystemLogQueryApi,
  stopNodeSystemLogFollowApi,
  type NodeSystemLogFollow,
  type NodeSystemLogQuery,
  type NodeSystemLogSource,
} from '@/shared/api/node_manager'
import {
  NodeSystemLogFollowStreamClient,
  type NodeSystemLogFollowStreamEvent,
  type NodeSystemLogFollowStreamStatus,
} from '@/shared/realtime/nodeSystemLogFollowStream'

const props = defineProps<{ nodeUuid: string; online: boolean }>()
const { t } = useI18n()

const mode = ref<'history' | 'follow'>('history')
const source = ref<NodeSystemLogSource>('agent')
const contains = ref('')
const serviceId = ref('')
const severity = ref<'' | 'debug' | 'info' | 'warning' | 'error' | 'critical'>('')
const sinceMinutes = ref(60)
const maxSeconds = ref(300)

// History query state
const query = ref<NodeSystemLogQuery | null>(null)
const loading = shallowRef(false)
const downloading = shallowRef(false)

// Live follow state
const follow = ref<NodeSystemLogFollow | null>(null)
const followLines = ref<string[]>([])
const followLoading = shallowRef(false)
const streamStatus = shallowRef<NodeSystemLogFollowStreamStatus>('idle')
const stream = shallowRef<NodeSystemLogFollowStreamClient | null>(null)

// Terminal display options
const wrapLines = ref(true)
const autoFollowScroll = ref(true)
const terminalRef = ref<HTMLElement | null>(null)

const FOLLOW_ERROR_KEYS: Record<string, string> = {
  OUTPUT_LIMIT_EXCEEDED: 'node.control.systemLogs.followErrors.OUTPUT_LIMIT_EXCEEDED',
  DISPATCH_FAILED: 'node.control.systemLogs.followErrors.DISPATCH_FAILED',
  STOP_DISPATCH_FAILED: 'node.control.systemLogs.followErrors.STOP_DISPATCH_FAILED',
  FOLLOW_EXPIRED: 'node.control.systemLogs.followErrors.FOLLOW_EXPIRED',
}

const sourceOptions = computed(() => [
  { title: t('node.control.systemLogs.sources.agent'), value: 'agent' },
  { title: t('node.control.systemLogs.sources.system'), value: 'system' },
  { title: t('node.control.systemLogs.sources.kernel'), value: 'kernel' },
  { title: t('node.control.systemLogs.sources.service'), value: 'service' },
])

const severityOptions = computed(() => [
  { title: t('node.control.systemLogs.severities.all'), value: '' },
  { title: t('node.control.systemLogs.severities.debug'), value: 'debug' },
  { title: t('node.control.systemLogs.severities.info'), value: 'info' },
  { title: t('node.control.systemLogs.severities.warning'), value: 'warning' },
  { title: t('node.control.systemLogs.severities.error'), value: 'error' },
  { title: t('node.control.systemLogs.severities.critical'), value: 'critical' },
])

const sinceMinutesOptions = computed(() => [
  { title: t('node.control.systemLogs.timeRanges.last15m'), value: 15 },
  { title: t('node.control.systemLogs.timeRanges.last1h'), value: 60 },
  { title: t('node.control.systemLogs.timeRanges.last6h'), value: 360 },
  { title: t('node.control.systemLogs.timeRanges.last24h'), value: 1440 },
])

const maxSecondsOptions = computed(() => [
  { title: t('node.control.systemLogs.followDurations.m1'), value: 60 },
  { title: t('node.control.systemLogs.followDurations.m5'), value: 300 },
  { title: t('node.control.systemLogs.followDurations.m10'), value: 600 },
])

const requiresService = computed(() => source.value === 'service')
const validServiceId = computed(() => !requiresService.value || /^[A-Za-z0-9_.@-]{1,128}$/.test(serviceId.value))
const canSubmitHistory = computed(() => props.online && !!props.nodeUuid && validServiceId.value)
const followActive = computed(() => ['requested', 'running', 'stopping'].includes(follow.value?.status || ''))
const followTerminal = computed(() => ['stopped', 'completed', 'failed', 'expired'].includes(follow.value?.status || ''))
const canStartFollow = computed(() => props.online && !!props.nodeUuid && !followActive.value && validServiceId.value)

const followErrorMessage = computed(() => {
  const code = follow.value?.error_code || ''
  if (!code) return ''
  return t(FOLLOW_ERROR_KEYS[code] || 'node.control.systemLogs.followErrors.default')
})

const displayLines = computed<string[]>(() => (
  mode.value === 'history'
    ? (query.value?.result?.entries ?? [])
    : followLines.value
))

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data ? (data as { data?: T }).data || null : data as T || null
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function splitHighlighted(line: string): Array<{ text: string; match: boolean }> {
  const kw = contains.value.trim()
  if (!kw) return [{ text: line, match: false }]
  const regex = new RegExp(`(${escapeRegExp(kw)})`, 'gi')
  const parts = line.split(regex)
  const lowerKw = kw.toLowerCase()
  return parts
    .filter((part) => part.length > 0)
    .map((part) => ({ text: part, match: part.toLowerCase() === lowerKw }))
}

function scrollTerminalToBottom() {
  if (!autoFollowScroll.value) return
  void nextTick(() => {
    const el = terminalRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

watch(() => displayLines.value.length, () => {
  scrollTerminalToBottom()
})

function closeStream(): void {
  stream.value?.close()
  stream.value = null
}

function receiveFollowEvent(event: NodeSystemLogFollowStreamEvent): void {
  if (event.event === 'node.system_log.follow.entry' && typeof event.entry === 'string') {
    followLines.value = [...followLines.value, event.entry].slice(-1000)
    return
  }
  if (!follow.value || event.event !== 'node.system_log.follow.status') return
  follow.value = {
    ...follow.value,
    status: (event.status || follow.value.status) as NodeSystemLogFollow['status'],
    entry_count: typeof event.entry_count === 'number' ? event.entry_count : follow.value.entry_count,
    error_code: event.error_code || follow.value.error_code,
    error_message: '',
  }
  if (['stopped', 'completed', 'failed', 'expired'].includes(follow.value.status)) closeStream()
}

function openFollowStream(item: NodeSystemLogFollow): void {
  if (!item.sse_path) {
    message.showError(null, t('node.control.systemLogs.messages.followChannelMissing'))
    return
  }
  closeStream()
  const client = new NodeSystemLogFollowStreamClient({
    followId: item.follow_id,
    path: item.sse_path,
    purpose: item.sse_purpose,
    onStatus: (status) => { streamStatus.value = status },
    onError: (error) => {
      console.error('node system-log follow stream failed', error)
      if (streamStatus.value !== 'closed') message.showError(null, t('node.control.systemLogs.messages.followChannelConnectFailed'))
    },
  })
  client.onEvent(receiveFollowEvent)
  stream.value = client
  void client.connect()
}

async function submitHistory() {
  if (!canSubmitHistory.value) return
  loading.value = true
  try {
    query.value = dataOf<NodeSystemLogQuery>(await createNodeSystemLogQueryApi(props.nodeUuid, {
      source: source.value,
      since_minutes: sinceMinutes.value,
      limit: 200,
      service_id: requiresService.value ? serviceId.value : '',
      contains: contains.value,
      severity: severity.value,
      idempotency_key: crypto.randomUUID(),
    }))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemLogs.messages.querySubmitFailed'))
  } finally {
    loading.value = false
  }
}

async function refreshHistory() {
  if (!query.value) return
  loading.value = true
  try {
    query.value = dataOf<NodeSystemLogQuery>(await getNodeSystemLogQueryApi(props.nodeUuid, query.value.export_id))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemLogs.messages.queryLoadFailed'))
  } finally {
    loading.value = false
  }
}

async function downloadHistory() {
  if (!query.value || query.value.status !== 'succeeded') return
  downloading.value = true
  try {
    const response = await downloadNodeSystemLogApi(props.nodeUuid, query.value.export_id)
    const blob = response instanceof Blob ? response : (response as { data?: Blob }).data
    if (!(blob instanceof Blob)) throw new Error(t('node.control.systemLogs.messages.exportInvalidResponse'))
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `node-system-log-${query.value.export_id}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemLogs.messages.exportFailed'))
  } finally {
    downloading.value = false
  }
}

async function startFollow(): Promise<void> {
  if (!canStartFollow.value || typeof createNodeSystemLogFollowApi !== 'function') return
  followLoading.value = true
  followLines.value = []
  try {
    const item = dataOf<NodeSystemLogFollow>(await createNodeSystemLogFollowApi(props.nodeUuid, {
      source: source.value,
      service_id: requiresService.value ? serviceId.value : '',
      contains: contains.value,
      max_seconds: maxSeconds.value,
      idempotency_key: crypto.randomUUID(),
    }))
    if (!item) throw new Error(t('node.control.systemLogs.messages.followInvalidResponse'))
    follow.value = item
    openFollowStream(item)
  } catch (error: unknown) {
    message.showError(null, getApiErrorMessage(error, t('node.control.systemLogs.messages.followStartFailed')))
  } finally {
    followLoading.value = false
  }
}

async function stopFollow(): Promise<void> {
  if (!follow.value || !followActive.value || typeof stopNodeSystemLogFollowApi !== 'function') return
  followLoading.value = true
  try {
    const item = dataOf<NodeSystemLogFollow>(await stopNodeSystemLogFollowApi(props.nodeUuid, follow.value.follow_id))
    if (item) follow.value = item
  } catch (error: unknown) {
    message.showError(null, getApiErrorMessage(error, t('node.control.systemLogs.messages.followStopFailed')))
  } finally {
    followLoading.value = false
  }
}

async function copyTerminalLogs() {
  if (!displayLines.value.length) return
  try {
    await navigator.clipboard.writeText(displayLines.value.join('\n'))
    message.showSuccess(null, t('node.control.systemLogs.messages.copied'))
  } catch {
    message.showError(null, t('node.control.systemLogs.messages.copyFailed'))
  }
}

onBeforeUnmount(closeStream)
defineExpose({ pause: closeStream })
</script>

<template>
  <v-card class="node-system-logs" variant="tonal">
    <v-card-title class="text-subtitle-1 d-flex align-center justify-space-between flex-wrap ga-2">
      <div class="d-flex align-center ga-2">
        <v-icon icon="mdi-text-box-search-outline" size="18" color="primary" />
        <span>{{ $t('node.control.systemLogs.title') }}</span>
      </div>
      <v-btn-toggle
        v-model="mode"
        mandatory
        density="compact"
        variant="outlined"
        divided
        color="primary"
        data-testid="system-log-mode-toggle"
      >
        <v-btn value="history" size="x-small" prepend-icon="mdi-history">{{ $t('node.control.systemLogs.modes.history') }}</v-btn>
        <v-btn value="follow" size="x-small" prepend-icon="mdi-broadcast">{{ $t('node.control.systemLogs.modes.follow') }}</v-btn>
      </v-btn-toggle>
    </v-card-title>

    <v-card-text class="node-system-logs__body">
      <!-- Single Unified Responsive Filter & Action Bar -->
      <div class="node-system-logs__form" data-testid="system-log-unified-bar">
        <v-select
          v-model="source"
          class="node-system-logs__field node-system-logs__field--source"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.systemLogs.fields.source')"
          :items="sourceOptions"
        />
        <v-text-field
          v-if="requiresService"
          v-model="serviceId"
          class="node-system-logs__field node-system-logs__field--service"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.systemLogs.fields.serviceId')"
          maxlength="128"
        />
        <v-select
          v-if="mode === 'history'"
          v-model="severity"
          class="node-system-logs__field node-system-logs__field--severity"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.systemLogs.fields.severity')"
          :items="severityOptions"
        />
        <v-select
          v-if="mode === 'history'"
          v-model="sinceMinutes"
          class="node-system-logs__field node-system-logs__field--range"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.systemLogs.fields.sinceMinutes')"
          :items="sinceMinutesOptions"
        />
        <v-select
          v-else
          v-model="maxSeconds"
          class="node-system-logs__field node-system-logs__field--range"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.systemLogs.fields.maxSeconds')"
          :items="maxSecondsOptions"
        />
        <v-text-field
          v-model="contains"
          class="node-system-logs__field node-system-logs__field--keyword"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.systemLogs.fields.contains')"
          maxlength="128"
        />
        <div class="node-system-logs__actions">
          <template v-if="mode === 'history'">
            <v-btn
              data-testid="system-log-query"
              height="40"
              color="primary"
              variant="flat"
              prepend-icon="mdi-magnify"
              :disabled="!canSubmitHistory"
              :loading="loading"
              @click="submitHistory"
            >
              {{ $t('node.control.systemLogs.actions.query') }}
            </v-btn>
            <v-btn v-if="query" height="40" variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="refreshHistory">
              {{ $t('node.control.systemLogs.actions.refresh') }}
            </v-btn>
            <v-btn
              v-if="query?.status === 'succeeded'"
              v-permission="'node.logs.export'"
              data-testid="system-log-download"
              height="40"
              variant="tonal"
              prepend-icon="mdi-download"
              :loading="downloading"
              @click="downloadHistory"
            >
              {{ $t('node.control.systemLogs.actions.export') }}
            </v-btn>
          </template>
          <template v-else>
            <v-btn
              data-testid="system-log-follow-start"
              height="40"
              color="primary"
              variant="flat"
              prepend-icon="mdi-play-outline"
              :disabled="!canStartFollow"
              :loading="followLoading"
              @click="startFollow"
            >
              {{ $t('node.control.systemLogs.actions.startFollow') }}
            </v-btn>
            <v-btn
              v-if="followActive"
              data-testid="system-log-follow-stop"
              height="40"
              color="error"
              variant="tonal"
              prepend-icon="mdi-stop-circle-outline"
              :loading="followLoading"
              @click="stopFollow"
            >
              {{ $t('node.control.systemLogs.actions.stopFollow') }}
            </v-btn>
            <v-chip v-if="follow" size="small" variant="tonal" :color="followActive ? 'info' : 'default'">
              {{ follow.status }} / {{ streamStatus }}
            </v-chip>
          </template>
        </div>
      </div>

      <v-alert v-if="mode === 'history' && query?.error_message" type="error" density="compact" variant="tonal">
        {{ query.error_message }}
      </v-alert>
      <v-alert v-if="mode === 'follow' && followErrorMessage" type="error" density="compact" variant="tonal">
        {{ followErrorMessage }}
      </v-alert>
      <v-alert v-if="mode === 'follow' && !followLines.length && followTerminal" type="info" density="compact" variant="tonal">
        {{ $t('node.control.systemLogs.messages.followEnded') }}
      </v-alert>

      <!-- Dark Monospace Log Terminal -->
      <div v-if="displayLines.length" class="log-terminal" data-testid="system-log-terminal">
        <div class="log-terminal__toolbar">
          <div class="log-terminal__tools">
            <v-btn
              size="x-small"
              variant="text"
              :color="wrapLines ? 'primary' : undefined"
              prepend-icon="mdi-wrap"
              @click="wrapLines = !wrapLines"
            >
              {{ $t('node.control.systemLogs.terminal.wrap') }}
            </v-btn>
            <v-btn
              size="x-small"
              variant="text"
              :color="autoFollowScroll ? 'primary' : undefined"
              prepend-icon="mdi-arrow-collapse-down"
              @click="autoFollowScroll = !autoFollowScroll"
            >
              {{ $t('node.control.systemLogs.terminal.autoScroll') }}
            </v-btn>
            <v-btn size="x-small" variant="text" prepend-icon="mdi-content-copy" @click="copyTerminalLogs">
              {{ $t('node.control.systemLogs.terminal.copy') }}
            </v-btn>
          </div>
        </div>
        <div
          ref="terminalRef"
          class="log-terminal__viewport"
          :class="{ 'log-terminal__viewport--nowrap': !wrapLines }"
          role="log"
        >
          <div v-for="(line, index) in displayLines" :key="index" class="log-terminal__row">
            <span class="log-terminal__lineno">{{ index + 1 }}</span>
            <span class="log-terminal__content">
              <template v-for="(seg, segIdx) in splitHighlighted(line)" :key="segIdx">
                <mark v-if="seg.match" class="log-terminal__mark">{{ seg.text }}</mark>
                <template v-else>{{ seg.text }}</template>
              </template>
            </span>
          </div>
        </div>
      </div>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-system-logs__body { display: grid; gap: 12px; }
.node-system-logs__form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.node-system-logs__field { min-width: 0; }
.node-system-logs__field--source { flex: 0 1 136px; min-width: 118px; }
.node-system-logs__field--service { flex: 0 1 160px; min-width: 132px; }
.node-system-logs__field--severity { flex: 0 1 124px; min-width: 108px; }
.node-system-logs__field--range { flex: 0 1 156px; min-width: 146px; }
.node-system-logs__field--keyword { flex: 1 1 170px; min-width: 140px; }
.node-system-logs__actions {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

@media (max-width: 640px) {
  .node-system-logs__field--source,
  .node-system-logs__field--service,
  .node-system-logs__field--severity,
  .node-system-logs__field--range {
    flex: 1 1 calc(50% - 4px);
    min-width: 130px;
  }

  .node-system-logs__field--keyword,
  .node-system-logs__actions {
    flex: 1 1 100%;
  }
}

.log-terminal {
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: #0f172a;
  color: #e2e8f0;
}

.log-terminal__toolbar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 6px 10px;
  background: #1e293b;
  border-bottom: 1px solid rgba(148, 163, 184, 0.18);
  font-size: 12px;
}

.log-terminal__tools {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.log-terminal__viewport {
  max-height: 420px;
  overflow: auto;
  padding: 8px 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
}

.log-terminal__row {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr);
  gap: 10px;
  padding: 1px 12px 1px 0;
}

.log-terminal__row:hover {
  background: rgba(148, 163, 184, 0.08);
}

.log-terminal__lineno {
  text-align: right;
  color: #64748b;
  user-select: none;
  font-variant-numeric: tabular-nums;
}

.log-terminal__content {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.log-terminal__viewport--nowrap .log-terminal__content {
  white-space: pre;
  overflow-wrap: normal;
}

.log-terminal__mark {
  background: #f59e0b;
  color: #0f172a;
  padding: 0 2px;
  border-radius: 2px;
}
</style>
