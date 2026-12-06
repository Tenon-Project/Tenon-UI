<template>
  <v-progress-linear
    :model-value="percent"
    :color="color"
    height="8"
    rounded
    class="guard-progress"
  >
    <template #default>
      <span class="text-caption">{{ t(`guard.status.${status}`) }}</span>
    </template>
  </v-progress-linear>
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
  margin-bottom: 16px;
}
</style>
