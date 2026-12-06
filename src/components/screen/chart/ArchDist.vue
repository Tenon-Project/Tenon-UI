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
import { buildDoughnutOption } from '@/shared/charts/echarts'
import { SCREEN_AXIS_LABEL_COLOR } from '@/shared/charts/palette'

/** 分类计数项。 */
interface DistributionItem {
  /** 分类名。 */
  name: string
  /** 该分类的节点数。 */
  count: number
}

/**
 * 大屏 CPU 架构分布环形图。
 *
 * 分类占比用环形表达，中心留空便于与同排其他卡片保持视觉一致。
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

/** 环形配色。 */
const COLORS = [
  'rgba(0, 229, 255, 0.85)',
  'rgba(255, 99, 132, 0.85)',
  'rgba(255, 206, 86, 0.85)',
  'rgba(75, 192, 192, 0.85)',
  'rgba(153, 102, 255, 0.85)',
]

/** 是否为空数据。 */
const isEmpty = computed(() => props.data.length === 0)

/** 图表 option。 */
const option = computed(() => {
  const base = buildDoughnutOption(
    props.data.map(item => ({ name: item.name, value: Number(item.count) || 0 })),
    {
      showLegend: true,
      legendColor: SCREEN_AXIS_LABEL_COLOR,
      colors: COLORS,
      radius: ['45%', '72%'],
    },
  )
  return {
    ...base,
    tooltip: {
      ...(base.tooltip as Record<string, unknown>),
      formatter: (params: { name?: string; value?: number }) =>
        t('screen.charts.tooltip.nodesWithLabel', {
          label: String(params.name ?? ''),
          count: Number(params.value ?? 0),
        }),
    },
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
