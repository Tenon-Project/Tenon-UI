<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  variant?: 'table' | 'table-rows' | 'cards' | 'node-cards' | 'detail' | 'metrics' | 'list' | 'docs-layout' | 'health-score' | 'chart'
  rows?: number
  columns?: number
  columnWidths?: string[]
  selectable?: boolean
  height?: string
  ariaLabel?: string
}>(), {
  variant: 'table',
  rows: 5,
  columns: 4,
  selectable: false,
  height: '',
  ariaLabel: '',
})

const effectiveColumnCount = computed(() => {
  if (props.columnWidths && props.columnWidths.length > 0) {
    return props.columnWidths.length
  }
  return Math.max(1, props.columns)
})

const tableGridStyle = computed(() => {
  if (props.columnWidths && props.columnWidths.length > 0) {
    return {
      gridTemplateColumns: props.columnWidths.join(' '),
    }
  }
  const cols: string[] = []
  if (props.selectable) {
    cols.push('36px')
  }
  const dataCols = Math.max(1, props.columns - (props.selectable ? 1 : 0))
  for (let i = 0; i < dataCols; i++) {
    cols.push(i === 0 ? 'minmax(140px, 1.6fr)' : 'minmax(84px, 1fr)')
  }
  return {
    gridTemplateColumns: cols.join(' '),
  }
})

function cellClass(colIndex: number): string {
  if (props.selectable && colIndex === 1) return 'app-skeleton__checkbox'
  if (colIndex === effectiveColumnCount.value) return 'app-skeleton__line app-skeleton__line--xs'
  if (colIndex === (props.selectable ? 2 : 1)) return 'app-skeleton__line app-skeleton__line--md'
  return 'app-skeleton__line app-skeleton__line--sm'
}
</script>

<template>
  <div
    class="app-skeleton"
    role="status"
    aria-busy="true"
    :aria-label="ariaLabel || $t('common.feedback.loading')"
    data-test="app-skeleton"
  >
    <!-- 仅用于 v-data-table / v-data-table-server 的 #loading 插槽：不重复画表头和外边框 -->
    <template v-if="variant === 'table-rows'">
      <div class="app-skeleton__table-scroll">
        <div
          v-for="row in rows"
          :key="row"
          class="app-skeleton__table-row app-skeleton__table-row--inline"
          :style="tableGridStyle"
        >
          <div
            v-for="col in effectiveColumnCount"
            :key="col"
            class="tenon-skeleton-block"
            :class="cellClass(col)"
          />
        </div>
      </div>
    </template>

    <!-- 节点列表简洁视图专用骨架：与 simpleView.vue 共用 minmax(340px, 1fr) 网格 -->
    <template v-else-if="variant === 'node-cards'">
      <div class="app-skeleton__node-cards">
        <div
          v-for="idx in rows"
          :key="idx"
          class="app-skeleton__node-card"
        >
          <div class="app-skeleton__node-card-head">
            <div class="app-skeleton__node-card-title">
              <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--md" />
              <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--xs" />
            </div>
            <div class="tenon-skeleton-block app-skeleton__pill" />
          </div>
          <div class="app-skeleton__node-card-metrics">
            <div v-for="m in 4" :key="m" class="app-skeleton__node-metric">
              <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--xs" />
              <div class="tenon-skeleton-block app-skeleton__bar" />
            </div>
          </div>
          <div class="app-skeleton__node-card-foot">
            <div class="tenon-skeleton-block app-skeleton__pill" />
            <div class="tenon-skeleton-block app-skeleton__pill" />
          </div>
        </div>
      </div>
    </template>

    <!-- 帮助文档双栏专用骨架（目录 + 正文） -->
    <template v-else-if="variant === 'docs-layout'">
      <div class="app-skeleton__docs">
        <div class="app-skeleton__docs-sidebar">
          <div v-for="idx in 6" :key="idx" class="tenon-skeleton-block app-skeleton__line" :class="idx % 2 === 1 ? 'app-skeleton__line--md' : 'app-skeleton__line--sm'" />
        </div>
        <div class="app-skeleton__docs-body">
          <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--lg" />
          <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--sm" />
          <div class="tenon-skeleton-block app-skeleton__block-tall" />
          <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--full" />
          <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--md" />
        </div>
      </div>
    </template>

    <!-- 仪表盘健康评分专用骨架 -->
    <template v-else-if="variant === 'health-score'">
      <div class="app-skeleton__health">
        <div class="app-skeleton__health-kpis">
          <div v-for="idx in 3" :key="idx" class="app-skeleton__health-kpi">
            <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--xs" />
            <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--lg" />
          </div>
        </div>
        <div class="app-skeleton__health-rows">
          <div v-for="idx in rows" :key="idx" class="app-skeleton__health-row">
            <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--xs" />
            <div class="tenon-skeleton-block app-skeleton__bar" />
          </div>
        </div>
      </div>
    </template>

    <!-- 仪表盘图表专用骨架（保留标题、坐标轴与真实高度） -->
    <template v-else-if="variant === 'chart'">
      <div class="app-skeleton__chart" :style="height ? { minHeight: height } : undefined">
        <div class="app-skeleton__chart-head">
          <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--xs" />
          <div class="tenon-skeleton-block app-skeleton__pill" />
        </div>
        <div class="app-skeleton__chart-canvas">
          <div v-for="idx in 7" :key="idx" class="tenon-skeleton-block app-skeleton__chart-bar" :style="{ height: `${32 + ((idx * 19) % 58)}%` }" />
        </div>
      </div>
    </template>

    <template v-else-if="variant === 'metrics'">
      <div class="app-skeleton__metrics">
        <div
          v-for="idx in columns"
          :key="idx"
          class="app-skeleton__metric-card"
        >
          <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--xs" />
          <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--lg" />
          <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--sm" />
        </div>
      </div>
    </template>

    <template v-else-if="variant === 'cards'">
      <div class="app-skeleton__cards">
        <div
          v-for="idx in rows"
          :key="idx"
          class="app-skeleton__card"
        >
          <div class="app-skeleton__card-head">
            <div class="tenon-skeleton-block app-skeleton__avatar" />
            <div class="app-skeleton__card-meta">
              <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--md" />
              <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--xs" />
            </div>
          </div>
          <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--full" />
          <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--sm" />
        </div>
      </div>
    </template>

    <template v-else-if="variant === 'detail'">
      <div class="app-skeleton__detail">
        <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--md" />
        <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--sm" />
        <div class="tenon-skeleton-block app-skeleton__block-tall" />
        <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--full" />
        <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--md" />
      </div>
    </template>

    <template v-else-if="variant === 'list'">
      <div class="app-skeleton__list">
        <div
          v-for="idx in rows"
          :key="idx"
          class="app-skeleton__list-row"
        >
          <div class="tenon-skeleton-block app-skeleton__dot" />
          <div class="app-skeleton__list-copy">
            <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--md" />
            <div class="tenon-skeleton-block app-skeleton__line app-skeleton__line--sm" />
          </div>
        </div>
      </div>
    </template>

    <!-- 独立整表骨架：严格保持单行多列并支持横向滚动，移动端不折行 -->
    <template v-else>
      <div class="app-skeleton__table">
        <div class="app-skeleton__table-scroll">
          <div class="app-skeleton__table-header" :style="tableGridStyle">
            <div
              v-for="col in effectiveColumnCount"
              :key="col"
              class="tenon-skeleton-block"
              :class="selectable && col === 1 ? 'app-skeleton__checkbox' : 'app-skeleton__line app-skeleton__line--xs'"
            />
          </div>
          <div
            v-for="row in rows"
            :key="row"
            class="app-skeleton__table-row"
            :style="tableGridStyle"
          >
            <div
              v-for="col in effectiveColumnCount"
              :key="col"
              class="tenon-skeleton-block"
              :class="cellClass(col)"
            />
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.app-skeleton {
  width: 100%;
  pointer-events: none;
}

.app-skeleton__line {
  height: 12px;
}

.app-skeleton__line--xs {
  width: 48%;
  height: 10px;
}

.app-skeleton__line--sm {
  width: 68%;
}

.app-skeleton__line--md {
  width: 82%;
  height: 14px;
}

.app-skeleton__line--lg {
  width: 52%;
  height: 22px;
}

.app-skeleton__line--full {
  width: 100%;
}

.app-skeleton__checkbox {
  width: 16px;
  height: 16px;
  border-radius: 4px;
}

.app-skeleton__pill {
  width: 60px;
  height: 22px;
  border-radius: 999px;
  flex-shrink: 0;
}

.app-skeleton__bar {
  width: 100%;
  height: 8px;
  border-radius: 999px;
}

.app-skeleton__node-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 14px;
}

@media (max-width: 760px) {
  .app-skeleton__node-cards {
    grid-template-columns: minmax(0, 1fr);
  }
}

.app-skeleton__node-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 14px;
  border-radius: var(--sm-radius, 10px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  background: rgb(var(--v-theme-surface));
}

.app-skeleton__node-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
}

.app-skeleton__node-card-title {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.app-skeleton__node-card-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 14px;
}

.app-skeleton__node-metric {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.app-skeleton__node-card-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 8px;
  border-top: 1px solid rgba(var(--v-border-color), 0.08);
}

.app-skeleton__docs {
  display: grid;
  grid-template-columns: clamp(220px, 22vw, 280px) minmax(0, 1fr);
  gap: 20px;
  padding: 16px;
  border-radius: var(--sm-radius, 8px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  background: rgb(var(--v-theme-surface));
}

.app-skeleton__docs-sidebar {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-right: 16px;
  border-right: 1px solid rgba(var(--v-border-color), 0.1);
}

.app-skeleton__docs-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

@media (max-width: 820px) {
  .app-skeleton__docs {
    grid-template-columns: minmax(0, 1fr);
  }
  .app-skeleton__docs-sidebar {
    padding-right: 0;
    padding-bottom: 12px;
    border-right: 0;
    border-bottom: 1px solid rgba(var(--v-border-color), 0.1);
  }
}

.app-skeleton__health {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.app-skeleton__health-kpis {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.app-skeleton__health-kpi {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-surface-variant), 0.35);
}

.app-skeleton__health-rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.app-skeleton__health-row {
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
}

.app-skeleton__chart {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 180px;
  padding: 12px;
}

.app-skeleton__chart-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.app-skeleton__chart-canvas {
  flex: 1;
  display: flex;
  align-items: flex-end;
  gap: 10px;
  min-height: 120px;
  padding: 8px 6px 4px;
  border-left: 1px solid rgba(var(--v-border-color), 0.14);
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.app-skeleton__chart-bar {
  flex: 1;
  border-radius: 4px 4px 0 0;
}

.app-skeleton__metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 14px;
}

.app-skeleton__metric-card,
.app-skeleton__card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: var(--sm-radius, 8px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  background: rgb(var(--v-theme-surface));
}

.app-skeleton__cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}

.app-skeleton__card-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.app-skeleton__avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  flex-shrink: 0;
}

.app-skeleton__card-meta {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.app-skeleton__detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
}

.app-skeleton__block-tall {
  width: 100%;
  height: 140px;
}

.app-skeleton__list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.app-skeleton__list-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--sm-radius, 8px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.1));
}

.app-skeleton__dot {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  flex-shrink: 0;
}

.app-skeleton__list-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.app-skeleton__table {
  border-radius: var(--sm-radius, 8px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  background: rgb(var(--v-theme-surface));
  overflow: hidden;
}

.app-skeleton__table-scroll {
  width: 100%;
  overflow-x: auto;
}

.app-skeleton__table-header,
.app-skeleton__table-row {
  display: grid;
  gap: 14px;
  align-items: center;
  padding: 13px 16px;
  min-width: max-content;
}

.app-skeleton__table-header {
  background: rgba(var(--v-theme-surface-variant), 0.45);
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
}

.app-skeleton__table-row + .app-skeleton__table-row {
  border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.08));
}

.app-skeleton__table-row--inline {
  padding: 12px 14px;
}
</style>
