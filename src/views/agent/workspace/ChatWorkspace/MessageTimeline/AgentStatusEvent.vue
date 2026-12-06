<template>
  <div class="timeline-status-event" :class="`is-${event.phase}`">
    <v-icon :icon="icon" size="15" />
    <!--
      文案直接渲染、不加 Transition：原先用 `mode="out-in"` + `:key` 做切换，
      当 displayLabel 连着变两次（generating → completed）时，离场中的旧节点
      会被后续更新打断，旧文案（例如"正在思考"）滞留 DOM，即使 phase 已是
      completed。表现就是"结束了还显示在思考/运行中"。状态文案是信息而非
      装饰，不值得为它引入这个竞态。
    -->
    <span>{{ displayLabel }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AssistantStatusEvent } from '../../../types/events.ts'

const props = defineProps<{ event: AssistantStatusEvent }>()
const { t } = useI18n()

const displayLabel = computed(() => {
  const label = props.event.label?.trim()
  if (props.event.phase === 'completed') {
    const duration = formatDuration(props.event.durationMs || 0)
    return duration
      ? t('agent.workspace.timeline.processedWithDuration', { duration })
      : t('agent.workspace.timeline.processed')
  }
  if (props.event.phase === 'generating' && (!label || BACKEND_GENERATING_LABELS.has(label))) {
    return t('agent.workspace.timeline.thinking')
  }
  return label || t('agent.workspace.timeline.thinking')
})
const icon = computed(() => {
  if (props.event.phase === 'failed') return 'mdi-alert-circle-outline'
  if (props.event.phase === 'completed') return 'mdi-check-circle-outline'
  if (props.event.phase === 'waiting_approval') return 'mdi-timer-sand'
  return 'mdi-loading'
})

function formatDuration(ms: number) {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const seconds = Math.max(1, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return rest ? `${minutes}m ${rest}s` : `${minutes}m`
}
</script>

<script lang="ts">
/** 后端下发的通用生成态文案；命中时改用本地化的“正在思考”。 */
const BACKEND_GENERATING_LABELS = new Set(['Agent 正在生成回复', 'Agent 正在后台运行'])
</script>

<style scoped>
.timeline-status-event {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  width: fit-content;
  max-width: 100%;
  min-height: 26px;
  padding: 2px 0;
  color: var(--agent-muted);
  font-size: 12px;
  font-weight: 500;
}

.timeline-status-event.is-generating :deep(.v-icon),
.timeline-status-event.is-executing_tool :deep(.v-icon),
.timeline-status-event.is-aborting :deep(.v-icon) {
  animation: status-spin 0.9s linear infinite;
}

.timeline-status-event.is-failed {
  color: var(--agent-error);
}

.timeline-status-event.is-completed {
  display: flex;
  width: 100%;
  color: var(--agent-muted);
  font-weight: 500;
}

.timeline-status-event.is-completed :deep(.v-icon) {
  display: none;
}

@keyframes status-spin {
  to { transform: rotate(360deg); }
}
</style>
