<script setup lang="ts">
import audit_layout from "@/layouts/admin/audit_layout.vue"
</script>

<template>
  <section class="sm-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-shield-search</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('routes.audit') }}</h1>
        </div>
      </div>
    </header>

    <section class="sm-panel">
      <div class="sm-panel__body sm-panel__body--flush">
        <audit_layout/>
      </div>
    </section>
  </section>
</template>

<style scoped>
</style>
