<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'

export default defineComponent({
  name: 'ClusterTaskStatus',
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
      return this.dashboardData?.items || []
    },
    enabledTasks() {
      return this.summary.enabled_tasks || 0
    },
    todayRuns() {
      return this.summary.today_runs || 0
    },
    failedRuns() {
      return this.summary.failed_runs || 0
    },
    successRate() {
      if (this.todayRuns === 0) return 100
      return Math.round(((this.todayRuns - this.failedRuns) / this.todayRuns) * 1000) / 10
    },
  },
  methods: {
    statusColor(status) {
      if (!status) return 'grey'
      const lower = status.toLowerCase()
      if (lower === 'success' || lower === '完成' || lower === '0') return 'success'
      if (lower === 'running' || lower === '运行中') return 'warning'
      if (lower === 'failed' || lower === 'error' || lower === '失败') return 'error'
      if (lower === 'timeout' || lower === '超时') return 'warning'
      return 'grey'
    },
    statusIcon(status) {
      if (!status) return 'mdi-help-circle'
      const lower = status.toLowerCase()
      if (lower === 'success' || lower === '完成' || lower === '0') return 'mdi-check'
      if (lower === 'running' || lower === '运行中') return 'mdi-sync'
      if (lower === 'failed' || lower === 'error' || lower === '失败') return 'mdi-close'
      if (lower === 'timeout' || lower === '超时') return 'mdi-clock-alert'
      return 'mdi-help-circle'
    },
    formatTime(time) {
      if (!time) return ''
      if (/^\d{2}:\d{2}$/.test(String(time))) return String(time)
      const date = new Date(time)
      if (Number.isNaN(date.getTime())) return ''
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    },
    statusLabel(status) {
      const lower = String(status || '').toLowerCase()
      if (['success', '完成', '0'].includes(lower)) return '成功'
      if (['running', '运行中'].includes(lower)) return '运行中'
      if (['failed', 'error', '失败'].includes(lower)) return '失败'
      if (['timeout', '超时'].includes(lower)) return '超时'
      return status || '未知'
    },
    openGroupTasks() {
      this.$router?.push({ name: 'group_task' }).catch(() => {})
    },
  },
})
</script>

<template>
  <div class="cluster-task-status dashboard-module-body">
    <div class="dashboard-module-kpis" style="--dashboard-kpi-columns: 3">
      <div class="dashboard-module-kpi dashboard-module-kpi--primary">
        <span class="dashboard-module-kpi__label">启用任务</span>
        <strong class="dashboard-module-kpi__value">{{ enabledTasks }}</strong>
      </div>
      <div class="dashboard-module-kpi dashboard-module-kpi--primary">
        <span class="dashboard-module-kpi__label">今日执行</span>
        <strong class="dashboard-module-kpi__value">{{ todayRuns }}</strong>
      </div>
      <div class="dashboard-module-kpi dashboard-module-kpi--success">
        <span class="dashboard-module-kpi__label">成功率</span>
        <strong class="dashboard-module-kpi__value">{{ successRate.toFixed(1) }}%</strong>
      </div>
    </div>

    <div class="dashboard-module-section-title">
      <span>最近任务</span>
      <span v-if="items.length" class="cluster-task-status__count">{{ items.length }} 项</span>
    </div>
    <div class="cluster-task-status__list">
      <div v-if="items.length === 0" class="dashboard-module-empty">
        暂无任务记录
      </div>
      <div
        v-for="task in items"
        :key="task.id || task.name"
        class="task-item"
        @click="openGroupTasks"
      >
        <span class="task-item__icon" :class="`task-item__icon--${statusColor(task.status)}`">
          <v-icon :icon="statusIcon(task.status)" size="14" />
        </span>
        <div class="task-item__content">
          <span class="task-item__name" :title="task.name || task.task_name">{{ task.name || task.task_name }}</span>
          <span class="task-item__info" :title="task.group_name || '未分组'">{{ task.group_name || '未分组' }}</span>
        </div>
        <span class="dashboard-module-status" :class="`dashboard-module-status--${statusColor(task.status)}`">
          <i class="dashboard-module-status__dot" />
          {{ statusLabel(task.status) }}
        </span>
        <time>{{ formatTime(task.time) }}</time>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cluster-task-status {
  container-type: inline-size;
  container-name: taskstatus;
  gap: 8px;
}

.cluster-task-status .dashboard-module-kpis {
  flex: 0 0 auto;
  padding-bottom: 10px;
}

.cluster-task-status .dashboard-module-section-title {
  flex: 0 0 auto;
  padding: 2px 2px 0;
}

.cluster-task-status__count {
  color: rgba(var(--v-theme-on-surface), 0.48);
  font-size: 11px;
  font-weight: 500;
}

.cluster-task-status__list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.task-item {
  display: grid;
  grid-template-columns: 24px minmax(92px, 1.35fr) minmax(72px, 0.9fr) auto 44px;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 6px 6px;
  border-radius: 6px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.1);
  cursor: pointer;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.task-item:hover {
  background: rgba(var(--v-theme-surface-variant), 0.2);
}

.task-item__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  color: rgba(var(--v-theme-on-surface), 0.56);
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.task-item__icon--success {
  color: rgb(var(--v-theme-success));
  background: rgba(var(--v-theme-success), 0.12);
}

.task-item__icon--error {
  color: rgb(var(--v-theme-error));
  background: rgba(var(--v-theme-error), 0.12);
}

.task-item__icon--warning {
  color: rgb(var(--v-theme-warning));
  background: rgba(var(--v-theme-warning), 0.14);
}

.task-item__icon--info {
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.1);
}

.task-item__content {
  display: contents;
}

.task-item__name {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-item__info {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.58);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-item time {
  color: rgba(var(--v-theme-on-surface), 0.52);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.task-item:last-child {
  border-bottom: 0;
}

@container taskstatus (max-width: 340px) {
  .task-item {
    grid-template-columns: 22px minmax(0, 1fr) auto 40px;
    min-height: 36px;
    font-size: 12px;
  }

  .task-item__info {
    display: none;
  }
}
</style>
