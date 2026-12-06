<template>
  <div class="audit-stream" ref="containerRef">
    <div v-if="data.length === 0" class="no-data text-center py-4">
      <v-icon size="28" color="grey">mdi-shield-lock-outline</v-icon>
      <div class="text-caption mt-1" style="color: rgba(255,255,255,0.4)">{{ $t('screen.charts.empty.noOperation') }}</div>
    </div>
    <div v-for="(log, i) in data" :key="i" class="audit-item">
      <div class="audit-icon">
        <v-icon size="14" color="cyan-accent-3">mdi-account-outline</v-icon>
      </div>
      <div class="audit-content">
        <div class="audit-action">
          <span class="audit-user">{{ log.user }}</span>
          <span class="audit-module">{{ log.module }}</span>
        </div>
        <div class="audit-detail">{{ log.action }}</div>
      </div>
      <div class="audit-time">{{ displayDateTime(log.time) }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { displayBrowserDateTime } from '@/shared/time/datetime'

interface AuditStreamItem {
  user: string
  module: string
  action: string
  time: string
}

withDefaults(defineProps<{
  data?: AuditStreamItem[]
}>(), {
  data: () => [],
})

const displayDateTime = (value: string) => displayBrowserDateTime(value, value || '--')
</script>

<style scoped>
.audit-stream {
  max-height: 100%;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(0, 229, 255, 0.3) transparent;
}
.audit-item {
  display: flex;
  gap: 6px;
  padding: 4px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  align-items: flex-start;
}
.audit-icon {
  flex-shrink: 0;
  margin-top: 2px;
}
.audit-content {
  flex: 1;
  min-width: 0;
}
.audit-action {
  display: flex;
  gap: 6px;
  align-items: baseline;
}
.audit-user {
  color: rgba(0, 229, 255, 0.9);
  font-size: 11px;
  font-weight: 600;
}
.audit-module {
  color: rgba(255, 255, 255, 0.5);
  font-size: 10px;
}
.audit-detail {
  color: rgba(255, 255, 255, 0.75);
  font-size: 11px;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.audit-time {
  color: rgba(255, 255, 255, 0.35);
  font-size: 10px;
  white-space: nowrap;
  flex-shrink: 0;
}
.no-data { color: rgba(255, 255, 255, 0.4); }
</style>
