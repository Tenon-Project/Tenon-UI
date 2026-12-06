<template>
  <ScreenRankBar :data="data" color="rgba(255, 206, 86, 1)" unit="%" />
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
 * 大屏平均负载排行。
 *
 * 负载已按处理器数归一化为百分比，但同一时刻的极值不固定为 100，
 * 因此不锁定轴上限，让条长差异更明显。
 */
defineProps<{
  /** 排行数据。 */
  data: MetricItem[]
}>()
</script>
