<template>
  <ScreenRankBar :data="data" color="rgba(54, 162, 235, 1)" :max="100" unit="%" />
</template>

<script setup lang="ts">
import ScreenRankBar from '@/components/screen/chart/ScreenRankBar.vue'

/** 大屏排行项。 */
interface MetricItem {
  /** 节点名。 */
  name: string
  /** 指标数值。 */
  data: number
}

/**
 * 大屏内存使用率排行。
 *
 * 与 CPU 排行同一形态，仅配色区分。
 */
defineProps<{
  /** 排行数据。 */
  data: MetricItem[]
}>()
</script>
