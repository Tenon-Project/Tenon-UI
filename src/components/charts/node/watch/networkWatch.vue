<template>
  <div class="chart-container">
    <EChart :option="option" :fill="true" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import EChart from '@/shared/charts/EChart.vue'
import { buildLineOption, type ChartSeriesInput } from '@/shared/charts/echarts'
import { trimWindow } from '@/shared/charts/series'
import format from '@/scripts/utils/format'

/** 网络接口实时统计。 */
interface NetworkInterfaceUsage {
  /** 累计发送字节数。 */
  bytes_sent?: number
  /** 累计接收字节数。 */
  bytes_recv?: number
}

/**
 * 网络实时吞吐图表。
 *
 * 上行为发送、下行为接收，两条面积叠加并按字节自适应显示。
 */
const props = defineProps<{
  /** 网卡统计：`_all` 为全部网卡汇总。 */
  usage_data: Record<string, NetworkInterfaceUsage>
  /** 采样时间标签。 */
  update_time: string
}>()

const { t } = useI18n()

/** 滚动窗口内保留的最大点数。 */
const MAX_POINTS = 30

const labels = ref<string[]>([])
const seriesList = ref<ChartSeriesInput[]>([
  { label: t('node.control.performance.labels.send'), data: [], area: true, smooth: true, pointRadius: 0 },
  { label: t('node.control.performance.labels.receive'), data: [], area: true, smooth: true, pointRadius: 0 },
])

/** 序列索引到取数函数的映射（0=发送，1=接收）。 */
const SERIES_READERS = [
  (usage: NetworkInterfaceUsage | undefined) => usage?.bytes_sent ?? 0,
  (usage: NetworkInterfaceUsage | undefined) => usage?.bytes_recv ?? 0,
] as const

/** 追加一个采样点并裁剪窗口。 */
function appendSample(): void {
  const aggregated = props.usage_data?.['_all']
  const nextLabels = [...labels.value, props.update_time]
  const nextSeries = seriesList.value.map((item, index) => ({
    ...item,
    data: [...item.data, SERIES_READERS[index](aggregated)],
  }))
  const trimmed = trimWindow(nextLabels, nextSeries, MAX_POINTS)
  labels.value = trimmed.labels
  seriesList.value = trimmed.series
}

watch(() => props.update_time, () => {
  appendSample()
})

/** 图表 option。 */
const option = computed(() =>
  buildLineOption({
    labels: labels.value,
    series: seriesList.value,
    min: 0,
    showLegend: true,
    areaTopAlpha: 0.2,
    areaBottomAlpha: 0.02,
    tooltipFormatter: (value, label) => `${label}: ${format.formatBytes(value)}`,
    valueFormatter: value => format.formatBytes(value),
  }),
)
</script>

<style scoped>
.chart-container {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}
</style>
