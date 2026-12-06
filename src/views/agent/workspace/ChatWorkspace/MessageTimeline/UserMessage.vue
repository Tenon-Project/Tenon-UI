<template>
  <article
    class="timeline-user-message"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
  >
    <div class="timeline-user-message__body">
      <p>{{ event.content }}</p>
      <div v-if="event.attachments.length" class="timeline-user-message__attachments">
        <v-chip v-for="item in event.attachments" :key="item.artifact_id" size="small">
          {{ item.name }}
        </v-chip>
      </div>
    </div>
    <!-- 按钮组在气泡**下方**、右对齐：气泡本身保持贴右，操作条不参与
         横向排布，否则会把气泡挤向中间。 -->
    <MessageActions
      class="timeline-user-message__actions"
      :editable="editable"
      :hovered="hovered"
      :time-label="timeLabel"
      @action="$emit('action', $event)"
    />
  </article>
</template>

<script setup lang="ts">
import type { UserMessageEvent } from '../../../types/events.ts'
import type { MessageActionKey } from './MessageActions.vue'
import { computed, ref } from 'vue'
import MessageActions from './MessageActions.vue'

/**
 * 用户消息气泡。
 *
 * 气泡右对齐、无头像；操作条（时间 + 复制 + 编辑）在气泡下方右对齐，
 * 只在悬停时显示。编辑仅对最新一条开放——后端按"最后一条用户消息"
 * 校验，编辑中间某条会连带删除其后整段对话。
 */
const props = withDefaults(defineProps<{
  event: UserMessageEvent
  /** 是否是会话里最新的一条用户消息（决定是否提供编辑）。 */
  editable?: boolean
}>(), {
  editable: false,
})
defineEmits<{ action: [key: MessageActionKey] }>()

/** 悬停时显示的本地时间。 */
const timeLabel = computed(() => new Date(props.event.timestamp).toLocaleTimeString())

/** 整行悬停态：操作条只在悬停时出现。 */
const hovered = ref(false)
</script>

<style scoped>
.timeline-user-message {
  display: flex;
  /* 纵向堆叠：气泡在上，操作条在下。操作条若与气泡并排会挤走气泡的
     右对齐位置（实测表现是"用户消息看起来居中"）。 */
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  min-width: 0;
}

/* 操作条：悬停才出现，高度固定 24px，显隐时不改变行高。
   放右侧与气泡末端对齐，符合"操作属于这条消息"的语义。 */
.timeline-user-message__actions {
  height: 24px;
}

.timeline-user-message__body {
  max-width: min(640px, 82%);
  padding: 10px 14px;
  border-radius: var(--agent-bubble-radius, 16px);
  background: var(--agent-user-bubble-bg, var(--agent-bg-subtle));
}

.timeline-user-message p {
  margin: 0;
  color: var(--agent-text);
  font-size: var(--agent-message-font-size, 14px);
  line-height: var(--agent-message-line-height, 1.68);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.timeline-user-message__attachments {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
</style>