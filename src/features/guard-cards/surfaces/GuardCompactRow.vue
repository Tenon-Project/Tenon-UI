<template>
  <v-list-item
    :to="resolvedTo"
    class="gc-compact-row"
    data-test="guard-compact-row"
    @click="emit('select', item)"
  >
    <template #prepend>
      <div class="gc-compact-row__indicator">
        <span
          class="gc-compact-row__dot"
          :class="`gc-compact-row__dot--risk-${normalizedRisk}`"
          data-test="compact-risk-dot"
        />
        <span
          class="gc-compact-row__icon-wrap"
          :class="`gc-compact-row__icon-wrap--risk-${normalizedRisk}`"
        >
          <v-icon :icon="resolvedIcon" size="18" data-test="compact-icon" />
        </span>
      </div>
    </template>

    <v-list-item-title class="gc-compact-row__title" data-test="compact-title">
      {{ resolvedTitle }}
    </v-list-item-title>
  </v-list-item>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'
import type { GuardRequestItem, GuardRisk } from '@/shared/api/guard'
import { getGuardCard } from '../core/registry'
import { resolveGuardKindLabel } from '../core/kindLabel'

const props = defineProps<{
  item: GuardRequestItem
  kindLabel?: string
  to?: RouteLocationRaw
}>()

const emit = defineEmits<{
  select: [item: GuardRequestItem]
}>()

const { t, locale, te, tm, rt } = useI18n()

const normalizedRisk = computed<GuardRisk>(() => {
  const num = Number(props.item.risk)
  if (!Number.isFinite(num) || num <= 0) return 0
  if (num >= 4) return 4
  return Math.round(num) as GuardRisk
})

const card = computed(() => getGuardCard(props.item.kind_id))

const resolvedIcon = computed(() => card.value?.icon || 'mdi-shield-alert-outline')

const resolvedKindLabel = computed(() => {
  if (props.kindLabel) return props.kindLabel
  return resolveGuardKindLabel(props.item.kind_id, props.item.kind_labels, { t, locale, te, tm, rt })
})

const resolvedTitle = computed(() => {
  if (card.value) {
    return card.value.title(
      props.item.preview?.headline ?? null,
      t,
      props.item.summary || resolvedKindLabel.value,
    )
  }
  return props.item.summary || resolvedKindLabel.value || props.item.kind_id
})

const resolvedTo = computed<RouteLocationRaw>(() =>
  props.to ?? { name: 'guardCenter', query: { request: props.item.id } },
)
</script>

<style scoped>
.gc-compact-row__indicator {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-inline-end: 10px;
}

.gc-compact-row__dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  flex-shrink: 0;
  background: #16a34a;
}

.gc-compact-row__dot--risk-0 { background: #16a34a; }
.gc-compact-row__dot--risk-1 { background: #0284c7; }
.gc-compact-row__dot--risk-2 { background: #d97706; }
.gc-compact-row__dot--risk-3 { background: #ea580c; }
.gc-compact-row__dot--risk-4 { background: #dc2626; }

.gc-compact-row__icon-wrap {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #16a34a;
  background: rgba(22, 163, 74, 0.12);
}

.gc-compact-row__icon-wrap--risk-0 { color: #16a34a; background: rgba(22, 163, 74, 0.12); }
.gc-compact-row__icon-wrap--risk-1 { color: #0284c7; background: rgba(2, 132, 199, 0.12); }
.gc-compact-row__icon-wrap--risk-2 { color: #d97706; background: rgba(217, 119, 6, 0.14); }
.gc-compact-row__icon-wrap--risk-3 { color: #ea580c; background: rgba(234, 88, 12, 0.14); }
.gc-compact-row__icon-wrap--risk-4 { color: #dc2626; background: rgba(220, 38, 38, 0.14); }

.gc-compact-row__title {
  font-size: 13px;
  font-weight: 600;
}
</style>
