<template>
  <Transition name="tenon-fade">
    <div
      v-if="loading || warning"
      class="tenon-overlay-loading"
      role="status"
      aria-live="polite"
      data-test="overlay-loading"
    >
      <div class="tenon-overlay-loading__card">
        <Loading v-if="loading" class="tenon-overlay-loading__spinner" />
        <v-icon v-else-if="warning" :size="36" color="warning">mdi-alert-outline</v-icon>
        <span class="tenon-overlay-loading__text">{{ displayText }}</span>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import Loading from '@/components/public/loading/Loading.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps({
  loading: {
    type: Boolean,
    default: false,
  },
  text: {
    type: String,
    default: '',
  },
  warning: {
    type: Boolean,
    default: false,
  },
})

const { t } = useI18n()
const displayText = computed(() => props.text || t('common.feedback.loading'))
</script>

<style scoped>
.tenon-overlay-loading {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.28);
  pointer-events: none;
}

.tenon-overlay-loading__card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 18px 24px;
  border-radius: 12px;
  background: rgba(20, 22, 26, 0.84);
  color: #f4f5f7;
  pointer-events: auto;
}

.tenon-overlay-loading__spinner {
  color: #ffffff;
}

.tenon-overlay-loading__text {
  font-size: 0.92rem;
  font-weight: 500;
  color: inherit;
}
</style>
