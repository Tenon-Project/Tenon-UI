<template>
  <div
    class="timeline-message-actions"
    :class="{ 'is-visible': alwaysVisible || hovered }"
  >
    <!-- 时间戳放在按钮组最左，只在悬停时出现；常驻会让每条消息多占一行。 -->
    <time v-if="timeLabel" class="timeline-message-actions__time">{{ timeLabel }}</time>
    <button
      v-for="action in actions"
      :key="action.key"
      type="button"
      class="timeline-message-actions__btn"
      :title="action.label"
      :aria-label="action.label"
      @click.stop="$emit('action', action.key)"
    >
      <v-icon :icon="action.icon" size="14" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

/** 消息操作的类型。 */
export type MessageActionKey = 'copy' | 'edit' | 'regenerate'

const props = withDefaults(defineProps<{
  /** 是否是助手消息（决定是否提供"重新生成"）。 */
  assistant?: boolean
  /**
   * 是否允许编辑。
   *
   * 只有最新一条用户消息可以编辑：后端按"最后一条用户消息"校验，编辑中间
   * 某条会连带删除其后整段对话。
   */
  editable?: boolean
  /** 是否常驻显示；否则只在悬停时出现。 */
  alwaysVisible?: boolean
  /** 当前是否处于悬停态（由父组件传入，便于整行响应）。 */
  hovered?: boolean
  /** 是否正在流式输出；流式期间不提供操作，避免对半成品执行。 */
  streaming?: boolean
  /** 悬停时显示在按钮组左侧的时间。 */
  timeLabel?: string
}>(), {
  assistant: false,
  editable: false,
  alwaysVisible: false,
  hovered: false,
  streaming: false,
  timeLabel: '',
})

defineEmits<{ action: [key: MessageActionKey] }>()

const { t } = useI18n()

const actions = computed(() => {
  // 流式中不给操作：此时正文还在增长，复制拿到的是半截内容。
  if (props.streaming) return []
  const list: Array<{ key: MessageActionKey; icon: string; label: string }> = [
    { key: 'copy', icon: 'mdi-content-copy', label: t('agent.workspace.messageActions.copy') },
  ]
  if (props.editable) {
    list.push({
      key: 'edit',
      icon: 'mdi-pencil-outline',
      label: t('agent.workspace.messageActions.edit'),
    })
  }
  if (props.assistant) {
    list.push({
      key: 'regenerate',
      icon: 'mdi-refresh',
      label: t('agent.workspace.messageActions.regenerate'),
    })
  }
  return list
})
</script>

<style scoped>
.timeline-message-actions {
  display: inline-flex;
  gap: 2px;
  align-items: center;
  opacity: 0;
  transition: opacity var(--agent-motion-fast) var(--agent-motion-ease);
}

/* 悬停或键盘聚焦时显示：只靠 hover 会让键盘用户完全够不到这些操作。 */
.timeline-message-actions.is-visible,
.timeline-message-actions:focus-within {
  opacity: 1;
}

.timeline-message-actions__time {
  margin-right: 4px;
  color: var(--agent-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.timeline-message-actions__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--agent-muted);
  cursor: pointer;
  transition:
    background var(--agent-motion-fast) var(--agent-motion-ease),
    color var(--agent-motion-fast) var(--agent-motion-ease);
}

.timeline-message-actions__btn:hover {
  background: var(--agent-surface-variant);
  color: var(--agent-text);
}

.timeline-message-actions__btn:focus-visible {
  outline: 2px solid var(--agent-accent);
  outline-offset: 1px;
}
</style>