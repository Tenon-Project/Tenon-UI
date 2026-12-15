<script lang="ts">
import { defineComponent } from 'vue'
import {
  canNavigate,
  navigateTo,
  nodeListLocation,
  nodeControlLocation,
} from '../dashboardNavigation'

interface NodeItem {
  uuid: string
  name: string
  auth_ip?: string
  online?: boolean
  warning?: boolean | string
}

export default defineComponent({
  name: 'NodeList',
  props: {
    dashboardLayout: { type: Object, required: true },
    dashboardModule: { type: Object, required: true },
    dashboardData: { type: Object, default: () => ({}) },
  },
  computed: {
    summary(): Record<string, any> {
      return this.dashboardData?.summary || {}
    },
    items(): NodeItem[] {
      return this.dashboardData?.items || []
    },
    total(): number {
      return this.summary.total || this.items.length
    },
  },
  methods: {
    onlineColor(online?: boolean): string {
      if (online === true) return 'success'
      if (online === false) return 'grey'
      return 'grey'
    },
    onlineLabel(online?: boolean): string {
      if (online === true) return '在线'
      if (online === false) return '离线'
      return '未知'
    },
    warningColor(warning?: boolean | string, online?: boolean): string {
      if (online === false) return 'grey'
      if (!warning) return 'success'
      if (warning === 'Critical' || warning === 'Error') return 'error'
      if (warning === 'Warning') return 'warning'
      return 'info'
    },
    warningLabel(warning?: boolean | string, online?: boolean): string {
      if (online === false) return '—'
      if (!warning) return '正常'
      if (warning === 'Critical') return '严重'
      if (warning === 'Error') return '错误'
      if (warning === 'Warning') return '警告'
      return String(warning)
    },
    openAllNodes() {
      navigateTo(this.$router, nodeListLocation())
    },
    openNodeWorkspace(uuid: string) {
      if (!uuid) return
      navigateTo(this.$router, nodeControlLocation(uuid))
    },
    openNodeTerminal(uuid: string) {
      if (!uuid) return
      navigateTo(this.$router, nodeControlLocation(uuid, 'terminal'))
    },
  },
})
</script>

<template>
  <div class="node-health-list dashboard-module-body">
    <div class="node-health-list__header-bar">
      <span class="node-health-list__count">共 {{ total }} 台节点</span>
      <button
        type="button"
        class="node-health-list__all-btn"
        @click="openAllNodes"
      >
        查看全部节点
        <v-icon icon="mdi-chevron-right" size="14" />
      </button>
    </div>

    <div class="node-health-list__head">
      <span>节点</span>
      <span>认证 IP</span>
      <span>状态</span>
      <span>告警</span>
      <span class="text-end">操作</span>
    </div>

    <div v-if="items.length === 0" class="dashboard-module-empty">
      暂无节点
    </div>
    <div v-else class="node-health-list__items">
      <div
        v-for="node in items"
        :key="node.uuid"
        class="node-health-item"
        :title="`前往 ${node.name} 工作台`"
        role="button"
        tabindex="0"
        @click="openNodeWorkspace(node.uuid)"
        @keydown.enter="openNodeWorkspace(node.uuid)"
      >
        <div class="node-health-item__name">
          <v-icon class="node-health-item__icon" icon="mdi-server-outline" size="16" />
          <span class="node-health-item__label" :title="node.name">{{ node.name }}</span>
        </div>
        <span class="node-health-item__ip" :title="node.auth_ip || '—'">{{ node.auth_ip || '—' }}</span>
        <span
          class="dashboard-module-status"
          :class="`dashboard-module-status--${onlineColor(node.online)}`"
          :title="onlineLabel(node.online)"
        >
          <i class="dashboard-module-status__dot" />
          {{ onlineLabel(node.online) }}
        </span>
        <span
          class="dashboard-module-status node-health-item__warning"
          :class="`dashboard-module-status--${warningColor(node.warning, node.online)}`"
          :title="warningLabel(node.warning, node.online)"
        >
          {{ warningLabel(node.warning, node.online) }}
        </span>
        <div class="node-health-item__actions">
          <button
            type="button"
            class="node-health-item__action-btn"
            title="打开终端"
            @click.stop="openNodeTerminal(node.uuid)"
          >
            <v-icon icon="mdi-console" size="15" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.node-health-list {
  display: flex;
  flex-direction: column;
  gap: 0;
  height: 100%;
}

.node-health-list__header-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px 6px;
  font-size: 11px;
}

.node-health-list__count {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-weight: 500;
}

.node-health-list__all-btn {
  appearance: none;
  background: none;
  border: none;
  color: rgb(var(--v-theme-primary));
  font-size: 11px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px 4px;
  border-radius: 4px;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.node-health-list__all-btn:hover {
  background: rgba(var(--v-theme-primary), 0.08);
  text-decoration: underline;
}

.node-health-list__items {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.node-health-list__head,
.node-health-item {
  display: grid;
  grid-template-columns: minmax(110px, 1.4fr) minmax(96px, 1.1fr) 68px 68px 36px;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.node-health-list__head {
  min-height: 32px;
  padding: 0 8px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 11px;
  font-weight: 600;
}

.node-health-list__head > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-health-item {
  min-height: 42px;
  padding: 0 8px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
  border-radius: 6px;
  cursor: pointer;
  transition: transform var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)), opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
  font-size: 12px;
}

.node-health-item:hover {
  background: rgba(var(--v-theme-surface-variant), 0.45);
}

.node-health-item__name {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.node-health-item__icon {
  color: rgb(var(--v-theme-primary));
  flex-shrink: 0;
}

.node-health-item__label {
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-health-item__ip {
  color: rgba(var(--v-theme-on-surface), 0.65);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: monospace;
  font-size: 11px;
}

.node-health-item__warning {
  min-width: 0;
}

.node-health-item__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.node-health-item__action-btn {
  appearance: none;
  background: rgba(var(--v-theme-surface-variant), 0.5);
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 4px;
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: rgba(var(--v-theme-on-surface), 0.7);
  cursor: pointer;
  transition: transform var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)), opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.node-health-item__action-btn:hover {
  background: rgb(var(--v-theme-primary));
  color: #fff;
  border-color: rgb(var(--v-theme-primary));
  transform: scale(1.05);
}
</style>
