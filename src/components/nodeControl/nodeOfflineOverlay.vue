<script setup lang="ts">
withDefaults(defineProps<{ flag?: boolean }>(), { flag: false })
</script>

<template>
  <section
    v-if="flag"
    class="node-offline-state"
    data-testid="node-offline-state"
    role="status"
  >
    <v-icon class="node-offline-state__icon" icon="mdi-cloud-off-outline" />
    <div>
      <h3>{{ $t('node.control.overlay.offlineTitle') }}</h3>
      <p>{{ $t('node.control.overlay.offlineText') }}</p>
    </div>
  </section>
</template>

<style scoped>
.node-offline-state {
  display: flex;
  align-items: center;
  min-height: 144px;
  gap: 12px;
  padding: 20px;
  border: 1px solid rgba(var(--v-theme-warning), 0.32);
  border-radius: 8px;
  background: rgba(var(--v-theme-warning), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.76);
}

.node-offline-state__icon {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-warning));
  font-size: 28px;
}

.node-offline-state h3 {
  margin: 0 0 4px;
  color: rgb(var(--v-theme-on-surface));
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0;
}

.node-offline-state p {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 12px;
  line-height: 1.45;
}

@media screen and (max-width: 560px) {
  .node-offline-state {
    align-items: flex-start;
    min-height: 0;
    padding: 16px;
  }
}
</style>