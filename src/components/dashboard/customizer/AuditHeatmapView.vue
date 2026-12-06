<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import {
  auditHeatmapRange,
  buildHeatmapRows,
  HEATMAP_AXIS_HOURS,
  HEATMAP_LEGEND_OPACITIES,
  heatmapPeakHour,
  heatmapToday,
  nextHeatmapHourLabel,
  resolveHeatmapSummary,
  selectedHeatmapCell,
  type AuditHeatmapSelectPayload,
  type HeatmapTimeRange,
  type MetadataHeatmapCell,
} from './metadataHeatmap'

export default defineComponent({
  name: 'AuditHeatmapView',
  props: {
    summary: {
      type: Object as PropType<Record<string, unknown>>,
      default: () => ({}),
    },
    timeRange: {
      type: [String, Number] as PropType<HeatmapTimeRange>,
      default: '',
    },
  },
  emits: {
    'cell-select': (_payload: AuditHeatmapSelectPayload) => true,
  },
  data() {
    return {
      selectedHeatmapKey: '',
      axisHours: HEATMAP_AXIS_HOURS,
      legendOpacities: HEATMAP_LEGEND_OPACITIES,
    }
  },
  computed: {
    activeSummary(): Record<string, unknown> {
      return resolveHeatmapSummary(this.summary, this.timeRange)
    },
    todayCount(): number {
      return heatmapToday(this.activeSummary)
    },
    peakHour(): string {
      return heatmapPeakHour(this.activeSummary)
    },
    rows() {
      return buildHeatmapRows(this.activeSummary, this.selectedHeatmapKey)
    },
    selectedCell() {
      return selectedHeatmapCell(this.rows)
    },
  },
  watch: {
    timeRange() {
      this.selectedHeatmapKey = ''
    },
  },
  methods: {
    nextHourLabel(hour: string | number): string {
      return nextHeatmapHourLabel(hour)
    },
    selectHeatmapCell(cell: MetadataHeatmapCell) {
      this.selectedHeatmapKey = cell.key
      this.$emit('cell-select', {
        cell,
        ...auditHeatmapRange(this.activeSummary, this.timeRange),
      })
    },
  },
})
</script>

<template>
  <div class="metadata-special metadata-audit-heatmap">
    <div class="dashboard-module-kpis" style="--dashboard-kpi-columns: 2">
      <div class="dashboard-module-kpi metadata-audit-heatmap__total">
        <span class="dashboard-module-kpi__label">今日操作</span>
        <strong class="dashboard-module-kpi__value">{{ todayCount }}</strong>
      </div>
      <div class="dashboard-module-kpi">
        <span class="dashboard-module-kpi__label">活跃时段</span>
        <strong class="dashboard-module-kpi__value metadata-audit-heatmap__peak">{{ peakHour }}</strong>
      </div>
    </div>
    <div v-if="rows.length" class="metadata-audit-heatmap__grid">
      <div v-for="row in rows" :key="row.label" class="metadata-audit-heatmap__row">
        <span>{{ row.label }}</span>
        <button
          v-for="cell in row.cells"
          :key="cell.key"
          class="metadata-audit-heatmap__cell"
          :class="{
            'metadata-audit-heatmap__cell--peak': cell.peak,
            'metadata-audit-heatmap__cell--selected': cell.selected,
          }"
          type="button"
          :style="{ opacity: cell.opacity }"
          :aria-label="`${row.label} ${cell.hour}:00 至 ${nextHourLabel(cell.hour)}:00，共 ${cell.value} 次操作`"
          :title="`${row.label} ${cell.hour}:00 - ${nextHourLabel(cell.hour)}:00，${cell.value} 次操作；点击查看对应审计日志`"
          @click="selectHeatmapCell(cell)"
        >
          <v-tooltip activator="parent" location="top">
            {{ row.label }} {{ cell.hour }}:00 - {{ nextHourLabel(cell.hour) }}:00 · {{ cell.value }} 次操作
          </v-tooltip>
        </button>
      </div>
      <div class="metadata-audit-heatmap__axis">
        <span />
        <b v-for="hour in axisHours" :key="hour">{{ hour }}</b>
      </div>
    </div>
    <div v-else class="dashboard-module-empty">暂无审计数据</div>
    <div
      v-if="selectedCell"
      class="metadata-audit-heatmap__detail"
      aria-live="polite"
    >
      <strong>{{ selectedCell.day }} {{ selectedCell.hour }}:00 - {{ nextHourLabel(selectedCell.hour) }}:00</strong>
      <span>{{ selectedCell.value }} 次操作</span>
    </div>
    <div class="metadata-audit-heatmap__legend">
      <span>低</span>
      <i
        v-for="opacity in legendOpacities"
        :key="opacity"
        :style="{ opacity }"
      />
      <span>高</span>
    </div>
  </div>
</template>

<style scoped>
.metadata-special {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  min-height: 0;
  height: 100%;
}

.metadata-audit-heatmap__peak {
  font-size: 20px;
}

.metadata-audit-heatmap {
  gap: 0;
  --audit-heatmap-color: 8, 128, 118;
}

.metadata-audit-heatmap .dashboard-module-kpis {
  grid-template-columns: 46% 54%;
  flex: 0 0 52px;
  margin-bottom: 16px;
  padding: 0;
  border-bottom: 0;
}

.metadata-audit-heatmap .dashboard-module-kpi__label {
  font-size: 14px;
}

.metadata-audit-heatmap .dashboard-module-kpi__value {
  margin-top: 6px;
  font-size: 28px;
}

.metadata-audit-heatmap .metadata-audit-heatmap__peak {
  font-size: 20px;
}

.metadata-audit-heatmap__total .dashboard-module-kpi__value {
  color: rgb(var(--audit-heatmap-color));
}

.metadata-audit-heatmap__grid {
  display: grid;
  flex: 0 0 auto;
  gap: 2px;
  min-width: 0;
}

.metadata-audit-heatmap__row,
.metadata-audit-heatmap__axis {
  display: grid;
  grid-template-columns: 32px repeat(24, minmax(0, 1fr));
  align-items: center;
  gap: 2px;
}

.metadata-audit-heatmap__row > span {
  color: rgba(var(--v-theme-on-surface), 0.82);
  font-size: 14px;
}

.metadata-audit-heatmap__cell {
  position: relative;
  display: block;
  min-width: 0;
  height: 19px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: rgb(var(--audit-heatmap-color));
  cursor: pointer;
}

.metadata-audit-heatmap__cell:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 1px;
}

.metadata-audit-heatmap__cell.metadata-audit-heatmap__cell--peak {
  background: #08786f;
  opacity: 1 !important;
  box-shadow: inset 0 0 0 2px #ffa600;
}

.metadata-audit-heatmap__cell--selected {
  box-shadow: inset 0 0 0 2px rgb(var(--v-theme-primary)) !important;
}

.metadata-audit-heatmap__axis {
  grid-template-columns: 32px repeat(24, minmax(0, 1fr));
  margin-top: 7px;
}

.metadata-audit-heatmap__axis b {
  width: max-content;
  min-width: 0;
  justify-self: center;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 13px;
  font-weight: 400;
  text-align: center;
}

.metadata-audit-heatmap__axis b:first-of-type {
  grid-column: 2;
  justify-self: start;
  text-align: left;
}

.metadata-audit-heatmap__axis b:nth-of-type(2) {
  grid-column: 8;
}

.metadata-audit-heatmap__axis b:nth-of-type(3) {
  grid-column: 14;
}

.metadata-audit-heatmap__axis b:nth-of-type(4) {
  grid-column: 20;
}

.metadata-audit-heatmap__axis b:last-of-type {
  grid-column: 25;
  justify-self: end;
  text-align: right;
}

.metadata-audit-heatmap__legend {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  margin-top: 8px;
  color: rgba(var(--v-theme-on-surface), 0.78);
  font-size: 14px;
}

.metadata-audit-heatmap__legend i {
  width: 31px;
  height: 14px;
  background: rgb(var(--audit-heatmap-color));
}

.metadata-audit-heatmap__detail {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 31px;
  margin-top: 8px;
  padding: 6px 8px;
  border-top: 1px solid rgba(var(--v-border-color), 0.18);
  color: rgba(var(--v-theme-on-surface), 0.64);
  font-size: 12px;
}

.metadata-audit-heatmap__detail strong {
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.84);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.metadata-audit-heatmap__detail span {
  flex: 0 0 auto;
  color: rgb(var(--audit-heatmap-color));
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}

@container (max-height: 280px) {
  .metadata-audit-heatmap .dashboard-module-kpis {
    flex-basis: 44px;
    margin-bottom: 10px;
  }

  .metadata-audit-heatmap .dashboard-module-kpi__label {
    font-size: 12px;
  }

  .metadata-audit-heatmap .dashboard-module-kpi__value {
    margin-top: 3px;
    font-size: 22px;
  }

  .metadata-audit-heatmap .metadata-audit-heatmap__peak {
    font-size: 17px;
  }

  .metadata-audit-heatmap__row > span {
    font-size: 11px;
    line-height: 1;
  }

  .metadata-audit-heatmap__cell {
    height: 13px;
  }

  .metadata-audit-heatmap__axis {
    margin-top: 3px;
  }

  .metadata-audit-heatmap__axis b {
    font-size: 11px;
    line-height: 1;
  }

  .metadata-audit-heatmap__detail {
    min-height: 25px;
    margin-top: 4px;
    padding: 4px 6px;
    font-size: 11px;
  }

  .metadata-audit-heatmap__legend {
    display: none;
  }
}
</style>
