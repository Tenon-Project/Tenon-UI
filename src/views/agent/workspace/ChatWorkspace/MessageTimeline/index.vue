<template>
  <section class="message-timeline">
    <!--
      虚拟滚动由 @tanstack/vue-virtual 负责：动态测量每行真实高度，并在
      未读区间之前插入内容时自动保持视口（prepend 锚定），不需要手算像素。
      滚动面与标记都归本组件：外层 section 是定位上下文，
      `message-timeline__scroll` 是唯一滚动容器。
    -->
    <div
      v-if="entries.length"
      ref="scrollRef"
      class="message-timeline__scroll"
      @scroll.passive="handleScroll"
    >
      <div class="message-timeline__sizer" :style="sizerStyle">
        <div
          v-for="row in virtualRows"
          :key="row.key"
          :ref="measureRow(row.index)"
          :data-index="row.index"
          class="message-timeline__item"
          :style="row.style"
        >
          <div
            class="message-timeline__row"
            :data-event-id="row.entry.eventId"
            :class="{
              'is-turn-start': isTurnStart(row.entry),
              'is-first-row': row.index === 0,
              'is-last-row': row.index === keyedEntries.length - 1,
            }"
          >
            <ProcessGroup
              v-if="row.entry.kind === 'process_group'"
              :group="row.entry"
              @tool-action="$emit('tool-action', $event)"
            />
            <ToolCallCard
              v-else-if="row.entry.kind === 'tool_call'"
              :event="row.entry"
              :index="row.index"
              @tool-action="$emit('tool-action', $event)"
            />
            <UserMessage
              v-else-if="row.entry.kind === 'user_message'"
              :event="row.entry"
              :editable="row.entry.eventId === latestUserEventId"
              @action="$emit('message-action', { event: row.entry, action: $event })"
            />
            <AssistantMessage
              v-else-if="row.entry.kind === 'assistant_text'"
              :event="row.entry"
              @action="$emit('message-action', { event: row.entry, action: $event })"
            />
            <ApprovalCard
              v-else-if="row.entry.kind === 'approval_request'"
              :event="row.entry"
              @approve="$emit('approve', $event)"
              @reject="$emit('reject', $event)"
              @allow-session="$emit('allow-session', $event)"
            />
            <ArtifactCard v-else-if="row.entry.kind === 'artifact'" :event="row.entry" />
            <ChangeSummaryCard v-else-if="row.entry.kind === 'file_change'" :event="row.entry" />
            <ErrorEvent v-else-if="row.entry.kind === 'error'" :event="row.entry" />
          </div>
        </div>
      </div>
    </div>

    <Transition name="agent-motion-fade">
      <v-btn
        v-if="hasNewItems || showJumpToLatest"
        class="message-timeline__new"
        color="primary"
        size="small"
        variant="flat"
        prepend-icon="mdi-arrow-down"
        @click="jumpToLatest()"
      >
        {{ hasNewItems ? t('agent.workspace.timeline.newMessages') : t('agent.workspace.messageActions.jumpToLatest') }}
      </v-btn>
    </Transition>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useVirtualizer } from '@tanstack/vue-virtual'
import type { AgentEvent, ApprovalRequestEvent, ToolCardActionEvent } from '../../../types/events.ts'
import type { MessageActionKey } from './MessageActions.vue'
import { useAutoScroll } from '../../../composables/useAutoScroll.ts'
import UserMessage from './UserMessage.vue'
import AssistantMessage from './AssistantMessage.vue'
import ProcessGroup from './ProcessGroup.vue'
import ToolCallCard from './ToolCallCard.vue'
import ApprovalCard from './ApprovalCard.vue'
import ArtifactCard from './ArtifactCard.vue'
import ChangeSummaryCard from './ChangeSummaryCard.vue'
import ErrorEvent from './ErrorEvent.vue'
import { groupTimelineEvents } from './grouping.ts'
import type { TimelineEntry } from './grouping.ts'

/** 消息操作事件：带上目标消息，调用方无需再按 id 反查。 */
export interface MessageActionEvent {
  event: AgentEvent
  action: MessageActionKey
}

/** 单行高度估算；真实高度由 measureElement 动态测量。 */
const ESTIMATED_ROW_HEIGHT = 96

/** 视口外额外渲染的行数，减少快速滚动时的空白。 */
const OVERSCAN = 6

const props = withDefaults(defineProps<{
  events?: AgentEvent[]
}>(), {
  events: () => [],
})

const emit = defineEmits<{
  approve: [payload: { event: ApprovalRequestEvent; otpCode: string; trustSeconds?: number }]
  reject: [event: ApprovalRequestEvent]
  'allow-session': [payload: { event: ApprovalRequestEvent; otpCode: string; trustSeconds?: number; remember?: boolean; grantLifetime?: 'session' | 'until' | 'forever' }]
  'tool-action': [payload: ToolCardActionEvent]
  'message-action': [payload: MessageActionEvent]
}>()

const { t } = useI18n()
const { hasNewItems, onScroll } = useAutoScroll()

const scrollRef = ref<HTMLElement | null>(null)
const scrollEl = computed(() => scrollRef.value)

const entries = computed<TimelineEntry[]>(() => (
  // `connection` 事件（连接状态）不在时间线渲染，必须在这里滤掉：
  // 它没有对应组件，进去只会渲染成空的 `.message-timeline__row`，
  // 撑出十几个像素的空白行，并让总高度偏大（实测尾部 4 个空行）。
  groupTimelineEvents(props.events).filter((entry) => entry.kind !== 'connection')
))

/**
 * 供虚拟滚动使用的条目列表。
 *
 * 历史全量已由 store 一次取回，这里只做投影与补齐 key，不做分页。
 */
const keyedEntries = computed<TimelineEntry[]>(() => (
  entries.value.map((entry, index) => (
    entry.eventId ? entry : { ...entry, eventId: `${entry.kind}-${index}-${entry.timestamp}` }
  ))
))

/**
 * 最后一条用户消息的稳定 id。
 *
 * 只有它允许编辑：后端按"最后一条用户消息"校验，编辑中间某条会连带
 * 删除其后整段对话。这里按 id 而不是下标判断，避免流式合并改变下标后
 * 编辑入口错位。
 */
const latestUserEventId = computed(() => {
  for (let index = keyedEntries.value.length - 1; index >= 0; index -= 1) {
    const entry = keyedEntries.value[index]
    if (entry?.kind === 'user_message') return entry.eventId
  }
  return ''
})

/**
 * 聊天场景的虚拟滚动配置。
 *
 * 直接用 TanStack 的 end-anchored 模式（官方 chat 指南）：
 * - `anchorTo: 'end'`：向前 prepend 时按稳定 key 找回原条目并自动调整偏移，
 *   不需要手写锚点还原；
 * - `followOnAppend`：只有用户本来就在底部时才跟随新内容；
 * - `scrollEndThreshold`：距底多少像素算"在底部"。
 */
const virtualizer = useVirtualizer(computed(() => ({
  count: keyedEntries.value.length,
  getScrollElement: () => scrollEl.value,
  estimateSize: () => ESTIMATED_ROW_HEIGHT,
  overscan: OVERSCAN,
  // 稳定 key 是 prepend 锚定的前提：用下标做 key 时，插入历史后每条消息
  // 都换了下标，虚拟器无法识别"同一条消息"。
  getItemKey: (index: number) => keyedEntries.value[index]?.eventId ?? index,
  anchorTo: 'end' as const,
  followOnAppend: true,
  scrollEndThreshold: 80,
})))

const virtualRows = computed(() => {
  const entries = keyedEntries.value
  const rows = []
  for (const item of virtualizer.value.getVirtualItems()) {
    const entry = entries[item.index]
    // 索引超出当前条目数时跳过：count 与 entries 在数据切换的瞬间可能
    // 短暂不一致，渲染空行会在列表尾部留下占位空白（实测 4 个 14px 空行）。
    if (!entry) continue
    rows.push({
      index: item.index,
      key: entry.eventId,
      entry,
      style: {
        position: 'absolute' as const,
        top: '0px',
        left: '0px',
        width: '100%',
        transform: `translateY(${item.start}px)`,
      },
    })
  }
  return rows
})

const sizerStyle = computed(() => ({
  height: `${virtualizer.value.getTotalSize()}px`,
  position: 'relative' as const,
  width: '100%',
}))

/**
 * 行测量 ref。
 *
 * TanStack 需要用真实 DOM 测量每行高度；返回一个稳定的函数避免每次
 * 渲染都重建回调、导致重复测量。
 */
const measureRefs = new Map<number, (el: unknown) => void>()

function measureRow(index: number): (el: unknown) => void {
  let fn = measureRefs.get(index)
  if (!fn) {
    fn = (el: unknown) => {
      if (el instanceof HTMLElement) virtualizer.value.measureElement(el)
    }
    measureRefs.set(index, fn)
  }
  return fn
}

/**
 * 判断某一行是否是「新一轮对话」的起点。
 *
 * 用户消息上方留更大间距，把轮次边界显性化，避免整段对话等密度的
 * 文字墙。
 */
function isTurnStart(entry: { kind: string }): boolean {
  return entry.kind === 'user_message'
}

/** 用户是否停在底部；用于决定"跳到最新"按钮的显隐。 */
const isAtEnd = ref(true)

const showJumpToLatest = computed(() => !isAtEnd.value || hasNewItems.value)

/** 是否正在执行程序性滚动（首屏定位 / 跳到底部），期间不更新贴底状态。 */
let programmaticScroll = false

function handleScroll() {
  onScroll()
  if (programmaticScroll) return
  isAtEnd.value = virtualizer.value.isAtEnd()
}

/**
 * 滚到最新位置。
 *
 * 用 `scrollToEnd()`：end-anchored 模式下它按虚拟器自己的 offset 表定位，
 * 比 `scrollTop = scrollHeight` 准（后者在测量未收敛时会留下偏差）。
 */
function jumpToLatest(smooth = false) {
  programmaticScroll = true
  virtualizer.value.scrollToEnd({ behavior: smooth ? 'smooth' : 'auto' })
  isAtEnd.value = true
  // 平滑滚动会持续若干帧，期间不能让 handleScroll 改判定。
  window.setTimeout(() => { programmaticScroll = false }, smooth ? 600 : 120)
}

/**
 * 数据首次装入时落到最新消息。
 *
 * 历史是一次性全量取回的，不存在"向前插入"的后续变化，因此只需要在
 * 首屏渲染完成后定位一次。之后新到达的消息由 `followOnAppend` 负责跟随。
 */
watch(() => keyedEntries.value.length, async (length, previous) => {
  if (!length) return
  await nextTick()
  if (previous === 0 || isAtEnd.value) {
    programmaticScroll = true
    virtualizer.value.scrollToEnd()
    // 首屏定位是程序行为：`handleScroll` 会在测量收敛过程中读到中间态，
    // 把 isAtEnd 误判为 false（表现为刷新后明明在底部却显示「回到最新」）。
    // 定位后等测量稳定，再以虚拟器的权威判定覆盖一次。
    settleAtEnd()
    window.setTimeout(() => { programmaticScroll = false }, 200)
  }
}, { flush: 'post', immediate: true })

/**
 * 等待测量稳定后重新确认贴底状态。
 *
 * 逐帧重试若干次：新条目的高度是动态测量的，`isAtEnd()` 在收敛前
 * 会返回 false。任一次判定为真即可停止。
 */
function settleAtEnd() {
  let attempts = 0
  const step = () => {
    attempts += 1
    if (virtualizer.value.isAtEnd()) {
      isAtEnd.value = true
      return
    }
    if (attempts < 20) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

function measureRootHeight() {
  const el = scrollRef.value
  if (!el) return
  virtualizer.value.measure()
}

let resizeObserver: ResizeObserver | null = null

onMounted(() => {
  resizeObserver = new ResizeObserver(measureRootHeight)
  if (scrollRef.value) resizeObserver.observe(scrollRef.value)
  jumpToLatest()
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
  measureRefs.clear()
})
</script>

<style scoped>
.message-timeline {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  overscroll-behavior: contain;
  background: var(--agent-bg);
}

/* 唯一滚动容器。 */
.message-timeline__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.message-timeline__sizer {
  position: relative;
  width: 100%;
}

.message-timeline__item {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
}

.message-timeline__row {
  max-width: var(--agent-timeline-max-width, 760px);
  margin: 0 auto;
  padding: calc(var(--agent-row-gap, 6px) + 1px) 20px;
}

.message-timeline__row.is-first-row {
  padding-top: 20px;
}

.message-timeline__row.is-turn-start:not(.is-first-row) {
  padding-top: 22px;
}

.message-timeline__row.is-last-row {
  padding-bottom: 8px;
}

.message-timeline__new {
  position: absolute;
  bottom: 12px;
  left: 50%;
  z-index: 2;
  transform: translateX(-50%);
  box-shadow: 0 4px 14px rgba(24, 24, 27, 0.14);
}

@media (max-width: 640px) {
  .message-timeline__row {
    padding: 6px 12px;
  }
}
</style>