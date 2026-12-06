<template>
  <span v-if="busy" class="composer-action-group">
    <v-btn
      icon="mdi-arrow-up"
      class="composer-action composer-action--queue"
      variant="flat"
      :aria-label="t('agent.workspace.composer.queue')"
      :disabled="disabled"
      @click="$emit('send')"
    />
    <v-btn
      icon="mdi-stop"
      class="composer-action composer-action--stop"
      variant="flat"
      :aria-label="t('agent.workspace.composer.stop')"
      :disabled="stopDisabled"
      @click="$emit('stop')"
    />
  </span>
  <v-btn
    v-else
    icon="mdi-arrow-up"
    class="composer-action"
    variant="flat"
    :aria-label="t('agent.workspace.composer.send')"
    :disabled="disabled"
    @click="$emit('send')"
  />
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

withDefaults(defineProps<{
  busy?: boolean
  disabled?: boolean
  stopDisabled?: boolean
}>(), {
  busy: false,
  disabled: false,
  stopDisabled: false,
})

defineEmits<{
  send: []
  stop: []
}>()

const { t } = useI18n()
</script>

<style scoped>
.composer-action-group {
  display: inline-flex;
  gap: 4px;
  align-items: center;
}

.composer-action {
  width: 30px;
  height: 30px;
  min-width: 30px;
  border-radius: 50%;
  background: var(--agent-text) !important;
  color: var(--agent-bg) !important;
  box-shadow: none;
  transition: opacity var(--agent-motion-fast) var(--agent-motion-ease);
}

.composer-action--stop {
  background: rgb(var(--v-theme-warning)) !important;
  color: #fff !important;
}

.composer-action:disabled,
.composer-action.v-btn--disabled {
  opacity: 0.4;
  color: var(--agent-bg) !important;
}

.composer-action :deep(.v-icon) {
  color: inherit;
  font-size: 18px;
}

@media (max-width: 560px) {
  .composer-action {
    width: 32px;
    height: 32px;
    min-width: 32px;
  }
}
</style>
