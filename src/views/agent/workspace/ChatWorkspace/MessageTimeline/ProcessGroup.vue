<template>
  <section class="timeline-process-group" :class="{ 'is-active': group.active, 'is-expanded': expanded }">
    <button
      type="button"
      class="timeline-process-group__summary"
      :aria-expanded="expanded"
      :aria-controls="bodyId"
      @click="expanded = !expanded"
    >
      <v-icon
        class="timeline-process-group__icon"
        :icon="summaryIcon"
        size="15"
        :class="{ 'is-spinning': group.active }"
      />
      <strong class="timeline-process-group__label">{{ summaryLabel }}</strong>
      <span v-if="detailParts.length" class="timeline-process-group__detail">
        {{ detailParts.join(' · ') }}
      </span>
      <v-icon
        class="timeline-process-group__chevron"
        :icon="expanded ? 'mdi-chevron-up' : 'mdi-chevron-down'"
        size="15"
      />
    </button>

    <div class="agent-collapse" :class="{ 'is-open': expanded }">
      <div>
        <div :id="bodyId" class="timeline-process-group__body">
          <!--
            段内成员按原顺序逐个渲染：状态行、思考块。工具调用是顶层条目
            （不进折叠段），不在此渲染。
          -->
          <template v-for="member in group.members" :key="member.eventId">
            <AgentStatusEvent v-if="member.kind === 'assistant_status'" :event="member" />
            <ThinkingProcessEvent v-else-if="member.kind === 'assistant_thinking'" :event="member" />
          </template>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ToolCardActionEvent } from '../../../types/events.ts'
import type { ProcessGroupEntry } from './grouping.ts'
import AgentStatusEvent from './AgentStatusEvent.vue'
import ThinkingProcessEvent from './ThinkingProcessEvent.vue'

const props = defineProps<{ group: ProcessGroupEntry }>()
defineEmits<{ 'tool-action': [payload: ToolCardActionEvent] }>()

const { t } = useI18n()

/**
 * 展开态。
 *
 * 默认折叠：用户关心的是最终回答，过程内容只在需要复盘时才看。
 * 但**进行中自动展开**——工具正在跑时可以盯着进度；结束后自动折回去，
 * 避免长任务把最终回答挤出视口。
 */
const expanded = ref(props.group.active)

watch(() => props.group.active, (active, wasActive) => {
  if (wasActive && !active) expanded.value = false
})

/** 摘要图标：跟着段状态走，进行中显示旋转的加载图标。 */
const summaryIcon = computed(() => {
  if (props.group.active) return 'mdi-loading'
  // 工具失败不再在此显示：工具卡是顶层条目，自带红色失败态。
  const failed = props.group.members.some(
    (member) => member.kind === 'assistant_status' && member.phase === 'failed',
  )
  if (failed) return 'mdi-alert-circle-outline'
  return 'mdi-check-circle-outline'
})

/** 摘要主标签：进行中说"正在处理"，结束后说"处理过程"。 */
const summaryLabel = computed(() => (
  props.group.active
    ? t('agent.workspace.timeline.processRunning')
    : t('agent.workspace.timeline.processFinished')
))

/**
 * 摘要副文本：把段内值得一眼看到的信息拼成一行。
 *
 * 只保留计数类信息（文件数）与时长，不放具体命令或参数——折叠态的
 * 价值就是"不用读细节也知道发生了什么"。工具调用不在此计数：它们是
 * 顶层常驻条目，用户直接看得见。
 */
const detailParts = computed(() => {
  const parts: string[] = []
  const durations: number[] = []
  for (const member of props.group.members) {
    if (member.kind !== 'assistant_status') continue
    if (member.phase !== 'completed') continue
    const ms = member.durationMs || 0
    if (ms > 0) durations.push(ms)
  }
  if (durations.length) {
    const total = durations.reduce((sum, ms) => sum + ms, 0)
    parts.push(formatDuration(total))
  }
  return parts
})

/** 唯一 DOM id：段 key 已含事件 id，拼上固定前缀即可。 */
const bodyId = computed(() => `process-body-${props.group.eventId.replace(/[^a-zA-Z0-9_-]/g, '-')}`)

/** 把毫秒格式化成紧凑可读时长。 */
function formatDuration(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return rest ? `${minutes}m ${rest}s` : `${minutes}m`
}
</script>

<style scoped>
.timeline-process-group {
  display: grid;
  gap: 4px;
  min-width: 0;
  color: var(--agent-muted);
}

.timeline-process-group__summary {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  width: fit-content;
  max-width: 100%;
  min-height: 26px;
  padding: 2px 6px 2px 0;
  border: 0;
  border-radius: var(--agent-radius);
  background: transparent;
  color: inherit;
  text-align: left;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.timeline-process-group__summary:hover {
  color: var(--agent-text-muted);
}

.timeline-process-group__label {
  color: var(--agent-text-muted);
  font-size: 13px;
  font-weight: 500;
}

.timeline-process-group__detail {
  overflow: hidden;
  color: var(--agent-muted);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.timeline-process-group__icon.is-spinning {
  animation: process-spin 0.9s linear infinite;
}

/* 展开后给成员一个左缩进细线，明确"这些属于上面那段过程"。 */
.timeline-process-group__body {
  display: grid;
  gap: 6px;
  margin: 2px 0 2px 7px;
  padding-left: 12px;
  border-left: 1px solid var(--agent-border);
}

@keyframes process-spin {
  to { transform: rotate(360deg); }
}
</style>