<template>
  <div class="chart-container">
    <EChart
      :option="option"
      :fill="true"
      :empty="isEmpty"
      :empty-text="$t('screen.charts.empty.noData')"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import EChart from '@/shared/charts/EChart.vue'
import { buildBarOption } from '@/shared/charts/echarts'
import { SCREEN_AXIS_LABEL_COLOR } from '@/shared/charts/palette'

/** 分类计数项。 */
interface DistributionItem {
  /** 集群名。 */
  name: string
  /** 该集群的节点数。 */
  count: number
}

/**
 * 大屏集群节点分布横向条形图。
 *
 * 集群名较长，横向条形让类目标签无需旋转；各集群用不同颜色区分。
 */
const props = withDefaults(
  defineProps<{
    /** 分布数据。 */
    data?: DistributionItem[]
  }>(),
  {
    data: () => [],
  },
)

const { t } = useI18n()

/** 分类配色。 */
const COLORS = [
  'rgba(0, 229, 255, 1)',
  'rgba(255, 99, 132, 1)',
  'rgba(255, 206, 86, 1)',
  'rgba(75, 192, 192, 1)',
  'rgba(153, 102, 255, 1)',
  'rgba(255, 159, 64, 1)',
  'rgba(199, 199, 199, 1)',
  'rgba(83, 102, 255, 1)',
  'rgba(255, 99, 255, 1)',
  'rgba(99, 255, 132, 1)',
]

/** 是否为空数据。 */
const isEmpty = computed(() => props.data.length === 0)

/** 图表 option。 */
const option = computed(() => {
  // 按节点数降序，反转后最大值位于顶部。
  const ordered = [...props.data]
    .filter(item => Number.isFinite(Number(item.count)))
    .sort((left, right) => Number(right.count) - Number(left.count))
    .reverse()

  const base = buildBarOption(
    {
      labels: ordered.map(item => item.name),
      series: [{ label: '', data: ordered.map(item => Number(item.count)), color: COLORS[0] }],
      min: 0,
      showLegend: false,
      showSplitLine: true,
      padding: { top: 4, right: 20, bottom: 4, left: 4 },
    },
    true,
    true,
  )

  // 每个类目使用独立颜色，需要逐项设置 itemStyle。
  const series = base.series as Record<string, unknown>[]
  const colored = series.map(item => ({
    ...item,
    data: ordered.map((entry, index) => ({
      value: Number(entry.count),
      itemStyle: { color: COLORS[index % COLORS.length], borderRadius: [0, 4, 4, 0] },
    })),
  }))

  return {
    ...base,
    aria: { enabled: true },
    tooltip: {
      ...(base.tooltip as Record<string, unknown>),
      formatter: (params: unknown) => {
        const items = Array.isArray(params) ? params : [params]
        const first = items[0] as { name?: string; value?: unknown } | undefined
        const numeric = Number((first?.value as { value?: number })?.value ?? first?.value ?? 0)
        return `${String(first?.name ?? '')}<br/>${t('screen.charts.tooltip.nodes', { count: numeric })}`
      },
    },
    // 横向条形：类目在 y 轴，数量在 x 轴。浅色标签要加在类目轴上，
    // 整数刻度要加在数值轴上，否则节点名会沿用默认深灰色。
    yAxis: {
      ...(base.yAxis as Record<string, unknown>),
      axisLabel: {
        ...((base.yAxis as { axisLabel?: Record<string, unknown> }).axisLabel ?? {}),
        color: SCREEN_AXIS_LABEL_COLOR,
      },
    },
    xAxis: {
      ...(base.xAxis as Record<string, unknown>),
      axisLabel: {
        ...((base.xAxis as { axisLabel?: Record<string, unknown> }).axisLabel ?? {}),
        color: SCREEN_AXIS_LABEL_COLOR,
        minInterval: 1,
      },
    },
    series: colored,
  }
})
</script>

<style scoped>
.chart-container {
  position: relative;
  width: 100%;
  height: 100%;
  flex: 1;
  min-height: 0;
}
</style>
