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

/**
 * 磁盘 IO 实时速率图表。
 *
 * 读取与写入两条面积叠加；滚轮可横向缩放查看窗口内细节。
 */
const props = defineProps<{
  /** 速率对象：`read` 与 `write`。 */
  usage_data: Record<string, number>
  /** 采样时间标签。 */
  update_time: string
}>()

const { t } = useI18n()

/** 滚动窗口内保留的最大点数。 */
const MAX_POINTS = 30

const labels = ref<string[]>([])
const seriesList = ref<ChartSeriesInput[]>([
  { label: t('node.control.performance.labels.write'), data: [], area: true, smooth: true, pointRadius: 0 },
  { label: t('node.control.performance.labels.read'), data: [], area: true, smooth: true, pointRadius: 0 },
])

/** 序列索引到数据字段的映射（0=写入，1=读取）。 */
const SERIES_FIELDS = ['write', 'read'] as const

/** 追加一个采样点并裁剪窗口。 */
function appendSample(): void {
  const nextLabels = [...labels.value, props.update_time]
  const nextSeries = seriesList.value.map((item, index) => ({
    ...item,
    data: [...item.data, props.usage_data?.[SERIES_FIELDS[index]] ?? 0],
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
    enableZoom: true,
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
