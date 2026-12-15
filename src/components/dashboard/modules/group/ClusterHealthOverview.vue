<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import AppAnimatedNumber from '@/components/common/AppAnimatedNumber.vue'

export default defineComponent({
  name: 'ClusterHealthOverview',
  components: { AppAnimatedNumber },
  props: {
    dashboardLayout: { type: Object, required: true },
    dashboardModule: { type: Object, required: true },
    dashboardData: { type: Object, default: () => ({}) },
  },
  computed: {
    summary() {
      return this.dashboardData?.summary || {}
    },
    items() {
      return Array.isArray(this.dashboardData?.items) ? this.dashboardData.items : []
    },
  },
  methods: {
    clamp(value) {
      return Math.max(0, Math.min(100, Number(value || 0)))
    },
    healthTone(value) {
      const score = Number(value || 0)
      if (score <= 60) return 'error'
      if (score < 80) return 'warning'
      return 'success'
    },
  },
})
</script>

<template>
  <div class="cluster-health dashboard-module-body">
    <div class="dashboard-module-kpis" style="--dashboard-kpi-columns: 3">
      <div class="dashboard-module-kpi dashboard-module-kpi--success">
        <span class="dashboard-module-kpi__label">健康评分</span>
        <strong class="dashboard-module-kpi__value"><AppAnimatedNumber :value="Math.round(summary.overall_health_score || 0)" /></strong>
      </div>
      <div class="dashboard-module-kpi">
        <span class="dashboard-module-kpi__label">节点</span>
        <strong class="dashboard-module-kpi__value"><AppAnimatedNumber :value="summary.total_nodes || 0" /></strong>
      </div>
      <div class="dashboard-module-kpi">
        <span class="dashboard-module-kpi__label">在线</span>
        <strong class="dashboard-module-kpi__value"><AppAnimatedNumber :value="summary.total_online || 0" /></strong>
      </div>
    </div>

    <div v-if="items.length" class="cluster-health__list">
      <div v-for="item in items" :key="item.group_id" class="cluster-health__row">
        <div class="cluster-health__identity">
          <strong :title="item.group_name">{{ item.group_name }}</strong>
          <span>{{ item.online_count }}/{{ item.node_count }}</span>
        </div>
        <div class="cluster-health__measure">
          <span>CPU</span>
          <div class="dashboard-module-progress">
            <span :style="{ '--dashboard-progress': `${clamp(item.avg_cpu)}%`, '--dashboard-progress-color': 'rgb(var(--v-theme-primary))' }" />
          </div>
          <em>{{ Math.round(item.avg_cpu || 0) }}%</em>
        </div>
        <div class="cluster-health__measure">
          <span>内存</span>
          <div class="dashboard-module-progress">
            <span :style="{ '--dashboard-progress': `${clamp(item.avg_memory)}%`, '--dashboard-progress-color': 'rgb(var(--v-theme-warning))' }" />
          </div>
          <em>{{ Math.round(item.avg_memory || 0) }}%</em>
        </div>
        <div class="cluster-health__measure" :class="`cluster-health__measure--${healthTone(item.health_score)}`">
          <span>健康</span>
          <div class="dashboard-module-progress">
            <span :style="{ '--dashboard-progress': `${clamp(item.health_score)}%` }" />
          </div>
          <em>{{ Math.round(item.health_score || 0) }}%</em>
        </div>
      </div>
    </div>
    <div v-else class="dashboard-module-empty">暂无集群数据</div>
  </div>
</template>

<style scoped>
.cluster-health {
  gap: 8px;
}

.cluster-health .dashboard-module-kpis {
  flex: 0 0 auto;
  padding-bottom: 10px;
}

.cluster-health__list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

.cluster-health__row {
  display: grid;
  grid-template-columns: minmax(84px, 1.15fr) repeat(3, minmax(56px, 1fr));
  align-items: center;
  gap: 12px;
  min-width: 0;
  min-height: 54px;
  padding: 6px 8px;
  border-radius: 6px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.cluster-health__row:hover {
  background: rgba(var(--v-theme-surface-variant), 0.18);
}

.cluster-health__row:last-child {
  border-bottom: 0;
}

.cluster-health__identity {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.cluster-health__identity strong {
  overflow: hidden;
  font-size: 13.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cluster-health__identity span {
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-size: 12px;
}

.cluster-health__measure {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: auto 5px;
  align-items: center;
  gap: 4px 6px;
  min-width: 0;
}

.cluster-health__measure .dashboard-module-progress {
  grid-column: 1 / -1;
  width: 100%;
  height: 5px;
  border-radius: 999px;
}

.cluster-health__measure > span {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 11.5px;
}

.cluster-health__measure em {
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  font-style: normal;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.cluster-health__measure:nth-child(2) em {
  color: #2f78ed;
}

.cluster-health__measure:nth-child(2) .dashboard-module-progress span {
  --dashboard-progress-color: #2f78ed !important;
}

.cluster-health__measure:nth-child(3) em {
  color: #f39a08;
}

.cluster-health__measure:nth-child(3) .dashboard-module-progress span {
  --dashboard-progress-color: #f39a08 !important;
}

.cluster-health__measure--success {
  --dashboard-progress-color: #35ad38;
  color: #35ad38;
}

.cluster-health__measure--warning {
  --dashboard-progress-color: #f39a08;
  color: #f39a08;
}

.cluster-health__measure--error {
  --dashboard-progress-color: #f04435;
  color: #f04435;
}

.cluster-health__measure--success em {
  color: #35ad38;
}

.cluster-health__measure--warning em {
  color: #f39a08;
}

.cluster-health__measure--error em {
  color: #f04435;
}

@container (max-width: 340px) {
  .cluster-health__row {
    grid-template-columns: minmax(64px, 1fr) repeat(3, minmax(44px, 0.85fr));
    gap: 6px;
    min-height: 48px;
    padding: 4px 6px;
  }

  .cluster-health__identity strong {
    font-size: 12.5px;
  }

  .cluster-health__identity span,
  .cluster-health__measure > span,
  .cluster-health__measure em {
    font-size: 11px;
  }
}
</style>
