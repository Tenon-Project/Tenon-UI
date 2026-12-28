<script setup lang="ts">
// @ts-nocheck
import { computed } from 'vue'
import format from "@/scripts/utils/format"
import { acceleratorMemoryPercent, ACCELERATOR_PLACEHOLDER } from '@/shared/utils/acceleratorDisplay'

const props = defineProps<{
  status_data: any
  base_info: any
}>()

const main_disk_status = computed(() => get_main_disk_status())

/** 少量核心保持紧凑，多核心最多四列；窄视口由网格自动减少列数。 */
const cpu_core_grid_width = computed(() => {
  const columns = Math.max(1, Math.min(4, Object.keys(props.status_data?.cpu_core || {}).length))
  return `min(${columns * 118 + (columns - 1) * 6 + 35}px, calc(100vw - 24px))`
})

/** 格式化单核 CPU 标签，兼容数字索引键与旧版 ``CPU N`` 键。 */
function cpu_core_label(cpu_index: string | number): string {
  const raw = String(cpu_index).trim()
  return /^CPU\s/i.test(raw) ? raw : `CPU ${raw}`
}

function usage_color(usage: number): string {
  if (usage < 30) return 'green'
  if (usage < 70) return 'secondary'
  return 'red'
}

function get_main_disk_status() {
  const disk_space = props.status_data?.disk_space || []
  for (const i in disk_space) {
    if (disk_space[i].mount_point === "/" || disk_space[i].mount_point === "C:\\") {
      return disk_space[i]
    }
  }
  return disk_space[0]
}

const accelerators = computed<any[]>(() => {
  const list = props.status_data?.accelerators
  return Array.isArray(list) ? list : []
})

/** 设备的稳定键，用于列表渲染与图表分线，避免同型号设备互相覆盖。 */
function accelerator_key(item: any, index: number): string {
  if (item?.uuid) return String(item.uuid)
  if (item?.index !== undefined && item?.index !== null) return `${item.vendor || ''}-${item.index}`
  return String(item?.name || index)
}

/**
 * 整体加速器使用率。
 *
 * 有多台设备时取已上报读数的平均，避免主圆环只反映第一台、掩盖其余设备的
 * 负载；单台时行为与原先一致。
 *
 * 返回 `null` 表示「设备已枚举但没有任何一台上报利用率」（例如非 root 读不到
 * debugfs 的 NPU），调用方展示占位符而不是 0，避免把「未采集到」显示成
 * 「空载 0%」。
 */
const accelerator_usage = computed<number | null>(() => {
  const reported = accelerators.value
    .map((item: any) => item?.usage)
    .filter((value: any) => typeof value === 'number' && Number.isFinite(value))
  if (!reported.length) return null
  return Math.round((reported.reduce((sum: number, value: number) => sum + value, 0) / reported.length) * 100) / 100
})

/** 单卡利用率的可读文案；未上报读数时返回占位符而不是 0。 */
function accelerator_usage_text(item: any): string {
  const value = item?.usage
  if (typeof value !== 'number' || !Number.isFinite(value)) return ACCELERATOR_PLACEHOLDER
  return `${value}%`
}

const has_multiple_accelerators = computed(() => accelerators.value.length > 1)

/**
 * 负载百分比。
 *
 * loadavg 是「就绪队列平均长度」，满载时约等于核数，但**可以超过核数**
 * （排队任务变多时继续增长）。原实现直接除核数再乘 100 会算出 300% 之类
 * 的数值，既画出越界圆环又误判成告警红色。这里封顶 100%，把真实负载值
 * 留在 tooltip 里展示。
 */
const load_percent = computed<number>(() => {
  const oneMinute = props.status_data?.loadavg?.one_minute
  const cores = props.base_info?.node_system_info?.processor_count
  if (typeof oneMinute !== 'number' || !Number.isFinite(oneMinute)) return 0
  if (typeof cores !== 'number' || cores <= 0) return 0
  const percent = (oneMinute / cores) * 100
  return Math.max(0, Math.min(100, Math.round(percent * 10) / 10))
})
</script>

<template>
  <div class="node-status">
    <div class="status-container" v-if="base_info.node_online">
      <div class="cpu" v-if="status_data?.cpu_core">
        <v-tooltip
          location="top"
          :width="cpu_core_grid_width"
          :max-width="540"
          :max-height="320"
          :close-delay="180"
          interactive
          :content-props="{ class: 'cpu-core-tooltip-content' }">
          <div class="cpu-core-scroll" tabindex="0">
            <div class="cpu-core-grid">
              <v-chip v-for="(value, cpu_index) in status_data.cpu_core" :key="cpu_index"
                class="cpu-core-chip" size="small" :color="usage_color(value)">
                {{ cpu_core_label(cpu_index) }} : {{ value }}%
              </v-chip>
            </div>
          </div>
          <template v-slot:activator="{ props }">
            <v-progress-circular
              v-bind="props"
              tabindex="0"
              :aria-label="$t('node.control.status.cpuUsage')"
              :model-value="status_data.cpu_usage"
              :rotate="360"
              :size="68"
              :width="9"
              :color="usage_color(status_data.cpu_usage)">
              <template v-slot:default>
                {{ status_data.cpu_usage }} %
              </template>
            </v-progress-circular>
          </template>
        </v-tooltip>
        <div class="chart-subtitle">{{ $t('node.control.status.cpuUsage') }}</div>
      </div>
      <div class="memory" v-if="status_data?.memory">
        <v-tooltip location="top">
          <p>{{ $t('node.control.status.total') }}：{{ format.formatBytes(base_info.node_system_info.memory_total) }}</p>
          <p>{{ $t('node.control.status.used') }}：{{ format.formatBytes(status_data.memory) }}</p>
          <p>{{ $t('node.control.status.available') }}：{{ format.formatBytes(base_info.node_system_info.memory_total - status_data.memory) }}</p>
          <v-divider/>
          <p>{{ $t('node.control.status.swapUsed') }}：{{ format.formatBytes(status_data.swap) }}</p>
          <template v-slot:activator="{ props }">
            <v-progress-circular
              v-bind="props"
              :model-value="status_data.memory_used"
              :rotate="360"
              :size="68"
              :width="9"
              :color="usage_color(status_data.memory_used)">
              <template v-slot:default>
                {{ status_data.memory_used }} %
              </template>
            </v-progress-circular>
          </template>
        </v-tooltip>
        <div class="chart-subtitle">{{ $t('node.control.status.memoryUsage') }}</div>
      </div>
      <div class="loadavg" v-if="status_data?.loadavg">
        <v-tooltip location="top">
          <p>{{ $t('node.control.status.load1') }}：{{ status_data.loadavg.one_minute }}</p>
          <p>{{ $t('node.control.status.load5') }}：{{ status_data.loadavg.five_minute }}</p>
          <p>{{ $t('node.control.status.load15') }}：{{ status_data.loadavg.fifteen_minute }}</p>
          <template v-slot:activator="{ props }">
            <v-progress-circular
              v-bind="props"
              :model-value="load_percent"
              :rotate="360"
              :size="68"
              :width="9"
              :color="usage_color(load_percent)">
              <template v-slot:default>
                {{ format.formatPercentage(load_percent) }} %
              </template>
            </v-progress-circular>
          </template>
        </v-tooltip>
        <div class="chart-subtitle">{{ $t('node.control.status.load') }}</div>
      </div>
      <div class="main_disk" v-if="main_disk_status">
        <v-tooltip location="top">
          <p>{{ $t('node.control.status.total') }}：{{ format.formatBytes(main_disk_status.total) }}</p>
          <p>{{ $t('node.control.status.used') }}：{{ format.formatBytes(main_disk_status.used) }}</p>
          <p>{{ $t('node.control.status.available') }}：{{ format.formatBytes(main_disk_status.total - main_disk_status.used) }}</p>
          <p>{{ $t('node.control.status.fileSystem') }}：{{ main_disk_status.fs_type || '--' }}</p>
          <template v-slot:activator="{ props }">
            <v-progress-circular
              v-bind="props"
              :model-value="format.formatPercentage((main_disk_status.used / main_disk_status.total) * 100)"
              :rotate="360"
              :size="68"
              :width="9"
              :color="usage_color(format.formatPercentage((main_disk_status.used / main_disk_status.total) * 100))">
              <template v-slot:default>
                {{ format.formatPercentage((main_disk_status.used / main_disk_status.total) * 100) }} %
              </template>
            </v-progress-circular>
          </template>
        </v-tooltip>
        <div class="chart-subtitle">{{ $t('node.control.status.rootUsage') }}</div>
      </div>
      <div class="accelerator" v-if="accelerators.length > 0">
        <v-tooltip location="top">
          <template v-for="(item, index) in accelerators" :key="accelerator_key(item, index)">
            <p>{{ item.name }}：{{ accelerator_usage_text(item) }}</p>
            <p v-if="item.memory">{{ $t('node.control.status.acceleratorMemory') }}：{{ acceleratorMemoryPercent(item.memory) == null ? ACCELERATOR_PLACEHOLDER : acceleratorMemoryPercent(item.memory) + '%' }}</p>
          </template>
          <template v-slot:activator="{ props }">
            <v-progress-circular
              v-bind="props"
              :model-value="accelerator_usage ?? 0"
              :aria-label="accelerator_usage == null ? $t('node.control.status.acceleratorNoReading') : undefined"
              :rotate="360"
              :size="68"
              :width="9"
              :color="accelerator_usage == null ? 'grey' : usage_color(accelerator_usage)">
              <template v-slot:default>
                {{ accelerator_usage == null ? ACCELERATOR_PLACEHOLDER : accelerator_usage + ' %' }}
              </template>
            </v-progress-circular>
          </template>
        </v-tooltip>
        <div class="chart-subtitle">{{ has_multiple_accelerators ? $t('node.control.status.acceleratorAverage') : $t('node.control.status.accelerator') }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.node-status {
  position: relative;
  min-height: 100px;
}

.status-container {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-around;
  gap: 10px 8px;

  > div {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    padding: 0;
  }

  .chart-subtitle {
    display: flex;
    justify-content: center;
    margin-top: 6px;
    color: rgba(var(--v-theme-on-surface), 0.72);
    font-size: 12px;
    font-weight: 650;
    line-height: 1.25;
    text-align: center;
  }

}

.status-container :deep(.v-progress-circular) {
  filter: drop-shadow(0 6px 12px rgba(16, 24, 40, 0.08));
}

/* Tooltip 内容由 Vuetify Teleport 到 body；仅作用于 CPU 核心浮层。 */
:global(.v-tooltip > .cpu-core-tooltip-content) {
  padding: 8px 10px;
}

/* 滚动区独立于定位层：否则 Vuetify 会将浮层自身当成滚动边界，
   在狭窄窗口错误地计算出零尺寸。 */
.cpu-core-scroll {
  max-block-size: min(288px, calc(100dvh - 64px));
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

.cpu-core-grid {
  display: grid;
  inline-size: 100%;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 116px), 1fr));
  gap: 6px;
}

.cpu-core-chip {
  inline-size: 100%;
  min-inline-size: 0;
  justify-content: center;
  font-variant-numeric: tabular-nums;
}

@media screen and (max-width: 640px) {
  .status-container {
    gap: 16px 8px;
  }
}
</style>
