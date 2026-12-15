<script setup lang="ts">
withDefaults(defineProps<{
  icon?: string
  title?: string
  description?: string
  retryText?: string
  retrying?: boolean
  showRetry?: boolean
  compact?: boolean
}>(), {
  icon: 'mdi-alert-circle-outline',
  title: '',
  description: '',
  retryText: '',
  retrying: false,
  showRetry: true,
  compact: false,
})

const emit = defineEmits<{
  (e: 'retry'): void
}>()
</script>

<template>
  <div
    class="app-error-state"
    :class="{ 'app-error-state--compact': compact }"
    role="alert"
    data-test="app-error-state"
  >
      <div class="app-error-state__icon-wrap" aria-hidden="true">
        <v-icon :icon="icon" :size="compact ? 24 : 32" color="error" />
      </div>
      <h3 class="app-error-state__title">
        {{ title || $t('motion.errorDefaultTitle') }}
      </h3>
      <p class="app-error-state__desc">
        <slot name="description">{{ description || $t('motion.errorDefaultText') }}</slot>
      </p>
      <div v-if="showRetry || $slots.actions" class="app-error-state__actions">
        <slot name="actions">
          <v-btn
            color="primary"
            variant="tonal"
            size="small"
            prepend-icon="mdi-refresh"
            :loading="retrying"
            @click="emit('retry')"
          >
            {{ retryText || $t('motion.retry') }}
          </v-btn>
        </slot>
      </div>
    </div>
</template>

<style scoped>
.app-error-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 36px 24px;
  gap: 8px;
  animation: tenon-state-enter var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-enter, ease-out);
}

.app-error-state--compact {
  padding: 20px 16px;
}

.app-error-state__icon-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  border-radius: 14px;
  margin-bottom: 4px;
  background: rgba(var(--v-theme-error), 0.1);
}

.app-error-state--compact .app-error-state__icon-wrap {
  width: 40px;
  height: 40px;
  border-radius: 10px;
}

.app-error-state__title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.app-error-state__desc {
  margin: 0;
  max-width: 420px;
  font-size: 0.84rem;
  line-height: 1.5;
  color: rgba(var(--v-theme-on-surface), 0.68);
}

.app-error-state__actions {
  margin-top: 8px;
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
