<template>
  <!--
    面板在有触发的补全上下文时就显示，即使候选为空。
    如果空候选时直接隐藏面板，用户输入 `/` 后看不到任何反应，会以为
    "命令功能不存在"而不是"当前没有可用命令"。
  -->
  <div
    v-if="open"
    class="composer-completion"
    role="listbox"
    :aria-label="ariaLabel"
  >
    <div class="composer-completion__head">
      <span>{{ ariaLabel }}</span>
      <kbd v-if="items.length" class="composer-completion__hint">{{ hintText }}</kbd>
    </div>
    <ul v-if="items.length" class="composer-completion__list">
      <li
        v-for="(item, index) in items"
        :key="item.value"
        class="composer-completion__item"
        :class="{ 'is-active': index === activeIndex }"
        role="option"
        :aria-selected="index === activeIndex"
        @mousedown.prevent="select(index)"
        @mouseenter="activeIndex = index"
      >
        <v-icon
          class="composer-completion__icon"
          :icon="trigger === 'command' ? 'mdi-console-line' : 'mdi-puzzle-outline'"
          size="14"
        />
        <span class="composer-completion__label">{{ item.label }}</span>
        <span v-if="item.description" class="composer-completion__desc">{{ item.description }}</span>
      </li>
    </ul>
    <p v-else class="composer-completion__empty">{{ emptyText }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { CompletionItem, CompletionTrigger } from '../../../composables/useCompletion.ts'

const props = withDefaults(defineProps<{
  items: CompletionItem[]
  trigger: CompletionTrigger
  activeIndex: number
  /** 是否展示面板（已识别到补全上下文）。 */
  open: boolean
  /** 当前查询串；用于空态文案里回显用户输入。 */
  query: string
}>(), {
  activeIndex: 0,
})

const emit = defineEmits<{ select: [index: number] }>()

const { t } = useI18n()

/** 面板标题：说明当前补全的是哪类对象。 */
const ariaLabel = computed(() => (
  props.trigger === 'command'
    ? t('agent.workspace.completion.commands')
    : t('agent.workspace.completion.tools')
))

/** 键盘提示：只写最关键的三个键，写多了没人读。 */
const hintText = computed(() => t('agent.workspace.completion.hint'))

/**
 * 空态文案。
 *
 * 区分「没有任何候选」（功能可用但清单为空）与「查询无匹配」（打错了），
 * 两者给用户的下一步动作完全不同：前者要去配置页加技能，后者要改输入。
 */
const emptyText = computed(() => {
  if (!props.query) {
    return props.trigger === 'command'
      ? t('agent.workspace.completion.noCommands')
      : t('agent.workspace.completion.noTools')
  }
  return t('agent.workspace.completion.noMatch', { query: props.query })
})

/** 鼠标按下即选中：用 mousedown 而不是 click，避免 textarea 先失焦
    导致选区丢失、补全位置计算错误。 */
function select(index: number) {
  emit('select', index)
}
</script>

<style scoped>
.composer-completion {
  position: absolute;
  /* 必须高于宿主 AppBar / 菜单浮层：面板上边缘会越过工作区顶端，
     z-index 太低会被 `v-toolbar__content` 盖住（elementFromPoint 会命中
     toolbar 而不是面板），表现为"面板存在但看不见"。
     用工作区既定的 `--agent-z-base`（2500），与其它浮层同一层级。 */
  z-index: var(--agent-z-base, 2500);
  bottom: calc(100% + 6px);
  left: 8px;
  width: min(420px, calc(100% - 16px));
  padding: 4px;
  border: 1px solid var(--agent-border);
  border-radius: var(--agent-radius);
  background: var(--agent-bg-raised);
  box-shadow: 0 8px 24px rgba(24, 24, 27, 0.16);
}

.composer-completion__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px 6px;
  color: var(--agent-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.composer-completion__hint {
  padding: 1px 5px;
  border: 1px solid var(--agent-border);
  border-radius: 4px;
  background: var(--agent-bg-subtle);
  font-family: inherit;
  font-size: 10px;
  font-weight: 500;
}

.composer-completion__list {
  max-height: 240px;
  padding: 0;
  margin: 0;
  overflow-y: auto;
  list-style: none;
}

.composer-completion__item {
  display: grid;
  grid-template-columns: 16px minmax(0, auto) minmax(0, 1fr);
  gap: 8px;
  align-items: baseline;
  padding: 6px 8px;
  border-radius: 6px;
  color: var(--agent-text);
  cursor: pointer;
  font-size: 13px;
}

/* 用背景色而不是仅靠颜色变化标示激活项：深色主题下颜色差异不够明显。 */
.composer-completion__item.is-active {
  background: var(--agent-surface-variant);
}

.composer-completion__label {
  overflow: hidden;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.composer-completion__desc {
  overflow: hidden;
  color: var(--agent-muted);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.composer-completion__icon {
  color: var(--agent-muted);
}

.composer-completion__empty {
  padding: 8px;
  margin: 0;
  color: var(--agent-muted);
  font-size: 12px;
  line-height: 1.5;
}
</style>