<template>
  <div class="heatmap-container">
    <div v-if="!data.matrix || data.matrix.length === 0" class="no-data text-center py-4">
      <v-icon size="28" color="grey">mdi-chart-box-outline</v-icon>
      <div class="text-caption mt-1" style="color: rgba(255,255,255,0.4)">{{ $t('screen.charts.empty.noData') }}</div>
    </div>
    <div v-else class="heatmap-grid">
      <div class="heatmap-header">
        <div class="heatmap-corner"></div>
        <div v-for="h in data.hours" :key="h" class="heatmap-hour-label">{{ h }}</div>
      </div>
      <div v-for="(row, dayIdx) in data.matrix" :key="dayIdx" class="heatmap-row">
        <div class="heatmap-day-label">{{ data.days[dayIdx] }}</div>
        <div
          v-for="(val, hourIdx) in row"
          :key="hourIdx"
          class="heatmap-cell"
          :style="{backgroundColor: cellColor(val)}"
          :title="$t('screen.charts.heatmap.operations', {count: val})"
        ></div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps({
  data: {
    type: Object,
    default: () => ({days: [], hours: [], matrix: []})
  }
})

const cellColor = (val: number) => {
  if (val === 0) return 'rgba(255, 255, 255, 0.03)'
  if (val <= 2) return 'rgba(0, 229, 255, 0.15)'
  if (val <= 5) return 'rgba(0, 229, 255, 0.3)'
  if (val <= 10) return 'rgba(0, 229, 255, 0.5)'
  if (val <= 20) return 'rgba(0, 229, 255, 0.7)'
  return 'rgba(0, 229, 255, 0.9)'
}
</script>

<style scoped>
.heatmap-container {
  width: 100%;
  overflow: hidden;
}
.heatmap-grid {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.heatmap-header {
  display: flex;
  gap: 1px;
}
.heatmap-corner {
  width: 28px;
  flex-shrink: 0;
}
.heatmap-hour-label {
  flex: 1;
  text-align: center;
  font-size: 8px;
  color: rgba(255, 255, 255, 0.4);
  line-height: 1;
}
.heatmap-row {
  display: flex;
  gap: 1px;
  align-items: center;
}
.heatmap-day-label {
  width: 28px;
  flex-shrink: 0;
  font-size: 9px;
  color: rgba(255, 255, 255, 0.5);
  text-align: right;
  padding-right: 3px;
}
.heatmap-cell {
  flex: 1;
  height: 14px;
  border-radius: 2px;
  cursor: pointer;
  transition: transform 0.1s;
}
.heatmap-cell:hover {
  transform: scale(1.3);
  z-index: 1;
}
.no-data { color: rgba(255, 255, 255, 0.4); }
</style>
