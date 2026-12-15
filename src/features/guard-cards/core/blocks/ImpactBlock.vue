<template>
  <div class="gc-block gc-impact-block" data-test="block-impact">
    <div
      class="gc-impact-reversibility"
      :class="block.reversible ? 'is-reversible' : 'is-irreversible'"
      data-test="impact-reversibility"
    >
      <v-icon :icon="block.reversible ? 'mdi-restore' : 'mdi-alert-octagon-outline'" size="18" />
      <div class="gc-impact-reversibility__text">
        <strong>{{ block.reversible ? t('guard.impact.reversible') : t('guard.impact.irreversible') }}</strong>
        <span v-if="block.reversible && block.undo_window_s && block.undo_window_s > 0">
          {{ t('guard.impact.undoWindow', { seconds: block.undo_window_s }) }}
        </span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { GuardPreviewBlock } from '@/shared/api/guard'

defineProps<{
  block: Extract<GuardPreviewBlock, { type: 'impact' }>
}>()

const { t } = useI18n()
</script>

<style scoped>
.gc-impact-block {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gc-impact-reversibility {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 13px;
}

.gc-impact-reversibility.is-reversible {
  border: 1px solid rgba(2, 132, 199, 0.28);
  background: rgba(2, 132, 199, 0.08);
  color: #0369a1;
}

.gc-impact-reversibility.is-irreversible {
  border: 1px solid rgba(220, 38, 38, 0.3);
  background: rgba(220, 38, 38, 0.08);
  color: #b91c1c;
}

:global(.v-theme--dark .gc-impact-reversibility.is-reversible) {
  color: #7dd3fc;
}

:global(.v-theme--dark .gc-impact-reversibility.is-irreversible) {
  color: #fca5a5;
}

.gc-impact-reversibility__text {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 2px;
  min-width: 0;
}

.gc-impact-reversibility__text span {
  font-size: 12px;
  opacity: 0.85;
}

.gc-impact-factors {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(var(--v-border-color, 24 24 27), 0.14);
  border-radius: 8px;
  padding: 10px 12px;
  background: rgba(var(--v-theme-surface-variant, 244 245 247), 0.35);
}

.gc-impact-factors__title {
  font-size: 12px;
  font-weight: 700;
  opacity: 0.72;
  margin-bottom: 8px;
}

.gc-impact-factors__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  min-width: 0;
}

.gc-impact-factor {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  font-size: 13px;
}

.gc-impact-factor__badge {
  flex-shrink: 0;
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 700;
  background: rgba(var(--v-theme-on-surface, 24 24 27), 0.08);
}

.gc-impact-factor__badge.risk-0 { color: #16a34a; background: rgba(22, 163, 74, 0.12); }
.gc-impact-factor__badge.risk-1 { color: #0284c7; background: rgba(2, 132, 199, 0.12); }
.gc-impact-factor__badge.risk-2 { color: #b45309; background: rgba(217, 119, 6, 0.14); }
.gc-impact-factor__badge.risk-3 { color: #c2410c; background: rgba(234, 88, 12, 0.14); }
.gc-impact-factor__badge.risk-4 { color: #b91c1c; background: rgba(220, 38, 38, 0.14); }

:global(.v-theme--dark .gc-impact-factor__badge.risk-0) { color: #4ade80; }
:global(.v-theme--dark .gc-impact-factor__badge.risk-1) { color: #38bdf8; }
:global(.v-theme--dark .gc-impact-factor__badge.risk-2) { color: #fbbf24; }
:global(.v-theme--dark .gc-impact-factor__badge.risk-3) { color: #fb923c; }
:global(.v-theme--dark .gc-impact-factor__badge.risk-4) { color: #f87171; }

.gc-impact-factor__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 2px;
  min-width: 0;
}

.gc-impact-factor__label {
  font-weight: 600;
}

.gc-impact-factor__detail {
  margin: 0;
  font-size: 12px;
  opacity: 0.78;
}
</style>
