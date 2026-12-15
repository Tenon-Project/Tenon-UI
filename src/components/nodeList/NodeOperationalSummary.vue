<script setup lang="ts">
import { computed } from 'vue'
import AppAnimatedNumber from '@/components/common/AppAnimatedNumber.vue'

interface NodeSummary {
  total?: number
  online?: number
  offline?: number
  uninitialized?: number
  warning?: number
}

const props = defineProps<{ summary?: NodeSummary }>()
const emit = defineEmits<{ filter: [status: 'online' | 'offline' | 'warning'] }>()

const items = computed(() => [
  { key: 'total', icon: 'mdi-server-network', label: 'node.list.summary.total', value: props.summary?.total ?? 0, color: 'primary' },
  { key: 'online', icon: 'mdi-check-circle-outline', label: 'node.list.summary.online', value: props.summary?.online ?? 0, color: 'success', filter: 'online' as const },
  { key: 'offline', icon: 'mdi-server-off', label: 'node.list.summary.offline', value: props.summary?.offline ?? 0, color: 'error', filter: 'offline' as const },
  { key: 'warning', icon: 'mdi-alert-circle-outline', label: 'node.list.summary.warning', value: props.summary?.warning ?? 0, color: 'warning', filter: 'warning' as const },
])
</script>

<template>
  <section class="node-operational-summary" :aria-label="$t('node.list.summary.aria')">
    <button
      v-for="item in items"
      :key="item.key"
      type="button"
      class="node-operational-summary__item"
      :class="[
        `node-operational-summary__item--${item.color}`,
        { 'node-operational-summary__item--interactive': item.filter },
      ]"
      :disabled="!item.filter"
      @click="item.filter && emit('filter', item.filter)"
    >
      <span class="node-operational-summary__icon">
        <v-icon :icon="item.icon" size="17" />
      </span>
      <span class="node-operational-summary__label">{{ $t(item.label) }}</span>
      <strong class="node-operational-summary__value">
        <AppAnimatedNumber :value="item.value" />
      </strong>
    </button>
  </section>
</template>

<style scoped>
.node-operational-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 0;
}

.node-operational-summary__item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 52px;
  padding: 10px 14px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: var(--sm-radius, 10px);
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  text-align: left;
  box-shadow: var(--sm-shadow);
  transition:
    transform var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)),
    opacity var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.node-operational-summary__item:disabled {
  cursor: default;
}

.node-operational-summary__item--interactive {
  cursor: pointer;
}

.node-operational-summary__item--interactive:hover,
.node-operational-summary__item--interactive:focus-visible {
  border-color: rgba(var(--v-theme-primary), 0.45);
  transform: translateY(-1px);
  outline: 0;
}

.node-operational-summary__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  flex-shrink: 0;
}

.node-operational-summary__item--primary .node-operational-summary__icon {
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}

.node-operational-summary__item--success .node-operational-summary__icon {
  background: rgba(var(--v-theme-success), 0.12);
  color: rgb(var(--v-theme-success));
}

.node-operational-summary__item--error .node-operational-summary__icon {
  background: rgba(var(--v-theme-error), 0.12);
  color: rgb(var(--v-theme-error));
}

.node-operational-summary__item--warning .node-operational-summary__icon {
  background: rgba(var(--v-theme-warning), 0.14);
  color: rgb(var(--v-theme-warning));
}

.node-operational-summary__label {
  overflow: hidden;
  color: var(--sm-muted);
  font-size: 12.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-operational-summary__value {
  font-size: 20px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

@media (max-width: 760px) {
  .node-operational-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .node-operational-summary__item {
    min-height: 46px;
    padding: 9px 11px;
  }
}
</style>
