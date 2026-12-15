<script setup lang="ts">
import { computed, ref, watch, onMounted } from 'vue'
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
import { getNodePerformanceRecordsApi } from "@/shared/api/node_manager"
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
const select_network_port = ref<string>("_all")
const network_port_list = ref<string[]>([])
const cpu = ref<ChartData>({ start_time: "", end_time: "", labels: [], datasets: [] })
const memory = ref<ChartData>({ start_time: "", end_time: "", labels: [], source_data: [], datasets: [] })
const disk_io = ref<ChartData>({ start_time: "", end_time: "", labels: [], datasets: [] })
const network = ref<ChartData>({ start_time: "", end_time: "", source_data: [], labels: [], datasets: [] })
const loadavg = ref<ChartData>({ start_time: "", end_time: "", labels: [], datasets: [] })
const accelerator = ref<ChartData>({ start_time: "", end_time: "", labels: [], datasets: [] })
const showAccelerator = computed(() => props.hasAccelerators === true || accelerator.value.datasets.length > 0)

const loadavg_start_time = ref<HTMLInputElement | null>(null)
const loadavg_end_time = ref<HTMLInputElement | null>(null)
const cpu_start_time = ref<HTMLInputElement | null>(null)
const cpu_end_time = ref<HTMLInputElement | null>(null)
const memory_start_time = ref<HTMLInputElement | null>(null)
const memory_end_time = ref<HTMLInputElement | null>(null)
const disk_io_start_time = ref<HTMLInputElement | null>(null)
const disk_io_end_time = ref<HTMLInputElement | null>(null)
const network_start_time = ref<HTMLInputElement | null>(null)
const network_end_time = ref<HTMLInputElement | null>(null)
const accelerator_start_time = ref<HTMLInputElement | null>(null)
const accelerator_end_time = ref<HTMLInputElement | null>(null)

async function queryPerformanceRecords(params: { device?: string; start_time?: string; end_time?: string } = {}) {
  if (!props.node_uuid) return
  refreshing.value = true
  try {
    const res = await getNodePerformanceRecordsApi(props.node_uuid, params)
    const payload = res?.data as unknown as PerformanceRecordData | undefined
    if (payload) {
      load_performance_record(payload)
    }
  } finally {
    refreshing.value = false
  }
}

function load_performance_record(data: PerformanceRecordData) {
  const usage_data = data.usage_data
  if (!usage_data || usage_data.length === 0) { pre.value = true; return }
  const startTime = formatBrowserDateTimeInput(data.start_time)
  const endTime = formatBrowserDateTimeInput(data.end_time)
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
  const device_keys: string[] = []
  const device_names: Record<string, string> = {}
  for (const entry of usage_data) {
    for (const item of entry.accelerator_usage || []) {
      const key = item.id || accelerator_label(item)
      if (!device_keys.includes(key)) { device_keys.push(key); device_names[key] = accelerator_label(item) }
    }
  }
  const result: ChartDataset[] = []
  for (const key of device_keys) {
    result.push({ label: t('node.control.performance.labels.deviceUsage', { name: device_names[key] }), data: usage_data.map((entry) => { const item = (entry.accelerator_usage || []).find((d) => (d.id || accelerator_label(d)) === key); return item?.usage ?? null }), area: true, pointRadius: 0, smooth: true })
    result.push({ label: t('node.control.performance.labels.deviceMemory', { name: device_names[key] }), data: usage_data.map((entry) => { const item = (entry.accelerator_usage || []).find((d) => (d.id || accelerator_label(d)) === key); return acceleratorMemoryPercent(item?.memory) }), area: false, hidden: true, pointRadius: 0, smooth: true })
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

function change_time(type: string) {
  let data: { start_time?: string; end_time?: string; device: string } = { device: type }
  const refs: Record<string, { start: HTMLInputElement | null; end: HTMLInputElement | null }> = {
    loadavg: { start: loadavg_start_time.value, end: loadavg_end_time.value },
    cpu: { start: cpu_start_time.value, end: cpu_end_time.value },
    memory: { start: memory_start_time.value, end: memory_end_time.value },
    disk_io: { start: disk_io_start_time.value, end: disk_io_end_time.value },
    network: { start: network_start_time.value, end: network_end_time.value },
    accelerator: { start: accelerator_start_time.value, end: accelerator_end_time.value },
  }
  const ref = refs[type]
  data = { start_time: ref?.start?.value, end_time: ref?.end?.value, device: type }
  data = check_time(data, type) as typeof data
  data = {
    ...data,
    start_time: data.start_time ? format.browserDateTimeToApi(data.start_time) || data.start_time : undefined,
    end_time: data.end_time ? format.browserDateTimeToApi(data.end_time) || data.end_time : undefined,
  }
  void queryPerformanceRecords(data)
  if (type === 'network') load_network_port_data()
}

interface TimeRangeRequest {
  start_time?: string
  end_time?: string
  device: string
}

const localInputFromTimestamp = (timestamp: number) => formatBrowserDateTimeInput(timestamp)

function check_time(data: TimeRangeRequest, device: string): TimeRangeRequest {
  const now = new Date().getTime()
  const start_time = strDateToTimestamp(data.start_time)
  const end_time = strDateToTimestamp(data.end_time)
  if (end_time > now) { (device === 'loadavg' ? loadavg : device === 'cpu' ? cpu : device === 'memory' ? memory : device === 'disk_io' ? disk_io : device === 'network' ? network : accelerator).value.end_time = localInputFromTimestamp(now); message.showWarning(null, t('node.control.performance.messages.endTimeFuture')); data.end_time = localInputFromTimestamp(now); return data }
  if (start_time > now) { (device === 'loadavg' ? loadavg : device === 'cpu' ? cpu : device === 'memory' ? memory : device === 'disk_io' ? disk_io : device === 'network' ? network : accelerator).value.start_time = localInputFromTimestamp(end_time - 24 * 3600000); message.showWarning(null, t('node.control.performance.messages.startTimeFuture')); data.start_time = localInputFromTimestamp(end_time - 24 * 3600000); return data }
  if (start_time > end_time) { (device === 'loadavg' ? loadavg : device === 'cpu' ? cpu : device === 'memory' ? memory : device === 'disk_io' ? disk_io : device === 'network' ? network : accelerator).value.start_time = localInputFromTimestamp(end_time - 3600000); message.showWarning(null, t('node.control.performance.messages.startAfterEnd')); data.start_time = localInputFromTimestamp(end_time - 3600000); return data }
  if (end_time < start_time) { (device === 'loadavg' ? loadavg : device === 'cpu' ? cpu : device === 'memory' ? memory : device === 'disk_io' ? disk_io : device === 'network' ? network : accelerator).value.end_time = localInputFromTimestamp(start_time + 3600000); message.showWarning(null, t('node.control.performance.messages.endBeforeStart')); data.end_time = localInputFromTimestamp(start_time + 3600000); return data }
  if (end_time - start_time < 3600000) { message.showWarning(null, t('node.control.performance.messages.timeRangeTooClose', { device: t(`node.control.performance.titles.${device === 'disk_io' ? 'diskIo' : device}`) })); return data }
  return data
}

function strDateToTimestamp(str?: string): number { return new Date(str || '').getTime() }

const activePreset = ref<'1h' | '6h' | '24h' | '7d' | null>('24h')
const refreshing = ref(false)

const TIME_PRESETS: ReadonlyArray<{ id: '1h' | '6h' | '24h' | '7d'; hours: number; labelKey: string }> = [
  { id: '1h', hours: 1, labelKey: 'node.control.performance.presets.last1h' },
  { id: '6h', hours: 6, labelKey: 'node.control.performance.presets.last6h' },
  { id: '24h', hours: 24, labelKey: 'node.control.performance.presets.last24h' },
  { id: '7d', hours: 24 * 7, labelKey: 'node.control.performance.presets.last7d' },
]

function applyPreset(presetId: '1h' | '6h' | '24h' | '7d') {
  const preset = TIME_PRESETS.find((item) => item.id === presetId)
  if (!preset) return
  activePreset.value = presetId
  refreshing.value = true
  const now = Date.now()
  const startLocal = localInputFromTimestamp(now - preset.hours * 3600000)
  const endLocal = localInputFromTimestamp(now)
  const startApi = format.browserDateTimeToApi(startLocal) || startLocal
  const endApi = format.browserDateTimeToApi(endLocal) || endLocal
  void queryPerformanceRecords({ device: '_all', start_time: startApi, end_time: endApi })
}

function refreshAll() {
  if (activePreset.value) {
    applyPreset(activePreset.value)
    return
  }
  void queryPerformanceRecords({ device: '_all' })
}

onMounted(() => {
  void queryPerformanceRecords({ device: '_all' })
})

watch(() => props.node_uuid, (nextUuid, prevUuid) => {
  if (nextUuid && nextUuid !== prevUuid) {
    void queryPerformanceRecords({ device: '_all' })
  }
})
// 图表封装自带 ResizeObserver：面板从 KeepAlive 缓存重新显示时容器尺寸变化
// 会触发自动重排；WS 订阅在停用期间也保持，因此这里不需要额外的激活刷新。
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
        </v-btn-toggle>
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

    <div class="perf-grid">
      <!-- 平均负载（全宽） -->
      <section class="perf-card perf-card--wide">
        <header class="perf-card__header">
          <div class="perf-card__title">
            <v-icon icon="mdi-gauge" size="18" class="perf-card__title-icon" />
            <span>{{ $t('node.control.performance.titles.loadavg') }}</span>
          </div>
          <div class="perf-range">
            <input
              ref="loadavg_start_time"
              class="perf-range__input"
              type="datetime-local"
              v-model="loadavg.start_time"
              @change="activePreset = null; change_time('loadavg')"
            >
            <span class="perf-range__sep">{{ $t('node.control.performance.rangeConnector') }}</span>
            <input
              ref="loadavg_end_time"
              class="perf-range__input"
              type="datetime-local"
              v-model="loadavg.end_time"
              @change="activePreset = null; change_time('loadavg')"
            >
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
          <div class="perf-range">
            <input
              ref="cpu_start_time"
              class="perf-range__input"
              type="datetime-local"
              v-model="cpu.start_time"
              @change="activePreset = null; change_time('cpu')"
            >
            <span class="perf-range__sep">{{ $t('node.control.performance.rangeConnector') }}</span>
            <input
              ref="cpu_end_time"
              class="perf-range__input"
              type="datetime-local"
              v-model="cpu.end_time"
              @change="activePreset = null; change_time('cpu')"
            >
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
          <div class="perf-range">
            <input
              ref="memory_start_time"
              class="perf-range__input"
              type="datetime-local"
              v-model="memory.start_time"
              @change="activePreset = null; change_time('memory')"
            >
            <span class="perf-range__sep">{{ $t('node.control.performance.rangeConnector') }}</span>
            <input
              ref="memory_end_time"
              class="perf-range__input"
              type="datetime-local"
              v-model="memory.end_time"
              @change="activePreset = null; change_time('memory')"
            >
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
          <div class="perf-range">
            <input
              ref="disk_io_start_time"
              class="perf-range__input"
              type="datetime-local"
              v-model="disk_io.start_time"
              @change="activePreset = null; change_time('disk_io')"
            >
            <span class="perf-range__sep">{{ $t('node.control.performance.rangeConnector') }}</span>
            <input
              ref="disk_io_end_time"
              class="perf-range__input"
              type="datetime-local"
              v-model="disk_io.end_time"
              @change="activePreset = null; change_time('disk_io')"
            >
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
            <v-menu :close-on-content-click="false">
              <template #activator="{ props: menuProps }">
                <v-btn
                  v-bind="menuProps"
                  variant="tonal"
                  color="primary"
                  size="x-small"
                  append-icon="mdi-chevron-down"
                  class="perf-card__nic-btn"
                >
                  {{ select_network_port }}
                </v-btn>
              </template>
              <v-sheet class="pa-3" rounded="lg" elevation="4" width="240">
                <v-select
                  density="compact"
                  variant="outlined"
                  hide-details
                  :label="$t('node.control.performance.fields.networkPort')"
                  :items="network_port_list"
                  v-model="select_network_port"
                />
              </v-sheet>
            </v-menu>
          </div>
          <div class="perf-range">
            <input
              ref="network_start_time"
              class="perf-range__input"
              type="datetime-local"
              v-model="network.start_time"
              @change="activePreset = null; change_time('network')"
            >
            <span class="perf-range__sep">{{ $t('node.control.performance.rangeConnector') }}</span>
            <input
              ref="network_end_time"
              class="perf-range__input"
              type="datetime-local"
              v-model="network.end_time"
              @change="activePreset = null; change_time('network')"
            >
          </div>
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
          <div class="perf-range">
            <input
              ref="accelerator_start_time"
              class="perf-range__input"
              type="datetime-local"
              v-model="accelerator.start_time"
              @change="activePreset = null; change_time('accelerator')"
            >
            <span class="perf-range__sep">{{ $t('node.control.performance.rangeConnector') }}</span>
            <input
              ref="accelerator_end_time"
              class="perf-range__input"
              type="datetime-local"
              v-model="accelerator.end_time"
              @change="activePreset = null; change_time('accelerator')"
            >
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

.perf-card__nic-btn {
  margin-inline-start: 2px;
  font-size: 11px;
  letter-spacing: 0;
  text-transform: none;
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

@media (max-width: 1240px) {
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
