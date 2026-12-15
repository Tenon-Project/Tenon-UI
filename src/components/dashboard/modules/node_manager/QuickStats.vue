<script lang="ts">
import { defineComponent } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import {
  canNavigate,
  navigateTo,
  nodeListLocation,
  nodeControlLocation,
  clusterTaskLocation,
  messageLocation,
  siteWatchLocation,
} from '../dashboardNavigation'

interface AlarmRecord {
  id?: number | string
  node_uuid?: string
  uuid?: string
  node_name?: string
  level?: number | string
  description?: string
  message?: string
  type?: string
  update_time?: string
  time?: string
}

export default defineComponent({
  name: 'QuickStats',
  props: {
    dashboardLayout: { type: Object, required: true },
    dashboardModule: { type: Object, required: true },
    dashboardData: { type: Object, default: () => ({}) },
  },
  computed: {
    summary(): Record<string, any> {
      return this.dashboardData?.summary || {}
    },
    items(): AlarmRecord[] {
      return this.dashboardData?.items || []
    },
    statItems() {
      const activeAlarms = Number(this.summary.active_alarms || 0)
      const webDown = Number(this.summary.web_down_count ?? this.summary.down_websites ?? 0)
      const unreadMessages = Number(this.summary.unread_messages || 0)
      const enabledTasks = Number(this.summary.enabled_group_tasks || 0)

      return [
        {
          key: 'alarms',
          label: '活动告警',
          value: activeAlarms,
          color: activeAlarms > 0 ? 'error' : 'neutral',
          location: nodeListLocation('warning'),
        },
        {
          key: 'web',
          label: '网站故障',
          value: webDown,
          color: webDown > 0 ? 'warning' : 'neutral',
          location: siteWatchLocation(),
        },
        {
          key: 'messages',
          label: '未读消息',
          value: unreadMessages,
          color: unreadMessages > 0 ? 'info' : 'neutral',
          location: messageLocation(),
        },
        {
          key: 'tasks',
          label: '已启用任务',
          value: enabledTasks,
          color: 'teal',
          location: clusterTaskLocation(),
        },
      ]
    },
    recentAlarms(): AlarmRecord[] {
      return this.items.slice(0, 3)
    },
  },
  methods: {
    canGo(location: RouteLocationRaw): boolean {
      return canNavigate(this.$router, location)
    },
    go(location: RouteLocationRaw) {
      navigateTo(this.$router, location)
    },
    alarmTargetLocation(alarm: AlarmRecord): RouteLocationRaw {
      const targetUuid = alarm.node_uuid || alarm.uuid
      if (targetUuid) {
        return nodeControlLocation(targetUuid)
      }
      return nodeListLocation('warning')
    },
    alarmColor(level: any): string {
      const normalized = String(level ?? '').trim().toLowerCase()
      if (level === 3 || ['critical', 'error', '严重', '错误'].includes(normalized)) return 'error'
      if (level === 2 || ['warning', 'warn', '警告'].includes(normalized)) return 'warning'
      return 'info'
    },
    alarmTime(value: any): string {
      if (!value) return ''
      if (/^\d{2}:\d{2}$/.test(String(value))) return String(value)
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ''
      return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
    },
  },
})
</script>

<template>
  <div class="quick-stats dashboard-module-body">
    <!-- 顶部开放式 KPI 磁条（1Panel / TrueNAS 纯净通透设计，无突兀边框） -->
    <div class="quick-stats__kpi-strip">
      <div
        v-for="item in statItems"
        :key="item.key"
        class="quick-stats__kpi-cell"
        :class="[
          `quick-stats__kpi-cell--${item.color}`,
          { 'quick-stats__kpi-cell--clickable': canGo(item.location) }
        ]"
        role="button"
        tabindex="0"
        :title="`点击前往${item.label}`"
        @click="go(item.location)"
        @keydown.enter.prevent="go(item.location)"
      >
        <span class="quick-stats__kpi-label">{{ item.label }}</span>
        <strong class="quick-stats__kpi-number">{{ item.value }}</strong>
      </div>
    </div>

    <!-- 中部活动告警列表（通透无边框，隐藏机械滚动条） -->
    <div v-if="recentAlarms.length > 0" class="quick-stats__alarms">
      <div class="quick-stats__alarms-header">
        <span class="quick-stats__alarms-title">待处理告警 ({{ recentAlarms.length }})</span>
        <button
          type="button"
          class="quick-stats__alarms-link"
          @click="go(statItems[0].location)"
        >
          查看全部
          <v-icon icon="mdi-chevron-right" size="13" />
        </button>
      </div>
      <div class="quick-stats__alarm-list">
        <div
          v-for="alarm in recentAlarms"
          :key="alarm.id || alarm.node_uuid"
          class="quick-stats__alarm-item"
          :class="{ 'quick-stats__alarm-item--clickable': canGo(alarmTargetLocation(alarm)) }"
          :title="`点击前往 ${alarm.node_name || '节点'} 控制台`"
          role="button"
          tabindex="0"
          @click="go(alarmTargetLocation(alarm))"
          @keydown.enter="go(alarmTargetLocation(alarm))"
        >
          <i class="quick-stats__alarm-dot" :class="`quick-stats__alarm-dot--${alarmColor(alarm.level)}`" />
          <strong class="quick-stats__alarm-node">{{ alarm.node_name }}</strong>
          <span class="quick-stats__alarm-desc">{{ alarm.description || alarm.message || alarm.type }}</span>
          <span class="quick-stats__alarm-time">{{ alarmTime(alarm.update_time || alarm.time) }}</span>
        </div>
      </div>
    </div>

    <!-- 中部通透状态块（当无告警时：消除空洞荒漠，带来确切安全感） -->
    <div v-else class="quick-stats__empty">
      <div class="quick-stats__empty-icon">
        <v-icon icon="mdi-shield-check-outline" size="22" color="success" />
      </div>
      <div class="quick-stats__empty-text">
        <strong class="quick-stats__empty-title">集群运行正常</strong>
        <span class="quick-stats__empty-sub">当前无未处理告警与异常事件</span>
      </div>
    </div>

    <!-- 底部简洁运维状态行（自然呼吸，无沉重灰色大框） -->
    <div class="quick-stats__meta-strip">
      <div
        class="quick-stats__meta-item"
        :class="{ 'quick-stats__meta-item--clickable': canGo(statItems[0].location) }"
        @click="go(statItems[0].location)"
      >
        <span class="quick-stats__meta-label">今日终端会话</span>
        <strong class="quick-stats__meta-value">{{ summary.today_node_sessions ?? summary.terminal_sessions_today ?? 0 }} 次</strong>
      </div>
      <span class="quick-stats__meta-divider">·</span>
      <div
        class="quick-stats__meta-item"
        :class="{ 'quick-stats__meta-item--clickable': canGo(statItems[3].location) }"
        @click="go(statItems[3].location)"
      >
        <span class="quick-stats__meta-label">今日任务执行</span>
        <strong class="quick-stats__meta-value">{{ summary.today_group_task_runs ?? summary.group_task_runs_today ?? 0 }} 次</strong>
      </div>
      <span class="quick-stats__meta-divider">·</span>
      <div class="quick-stats__meta-item">
        <span class="quick-stats__meta-label">巡检状态</span>
        <strong class="quick-stats__meta-value" :class="statItems[0].value > 0 ? 'text-warning' : 'text-success'">
          {{ statItems[0].value > 0 ? `${statItems[0].value} 项异常` : '正常' }}
        </strong>
      </div>
    </div>
  </div>
</template>

<style scoped>
.quick-stats {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  height: 100%;
  padding: 4px 0 2px;
  gap: 10px;
}

/* 顶部开放式 KPI 磁条 */
.quick-stats__kpi-strip {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.1);
}

.quick-stats__kpi-cell {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 4px 6px;
  border-radius: 6px;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
  min-width: 0;
}

.quick-stats__kpi-cell + .quick-stats__kpi-cell::before {
  content: '';
  position: absolute;
  left: 0;
  top: 15%;
  bottom: 15%;
  width: 1px;
  background: rgba(var(--v-border-color), 0.1);
}

.quick-stats__kpi-cell--clickable {
  cursor: pointer;
}

.quick-stats__kpi-cell--clickable:hover {
  background: rgba(var(--v-theme-primary), 0.05);
}

.quick-stats__kpi-label {
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-weight: 500;
  white-space: nowrap;
}

.quick-stats__kpi-number {
  font-size: 24px;
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: -0.02em;
  margin-top: 2px;
}

/* 状态色映射 */
.quick-stats__kpi-cell--error .quick-stats__kpi-number { color: rgb(var(--v-theme-error)); }
.quick-stats__kpi-cell--warning .quick-stats__kpi-number { color: rgb(var(--v-theme-warning)); }
.quick-stats__kpi-cell--info .quick-stats__kpi-number { color: rgb(var(--v-theme-info)); }
.quick-stats__kpi-cell--teal .quick-stats__kpi-number { color: #00bfa5; }
.quick-stats__kpi-cell--neutral .quick-stats__kpi-number { color: rgba(var(--v-theme-on-surface), 0.65); }

/* 告警列表 */
.quick-stats__alarms {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  min-height: 0;
  flex: 1;
}

.quick-stats__alarms-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.65);
}

.quick-stats__alarms-title {
  font-weight: 600;
}

.quick-stats__alarms-link {
  appearance: none;
  background: none;
  border: none;
  color: rgb(var(--v-theme-primary));
  font-size: 11px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0;
}

.quick-stats__alarms-link:hover {
  text-decoration: underline;
}

.quick-stats__alarm-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow-y: auto;
  scrollbar-width: none; /* 隐去难看的粗糙原生滚动条 */
}
.quick-stats__alarm-list::-webkit-scrollbar {
  display: none;
}

.quick-stats__alarm-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 6px;
  font-size: 12px;
  background: rgba(var(--v-theme-on-surface), 0.02);
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
  min-width: 0;
}

.quick-stats__alarm-item--clickable {
  cursor: pointer;
}

.quick-stats__alarm-item:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.quick-stats__alarm-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}
.quick-stats__alarm-dot--error { background: #ef4444; box-shadow: 0 0 5px rgba(239, 68, 68, 0.45); }
.quick-stats__alarm-dot--warning { background: #f59e0b; box-shadow: 0 0 5px rgba(245, 158, 11, 0.45); }
.quick-stats__alarm-dot--info { background: #0ea5e9; }

.quick-stats__alarm-node {
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
  white-space: nowrap;
}

.quick-stats__alarm-desc {
  flex: 1;
  color: rgba(var(--v-theme-on-surface), 0.7);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.quick-stats__alarm-time {
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.45);
  white-space: nowrap;
}

/* 中部通透状态块（无告警时） */
.quick-stats__empty {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 8px;
  background: rgba(var(--v-theme-success), 0.04);
  border: 1px solid rgba(var(--v-theme-success), 0.12);
  min-height: 0;
  flex: 1;
}

.quick-stats__empty-icon {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: rgba(var(--v-theme-success), 0.1);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.quick-stats__empty-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.quick-stats__empty-title {
  font-size: 13px;
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
}

.quick-stats__empty-sub {
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

/* 底部极简元信息横条 */
.quick-stats__meta-strip {
  display: flex;
  align-items: center;
  justify-content: space-around;
  padding: 6px 4px 2px;
  border-top: 1px solid rgba(var(--v-border-color), 0.1);
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  white-space: nowrap;
}

.quick-stats__meta-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.quick-stats__meta-item--clickable {
  cursor: pointer;
}
.quick-stats__meta-item--clickable:hover .quick-stats__meta-value {
  color: rgb(var(--v-theme-primary));
}

.quick-stats__meta-label {
  color: rgba(var(--v-theme-on-surface), 0.55);
}

.quick-stats__meta-value {
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.quick-stats__meta-divider {
  color: rgba(var(--v-border-color), 0.25);
}
</style>
