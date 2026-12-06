<template>
  <ScreenRankBar :data="data" color="rgba(255, 99, 132, 1)" :max="100" unit="%" />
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
 * 大屏 CPU 使用率排行。
 *
 * 节点名较长，横向条形保证类目标签可读；固定 0-100% 轴让不同时间点可直接对比。
 */
defineProps<{
  /** 排行数据。 */
  data: MetricItem[]
}>()
</script>
