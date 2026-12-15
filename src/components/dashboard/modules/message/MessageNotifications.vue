<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'

export default defineComponent({
  name: 'MessageNotifications',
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
    total() {
      return this.summary.total || 0
    },
    unread() {
      return this.summary.unread || 0
    },
    read() {
      return this.summary.read ?? Math.max(0, this.total - this.unread)
    },
    readRate() {
      if (this.total === 0) return 100
      return Math.round((this.read / this.total) * 100)
    },
  },
  methods: {
    formatTime(time) {
      if (!time) return ''
      const value = String(time)
      if (/^\d{2}:\d{2}$/.test(value) || value === '昨天' || /^周[一二三四五六日]$/.test(value)) {
        return value
      }
      const date = new Date(time)
      if (Number.isNaN(date.getTime())) return value
      const now = new Date()
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
      const startOfMessageDay = new Date(date.getFullYear(), date.getMonth(), date.getDate())
      const dayDiff = Math.round((startOfToday - startOfMessageDay) / 86400000)

      if (dayDiff <= 0) {
        return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
      }
      if (dayDiff === 1) return '昨天'
      if (dayDiff < 7) return `周${'日一二三四五六'[date.getDay()]}`
      return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
    },
    openMessages(msgId?: number | string) {
      if (msgId) {
        this.$router?.push({ name: 'message', query: { id: String(msgId) } })
        return
      }
      this.$router?.push({ name: 'message' })
    },
  },
})
</script>

<template>
  <div class="message-notifications dashboard-module-body">
    <div class="dashboard-module-kpis" style="--dashboard-kpi-columns: 3">
      <div class="dashboard-module-kpi" @click="openMessages">
        <span class="dashboard-module-kpi__label">全部消息</span>
        <strong class="dashboard-module-kpi__value">{{ total }}</strong>
      </div>
      <div class="dashboard-module-kpi" :class="unread > 0 ? 'dashboard-module-kpi--warning' : 'dashboard-module-kpi--primary'" @click="openMessages">
        <span class="dashboard-module-kpi__label">未读消息</span>
        <strong class="dashboard-module-kpi__value">{{ unread }}</strong>
      </div>
      <div class="dashboard-module-kpi dashboard-module-kpi--success" @click="openMessages">
        <span class="dashboard-module-kpi__label">已读率</span>
        <strong class="dashboard-module-kpi__value">{{ readRate }}%</strong>
      </div>
    </div>

    <div class="message-notifications__list">
      <div v-if="items.length === 0" class="dashboard-module-empty">
        <v-icon icon="mdi-bell-check-outline" size="22" />
        <span>暂无系统消息通知</span>
      </div>
      <div
        v-for="msg in items"
        :key="msg.id"
        class="message-item"
        :class="[
          { 'message-item--unread': !msg.read },
          msg.level ? `message-item--level-${msg.level}` : '',
        ]"
        @click="openMessages(msg.id)"
      >
        <span class="message-item__dot" />
        <div class="message-item__content">
          <span class="message-item__title" :title="msg.title">{{ msg.title }}</span>
          <span class="message-item__preview" :title="msg.content">{{ msg.content }}</span>
          <span class="message-item__time">{{ formatTime(msg.createTime || msg.time || msg.created_at) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.message-notifications {
  gap: 10px;
}

.message-notifications .dashboard-module-kpi {
  cursor: pointer;
}

.message-notifications__list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.message-item {
  display: grid;
  grid-template-columns: 12px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  min-height: 52px;
  padding: 8px 6px;
  border-radius: 0;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
  cursor: pointer;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.message-item:hover {
  background: rgba(var(--v-theme-surface-variant), 0.16);
}

.message-item:last-child {
  border-bottom: 0;
}

.message-item__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.28);
}

.message-item--unread .message-item__dot {
  background: rgb(var(--v-theme-primary));
  box-shadow: 0 0 0 3px rgba(var(--v-theme-primary), 0.16);
}

.message-item__content {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 3px 12px;
}

.message-item__title {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.message-item--unread .message-item__title {
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
}

.message-item__preview {
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.message-item__time {
  grid-column: 2;
  grid-row: 1 / span 2;
  align-self: center;
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
</style>
