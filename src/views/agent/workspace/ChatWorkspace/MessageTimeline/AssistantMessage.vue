<template>
  <article
    class="timeline-assistant-message"
    :class="{ 'is-streaming': event.isStreaming }"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
  >
    <div class="timeline-assistant-message__content agent-markdown" v-html="renderedContent" />
    <span v-if="event.isStreaming" class="timeline-assistant-message__cursor" />
    <MessageActions
      v-if="!event.isStreaming"
      class="timeline-assistant-message__actions"
      assistant
      :hovered="hovered"
      @action="$emit('action', $event)"
    />
  </article>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AssistantTextEvent } from '../../../types/events.ts'
import type { MessageActionKey } from './MessageActions.vue'
import { renderMarkdown } from '../../../utils/markdown.ts'
import MessageActions from './MessageActions.vue'

/**
 * 助手消息正文。
 *
 * 版式对齐 assistant-ui：无头像栏、无气泡底、通栏排版。原来的 24px 头像列
 * 会让正文左侧永久缩进 34px，加上工具卡/状态行都按缩进对齐，整条时间线
 * 的可用宽度被吃掉一截；助手身份由「无气泡 + 通栏」本身表达，头像不再
 * 承担识别作用。
 *
 * 正文富文本样式放在工作区级的 `.agent-markdown`（见 AgentWorkspace.vue），
 * 因为流式消息、错误提示、导出预览都要用同一套排版，各自 scoped 复制一份
 * 会漂移。
 */
const props = defineProps<{ event: AssistantTextEvent }>()
defineEmits<{ action: [key: MessageActionKey] }>()

const renderedContent = computed(() => renderMarkdown(props.event.content || '', { streaming: props.event.isStreaming }))

/** 整行悬停态：操作条只在悬停时出现，避免每条消息都常驻一排图标。 */
const hovered = ref(false)
</script>

<style scoped>
.timeline-assistant-message {
  max-width: 100%;
  min-width: 0;
  color: var(--agent-text);
  font-size: var(--agent-message-font-size, 14px);
  line-height: var(--agent-message-line-height, 1.68);
  overflow-wrap: anywhere;
}

.timeline-assistant-message__content {
  min-width: 0;
  overflow-wrap: anywhere;
}

/* 操作条紧贴正文下方，高度固定 24px：切换显隐时不改变行高，
   否则鼠标移入会让整条时间线跳动一格。 */
.timeline-assistant-message__actions {
  height: 24px;
  margin-top: 2px;
}

.timeline-assistant-message__cursor {
  display: inline-block;
  width: 7px;
  height: 1.05em;
  margin-left: 2px;
  border-radius: 1px;
  background: var(--agent-running);
  vertical-align: text-bottom;
  animation: cursor-blink 1s steps(2, start) infinite;
}

@keyframes cursor-blink {
  50% { opacity: 0; }
}
</style>