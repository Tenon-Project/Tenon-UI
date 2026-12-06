<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getQuickStatsApi } from "@/shared/api/dashboard"
import { hasPermission } from "@/shared/session/user"

const router = useRouter()
const { t } = useI18n()

const loading = ref<boolean>(true)
const stats = ref<any>({
  unread_messages: 0, active_alarms: 0, today_node_sessions: 0,
  enabled_group_tasks: 0, today_group_task_runs: 0, failed_group_task_runs: 0,
  recent_alarms: [],
})

const canViewClusterTask = computed(() => hasPermission('cluster.task.manage'))
const canViewAudit = computed(() => hasPermission(['audit.read', 'cluster.task.manage']))

const focusItems = computed(() => [
  { key: 'alarms', label: t('dashboard.quickStats.activeAlarms'), value: stats.value.active_alarms, helper: t('dashboard.quickStats.activeAlarmsHint'), icon: 'mdi-alert-outline', color: stats.value.active_alarms > 0 ? 'warning' : 'success', route: { name: 'nodeList', query: { search: 'status:warning' } }, show: true },
  { key: 'messages', label: t('dashboard.quickStats.unreadMessages'), value: stats.value.unread_messages, helper: t('dashboard.quickStats.unreadMessagesHint'), icon: 'mdi-email-outline', color: stats.value.unread_messages > 0 ? 'primary' : 'default', route: { name: 'message' }, show: true },
  { key: 'tasks', label: t('dashboard.quickStats.enabledTasks'), value: stats.value.enabled_group_tasks, helper: t('dashboard.quickStats.todayRuns', { count: stats.value.today_group_task_runs, failed: stats.value.failed_group_task_runs }), icon: 'mdi-calendar-sync-outline', color: stats.value.failed_group_task_runs > 0 ? 'warning' : 'info', route: { name: 'clusterTask' }, show: canViewClusterTask.value },
  { key: 'sessions', label: t('dashboard.quickStats.nodeSessions'), value: stats.value.today_node_sessions, helper: t('dashboard.quickStats.nodeSessionsHint'), icon: 'mdi-lan-connect', color: 'info', route: { name: 'audit' }, show: canViewAudit.value },
].filter(item => item.show))

const recentAlarms = computed(() => stats.value.recent_alarms || [])

function getQuickStats() {
  loading.value = true
  getQuickStatsApi().then((res: any) => { stats.value = { ...stats.value, ...(res.data || {}) } })
    .catch((err) => { console.warn('加载快速统计失败:', err) }).finally(() => { loading.value = false })
}

function go(route: any) { router.push(route) }

function goToAlarm(item: any) { router.push({ name: 'nodeControl', hash: `#${item.node_uuid}` }) }

function alarmColor(level: string): string {
  if (level === 'Critical' || level === 'Error') return 'error'
  if (level === 'Warning') return 'warning'
  return 'info'
}

onMounted(() => { getQuickStats() })
</script>

<template>
  <div class="quick-stats">
    <div class="quick-stats__grid">
      <template v-if="loading">
        <v-skeleton-loader
          v-for="i in 6"
          :key="i"
          class="quick-stat quick-stat--loading"
          type="list-item-avatar-two-line"
        />
      </template>

      <button
        v-for="item in focusItems"
        v-else
        :key="item.key"
        class="quick-stat"
        type="button"
        @click="go(item.route)"
      >
        <span class="quick-stat__icon" :class="`quick-stat__icon--${item.color}`">
          <v-icon :icon="item.icon" size="20"/>
        </span>
        <span class="quick-stat__copy">
          <span class="quick-stat__label">{{ item.label }}</span>
          <strong>{{ item.value }}</strong>
          <span class="quick-stat__helper">{{ item.helper }}</span>
        </span>
      </button>
    </div>

    <div class="alarm-strip" v-if="loading || recentAlarms.length > 0">
      <div class="alarm-strip__header">
        <div>
          <p>{{ $t('dashboard.quickStats.recentAlarms') }}</p>
          <span>{{ $t('dashboard.quickStats.recentAlarmsHint') }}</span>
        </div>
        <v-btn
          color="primary"
          size="small"
          variant="text"
          append-icon="mdi-chevron-right"
          @click="go({name: 'nodeList', query: {search: 'status:warning'}})"
        >
          {{ $t('dashboard.actions.more') }}
        </v-btn>
      </div>

      <template v-if="loading">
        <v-skeleton-loader class="alarm-strip__loading" type="list-item-two-line"/>
      </template>
      <div v-else-if="recentAlarms.length > 0" class="alarm-list">
        <button
          v-for="item in recentAlarms"
          :key="item.id"
          class="alarm-item"
          type="button"
          @click="goToAlarm(item)"
        >
          <v-chip
            :color="alarmColor(item.level)"
            label
            size="x-small"
            variant="tonal"
          >
            {{ item.level }}
          </v-chip>
          <span class="alarm-item__node">{{ item.node_name }}</span>
          <span class="alarm-item__desc">{{ item.description || item.type }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.quick-stats {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.quick-stats__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.quick-stat {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 8px;
  min-height: 58px;
  padding: 8px 10px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.26);
  color: rgb(var(--v-theme-on-surface));
  cursor: pointer;
  text-align: left;
}

.quick-stat__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
}

.quick-stat__icon--primary {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}

.quick-stat__icon--success {
  background: rgba(var(--v-theme-success), 0.14);
  color: rgb(var(--v-theme-success));
}

.quick-stat__icon--warning {
  background: rgba(var(--v-theme-warning), 0.16);
  color: rgb(var(--v-theme-warning));
}

.quick-stat__icon--error {
  background: rgba(var(--v-theme-error), 0.14);
  color: rgb(var(--v-theme-error));
}

.quick-stat__icon--info {
  background: rgba(var(--v-theme-info), 0.14);
  color: rgb(var(--v-theme-info));
}

.quick-stat__icon--default {
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.62);
}

.quick-stat__copy {
  min-width: 0;
}

.quick-stat__label {
  display: block;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 12px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.quick-stat__helper {
  display: none;
}

.quick-stat strong {
  display: block;
  margin-top: 2px;
  font-size: 20px;
  font-weight: 800;
  line-height: 1.1;
}

.quick-stat--loading {
  min-height: 58px;
  background: rgba(var(--v-theme-surface-variant), 0.26);
}

.alarm-strip {
  padding: 10px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.18);
}

.alarm-strip__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.alarm-strip__header p {
  margin: 0;
  font-size: 14px;
  font-weight: 750;
}

.alarm-strip__header span {
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-size: 12px;
}

.alarm-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.alarm-item {
  display: grid;
  grid-template-columns: auto minmax(88px, 0.35fr) minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 9px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-surface), 0.72);
  color: inherit;
  cursor: pointer;
  text-align: left;
}

.alarm-item__node,
.alarm-item__desc {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.alarm-item__node {
  font-size: 13px;
  font-weight: 700;
}

.alarm-item__desc {
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 12px;
}

.alarm-strip__loading,
.alarm-strip__empty {
  min-height: 60px;
  background: transparent;
}

@media (max-width: 1180px) {
  .quick-stats__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .quick-stats__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .alarm-item {
    grid-template-columns: 1fr;
  }
}
</style>
