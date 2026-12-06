<template>
  <div class="accelerator-watch">
    <EChart
      v-if="hasData"
      :option="option"
      :fill="true"
    />
    <div v-else class="empty">{{ $t('node.accelerator.noData') }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import EChart from '@/shared/charts/EChart.vue'
import { buildLineOption, type ChartSeriesInput } from '@/shared/charts/echarts'
import { trimWindow } from '@/shared/charts/series'
import { acceleratorSeriesKey } from '@/shared/utils/acceleratorDisplay'

/** 加速器实时用量。 */
interface AcceleratorUsage {
  /** 后端下发的稳定标识。 */
  id?: string
  /** 型号名。 */
  name?: string
  /** 厂商。 */
  vendor?: string
  /** 类型。 */
  type?: string
  /** 物理索引。 */
  index?: number | string
  /** 利用率。 */
  usage?: number | null
}

/**
 * 加速器实时利用率图表。
 *
 * 每张卡一条折线且不填面积：多卡叠加面积会互相遮挡，折线更易分辨。
 * 序列按稳定键匹配，避免同型号多卡互相串线。
 */
const props = defineProps<{
  /** 当前时刻各加速器用量。 */
  usage_data: AcceleratorUsage[]
  /** 采样时间标签。 */
  update_time: string
}>()

const { t } = useI18n()

/** 滚动窗口内保留的最大点数。 */
const MAX_POINTS = 30

const labels = ref<string[]>([])
const seriesList = ref<ChartSeriesInput[]>([])
const knownKeys = ref<string[]>([])

/** 是否已有可展示的数据。 */
const hasData = computed(() => props.usage_data && props.usage_data.length > 0)

/**
 * 生成用于区分数据序列的稳定键。
 *
 * 只用名称会让同型号的多张卡合并成一条线，后续设备的读数永远画不出来。
 *
 * @param item 加速器用量。
 * @returns 稳定键。
 */
function deviceKey(item: AcceleratorUsage): string {
  return acceleratorSeriesKey(item)
}

/**
 * 序列展示名：保持可读文案，与内部键解耦。
 *
 * @param item 加速器用量。
 * @returns 展示名。
 */
function deviceLabel(item: AcceleratorUsage): string {
  return item.name || `${item.vendor || ''} ${item.type || t('node.accelerator.fallbackName')} ${item.index ?? ''}`.trim()
}

/** 为新出现的设备补充序列。 */
function ensureSeries(): void {
  for (const item of props.usage_data || []) {
    const key = deviceKey(item)
    if (!key || knownKeys.value.includes(key)) continue
    knownKeys.value = [...knownKeys.value, key]
    seriesList.value = [
      ...seriesList.value,
      { label: deviceLabel(item), data: [], area: false, smooth: true, lineWidth: 2, pointRadius: 0 },
    ]
  }
}

/** 追加一个采样点并裁剪窗口。 */
function appendSample(): void {
  ensureSeries()
  const nextLabels = [...labels.value, props.update_time]
  const nextSeries = seriesList.value.map((item, index) => {
    const key = knownKeys.value[index]
    const device = (props.usage_data || []).find(entry => deviceKey(entry) === key)
    return { ...item, data: [...item.data, device?.usage ?? null] }
  })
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
    max: 100,
    showLegend: seriesList.value.length > 1,
    tooltipFormatter: (value, label) => `${label}: ${value ?? 0}%`,
    valueFormatter: value => `${value}%`,
  }),
)
</script>

<style scoped>
.accelerator-watch {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: rgba(var(--v-theme-on-surface), 0.62);
}
</style>
