<template>
  <div class="tool-metric-gauge">
    <div class="tool-metric-gauge__ring" :style="{ '--value': `${value}` }">
      <v-icon :icon="icon" />
    </div>
    <div class="tool-metric-gauge__text">
      <span>{{ label }}</span>
      <strong>{{ value }}%</strong>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  label: string
  value: number
  icon: string
}>()
</script>

<style scoped>
.tool-metric-gauge {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
}

.tool-metric-gauge__ring {
  --value: 0;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 999px;
  background:
    radial-gradient(circle at center, rgb(var(--v-theme-surface)) 54%, transparent 55%),
    conic-gradient(var(--agent-accent) calc(var(--value) * 1%), rgba(var(--v-theme-on-surface), 0.12) 0);
  color: var(--agent-accent);
}

.tool-metric-gauge__ring :deep(.v-icon) {
  font-size: 18px;
}

.tool-metric-gauge__text {
  display: grid;
  gap: 1px;
  min-width: 0;
}

.tool-metric-gauge__text span {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 11px;
  font-weight: 500;
}

.tool-metric-gauge__text strong {
  color: var(--agent-accent);
  font-size: 18px;
  font-weight: 600;
  line-height: 1.1;
}
</style>
