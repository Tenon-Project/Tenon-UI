<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'

withDefaults(defineProps<{
  illustration?: string
  icon?: string
  title?: string
  description?: string
  actionText?: string
  actionIcon?: string
  compact?: boolean
}>(), {
  icon: 'mdi-inbox-outline',
  title: '',
  description: '',
  actionText: '',
  actionIcon: '',
  compact: false,
})

const emit = defineEmits<{
  (e: 'action'): void
}>()
</script>

<template>
  <div
    class="app-empty-state"
    :class="{ 'app-empty-state--compact': compact }"
    role="status"
    data-test="app-empty-state"
  >
      <StateIllustration v-if="illustration" :name="illustration" :width="compact ? 112 : 184" />
      <div v-else class="app-empty-state__icon-wrap" aria-hidden="true">
        <v-icon :icon="icon" :size="compact ? 26 : 34" />
      </div>
      <h3 class="app-empty-state__title">
        {{ title || $t('motion.emptyDefaultTitle') }}
      </h3>
      <p v-if="description || $slots.description" class="app-empty-state__desc">
        <slot name="description">{{ description }}</slot>
      </p>
      <p v-else-if="!title" class="app-empty-state__desc">
        {{ $t('motion.emptyDefaultText') }}
      </p>
      <div v-if="actionText || $slots.actions" class="app-empty-state__actions">
        <slot name="actions">
          <v-btn
            color="primary"
            variant="tonal"
            size="small"
            :prepend-icon="actionIcon || undefined"
            @click="emit('action')"
          >
            {{ actionText }}
          </v-btn>
        </slot>
      </div>
    </div>
</template>

<style scoped>
.app-empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 40px 24px;
  gap: 8px;
  animation: tenon-state-enter var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-enter, ease-out);
}

.app-empty-state--compact {
  padding: 24px 16px;
}

.app-empty-state__icon-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 14px;
  margin-bottom: 4px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  color: rgba(var(--v-theme-on-surface), 0.54);
}

.app-empty-state--compact .app-empty-state__icon-wrap {
  width: 44px;
  height: 44px;
  border-radius: 12px;
}

.app-empty-state__title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.app-empty-state__desc {
  margin: 0;
  max-width: 380px;
  font-size: 0.84rem;
  line-height: 1.5;
  color: rgba(var(--v-theme-on-surface), 0.62);
}

.app-empty-state__actions {
  margin-top: 8px;
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
