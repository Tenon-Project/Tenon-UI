<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'

export default defineComponent({
  name: 'ClusterConsistency',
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
    variantCount(list) {
      return Array.isArray(list) ? list.length : 0
    },
    groupIcon(item, index) {
      const name = String(item?.group_name || '')
      if (name.includes('数据库')) return 'mdi-database-outline'
      if (name.includes('边缘')) return 'mdi-vector-triangle'
      if (name.includes('测试')) return 'mdi-flask-outline'
      return index === 0 ? 'mdi-server-outline' : 'mdi-server-network'
    },
    consistencyTone(item) {
      const count = Array.isArray(item?.outliers) ? item.outliers.length : 0
      if (count === 0) return 'success'
      return count === 1 ? 'error' : 'warning'
    },
  },
})
</script>

<template>
  <div class="cluster-consistency dashboard-module-body">
    <div class="dashboard-module-kpis" style="--dashboard-kpi-columns: 2">
      <div class="dashboard-module-kpi dashboard-module-kpi--primary">
        <span class="dashboard-module-kpi__label">集群</span>
        <strong class="dashboard-module-kpi__value">{{ summary.group_count || 0 }}</strong>
      </div>
      <div class="dashboard-module-kpi" :class="summary.groups_with_outliers ? 'dashboard-module-kpi--error' : 'dashboard-module-kpi--success'">
        <span class="dashboard-module-kpi__label">存在异常</span>
        <strong class="dashboard-module-kpi__value">{{ summary.groups_with_outliers || 0 }}</strong>
      </div>
    </div>

    <div v-if="items.length" class="cluster-consistency__list">
      <div v-for="(item, index) in items" :key="item.group_id" class="cluster-consistency__row">
        <span class="cluster-consistency__group-icon">
          <v-icon :icon="groupIcon(item, index)" size="30" />
        </span>
        <strong :title="item.group_name">{{ item.group_name }}</strong>
        <span
          class="cluster-consistency__state"
          :class="`cluster-consistency__state--${consistencyTone(item)}`"
        >
          <v-icon :icon="item.outliers?.length ? 'mdi-alert-outline' : 'mdi-check-circle-outline'" size="22" />
          {{ item.outliers?.length ? `${item.outliers.length} 个异常节点` : '一致' }}
        </span>
        <span class="cluster-consistency__variants">
          OS {{ variantCount(item.os_variants) }} ·
          内核 {{ variantCount(item.kernel_variants) }} ·
          架构 {{ variantCount(item.arch_variants) }}
        </span>
      </div>
    </div>
    <div v-else class="dashboard-module-empty">暂无一致性数据</div>
  </div>
</template>

<style scoped>
.cluster-consistency {
  gap: 8px;
  padding: 12px 14px;
}

.cluster-consistency .dashboard-module-kpis {
  flex: 0 0 auto;
  padding-bottom: 10px;
}

.cluster-consistency__list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

.cluster-consistency__row {
  display: grid;
  grid-template-columns: 28px minmax(80px, 1.1fr) auto minmax(0, 1.2fr);
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 46px;
  padding: 6px 8px;
  border-radius: 6px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
  font-size: 13px;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.cluster-consistency__row:hover {
  background: rgba(var(--v-theme-surface-variant), 0.18);
}

.cluster-consistency__row:last-child {
  border-bottom: 0;
}

.cluster-consistency__group-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: rgb(var(--v-theme-primary));
}

.cluster-consistency__group-icon :deep(i) {
  font-size: 20px !important;
}

.cluster-consistency__state {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}

.cluster-consistency__state :deep(i) {
  font-size: 15px !important;
}

.cluster-consistency__state--success {
  color: rgb(var(--v-theme-success));
  background: rgba(var(--v-theme-success), 0.1);
}

.cluster-consistency__state--warning {
  color: rgb(var(--v-theme-warning));
  background: rgba(var(--v-theme-warning), 0.12);
}

.cluster-consistency__state--error {
  color: rgb(var(--v-theme-error));
  background: rgba(var(--v-theme-error), 0.1);
}

.cluster-consistency__row > strong,
.cluster-consistency__variants {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cluster-consistency__row > strong {
  font-weight: 600;
}

.cluster-consistency__variants {
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 11.5px;
  text-align: right;
}
</style>
