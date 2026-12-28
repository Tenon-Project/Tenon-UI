<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import cpu_performance_record from "@/components/charts/node/performance_record/cpu_performance_record.vue"
import memory_performance_record from "@/components/charts/node/performance_record/memory_performance_record.vue"
import calculate from "@/scripts/utils/calculate"
import disk_io_performance_record from "@/components/charts/node/performance_record/disk_io_performance_record.vue"
import loadavg_performance_record from "@/components/charts/node/performance_record/loadavg_performance_record.vue"
import format from "@/scripts/utils/format"
import { acceleratorMemoryPercent } from '@/shared/utils/acceleratorDisplay'
import { formatBrowserDateTimeInput } from "@/shared/time/datetime"
import network_performance_record from "@/components/charts/node/performance_record/network_performance_record.vue"
import message from "@/scripts/utils/message"
import accelerator_performance_record from "@/components/charts/node/performance_record/accelerator_performance_record.vue"
import NodePanelState from '@/components/nodeControl/NodePanelState.vue'
import { getNodePerformanceRecordsApi } from "@/shared/api/node_manager"
import { PollingClient } from '@/shared/polling'
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'
import type {
  ChartDataset, UsageEntry, NetworkInterface, AcceleratorDevice,
  PerformanceRecordData
} from '@/types/api'
import type { NodeControlPort } from '@/modules/nodes/node-control/api/NodeControlClient'

const { t } = useI18n()

const props = defineProps<{
  client?: NodeControlPort
  node_uuid?: string
  hasAccelerators?: boolean
}>()

interface ChartData {
  start_time: string
  end_time: string
  labels: string[]
  datasets: ChartDataset[]
  source_data?: Array<number | NetworkInterface[] | undefined>
}

/**
 * 把混合来源数据收窄为内存图表所需的字节数序列。
 *
 * 同一字段在内存卡片里存字节数、在网络卡片里存网卡列表，渲染内存图时
 * 需要过滤掉非数值项，避免把网卡数组当作字节数传下去。
 *
 * @param source 图表源数据。
 * @returns 仅含数值的字节数序列。
 */
function memoryBytes(source?: Array<number | NetworkInterface[] | undefined>): (number | undefined)[] {
  return (source || []).map(item => (typeof item === 'number' ? item : undefined))
}

const pre = ref<boolean>(false)
const loading = ref<boolean>(false)
const loadError = ref<string>('')
const select_network_port = ref<string>("_all")
const network_port_list = ref<string[]>([])
const cpu = ref<ChartData>({ start_time: "", end_time: "", labels: [], datasets: [] })
const memory = ref<ChartData>({ start_time: "", end_time: "", labels: [], source_data: [], datasets: [] })
const disk_io = ref<ChartData>({ start_time: "", end_time: "", labels: [], datasets: [] })
const network = ref<ChartData>({ start_time: "", end_time: "", source_data: [], labels: [], datasets: [] })
const loadavg = ref<ChartData>({ start_time: "", end_time: "", labels: [], datasets: [] })
const accelerator = ref<ChartData>({ start_time: "", end_time: "", labels: [], datasets: [] })
const showAccelerator = computed(() => props.hasAccelerators === true || accelerator.value.datasets.length > 0)
const hasChartData = computed(() => (
  loadavg.value.labels.length > 0
  || cpu.value.labels.length > 0
  || memory.value.labels.length > 0
  || disk_io.value.labels.length > 0
  || network.value.labels.length > 0
  || accelerator.value.labels.length > 0
))

const networkPortItems = computed(() => {
  const ports = network_port_list.value.length > 0 ? network_port_list.value : ['_all']
  const unique = Array.from(new Set(ports))
  return unique.map((port) => ({
    title: port === '_all' ? t('node.control.performance.fields.allInterfaces') : port,
    value: port,
  }))
})

function clearChartData() {
  cpu.value.labels = []
  cpu.value.datasets = []
  memory.value.labels = []
  memory.value.datasets = []
  memory.value.source_data = []
  disk_io.value.labels = []
  disk_io.value.datasets = []
  network.value.labels = []
  network.value.datasets = []
  network.value.source_data = []
  loadavg.value.labels = []
  loadavg.value.datasets = []
  accelerator.value.labels = []
  accelerator.value.datasets = []
}

let activeQueryController: AbortController | null = null
let querySeq = 0

function abortActiveQuery() {
  if (activeQueryController) {
    activeQueryController.abort()
    activeQueryController = null
  }
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { name?: string; code?: string }
  return e.name === 'CanceledError' || e.name === 'AbortError' || e.code === 'ERR_CANCELED'
}

async function queryPerformanceRecords(
  params: { device?: string; start_time?: string; end_time?: string } = {},
  options: { background?: boolean; signal?: AbortSignal } = {},
): Promise<boolean> {
  if (!props.node_uuid) return true
  abortActiveQuery()
  const controller = new AbortController()
  activeQueryController = controller
  const onExternalAbort = () => controller.abort()
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort()
    } else {
      options.signal.addEventListener('abort', onExternalAbort, { once: true })
    }
  }
  const seq = ++querySeq
  const background = options.background === true
  loadError.value = ''
  if (!background) {
    refreshing.value = true
  }
  if (!pre.value) {
    loading.value = true
  }
  try {
    const res = await getNodePerformanceRecordsApi(props.node_uuid, params, controller.signal)
    if (seq !== querySeq || controller.signal.aborted) return true
    const payload = res?.data as unknown as PerformanceRecordData | undefined
    if (payload) {
      load_performance_record(payload)
    } else {
      clearChartData()
      pre.value = true
    }
    markRefreshed()
    return true
  } catch (err) {
    if (seq !== querySeq || controller.signal.aborted || isAbortError(err)) return true
    loadError.value = err instanceof Error && err.message
      ? err.message
      : t('node.control.performance.messages.loadFailed')
    return false
  } finally {
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort)
    }
    if (activeQueryController === controller) {
      activeQueryController = null
    }
    if (seq === querySeq) {
      if (!background) {
        refreshing.value = false
      }
      loading.value = false
    }
  }
}

function load_performance_record(data: PerformanceRecordData) {
  const usage_data = data.usage_data
  if (!usage_data || usage_data.length === 0) {
    clearChartData()
    pre.value = true
    return
  }
  const startTime = formatBrowserDateTimeInput(data.start_time)
  const endTime = formatBrowserDateTimeInput(data.end_time)
  if (activePreset.value !== 'custom') {
    if (startTime) customStart.value = startTime
    if (endTime) customEnd.value = endTime
  }
  if (data.device === "_all" || data.device === "cpu") {
    cpu.value.start_time = startTime; cpu.value.end_time = endTime
    cpu.value.labels = usage_data.map((entry) => entry.timestamp)
    const cpuUsageDataset: ChartDataset = { label: 'CPU', data: usage_data.map((entry) => entry.cpu_usage), area: true, pointRadius: 0, smooth: true }
    const coreUsageDatasets: ChartDataset[] = []
    const firstCpuEntry = usage_data[0]
    if (firstCpuEntry?.cpu_cores_usage?.length) {
      const coreCount = firstCpuEntry.cpu_cores_usage.length
      for (let i = 0; i < coreCount; i++) {
        coreUsageDatasets.push({ label: `CPU ${i}`, data: usage_data.map((entry) => entry.cpu_cores_usage?.[i]?.usage ?? null), area: false, hidden: true, pointRadius: 0, smooth: true, lineWidth: 1 })
      }
    }
    cpu.value.datasets = [cpuUsageDataset, ...coreUsageDatasets]
  }
  if (data.device === "_all" || data.device === "memory") {
    memory.value.start_time = startTime; memory.value.end_time = endTime
    memory.value.labels = usage_data.map((entry) => entry.timestamp)
    memory.value.source_data = usage_data.map((entry) => entry?.memory_used)
    memory.value.datasets = [{ label: t('node.control.performance.labels.memoryUsage'), data: usage_data.map((entry) => Number(calculate.calculate_percentage(entry.memory_used, entry.memory_total))), area: true, pointRadius: 0, smooth: true }]
  }
  if (data.device === "_all" || data.device === "disk_io") {
    disk_io.value.start_time = startTime; disk_io.value.end_time = endTime
    disk_io.value.labels = usage_data.map((entry) => entry?.timestamp)
    disk_io.value.datasets = [
      { label: t('node.control.performance.labels.read'), data: usage_data.map((entry) => entry?.disk_io_read_bytes), area: true, pointRadius: 0, smooth: true },
      { label: t('node.control.performance.labels.write'), data: usage_data.map((entry) => entry?.disk_io_write_bytes), area: true, pointRadius: 0, smooth: true }
    ]
  }
  if (data.device === "_all" || data.device === "network") {
    network.value.start_time = startTime; network.value.end_time = endTime
    network_port_list.value = []
    const firstNetworkEntry = usage_data[0]
    for (const item of firstNetworkEntry?.network_usage || []) network_port_list.value.push(item.name)
    network.value.labels = usage_data.map((entry) => entry?.timestamp)
    network.value.source_data = usage_data.map((entry) => entry?.network_usage)
    load_network_port_data()
  }
  if (data.device === "_all" || data.device === "loadavg") {
    loadavg.value.start_time = startTime; loadavg.value.end_time = endTime
    loadavg.value.labels = usage_data.map((entry) => entry.timestamp)
    loadavg.value.datasets = [
      { label: t('node.control.performance.labels.load1'), data: usage_data.map((entry) => (entry.system_loadavg.one_minute / entry.system_loadavg.processor_count) * 100), area: true, pointRadius: 0, smooth: true },
      { label: t('node.control.performance.labels.load5'), data: usage_data.map((entry) => (entry.system_loadavg.five_minute / entry.system_loadavg.processor_count) * 100), area: false, pointRadius: 0, smooth: true },
      { label: t('node.control.performance.labels.load15'), data: usage_data.map((entry) => (entry.system_loadavg.fifteen_minute / entry.system_loadavg.processor_count) * 100), area: false, pointRadius: 0, smooth: true }
    ]
  }
  if (data.device === "_all" || data.device === "accelerator") {
    accelerator.value.start_time = startTime; accelerator.value.end_time = endTime
    accelerator.value.labels = usage_data.map((entry) => entry.timestamp)
    accelerator.value.datasets = build_accelerator_datasets(usage_data)
  }
  pre.value = true
}

function accelerator_label(item: AcceleratorDevice): string {
  return item.name || `${item.vendor || ''} ${item.type || t('node.control.performance.labels.acceleratorType')} ${item.index ?? ''}`.trim()
}

function build_accelerator_datasets(usage_data: UsageEntry[]): ChartDataset[] {
  const deviceNames = new Map<string, string>()
  const perEntryDevices: Array<Map<string, AcceleratorDevice>> = new Array(usage_data.length)
  for (let i = 0; i < usage_data.length; i += 1) {
    const byKey = new Map<string, AcceleratorDevice>()
    for (const item of usage_data[i].accelerator_usage || []) {
      const key = item.id || accelerator_label(item)
      if (!deviceNames.has(key)) {
        deviceNames.set(key, accelerator_label(item))
      }
      if (!byKey.has(key)) {
        byKey.set(key, item)
      }
    }
    perEntryDevices[i] = byKey
  }
  const result: ChartDataset[] = []
  for (const [key, name] of deviceNames) {
    const usageSeries: (number | null)[] = new Array(usage_data.length)
    const memorySeries: (number | null)[] = new Array(usage_data.length)
    for (let i = 0; i < usage_data.length; i += 1) {
      const item = perEntryDevices[i].get(key)
      usageSeries[i] = item?.usage ?? null
      memorySeries[i] = acceleratorMemoryPercent(item?.memory)
    }
    result.push({ label: t('node.control.performance.labels.deviceUsage', { name }), data: usageSeries, area: true, pointRadius: 0, smooth: true })
    result.push({ label: t('node.control.performance.labels.deviceMemory', { name }), data: memorySeries, area: false, hidden: true, pointRadius: 0, smooth: true })
  }
  return result
}

function load_network_port_data() {
  const network_port_data = (network.value.source_data || []).map((entry) => {
    const interfaces = Array.isArray(entry) ? entry : []
    const allInterface = interfaces.find((item) => item.name === select_network_port.value)
    return { bytes_sent: allInterface?.bytes_sent, bytes_recv: allInterface?.bytes_recv }
  })
  network.value.datasets = [
    { label: t('node.control.performance.labels.send'), data: network_port_data.map((item) => item.bytes_sent ?? null), area: true, pointRadius: 0, smooth: true },
    { label: t('node.control.performance.labels.receive'), data: network_port_data.map((item) => item.bytes_recv ?? null), area: true, pointRadius: 0, smooth: true }
  ]
}

interface TimeRangeRequest {
  start_time?: string
  end_time?: string
  device: string
}

const localInputFromTimestamp = (timestamp: number) => formatBrowserDateTimeInput(timestamp)

function check_time(data: TimeRangeRequest, device: string): TimeRangeRequest {
  const now = Date.now()
  const start_time = strDateToTimestamp(data.start_time)
  const end_time = strDateToTimestamp(data.end_time)
  if (end_time > now) {
    const clampedEnd = localInputFromTimestamp(now)
    customEnd.value = clampedEnd
    message.showWarning(null, t('node.control.performance.messages.endTimeFuture'))
    data.end_time = clampedEnd
    return data
  }
  if (start_time > now) {
    const clampedStart = localInputFromTimestamp(end_time - 24 * 3600000)
    customStart.value = clampedStart
    message.showWarning(null, t('node.control.performance.messages.startTimeFuture'))
    data.start_time = clampedStart
    return data
  }
  if (start_time > end_time) {
    const clampedStart = localInputFromTimestamp(end_time - 3600000)
    customStart.value = clampedStart
    message.showWarning(null, t('node.control.performance.messages.startAfterEnd'))
    data.start_time = clampedStart
    return data
  }
  if (end_time < start_time) {
    const clampedEnd = localInputFromTimestamp(start_time + 3600000)
    customEnd.value = clampedEnd
    message.showWarning(null, t('node.control.performance.messages.endBeforeStart'))
    data.end_time = clampedEnd
    return data
  }
  if (end_time - start_time < 3600000) {
    message.showWarning(null, t('node.control.performance.messages.timeRangeTooClose', { device: t(`node.control.performance.titles.${device === 'disk_io' ? 'diskIo' : device}`) }))
    return data
  }
  return data
}

function strDateToTimestamp(str?: string): number { return new Date(str || '').getTime() }

type PresetId = '1h' | '6h' | '24h' | '7d'

const AUTO_REFRESH_MAX_INTERVAL_MS = 120_000

const activePreset = ref<PresetId | 'custom'>('24h')
const refreshing = ref(false)
const customStart = ref('')
const customEnd = ref('')
let panelActive = true
let autoRefreshPoller: PollingClient | null = null

function selectCustomPreset() {
  activePreset.value = 'custom'
  stopAutoRefresh()
  if (!customStart.value || !customEnd.value) {
    const now = Date.now()
    customStart.value = localInputFromTimestamp(now - 24 * 3600000)
    customEnd.value = localInputFromTimestamp(now)
  }
}

function applyCustomRange() {
  if (!customStart.value || !customEnd.value) return
  activePreset.value = 'custom'
  stopAutoRefresh()
  const validated = check_time({ start_time: customStart.value, end_time: customEnd.value, device: '_all' }, 'cpu')
  const startApi = validated.start_time ? format.browserDateTimeToApi(validated.start_time) || validated.start_time : undefined
  const endApi = validated.end_time ? format.browserDateTimeToApi(validated.end_time) || validated.end_time : undefined
  void queryPerformanceRecords({ device: '_all', start_time: startApi, end_time: endApi })
}

const TIME_PRESETS: ReadonlyArray<{ id: PresetId; hours: number; refreshIntervalMs: number; labelKey: string }> = [
  { id: '1h', hours: 1, refreshIntervalMs: 15_000, labelKey: 'node.control.performance.presets.last1h' },
  { id: '6h', hours: 6, refreshIntervalMs: 30_000, labelKey: 'node.control.performance.presets.last6h' },
  { id: '24h', hours: 24, refreshIntervalMs: 30_000, labelKey: 'node.control.performance.presets.last24h' },
  { id: '7d', hours: 24 * 7, refreshIntervalMs: 60_000, labelKey: 'node.control.performance.presets.last7d' },
]

function presetConfig(presetId: PresetId) {
  return TIME_PRESETS.find((item) => item.id === presetId)
}

function buildPresetParams(presetId: PresetId): { device: string; start_time: string; end_time: string } {
  const preset = presetConfig(presetId) ?? TIME_PRESETS[2]
  const now = Date.now()
  return {
    device: '_all',
    // 直接发送 UTC ISO（保留秒级精度），避免 datetime-local 截断为整分丢失最新采样点。
    start_time: new Date(now - preset.hours * 3600000).toISOString(),
    end_time: new Date(now).toISOString(),
  }
}

function canAutoRefresh(): boolean {
  return (
    panelActive
    && activePreset.value !== 'custom'
    && Boolean(props.node_uuid)
    && (typeof document === 'undefined' || document.visibilityState !== 'hidden')
  )
}

function stopAutoRefresh() {
  autoRefreshPoller?.stop()
  autoRefreshPoller = null
}

function startAutoRefresh() {
  stopAutoRefresh()
  if (activePreset.value === 'custom' || !canAutoRefresh()) return
  const preset = presetConfig(activePreset.value)
  if (!preset) return
  autoRefreshPoller = new PollingClient(async (signal) => {
    if (signal.aborted || !canAutoRefresh() || activePreset.value === 'custom') return
    const ok = await queryPerformanceRecords(buildPresetParams(activePreset.value), { background: true, signal })
    if (!ok && !signal.aborted) {
      throw new Error('performance sliding refresh failed')
    }
  }, {
    interval: preset.refreshIntervalMs,
    backoffMultiplier: 2,
    maxInterval: AUTO_REFRESH_MAX_INTERVAL_MS,
    enabled: canAutoRefresh,
  })
  autoRefreshPoller.start()
}

function applyPreset(presetId: PresetId, options: { background?: boolean } = {}) {
  const preset = presetConfig(presetId)
  if (!preset) return
  activePreset.value = presetId
  if (!options.background) {
    refreshing.value = true
  }
  void queryPerformanceRecords(buildPresetParams(presetId), { background: options.background })
  startAutoRefresh()
}

function refreshAll() {
  if (activePreset.value === 'custom') {
    stopAutoRefresh()
    if (customStart.value && customEnd.value) {
      applyCustomRange()
      return
    }
    void queryPerformanceRecords({ device: '_all' })
    return
  }
  applyPreset(activePreset.value)
}

function handleVisibilityChange() {
  if (document.visibilityState === 'hidden') {
    stopAutoRefresh()
    abortActiveQuery()
    return
  }
  if (!panelActive || activePreset.value === 'custom' || !props.node_uuid) return
  applyPreset(activePreset.value, { background: true })
}

const { markRefreshed } = usePanelRefresh(() => {
  refreshAll()
}, {
  staleMs: 30_000,
  resume: () => {
    panelActive = true
    startAutoRefresh()
  },
  pause: () => {
    panelActive = false
    stopAutoRefresh()
    abortActiveQuery()
  },
})

onMounted(() => {
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }
  applyPreset('24h')
})

onDeactivated(() => {
  panelActive = false
  stopAutoRefresh()
  abortActiveQuery()
})

onBeforeUnmount(() => {
  panelActive = false
  stopAutoRefresh()
  abortActiveQuery()
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  }
})

watch(() => props.node_uuid, (nextUuid, prevUuid) => {
  if (nextUuid && nextUuid !== prevUuid) {
    pre.value = false
    stopAutoRefresh()
    refreshAll()
  }
})
watch(select_network_port, () => { load_network_port_data() })
</script>

<template>
  <div class="perf-panel">
    <div class="perf-toolbar">
      <div class="perf-toolbar__presets" role="group" :aria-label="$t('node.control.performance.presets.label')">
        <v-icon icon="mdi-clock-outline" size="16" class="perf-toolbar__icon" />
        <v-btn-toggle
          :model-value="activePreset"
          density="compact"
          variant="outlined"
          color="primary"
          divided
          class="perf-toolbar__toggle"
        >
          <v-btn
            v-for="preset in TIME_PRESETS"
            :key="preset.id"
            :value="preset.id"
            size="small"
            class="perf-toolbar__preset-btn"
            @click="applyPreset(preset.id)"
          >
            {{ $t(preset.labelKey) }}
          </v-btn>
          <v-btn
            value="custom"
            data-testid="perf-preset-custom"
            size="small"
            class="perf-toolbar__preset-btn"
            @click="selectCustomPreset"
          >
            {{ $t('node.control.performance.presets.custom') }}
          </v-btn>
        </v-btn-toggle>
      </div>

      <div v-if="activePreset === 'custom'" class="perf-range" data-testid="perf-custom-range">
        <input
          class="perf-range__input"
          type="datetime-local"
          v-model="customStart"
          @change="applyCustomRange"
        >
        <span class="perf-range__sep">{{ $t('node.control.performance.rangeConnector') }}</span>
        <input
          class="perf-range__input"
          type="datetime-local"
          v-model="customEnd"
          @change="applyCustomRange"
        >
      </div>

      <v-btn
        size="small"
        variant="tonal"
        color="primary"
        prepend-icon="mdi-refresh"
        :loading="refreshing"
        @click="refreshAll"
      >
        {{ $t('node.control.performance.presets.refresh') }}
      </v-btn>
    </div>

    <v-progress-linear v-if="refreshing && pre" indeterminate color="primary" rounded />

    <v-alert
      v-if="loadError"
      type="error"
      variant="tonal"
      density="compact"
      data-testid="perf-load-error"
    >
      <div class="d-flex align-center justify-space-between ga-2 w-100">
        <span>{{ loadError }}</span>
        <v-btn size="x-small" variant="text" @click="refreshAll">
          {{ $t('common.actions.retry') }}
        </v-btn>
      </div>
    </v-alert>

    <div v-if="loading && !pre" class="perf-grid" data-testid="perf-loading-skeleton">
      <div class="perf-card perf-card--wide">
        <v-skeleton-loader type="heading, image" />
      </div>
      <div v-for="n in 4" :key="n" class="perf-card">
        <v-skeleton-loader type="heading, image" />
      </div>
    </div>

    <node-panel-state
      v-else-if="pre && !hasChartData && !loadError"
      kind="empty"
      illustration="no-monitoring-samples"
      data-testid="perf-empty-state"
      :description="$t('node.control.performance.messages.empty')"
    />

    <div v-else class="perf-grid">
      <!-- 平均负载（全宽） -->
      <section class="perf-card perf-card--wide">
        <header class="perf-card__header">
          <div class="perf-card__title">
            <v-icon icon="mdi-gauge" size="18" class="perf-card__title-icon" />
            <span>{{ $t('node.control.performance.titles.loadavg') }}</span>
          </div>
        </header>
        <div class="perf-card__chart">
          <loadavg_performance_record
            :labels="loadavg.labels"
            :datasets="loadavg.datasets"
          />
        </div>
      </section>

      <!-- CPU -->
      <section class="perf-card">
        <header class="perf-card__header">
          <div class="perf-card__title">
            <v-icon icon="mdi-cpu-64-bit" size="18" class="perf-card__title-icon" />
            <span>{{ $t('node.control.performance.titles.cpu') }}</span>
          </div>
        </header>
        <div class="perf-card__chart">
          <cpu_performance_record
            :datasets="cpu.datasets"
            :labels="cpu.labels"
          />
        </div>
      </section>

      <!-- 内存 -->
      <section class="perf-card">
        <header class="perf-card__header">
          <div class="perf-card__title">
            <v-icon icon="mdi-memory" size="18" class="perf-card__title-icon" />
            <span>{{ $t('node.control.performance.titles.memory') }}</span>
          </div>
        </header>
        <div class="perf-card__chart">
          <memory_performance_record
            :labels="memory.labels"
            :datasets="memory.datasets"
            :source_data="memoryBytes(memory.source_data)"
          />
        </div>
      </section>

      <!-- 磁盘 IO -->
      <section class="perf-card">
        <header class="perf-card__header">
          <div class="perf-card__title">
            <v-icon icon="mdi-harddisk" size="18" class="perf-card__title-icon" />
            <span>{{ $t('node.control.performance.titles.diskIo') }}</span>
          </div>
        </header>
        <div class="perf-card__chart">
          <disk_io_performance_record
            :labels="disk_io.labels"
            :source_data="[]"
            :datasets="disk_io.datasets"
          />
        </div>
      </section>

      <!-- 网络 -->
      <section class="perf-card">
        <header class="perf-card__header">
          <div class="perf-card__title">
            <v-icon icon="mdi-swap-vertical" size="18" class="perf-card__title-icon" />
            <span>{{ $t('node.control.performance.titles.network') }}</span>
          </div>
          <v-select
            v-model="select_network_port"
            class="perf-card__nic-select"
            data-testid="perf-nic-select"
            density="compact"
            variant="outlined"
            hide-details
            item-title="title"
            item-value="value"
            :items="networkPortItems"
            :aria-label="$t('node.control.performance.fields.networkPort')"
          />
        </header>
        <div class="perf-card__chart">
          <network_performance_record
            :labels="network.labels"
            :datasets="network.datasets"
          />
        </div>
      </section>

      <!-- 加速器（仅在节点存在加速器或有加速器历史数据时显示） -->
      <section
        v-if="showAccelerator"
        data-testid="accelerator-performance-card"
        class="perf-card perf-card--wide"
      >
        <header class="perf-card__header">
          <div class="perf-card__title">
            <v-icon icon="mdi-expansion-card" size="18" class="perf-card__title-icon" />
            <span>{{ $t('node.control.performance.titles.accelerator') }}</span>
          </div>
        </header>
        <div class="perf-card__chart">
          <accelerator_performance_record
            :labels="accelerator.labels"
            :datasets="accelerator.datasets"
          />
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.perf-panel {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  width: 100%;
}

.perf-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  padding: 8px 12px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.perf-toolbar__presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.perf-toolbar__icon {
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.perf-toolbar__toggle {
  height: 30px;
  border-color: rgba(var(--v-border-color), 0.18);
}

.perf-toolbar__preset-btn {
  min-width: 0;
  padding-inline: 10px;
  font-size: 12px;
  letter-spacing: 0;
  text-transform: none;
}

.perf-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  min-width: 0;
}

.perf-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 14px 16px 12px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.perf-card--wide {
  grid-column: 1 / -1;
}

.perf-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 10px;
  min-width: 0;
}

.perf-card__title {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  font-size: 14px;
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
}

.perf-card__title-icon {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-primary));
  opacity: 0.9;
}

.perf-card__nic-select {
  max-width: 190px;
  min-width: 130px;
  flex: 0 0 auto;
}

.perf-card__nic-select :deep(.v-field) {
  font-size: 12px;
}

.perf-card__nic-select :deep(.v-field__input) {
  min-height: 28px;
  padding-top: 2px;
  padding-bottom: 2px;
}

.perf-range {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  min-width: 0;
}

.perf-range__input {
  width: 158px;
  max-width: 100%;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 1px solid rgba(var(--v-border-color), 0.18);
  border-radius: 6px;
  background: rgba(var(--v-theme-surface), 0.72);
  color: rgba(var(--v-theme-on-surface), 0.88);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  line-height: 26px;
  outline: none;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.perf-range__input:hover {
  border-color: rgba(var(--v-theme-primary), 0.45);
}

.perf-range__input:focus {
  border-color: rgb(var(--v-theme-primary));
  background: rgb(var(--v-theme-surface));
}

.perf-range__sep {
  flex: 0 0 auto;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.56);
}

.perf-card__chart {
  width: 100%;
  height: 256px;
  min-width: 0;
}

@container (max-width: 779px) {
  .perf-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 600px) {
  .perf-card {
    padding: 12px;
  }

  .perf-range {
    width: 100%;
  }

  .perf-range__input {
    flex: 1 1 136px;
    width: auto;
  }
}
</style>
