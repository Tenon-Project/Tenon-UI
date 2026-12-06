<template>
  <v-menu
    location="top end"
    content-class="thinking-mode-menu-overlay"
    z-index="3600"
  >
    <template #activator="{ props: menuProps }">
      <v-btn
        v-bind="menuProps"
        class="thinking-mode-selector"
        data-test="thinking-mode-trigger"
        variant="text"
        density="comfortable"
        size="small"
        :disabled="disabled"
        :aria-label="t('agent.workspace.thinking.selectLevel')"
      >
        <template #prepend>
          <v-icon icon="mdi-brain" size="17" />
        </template>
        <span class="thinking-mode-selector__label">
          <span class="thinking-mode-selector__prefix">{{ t('agent.workspace.thinking.label') }}</span>{{ activeOption.shortLabel }}
        </span>
        <template #append>
          <v-icon icon="mdi-chevron-down" size="16" />
        </template>
      </v-btn>
    </template>

    <v-list
      class="thinking-mode-menu"
      data-test="thinking-mode-menu"
      density="comfortable"
      :aria-label="t('agent.workspace.thinking.menuTitle')"
    >
      <v-list-item
        v-for="option in options"
        :key="option.value"
        class="thinking-mode-menu__item"
        :class="{ 'is-selected': option.value === modelValue }"
        :active="option.value === modelValue"
        :aria-current="option.value === modelValue ? 'true' : undefined"
        :data-test="`thinking-mode-option-${option.value}`"
        rounded="lg"
        @click="select(option.value)"
      >
        <div class="thinking-mode-menu__copy">
          <span class="thinking-mode-menu__title">{{ option.label }}</span>
        </div>
        <template #append>
          <v-icon
            v-if="option.value === modelValue"
            class="thinking-mode-menu__check"
            color="primary"
            icon="mdi-check"
            size="24"
          />
        </template>
      </v-list-item>
    </v-list>
  </v-menu>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AgentThinkingMode } from '../../../types/session.ts'

const props = withDefaults(defineProps<{
  modelValue?: AgentThinkingMode
  disabled?: boolean
}>(), {
  modelValue: 'auto',
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [mode: AgentThinkingMode]
}>()

const { t } = useI18n()

const options = computed<Array<{
  value: AgentThinkingMode
  label: string
  shortLabel: string
  description: string
}>>(() => [
  {
    value: 'auto',
    label: t('agent.workspace.thinking.auto.label'),
    shortLabel: t('agent.workspace.thinking.auto.short'),
    description: t('agent.workspace.thinking.auto.description'),
  },
  {
    value: 'off',
    label: t('agent.workspace.thinking.off.label'),
    shortLabel: t('agent.workspace.thinking.off.short'),
    description: t('agent.workspace.thinking.off.description'),
  },
  {
    value: 'low',
    label: t('agent.workspace.thinking.low.label'),
    shortLabel: t('agent.workspace.thinking.low.short'),
    description: t('agent.workspace.thinking.low.description'),
  },
  {
    value: 'medium',
    label: t('agent.workspace.thinking.medium.label'),
    shortLabel: t('agent.workspace.thinking.medium.short'),
    description: t('agent.workspace.thinking.medium.description'),
  },
  {
    value: 'xhigh',
    label: t('agent.workspace.thinking.xhigh.label'),
    shortLabel: t('agent.workspace.thinking.xhigh.short'),
    description: t('agent.workspace.thinking.xhigh.description'),
  },
])

const activeOption = computed(() => options.value.find((item) => item.value === props.modelValue) || options.value[0])

function select(mode: AgentThinkingMode) {
  if (props.disabled) return
  emit('update:modelValue', mode)
}
</script>

<style scoped>
.thinking-mode-selector {
  height: 28px;
  min-width: 0;
  padding-inline: 6px 4px;
  color: var(--agent-muted) !important;
  font-size: 12px;
  font-weight: 650;
}

.thinking-mode-selector :deep(.v-btn__content),
.thinking-mode-selector :deep(.v-btn__prepend),
.thinking-mode-selector :deep(.v-btn__append) {
  min-width: 0;
}

.thinking-mode-selector :deep(.v-btn__prepend) {
  margin-inline-end: 4px;
}

.thinking-mode-selector :deep(.v-btn__append) {
  margin-inline-start: 2px;
}

.thinking-mode-selector :deep(.v-icon) {
  opacity: 0.9;
}

.thinking-mode-selector__label {
  display: inline-flex;
  gap: 2px;
  max-width: 74px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.thinking-mode-menu {
  width: min(180px, calc(100vw - 24px));
  padding: 6px;
  border: 1px solid var(--agent-border, rgba(var(--v-theme-on-surface), 0.12));
  border-radius: 10px !important;
  background: var(--agent-bg-raised, rgb(var(--v-theme-surface)));
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.16);
  color: var(--agent-text, rgb(var(--v-theme-on-surface)));
}

.thinking-mode-menu__item {
  min-height: 34px;
  padding-block: 5px !important;
  padding-inline: 9px 8px !important;
  color: inherit;
}

.thinking-mode-menu__item:not(:last-child) {
  border-bottom: 1px solid var(--agent-border, rgba(var(--v-theme-on-surface), 0.1));
  border-radius: 8px 8px 0 0 !important;
}

.thinking-mode-menu__item.is-selected {
  border-color: transparent;
  background: color-mix(in srgb, var(--agent-accent, rgb(var(--v-theme-primary))) 11%, transparent);
}

.thinking-mode-menu__item.is-selected:not(:last-child) {
  border-radius: 8px !important;
}

.thinking-mode-menu__copy {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.thinking-mode-menu__title {
  color: var(--agent-text, rgb(var(--v-theme-on-surface)));
  font-size: 13px;
  font-weight: 700;
  line-height: 1.25;
}

.thinking-mode-menu__description {
  display: none;
  color: var(--agent-muted, rgba(var(--v-theme-on-surface), 0.68));
  font-size: 11px;
  line-height: 1.3;
  white-space: normal;
}

.thinking-mode-menu__check {
  opacity: 1;
}

:global(.thinking-mode-menu-overlay) {
  overflow: visible !important;
}

/* 后代选择器必须整条放进 :global()。
 * vue3-sfc-loader 运行时编译器会把「:global(X) Y」里的 Y 丢掉，只剩 X，
 * 于是一条深层样式退化成命中 .v-theme--dark 的所有元素（深色主题下整页
 * 每个节点都被加上阴影）。写成 :global(X Y) 才会完整保留。 */
:global(.agent-workspace--dark .thinking-mode-menu),
:global(.v-theme--dark .thinking-mode-menu) {
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.34);
}

@media (max-width: 560px) {
  .thinking-mode-selector__prefix {
    display: none;
  }

  .thinking-mode-selector__label {
    max-width: 42px;
  }
}
</style>
