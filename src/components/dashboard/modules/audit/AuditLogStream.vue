<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'

export default defineComponent({
  name: 'AuditLogStream',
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
    todayCount() {
      return this.summary.today_count || 0
    },
    activeUsers() {
      return this.summary.active_users || 0
    },
  },
  methods: {
    actionColor(action) {
      if (!action) return 'grey'
      const lower = action.toLowerCase()
      if (lower.includes('删除') || lower.includes('delete')) return 'error'
      if (lower.includes('创建') || lower.includes('新增') || lower.includes('create') || lower.includes('add')) return 'success'
      if (lower.includes('更新') || lower.includes('编辑') || lower.includes('update') || lower.includes('edit')) return 'info'
      if (lower.includes('登录') || lower.includes('login')) return 'primary'
      return 'grey'
    },
    actionIcon(action) {
      const lower = String(action || '').toLowerCase()
      if (lower.includes('安全')) return 'mdi-shield-check-outline'
      if (lower.includes('集群任务')) return 'mdi-vector-triangle'
      if (lower.includes('插件')) return 'mdi-cog-outline'
      if (lower.includes('删除') || lower.includes('delete')) return 'mdi-delete-outline'
      if (lower.includes('创建') || lower.includes('新增') || lower.includes('create') || lower.includes('add')) return 'mdi-plus'
      if (lower.includes('更新') || lower.includes('编辑') || lower.includes('update') || lower.includes('edit')) return 'mdi-pencil-outline'
      if (lower.includes('登录') || lower.includes('login')) return 'mdi-login'
      return 'mdi-circle-small'
    },
    iconTone(log) {
      return log?.user === '系统' || String(log?.action || '').includes('插件') ? 'warning' : 'primary'
    },
    formatTime(time) {
      if (!time) return ''
      if (/^\d{2}:\d{2}$/.test(String(time))) return String(time)
      const date = new Date(time)
      if (Number.isNaN(date.getTime())) return ''
      return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
    },
    openAuditLogs() {
      this.$router?.push({ name: 'audit' })
    },
  },
})
</script>

<template>
  <div class="audit-log-stream dashboard-module-body">
    <div class="dashboard-module-kpis" style="--dashboard-kpi-columns: 2">
      <div class="dashboard-module-kpi dashboard-module-kpi--primary" @click="openAuditLogs">
        <span class="dashboard-module-kpi__label">今日操作</span>
        <strong class="dashboard-module-kpi__value">{{ todayCount }}</strong>
      </div>
      <div class="dashboard-module-kpi dashboard-module-kpi--info" @click="openAuditLogs">
        <span class="dashboard-module-kpi__label">活跃用户</span>
        <strong class="dashboard-module-kpi__value">{{ activeUsers }}</strong>
      </div>
    </div>

    <div
      class="audit-log-stream__list"
      aria-label="审计日志列表"
      tabindex="0"
    >
      <div v-if="items.length === 0" class="dashboard-module-empty">
        <v-icon icon="mdi-shield-check-outline" size="22" />
        <span>暂无审计日志记录</span>
      </div>
      <div
        v-for="log in items"
        :key="log.id || log.time"
        class="audit-log-item"
        @click="openAuditLogs"
      >
        <span class="audit-log-item__rail">
          <i />
        </span>
        <span class="audit-log-item__marker" :class="`audit-log-item__marker--${iconTone(log)}`">
          <v-icon :icon="actionIcon(log.action)" size="18" />
        </span>
        <strong class="audit-log-item__user" :title="log.user || '系统'">{{ log.user || '系统' }}</strong>
        <span class="audit-log-item__action" :title="log.action || '执行操作'">{{ log.action || '执行操作' }}</span>
        <small class="audit-log-item__module">{{ log.module || '系统' }}</small>
        <span class="audit-log-item__time">{{ formatTime(log.time) }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.audit-log-stream {
  gap: 10px;
}

.audit-log-stream .dashboard-module-kpi {
  cursor: pointer;
}

.audit-log-stream__list {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-top: 4px;
  scrollbar-gutter: stable;
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
}

.audit-log-stream__list:focus-visible {
  outline: 2px solid rgba(var(--v-theme-primary), 0.48);
  outline-offset: -2px;
}

.audit-log-item {
  display: grid;
  grid-template-columns: 20px 32px minmax(68px, 0.85fr) minmax(88px, 1.25fr) auto 44px;
  align-items: center;
  gap: 8px;
  min-height: 46px;
  padding: 2px 6px;
  border-radius: 8px;
  font-size: 13px;
  cursor: pointer;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.audit-log-item:hover {
  background: rgba(var(--v-theme-primary), 0.05);
}

.audit-log-item__rail {
  position: relative;
  align-self: stretch;
  display: flex;
  justify-content: center;
}

.audit-log-item__rail::after {
  position: absolute;
  top: 23px;
  bottom: -23px;
  width: 1px;
  background: rgba(var(--v-border-color), 0.22);
  content: '';
}

.audit-log-item:last-child .audit-log-item__rail::after {
  display: none;
}

.audit-log-item__rail > i {
  position: relative;
  z-index: 2;
  width: 7px;
  height: 7px;
  margin-top: 19px;
  border-radius: 50%;
  background: rgb(var(--v-theme-primary));
}

.audit-log-item__marker {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.1);
}

.audit-log-item__marker--primary,
.audit-log-item__marker--info {
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.1);
}

.audit-log-item__marker--warning {
  color: rgb(var(--v-theme-warning));
  background: rgba(var(--v-theme-warning), 0.12);
}

.audit-log-item__user,
.audit-log-item__action,
.audit-log-item__module {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.audit-log-item__user {
  font-weight: 600;
}

.audit-log-item__action {
  color: rgba(var(--v-theme-on-surface), 0.78);
}

.audit-log-item__module {
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(var(--v-theme-surface-variant), 0.35);
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 11px;
}

.audit-log-item__time {
  flex-shrink: 0;
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

@container (max-width: 340px) {
  .audit-log-item {
    grid-template-columns: 18px 28px minmax(60px, 0.8fr) minmax(0, 1fr) 38px;
    min-height: 42px;
    font-size: 12px;
  }

  .audit-log-item__module {
    display: none;
  }

  .audit-log-item__marker {
    width: 26px;
    height: 26px;
  }

  .audit-log-item__time {
    font-size: 11px;
  }
}
</style>
