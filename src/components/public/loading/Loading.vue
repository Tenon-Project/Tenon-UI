<template>
  <div class="tenon-loader" role="status" :aria-label="$t('common.feedback.loading')">
    <svg class="tenon-loader__svg" viewBox="0 0 36 36" aria-hidden="true">
      <circle class="tenon-loader__track" cx="18" cy="18" r="14" />
      <circle class="tenon-loader__arc" cx="18" cy="18" r="14" />
    </svg>
  </div>
</template>

<script setup lang="ts">
</script>

<style scoped>
.tenon-loader {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.tenon-loader__svg {
  width: 34px;
  height: 34px;
  animation: tenon-spin 0.9s linear infinite;
  will-change: transform;
}

.tenon-loader__track {
  fill: none;
  stroke: rgba(255, 255, 255, 0.22);
  stroke-width: 3;
}

.tenon-loader__arc {
  fill: none;
  stroke: currentColor;
  stroke-width: 3;
  stroke-linecap: round;
  stroke-dasharray: 28 60;
}

html[data-motion='reduced'] .tenon-loader__svg {
  animation: none;
}

@media (prefers-reduced-motion: reduce) {
  html:not([data-motion='full']) .tenon-loader__svg {
    animation: none;
  }
}
</style>
