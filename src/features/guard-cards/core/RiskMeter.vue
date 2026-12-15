<template>
  <div
    class="gc-risk-meter"
    :class="[`gc-risk-meter--level-${normalizedRisk}`, { 'gc-risk-meter--compact': compact }]"
    role="meter"
    :aria-valuenow="normalizedRisk"
    :aria-valuemin="0"
    :aria-valuemax="4"
    :aria-label="accessibleLabel"
    :title="accessibleLabel"
    data-test="risk-meter"
    :data-risk="normalizedRisk"
  >
    <div class="gc-risk-meter__segments" aria-hidden="true">
      <span
        v-for="segment in 5"
        :key="segment"
        class="gc-risk-meter__segment"
        :class="{ 'is-active': segment <= activeSegments }"
        data-test="risk-meter-segment"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GuardRisk } from '@/shared/api/guard'

const props = withDefaults(defineProps<{
  risk: GuardRisk | number
  compact?: boolean
}>(), {
  compact: false,
})

const { t } = useI18n()

const normalizedRisk = computed<GuardRisk>(() => {
  const num = Number(props.risk)
  if (!Number.isFinite(num)) return 0
  if (num <= 0) return 0
  if (num >= 4) return 4
  return Math.round(num) as GuardRisk
})

const activeSegments = computed(() => normalizedRisk.value + 1)

const riskText = computed(() => t(`guard.risk.${normalizedRisk.value}`))

const accessibleLabel = computed(() =>
  t('guard.confirmDialog.riskMeterLabel', {
    level: riskText.value,
    score: normalizedRisk.value,
  }),
)
</script>

<style scoped>
.gc-risk-meter {
  --gc-risk-track: rgba(var(--v-theme-on-surface, 24 24 27), 0.14);
  --gc-risk-color: #16a34a;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.gc-risk-meter--level-0 {
  --gc-risk-color: #16a34a;
}

.gc-risk-meter--level-1 {
  --gc-risk-color: #0284c7;
}

.gc-risk-meter--level-2 {
  --gc-risk-color: #d97706;
}

.gc-risk-meter--level-3 {
  --gc-risk-color: #ea580c;
}

.gc-risk-meter--level-4 {
  --gc-risk-color: #dc2626;
}

:global(.v-theme--dark .gc-risk-meter) {
  --gc-risk-track: rgba(255, 255, 255, 0.16);
}

:global(.v-theme--dark .gc-risk-meter--level-0) {
  --gc-risk-color: #4ade80;
}

:global(.v-theme--dark .gc-risk-meter--level-1) {
  --gc-risk-color: #38bdf8;
}

:global(.v-theme--dark .gc-risk-meter--level-2) {
  --gc-risk-color: #fbbf24;
}

:global(.v-theme--dark .gc-risk-meter--level-3) {
  --gc-risk-color: #fb923c;
}

:global(.v-theme--dark .gc-risk-meter--level-4) {
  --gc-risk-color: #f87171;
}

.gc-risk-meter__segments {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.gc-risk-meter__segment {
  display: block;
  width: 14px;
  height: 6px;
  border-radius: 2px;
  background: var(--gc-risk-track);
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.gc-risk-meter--compact .gc-risk-meter__segment {
  width: 10px;
  height: 5px;
}

.gc-risk-meter__segment.is-active {
  background: var(--gc-risk-color);
}
</style>
