<template>
  <v-menu
    v-if="options.length"
    location="bottom end"
    origin="top end"
    :close-on-content-click="true"
    z-index="3600"
    content-class="model-selector__overlay"
  >
    <template #activator="{ props: menuProps }">
      <v-btn
        v-bind="menuProps"
        class="model-selector"
        data-test="model-selector-trigger"
        variant="text"
        density="comfortable"
        size="small"
        :disabled="disabled"
        :aria-label="t('agent.workspace.model.select')"
      >
        <template #prepend>
          <v-icon icon="mdi-cube-outline" size="15" />
        </template>
        <span class="model-selector__label">{{ activeLabel }}</span>
        <template #append>
          <v-icon icon="mdi-chevron-down" size="15" />
        </template>
      </v-btn>
    </template>

    <v-list
      class="model-selector__menu"
      data-test="model-selector-menu"
      density="comfortable"
      :aria-label="t('agent.workspace.model.select')"
    >
      <v-list-item
        v-for="option in options"
        :key="modelSelectionKey(option)"
        class="model-selector__item"
        :class="{ 'is-selected': modelSelectionKey(option) === modelValue }"
        :active="modelSelectionKey(option) === modelValue"
        :data-test="`model-option-${modelSelectionKey(option)}`"
        rounded="lg"
        @click="select(modelSelectionKey(option))"
      >
        <div class="model-selector__copy">
          <span class="model-selector__title">{{ option.display_name }}</span>
          <span class="model-selector__meta">{{ contextLabel(option) }}</span>
        </div>
        <template #append>
          <v-icon
            v-if="modelSelectionKey(option) === modelValue"
            class="model-selector__check"
            color="primary"
            icon="mdi-check"
            size="20"
          />
        </template>
      </v-list-item>
    </v-list>
  </v-menu>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AgentModelOption } from '../../../types/api.ts'
import { modelSelectionKey } from '../../../types/api.ts'

const props = withDefaults(defineProps<{
  modelValue?: string
  options?: AgentModelOption[]
  disabled?: boolean
}>(), {
  modelValue: '',
  options: () => [],
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [providerKey: string]
}>()

const { t } = useI18n()

const activeLabel = computed(() => {
  const active = props.options.find((item) => modelSelectionKey(item) === props.modelValue)
  return active?.display_name
    || props.options[0]?.display_name
    || t('agent.workspace.model.default')
})

/**
 * 用「上下文长度」表达能力，不给用户看内部参数名。
 *
 * @param option 模型条目。
 * @returns 面向用户的简短说明。
 */
function contextLabel(option: AgentModelOption) {
  const tokens = Number(option.context_window || 0)
  const tools = t('agent.workspace.model.capabilityTools')
  const vision = Array.isArray(option.input_types) && option.input_types.includes('image')
    ? ` · ${t('agent.workspace.model.capabilityVision')}`
    : ''
  if (!tokens) return `${tools}${vision}`
  const wan = Math.round(tokens / 10000)
  return `${tools}${vision} · ${t('agent.workspace.model.contextLength', { count: wan })}`
}

function select(selectionKey: string) {
  if (props.disabled || selectionKey === props.modelValue) return
  emit('update:modelValue', selectionKey)
}
</script>

<style scoped>
.model-selector {
  height: 26px;
  min-width: 0;
  padding-inline: 4px 2px;
  color: var(--agent-muted) !important;
  font-size: 12px;
  font-weight: 500;
}

.model-selector :deep(.v-btn__prepend) {
  margin-inline-end: 4px;
}

.model-selector :deep(.v-btn__append) {
  margin-inline-start: 2px;
}

.model-selector__label {
  max-width: 132px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.model-selector__menu {
  width: min(264px, calc(100vw - 24px));
  max-height: 320px;
  padding: 4px;
  border: 1px solid var(--agent-border);
  border-radius: 8px !important;
  background: var(--agent-bg-raised);
  color: var(--agent-text);
}

.model-selector__item {
  min-height: 34px;
  padding-block: 5px !important;
  padding-inline: 8px !important;
  color: inherit;
}

.model-selector__copy {
  display: grid;
  gap: 1px;
  min-width: 0;
}

.model-selector__title {
  color: var(--agent-text);
  font-size: 12px;
  font-weight: 500;
}

.model-selector__meta {
  color: var(--agent-muted);
  font-size: 11px;
}

@media (max-width: 560px) {
  .model-selector__label {
    max-width: 84px;
  }
}
</style>
