<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import AppAnimatedNumber from '@/components/common/AppAnimatedNumber.vue'

export default defineComponent({
  name: 'ClusterAvailability',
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
  },
})
</script>

<template>
  <div class="cluster-availability dashboard-module-body">
    <div class="cluster-availability__summary">
      <div class="cluster-availability__overall">
        <span>整体可用性</span>
        <strong><AppAnimatedNumber :value="Number(summary.overall_availability || 0)" :decimals="1" suffix="%" /></strong>
      </div>
      <div class="cluster-availability__counts">
        <div class="cluster-availability__count cluster-availability__count--online">
          <i />
          <span>在线</span>
          <strong><AppAnimatedNumber :value="summary.total_online || 0" /></strong>
        </div>
        <div class="cluster-availability__count cluster-availability__count--offline">
          <i />
          <span>离线</span>
          <strong><AppAnimatedNumber :value="summary.total_offline || 0" /></strong>
        </div>
      </div>
    </div>

    <div v-if="items.length" class="cluster-availability__list">
      <div v-for="item in items" :key="item.group_id" class="cluster-availability__row">
        <div class="cluster-availability__head">
          <strong :title="item.group_name">{{ item.group_name }}</strong>
          <span>{{ item.online_count }}/{{ item.node_count }}</span>
          <em>{{ Number(item.availability || 0).toFixed(1) }}%</em>
        </div>
        <div class="cluster-availability__bar">
          <span :style="{ width: `${clamp(item.availability)}%` }" />
          <i :style="{ width: `${100 - clamp(item.availability)}%` }" />
        </div>
      </div>
    </div>
    <div v-else class="dashboard-module-empty">暂无可用性数据</div>
  </div>
</template>

<style scoped>
.cluster-availability {
  gap: 8px;
}

.cluster-availability__summary {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: minmax(120px, 1fr) minmax(120px, 1fr);
  align-items: center;
  gap: 14px;
  padding: 6px 4px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.1);
}

.cluster-availability__overall {
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.cluster-availability__overall > span {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
}

.cluster-availability__overall > strong {
  margin-top: 4px;
  color: #35ad38;
  font-size: 28px;
  font-weight: 700;
  line-height: 1.05;
}

.cluster-availability__counts {
  display: grid;
  align-content: center;
  gap: 8px;
  padding-left: 16px;
  border-left: 1px solid rgba(var(--v-border-color), 0.18);
}

.cluster-availability__count {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}

.cluster-availability__count > i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.cluster-availability__count > strong {
  font-size: 15px;
  font-weight: 700;
}

.cluster-availability__count--online > i {
  background: #35ad38;
}

.cluster-availability__count--offline > i {
  background: #f04435;
}

.cluster-availability__list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

.cluster-availability__row {
  display: grid;
  gap: 6px;
  padding: 8px 6px;
  border-radius: 6px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.cluster-availability__row:hover {
  background: rgba(var(--v-theme-surface-variant), 0.18);
}

.cluster-availability__row:last-child {
  border-bottom: 0;
}

.cluster-availability__head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}

.cluster-availability__head strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}

.cluster-availability__head span,
.cluster-availability__head em {
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-style: normal;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.cluster-availability__head em {
  color: #35ad38;
  font-weight: 650;
}

.cluster-availability__bar {
  display: flex;
  height: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.cluster-availability__bar span {
  background: #35ad38;
  transform-origin: left center;
  transition: transform var(--tenon-motion-duration-enter, 260ms) var(--tenon-motion-ease-enter, cubic-bezier(0.22, 1, 0.36, 1));
}

.cluster-availability__bar i {
  background: #f04435;
  transform-origin: left center;
  transition: transform var(--tenon-motion-duration-enter, 260ms) var(--tenon-motion-ease-enter, cubic-bezier(0.22, 1, 0.36, 1));
}

@container (max-width: 340px) {
  .cluster-availability {
    padding: 10px;
  }

  .cluster-availability__summary {
    padding: 8px 10px;
    gap: 10px;
  }

  .cluster-availability__overall > strong {
    font-size: 22px;
  }
}
</style>
