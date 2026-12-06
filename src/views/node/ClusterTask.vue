<script setup lang="ts">
import ClusterTaskLayout from "@/layouts/Node/ClusterTaskLayout.vue"
</script>

<template>
  <section class="sm-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-calendar-clock</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('cluster.task.title') }}</h1>
        </div>
      </div>
    </header>

    <section class="sm-panel">
      <div class="sm-panel__body">
        <ClusterTaskLayout/>
      </div>
    </section>
  </section>
</template>

<style scoped>
</style>
