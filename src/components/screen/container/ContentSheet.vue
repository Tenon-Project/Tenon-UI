<template>
  <v-card border flat rounded="lg" class="d-flex flex-column stat-card" style="min-height: 0;">
    <div v-if="title" class="px-5 pt-4 pb-0 card-header">
      <div class="text-subtitle-1 font-weight-bold d-flex align-center">
        <v-icon size="small" color="cyan-accent-3" class="mr-2">mdi-chart-box-outline</v-icon>
        <span class="card-title">{{ title }}</span>
      </div>
    </div>
    <v-card-text class="flex-grow-1 position-relative pa-4" style="min-height: 0; overflow: hidden;">
      <slot></slot>
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
defineProps({
  title: {
    type: String,
    default: ''
  }
})
</script>

<style scoped>
.stat-card {
  background: rgba(15, 23, 42, 0.85) !important;
  backdrop-filter: blur(10px);
  border: 1px solid rgba(0, 229, 255, 0.15) !important;
  box-shadow: 0 0 20px rgba(0, 229, 255, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.05) !important;
  position: relative;
  overflow: hidden;
}

.stat-card::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(90deg, transparent, #00e5ff, transparent);
  z-index: 1;
}

.card-header {
  position: relative;
  z-index: 2;
}

.card-title {
  color: rgba(255, 255, 255, 0.9) !important;
}

/* 覆盖 v-card-text 默认样式 */
:deep(.v-card-text) {
  color: rgba(255, 255, 255, 0.85) !important;
}
</style>
