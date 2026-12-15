<template>
  <div class="conversation-search">
    <v-icon icon="mdi-magnify" size="15" />
    <input
      :value="modelValue"
      type="search"
      :placeholder="placeholder"
      :aria-label="placeholder"
      @input="handleInput"
    >
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

defineProps<{ modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const { t } = useI18n()
const placeholder = computed(() => t('agent.workspace.sidebar.searchPlaceholder'))

function handleInput(event: Event) {
  emit('update:modelValue', event.target instanceof HTMLInputElement ? event.target.value : '')
}
</script>

<style scoped>
.conversation-search {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  gap: 6px;
  align-items: center;
  min-height: 30px;
  padding: 0 9px;
  border-radius: var(--agent-radius);
  background: var(--agent-bg-subtle);
  color: var(--agent-muted);
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.conversation-search:focus-within {
  background: var(--agent-bg-raised);
  box-shadow: inset 0 0 0 1px var(--agent-border-strong);
}

.conversation-search input {
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--agent-text);
  font: inherit;
  font-size: 12px;
}

.conversation-search input::placeholder {
  color: var(--agent-muted);
}
</style>
