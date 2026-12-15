<template>
  <section
    class="gc-inline-card"
    :class="[`gc-inline-card--risk-${normalizedRisk}`]"
    data-test="guard-inline-card"
  >
    <header class="gc-inline-card__header">
      <div class="gc-inline-card__icon">
        <v-icon :icon="icon" size="20" />
      </div>

      <div class="gc-inline-card__heading">
        <div class="gc-inline-card__title-row">
          <strong class="gc-inline-card__title">
            <slot name="title">{{ title }}</slot>
          </strong>
          <RiskMeter v-if="showRiskMeter" :risk="normalizedRisk" compact />
        </div>
        <div v-if="subtitle || $slots.subtitle" class="gc-inline-card__subtitle">
          <slot name="subtitle">{{ subtitle }}</slot>
        </div>
      </div>
    </header>

    <p v-if="warning" class="gc-inline-card__warning">
      <v-icon icon="mdi-alert-circle-outline" size="18" />
      <span>{{ warning }}</span>
    </p>

    <div v-if="$slots.default || blocks?.length" class="gc-inline-card__body">
      <slot />
      <BlockRenderer v-if="blocks?.length" :blocks="blocks" />
    </div>

    <footer v-if="$slots.actions" class="gc-inline-card__actions">
      <slot name="actions" />
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { GuardPreviewBlock, GuardRisk } from '@/shared/api/guard'
import RiskMeter from '../core/RiskMeter.vue'
import BlockRenderer from '../core/blocks/BlockRenderer.vue'

const props = withDefaults(defineProps<{
  risk: GuardRisk
  icon?: string
  title?: string
  subtitle?: string
  warning?: string
  blocks?: GuardPreviewBlock[]
  showRiskMeter?: boolean
}>(), {
  icon: 'mdi-shield-key-outline',
  title: '',
  subtitle: '',
  warning: '',
  blocks: () => [],
  showRiskMeter: true,
})

const normalizedRisk = computed<GuardRisk>(() => {
  const num = Number(props.risk)
  if (!Number.isFinite(num) || num <= 0) return 0
  if (num >= 4) return 4
  return Math.round(num) as GuardRisk
})
</script>

<style scoped>
.gc-inline-card {
  --gc-inline-accent: var(--agent-accent, rgb(var(--v-theme-primary, 24 103 192)));
  display: grid;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--gc-inline-accent) 34%, transparent);
  border-radius: var(--agent-radius, 8px);
  background: color-mix(in srgb, var(--agent-bg-raised, rgb(var(--v-theme-surface, 255 255 255))) 95%, var(--gc-inline-accent) 5%);
  box-shadow: 0 10px 26px rgba(24, 24, 27, 0.08);
}

.gc-inline-card--risk-0 { --gc-inline-accent: #16a34a; }
.gc-inline-card--risk-1 { --gc-inline-accent: #0284c7; }
.gc-inline-card--risk-2 { --gc-inline-accent: #d97706; }
.gc-inline-card--risk-3 { --gc-inline-accent: #ea580c; }
.gc-inline-card--risk-4 { --gc-inline-accent: #dc2626; }

.gc-inline-card__header {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
  padding: 14px 16px 10px;
}

.gc-inline-card__icon {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--gc-inline-accent);
  background: color-mix(in srgb, var(--gc-inline-accent) 12%, transparent);
}

.gc-inline-card__heading {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.gc-inline-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.gc-inline-card__title {
  color: var(--agent-text, rgb(var(--v-theme-on-surface, 24 24 27)));
  font-size: 15px;
  font-weight: 700;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.gc-inline-card__subtitle {
  color: var(--agent-muted, rgba(var(--v-theme-on-surface, 24 24 27), 0.65));
  font-size: 12px;
  line-height: 1.4;
}

.gc-inline-card__warning {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0 16px 10px;
  padding: 8px 10px;
  border-radius: 6px;
  background: rgba(234, 88, 12, 0.1);
  color: var(--agent-warning, #ea580c);
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.gc-inline-card__body {
  display: grid;
  gap: 12px;
  padding: 0 16px 14px;
}

.gc-inline-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 12px 16px;
  border-top: 1px solid var(--agent-border, rgba(24, 24, 27, 0.1));
  background: color-mix(in srgb, var(--agent-bg-raised, rgb(var(--v-theme-surface, 255 255 255))) 72%, transparent);
}
</style>
