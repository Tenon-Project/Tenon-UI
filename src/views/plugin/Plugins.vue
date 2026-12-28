<script setup lang="ts">
import PluginLayout from "@/layouts/plugin/plugin_layout.vue"
</script>

<template>
  <section class="sm-page sm-page--wide plugin-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-toy-brick-outline</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('routes.plugins') }}</h1>
        </div>
      </div>
    </header>

    <section class="sm-panel plugin-page__panel">
      <div class="sm-panel__body sm-panel__body--flush plugin-page__body">
        <PluginLayout />
      </div>
    </section>
  </section>
</template>

<style scoped>
.plugin-page {
  min-height: calc(100dvh - 64px - 48px);
}

.plugin-page__panel {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
}

.plugin-page__body:has(.app-empty-state) {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}

.plugin-page__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: visible;
}

@media (max-width: 960px) {
  .plugin-page:not(:has(.app-empty-state)) {
    min-height: 0;
  }
}
</style>
