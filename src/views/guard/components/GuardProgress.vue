<template>
  <div class="guard-progress" data-test="guard-progress">
    <div class="guard-progress__header">
      <span class="guard-progress__status" data-test="guard-progress-status">
        {{ t(`guard.status.${status}`) }}
      </span>
      <span
        v-if="stageCount > 0"
        class="guard-progress__stages"
        data-test="guard-progress-stages"
      >
        {{ displayStage }} / {{ stageCount }}
      </span>
    </div>
    <v-progress-linear
      :model-value="percent"
      :color="color"
      height="6"
      rounded
      class="guard-progress__bar"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(defineProps<{
  status: string
  currentStage?: number
  stageCount?: number
}>(), {
  currentStage: 0,
  stageCount: 0,
})

const { t } = useI18n()

const displayStage = computed(() => {
  if (!props.stageCount || props.stageCount <= 0) return 0
  return Math.min(props.stageCount, Math.max(1, props.currentStage + 1))
})

const percent = computed(() => {
  if (['approved', 'succeeded', 'rejected', 'cancelled', 'withdrawn', 'invalidated', 'errored'].includes(props.status)) {
    return 100
  }
  if (props.status === 'dispatched') return 90
  if (props.status === 'challenged' || props.status === 'confirmed' || props.status === 'cooling') return 50
  const total = Math.max(1, props.stageCount || 1)
  return Math.min(80, Math.round((Math.max(0, props.currentStage) / total) * 80))
})

const color = computed(() => {
  if (['rejected', 'cancelled', 'withdrawn', 'invalidated', 'errored', 'failed'].includes(props.status)) {
    return 'error'
  }
  if (['approved', 'succeeded'].includes(props.status)) return 'success'
  return 'primary'
})
</script>

<style scoped>
.guard-progress {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  margin-bottom: 12px;
}

.guard-progress__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  line-height: 1.4;
}

.guard-progress__status {
  font-weight: 600;
}

.guard-progress__stages {
  font-variant-numeric: tabular-nums;
  opacity: 0.72;
}
</style>
