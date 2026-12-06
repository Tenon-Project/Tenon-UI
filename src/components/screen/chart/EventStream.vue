<template>
  <div class="event-stream" ref="containerRef">
    <div v-if="data.length === 0" class="no-data text-center py-4">
      <v-icon size="28" color="grey">mdi-bell-off-outline</v-icon>
      <div class="text-caption mt-1" style="color: rgba(255,255,255,0.4)">{{ $t('screen.charts.empty.noEvents') }}</div>
    </div>
    <div v-for="(event, i) in data" :key="i" class="event-item">
      <div class="event-level-badge" :class="'level-' + (event.level || 'info').toLowerCase()">
        {{ levelLabel(event.level) }}
      </div>
      <div class="event-content">
        <div class="event-desc">{{ event.description }}</div>
        <div class="event-meta">
          <span class="event-node">{{ event.node_name }}</span>
          <span class="event-time">{{ displayDateTime(event.time) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { displayBrowserDateTime } from '@/shared/time/datetime'

interface EventStreamItem {
  level?: 'Info' | 'Warning' | 'Error' | 'Critical' | string
  description: string
  node_name: string
  time: string
}

withDefaults(defineProps<{
  data?: EventStreamItem[]
}>(), {
  data: () => [],
})

const { t } = useI18n()
const displayDateTime = (value: string) => displayBrowserDateTime(value, value || '--')
const levelLabel = (level?: string) => {
  const map = {
    Info: t('screen.charts.eventLevels.info'),
    Warning: t('screen.charts.eventLevels.warning'),
    Error: t('screen.charts.eventLevels.error'),
    Critical: t('screen.charts.eventLevels.critical'),
  }
  return (level && map[level as keyof typeof map]) || level || t('screen.charts.eventLevels.info')
}
</script>

<style scoped>
.event-stream {
  max-height: 100%;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(0, 229, 255, 0.3) transparent;
}
.event-item {
  display: flex;
  gap: 8px;
  padding: 5px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  align-items: flex-start;
}
.event-level-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 3px;
  font-weight: 600;
  white-space: nowrap;
  min-width: 32px;
  text-align: center;
}
.level-info { background: rgba(0, 229, 255, 0.15); color: rgba(0, 229, 255, 0.9); }
.level-warning { background: rgba(255, 152, 0, 0.15); color: rgba(255, 152, 0, 0.9); }
.level-error { background: rgba(239, 83, 80, 0.15); color: rgba(239, 83, 80, 0.9); }
.level-critical { background: rgba(239, 83, 80, 0.3); color: #ef5350; }
.event-content {
  flex: 1;
  min-width: 0;
}
.event-desc {
  color: rgba(255, 255, 255, 0.85);
  font-size: 12px;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.event-meta {
  display: flex;
  justify-content: space-between;
  margin-top: 2px;
}
.event-node {
  color: rgba(0, 229, 255, 0.7);
  font-size: 10px;
}
.event-time {
  color: rgba(255, 255, 255, 0.4);
  font-size: 10px;
}
.no-data { color: rgba(255, 255, 255, 0.4); }
</style>
