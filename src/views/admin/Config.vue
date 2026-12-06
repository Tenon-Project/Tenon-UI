<script setup lang="ts">
import Settings from "@/layouts/admin/setting_layout.vue"
</script>

<template>
  <section class="sm-page sm-page--wide settings-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-cog-outline</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('navigation.system.settings') }}</h1>
        </div>
      </div>
    </header>

    <section class="sm-panel settings-page__panel">
      <div class="sm-panel__body sm-panel__body--flush settings-page__body">
        <settings/>
      </div>
    </section>
  </section>
</template>

<style scoped>
.settings-page {
  min-height: calc(100dvh - 64px - 48px);
}

.settings-page__panel {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  height: clamp(540px, calc(100dvh - 156px), 980px);
  min-height: 0;
  overflow: hidden;
}

.settings-page__body {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}

@media (max-width: 960px) {
  .settings-page {
    min-height: 0;
  }

  .settings-page__panel {
    height: auto;
    overflow: visible;
  }

  .settings-page__body {
    overflow: visible;
  }
}
</style>
