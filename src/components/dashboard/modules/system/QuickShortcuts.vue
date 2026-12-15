<script lang="ts">
import { defineComponent } from 'vue'
import {
  canNavigate,
  navigateTo,
  nodeListLocation,
  clusterExecutionLocation,
  clusterFileSendLocation,
  clusterTaskLocation,
  clusterMaintenanceLocation,
  driftDetectionLocation,
  playbooksLocation,
  auditLocation,
  messageLocation,
} from '../dashboardNavigation'

interface ShortcutItem {
  id: string
  label: string
  desc: string
  icon: string
  color: string
  location: ReturnType<typeof nodeListLocation>
}

export default defineComponent({
  name: 'QuickShortcuts',
  props: {
    dashboardLayout: { type: Object, required: true },
    dashboardModule: { type: Object, required: true },
    dashboardData: { type: Object, default: () => ({}) },
  },
  computed: {
    allShortcuts(): ShortcutItem[] {
      return [
        {
          id: 'nodes',
          label: '节点工作台',
          desc: '终端与实时监控',
          icon: 'mdi-console-network-outline',
          color: 'primary',
          location: nodeListLocation(),
        },
        {
          id: 'execution',
          label: '集群执行',
          desc: '多节点命令执行',
          icon: 'mdi-apple-keyboard-command',
          color: 'deep-purple',
          location: clusterExecutionLocation(),
        },
        {
          id: 'file_send',
          label: '文件分发',
          desc: '集群文件批量分发',
          icon: 'mdi-folder-sync-outline',
          color: 'info',
          location: clusterFileSendLocation(),
        },
        {
          id: 'tasks',
          label: '集群任务',
          desc: '定时与周期任务',
          icon: 'mdi-calendar-clock',
          color: 'teal',
          location: clusterTaskLocation(),
        },
        {
          id: 'maintenance',
          label: '滚动维护',
          desc: '节点灰度与维护排空',
          icon: 'mdi-wrench-clock',
          color: 'amber',
          location: clusterMaintenanceLocation(),
        },
        {
          id: 'drift',
          label: '配置核查',
          desc: '配置基线校验比对',
          icon: 'mdi-shield-sync-outline',
          color: 'orange',
          location: driftDetectionLocation(),
        },
        {
          id: 'playbooks',
          label: '运维流程',
          desc: '多步骤操作编排与命令模板',
          icon: 'mdi-script-text-outline',
          color: 'indigo',
          location: playbooksLocation(),
        },
        {
          id: 'audit',
          label: '审计日志',
          desc: '操作记录与安全审计',
          icon: 'mdi-history',
          color: 'blue-grey',
          location: auditLocation(),
        },
        {
          id: 'message',
          label: '消息中心',
          desc: '系统通知与告警事件',
          icon: 'mdi-bell-outline',
          color: 'pink',
          location: messageLocation(),
        },
      ]
    },
    visibleShortcuts(): ShortcutItem[] {
      return this.allShortcuts.filter((item) => canNavigate(this.$router, item.location))
    },
  },
  methods: {
    handleLaunch(item: ShortcutItem) {
      navigateTo(this.$router, item.location)
    },
  },
})
</script>

<template>
  <div class="quick-shortcuts dashboard-module-body">
    <div v-if="visibleShortcuts.length === 0" class="dashboard-module-empty">
      暂无可用的快捷操作权限
    </div>
    <div v-else class="quick-shortcuts__grid">
      <button
        v-for="item in visibleShortcuts"
        :key="item.id"
        type="button"
        class="quick-shortcuts__tile"
        :class="`quick-shortcuts__tile--${item.color}`"
        :title="`${item.label} · ${item.desc}`"
        @click="handleLaunch(item)"
      >
        <div class="quick-shortcuts__icon-wrap">
          <v-icon :icon="item.icon" size="18" class="quick-shortcuts__icon" />
        </div>
        <div class="quick-shortcuts__content">
          <span class="quick-shortcuts__label">{{ item.label }}</span>
          <span class="quick-shortcuts__desc">{{ item.desc }}</span>
        </div>
      </button>
    </div>
  </div>
</template>

<style scoped>
.quick-shortcuts {
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overflow-x: hidden;
  padding-bottom: 4px;
}

.quick-shortcuts__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(122px, 1fr));
  gap: 8px;
  width: 100%;
}

.quick-shortcuts__tile {
  appearance: none;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  background: rgba(var(--v-theme-surface-variant), 0.35);
  border-radius: 6px;
  padding: 7px 10px;
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  text-align: left;
  transition: transform var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)), opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
  color: rgb(var(--v-theme-on-surface));
  min-width: 0;
}

.quick-shortcuts__tile:hover {
  transform: translateY(-2px);
  background: rgba(var(--v-theme-surface-variant), 0.7);
  border-color: rgba(var(--v-theme-primary), 0.5);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
}

.quick-shortcuts__tile:active {
  transform: translateY(0);
}

.quick-shortcuts__icon-wrap {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: rgba(var(--v-theme-surface), 0.9);
  transition: transform var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)), opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.quick-shortcuts__tile:hover .quick-shortcuts__icon-wrap {
  transform: scale(1.06);
}

/* 颜色变体 */
.quick-shortcuts__tile--primary .quick-shortcuts__icon { color: rgb(var(--v-theme-primary)); }
.quick-shortcuts__tile--deep-purple .quick-shortcuts__icon { color: #7c4dff; }
.quick-shortcuts__tile--info .quick-shortcuts__icon { color: rgb(var(--v-theme-info)); }
.quick-shortcuts__tile--teal .quick-shortcuts__icon { color: #00bfa5; }
.quick-shortcuts__tile--amber .quick-shortcuts__icon { color: #ffab00; }
.quick-shortcuts__tile--orange .quick-shortcuts__icon { color: #ff6d00; }
.quick-shortcuts__tile--indigo .quick-shortcuts__icon { color: #536dfe; }
.quick-shortcuts__tile--blue-grey .quick-shortcuts__icon { color: #78909c; }
.quick-shortcuts__tile--pink .quick-shortcuts__icon { color: #ff4081; }

.quick-shortcuts__content {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.quick-shortcuts__label {
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.25;
  color: rgb(var(--v-theme-on-surface));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.quick-shortcuts__desc {
  font-size: 10.5px;
  line-height: 1.25;
  color: rgba(var(--v-theme-on-surface), 0.55);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-top: 1px;
}
</style>
